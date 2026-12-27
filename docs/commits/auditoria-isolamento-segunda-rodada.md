# Auditoria de isolamento — 2ª rodada (2026-12-27)

## Pedido

Confirmar se ainda existiam vazamentos entre tenants / platform admin e, se necessário,
criar tabelas separadas para isolar os dados do admin da plataforma dos dados dos tenants.

## Resposta curta

Não era necessário criar tabelas novas. O admin da plataforma já tem identidade separada
(`platform_admins`, sem `profiles.organization_id` e sem papéis em `user_roles`) e os dados
de plataforma moram em tabelas próprias. O que faltava eram **fechamentos de RLS, permissões
de RPC e travas de escrita** — todos aplicados no banco nesta rodada.

## Vulnerabilidades/vazamentos encontrados e corrigidos

| # | Onde | Problema | Correção aplicada |
|---|------|----------|-------------------|
| 1 | `public.registrar_recebimento_os` | `anon` tinha `EXECUTE`; a guarda interna (`if _uid is not null ...`) pulava a checagem quando `auth.uid()` era nulo. Visitante sem login podia lançar recebimento em OS de qualquer empresa. | `REVOKE EXECUTE` de `anon`/`public`; `GRANT` para `authenticated`/`service_role`; guarda interna nova: `auth.uid()` nulo só passa com `auth.role() = 'service_role'`. |
| 2 | `public.reverter_alteracao(uuid)` | Só olhava `has_role(admin)`/platform admin, sem comparar a organização do registro de auditoria; admin de um tenant podia desfazer alterações de outro. SQL dinâmico concatenava `jsonb` (`value::text`) e nomes de tabela sem whitelist. | Reescrita: exige admin da própria org, compara `audit_trail.organization_id` com `get_user_org_id(auth.uid())`, whitelist de tabelas com `organization_id`, `jsonb_populate_record` parametrizado (`$1/$2/$3`), `delete/update` com filtro de `organization_id`, bloqueia reversão com valores mascarados (`***`) e platform admin não reverte mais dados de tenant. Teste com rollback confirmou reversão na própria org e recusa de outro tenant. |
| 3 | `public.admin_audit_log` (SELECT) | Policy `((organization_id = ... AND is_admin_or_tecnico) OR has_role(admin))` — o `OR has_role(admin)` solto deixava qualquer admin de tenant ler o log de todos os tenants. | Nova policy: `((organization_id = get_user_org_id(auth.uid()) AND has_role(auth.uid(),'admin')) OR is_platform_admin(auth.uid()))`. |
| 4 | `public.fiscal_regras` (SELECT) | Policy `fiscal_regras_leitura` com `USING (true)` expunha as 23 linhas (5 organizações + globais) a qualquer autenticado. Também havia policy de platform admin nas linhas de tenant. | Nova policy SELECT: própria org **ou** linhas globais (`organization_id IS NULL`). Removida a policy de platform admin nas linhas de tenant. |
| 5 | `public.empresa_config` | Policy `Acesso total as configs` só checava `auth.uid() = owner_id`, sem organização. | Restrita a `owner_id = auth.uid() AND organization_id = get_user_org_id(auth.uid())`. |
| 6 | Helpers `SECURITY DEFINER` internos | `reservar_numero_nfe`, `tech_sale_commission`, `recalcular_contas_apos_estorno`, `recalc_os_commission_internal` e `repassar_os_sem_recebimento` eram executáveis por `authenticated` sem guarda de organização (numeração de NF-e alheia, leitura de comissão de técnico de outro tenant, recálculo/repasse globais). `venda_linha_calcular` lia catálogo de qualquer `_organization_id`. | `REVOKE EXECUTE` de `authenticated`/`anon`/`public` e `GRANT` só `service_role` nos cinco helpers. `venda_linha_calcular` ganhou guarda: `_organization_id` precisa ser a org do chamador (ou platform admin/service role) — continua executável porque é chamado por `criar_venda`/`editar_venda`, que são SECURITY INVOKER. |
| 7 | `storage.objects` (bucket `os-anexos`, DELETE) | Admin de qualquer tenant podia apagar arquivo de outro tenant só por ter `has_role(admin)`. | DELETE agora exige que pasta (`foldername[1]`), OS ou registro em `os_anexos` pertençam à organização do admin. |
| 8 | `public.organizations` (UPDATE) | Dono/admin do tenant podia alterar via Data API plano, preço, limites, status, bloqueio, VIP, cortesia e `owner_id` (bypass de assinatura). | Novo gatilho `protect_org_billing_fields` (BEFORE UPDATE) bloqueia esses campos para `auth.role() = 'authenticated'` que não seja platform admin; service role e painel admin continuam liberados. |
| 9 | `public.profiles` (UPDATE próprio) | Gatilho protegia `organization_id` e comissão, mas não `nivel_tecnico` / `valor_hora_tecnica`. | `protect_profile_sensitive_fields` passou a exigir admin da própria org para alterar esses dois campos. |
| 10 | `anon` em `public` | `anon` tinha `SELECT` em quase todas as tabelas (RLS bloqueava linhas, mas ampliava superfície). | `REVOKE ALL` de `anon` em todas as tabelas de `public`; mantido apenas `SELECT` em `site_config` e `subscription_plans` (landing/checkout). `anon` só executa os 4 helpers de policy (`get_user_org_id`, `has_role`, `is_admin_or_tecnico`, `is_platform_admin`). |

## Separação platform admin × tenants (avaliação de tabelas)

- **Identidade:** `platform_admins` é tabela separada; a conta do platform admin tem
  `profiles.organization_id = NULL` e nenhum papel em `user_roles`.
- **Dados de plataforma em tabelas próprias:** `tenant_invoices`, `checkout_sessions`,
  `payment_webhook_events`, `subscription_plans`, `site_config`, `wiki_*`,
  `relatorio_fontes` e as linhas de plataforma de `admin_audit_log`.
- **Metadados de tenant lidos pelo painel:** `organizations`, `profiles`, `user_roles` e
  `support_tickets`/`support_messages` — acesso somente pelo necessário para o painel, sob RLS.
- **Tabelas operacionais dos tenants:** zero acesso do platform admin (verificado por
  simulação de RLS).
- **Conclusão:** não criar tabelas duplicadas de `organizations`/`profiles`; quebraria FKs e
  toda a RLS sem ganho de segurança real. Se um dia for desejado um schema separado só para
  tabelas de plataforma, será uma refatoração de API (RPCs no lugar de `from()`), não uma
  correção de vazamento.

## Verificação executada (SQL)

Simulação de `authenticated` com `set_config('request.jwt.claims', ...)` + `set local role
authenticated`:

- **AGROTECHNICA admin (`douglascoutrim@yahoo.com`)**: 1 org, 49 OS, 33 clientes, 108
  financeiro, 11 `fiscal_regras` (3 da org + 8 globais), 4 profiles, 5 user_roles, 2478
  audit_trail.
- **EletrikBikeCrt admin**: 1 org, 1 cliente, 0 OS, 0 financeiro, 11 `fiscal_regras`.
- **Volt Master (7615cc5a) admin**: 1 org, 0 OS, 0 clientes.
- **Platform admin (`douglascoutrim@outlook.com`)**: 6 orgs, 11 profiles, 13 user_roles,
  1 tenant_invoice, 2 platform_admins, 8 `fiscal_regras` globais, **0** OS, clientes,
  financeiro, empresa_config, audit_trail, support_tickets.

Testes de guarda (com exceção capturada e rollback de subtransação):

- `reverter_alteracao` com auditoria de outra org → `Acesso negado: registro de outra empresa`.
- `UPDATE organizations SET plan='hack'` como admin do tenant → `Somente administradores da
  plataforma podem alterar dados de assinatura da empresa.`
- `UPDATE profiles SET organization_id=...` como o próprio usuário → `Nao e permitido alterar
  o organization_id atraves da API/Interface...`
- `recalc_os_commission_internal` como `authenticated` → `permission denied for function`.
- `anon`: `site_config` (3 linhas), `subscription_plans` (5 linhas); `ordens_servico` e
  `profiles` → `permission denied`; `EXECUTE` em `registrar_recebimento_os` = `false`.
- Funções temporárias de diagnóstico removidas ao final.

## Pendências

- `npm run lint`, `npx tsc --noEmit`, `npm run build`, `npm test`, e2e — sem runner de
  comandos nesta sessão.
- Teste manual: botão "Desfazer" em Auditoria (reversão na própria org) e salvar
  Configurações da Empresa (garantir que a UI de tenant não altera colunas bloqueadas de
  `organizations`).
