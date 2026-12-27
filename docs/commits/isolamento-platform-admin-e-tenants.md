# Isolamento entre tenants e acesso exclusivo do platform admin ao painel da plataforma

Pedido: o usuário `douglascoutrim@outlook.com` (platform admin) deve acessar **somente** o
painel administrativo da plataforma. Ao pressionar F5 ele caía na dashboard de tenant e, ao
clicar em OS, via as Ordens de Serviço da AGROTECHNICA (tenant de outro usuário). Revisar se
os tenants estavam vendo dados uns dos outros e corrigir tudo.

## O que estava acontecendo (causas reais)

1. **Corrida de carregamento em `useOrganization`** — no F5 a sessão chega de forma assíncrona:
   o estado inicial era `loading=false` com `isPlatformAdmin=false` até a consulta responder.
   Nesse instante o `ProtectedRoute` de `/admin/dashboard` via "não é platform admin" e
   redirecionava para `/dashboard` (dashboard de tenant). O mesmo acontecia no login.
2. **Nenhuma trava de rota** — o `ProtectedRoute` barrava não-admins em `/admin/*`, mas não
   barrava platform admin nas rotas de tenant. O platform admin caía no layout do tenant.
3. **RLS permitia platform admin ler dados operacionais dos tenants** — várias políticas
   `Platform admins manage all ...` (ordens_servico, clientes, itens_os, orcamentos,
   financeiro, estoque, contas a receber, empresa_config, anexos/histórico de OS, audit_trail).
   Era por isso que `/ordens-servico`, sem filtro de organização, listava as 49 OS da
   AGROTECHNICA (e as das demais empresas) para o platform admin.
4. **Vazamento real entre tenants na RLS** — a política `"Admins view all organizations"` em
   `organizations` usava `has_role(auth.uid(),'admin')` sem escopo de organização: qualquer
   admin de tenant conseguia listar **todas** as organizações da plataforma. Removida.
5. **Escalada por `profiles.organization_id` (insert)** — um usuário autenticado **sem perfil**
   (há 4 usuários de auth nessa situação) podia inserir o próprio perfil escolhendo qualquer
   `organization_id`; como toda a RLS usa `get_user_org_id(auth.uid())`, isso daria leitura e
   escrita nos dados do tenant escolhido. Endurecido.
6. **Funções internas de notificação expostas** — `notify_org_all`, `notify_org_role` e
   `notify_user` são `SECURITY DEFINER` e estavam executáveis por `authenticated` sem checagem
   de organização/papel: qualquer usuário podia inserir notificações em qualquer tenant/usuário.
7. **Usuário platform admin tinha papel de tenant** — `user_roles` do outlook.com tinha
   `consulta` (criado pelo gatilho `handle_new_user` no signup). Sem função real para essa
   conta; removido.

## Correções aplicadas

### Frontend

- `src/hooks/useOrganization.tsx`: o hook agora guarda para qual usuário o resultado foi
  resolvido (`resolvedUserId`) e mantém `loading = true` enquanto o resultado não corresponde
  ao `user` atual. Acabou a janela em que `isPlatformAdmin` era `false` antes da consulta
  responder (`auth.is_platform_admin`). Também não há mais flash da dashboard de tenant.
- `src/components/ProtectedRoute.tsx`: se `isPlatformAdmin` e a rota **não** é
  `requiredPlatformAdmin`, redireciona para `/admin/dashboard`. Qualquer rota de tenant
  (`/dashboard`, `/ordens-servico`, `/mensalidade-em-atraso`, etc.) volta para o painel.
- `src/hooks/usePermissions.tsx`: `setLoading(true)` antes de buscar permissões quando não há
  cache (mesma classe de corrida; permissões são por usuário).

### Banco (aplicado no projeto conectado)

- **organizations**: removida a política `"Admins view all organizations"` (vazamento
  cross-tenant). Permanecem: membro vê a própria org, platform admin vê todas, owner gere a sua.
- **profiles (INSERT)**: `"Users can insert their own profile"` agora exige
  `id = auth.uid() AND organization_id IS NULL`; `"Admins can insert org profiles"` só permite
  inserir na própria organização (ou platform admin). Alterar `organization_id` já era bloqueado
  pelo gatilho `protect_profile_sensitive_fields`.
- **Platform admin fora das tabelas operacionais dos tenants**: removidas as políticas
  `Platform admins manage all ...` de `ordens_servico`, `itens_os`, `clientes`, `orcamentos`,
  `financeiro`, `itens_estoque`, `movimentacoes_estoque`, `os_anexos`, `os_historico`,
  `contas_receber`, `contas_receber_os`, `empresa_config`, `notifications` e `audit_trail`.
  O painel da plataforma só usa `organizations`, `profiles`, `user_roles`, `tenant_invoices`,
  `checkout_sessions`, `payment_webhook_events`, `subscription_plans`, `support_tickets`,
  `support_messages`, `site_config`, `platform_admins`, `admin_audit_log`, `wiki_*` e os
  catálogos globais (`fiscal_regras`, `relatorio_fontes`) — todas mantidas para platform admin.
- **Políticas mistas reescritas sem platform admin** (mesma regra original para tenant):
  `technician_payout_invoices`.`payout_invoice_select`, `technician_payout_invoice_items`.
  `payout_invoice_item_select`, `commission_adjustments`.`commission_adjustment_select`,
  `recebimentos_os_lotes`.`Org members view recebimentos_os_lotes`.
- **Funções de notificação**: `REVOKE EXECUTE` de `PUBLIC`/`anon`/`authenticated` em
  `notify_org_all`, `notify_org_role`, `notify_user`. Elas continuam utilizáveis pelos
  chamadores internos `SECURITY DEFINER` (gatilhos e `notify_broadcast_*`, que valida
  `is_platform_admin`) e somente por eles.
- **user_roles**: removido o papel `consulta` do usuário `6dad9848…` (outlook.com), que é
  apenas platform admin (`profiles.organization_id` nulo).

## Verificação (simulação de RLS como `authenticated`, com `request.jwt.claims`)

| Usuário | organizations | ordens_servico | clientes | financeiro | itens_estoque | profiles |
|---|---|---|---|---|---|---|
| platform admin (outlook.com) | 6 (todas — painel) | **0** | 0 | 0 | 0 | 11 (painel) |
| admin AGROTECHNICA (yahoo.com) | **1** (a própria) | 49 (só as da org) | 33 | 108 | 219 | 4 |
| usuário EletrikBikeCrt | 1 | 0 | 1 | 0 | 0 | 1 |
| usuário Volt Master (demo1) | 1 | 12 | 5 | 8 | 2 | 2 |
| usuário de auth sem perfil | 0 | 0 | 0 | 0 | 0 | 0 |

Totais reais por organização conferidos antes: AGROTECHNICA 49 OS; Volt Master 12 OS / 5
clientes / 8 financeiro / 2 itens; Eletrik 0 OS / 1 cliente; total da plataforma 61 OS.
Cada usuário viu **exatamente** os números da própria organização e o platform admin não vê
nenhum dado operacional de tenant. A função temporária de diagnóstico foi removida.

## Observações

- Os 4 usuários de auth sem perfil (`sara@voltmaster.com`,
  `viniborgesdf02@gmail.com`, `guilhermeferreiralimanetoneto@gmail.com`,
  `demo@livreos.net`) continuam sem perfil (não foram alterados); com a política de insert
  endurecida eles não conseguem mais se vincular a um tenant existente pela API. Se algum
  deles precisa de acesso, o vínculo deve ser criado pelo service role/admin da empresa.
- O gatilho `handle_new_user` continua atribuindo `consulta` a novos cadastros; não foi
  alterado (não faz parte deste problema).
- A plataforma continua isolada por RLS no banco: mesmo com token do usuário do painel, o
  acesso operacional aos tenants é zero; e mesmo com token de tenant, só a própria organização
  é visível.
- Sem runner de comandos nesta sessão: `npm run lint`, `npx tsc --noEmit`, `npm run build`,
  `npm test` e `npm run test:e2e` não foram executados.
- Roteiro manual: logar como outlook.com (deve abrir `/admin/dashboard`), pressionar F5 (deve
  continuar no painel), tentar abrir `/dashboard` ou `/ordens-servico` (deve voltar ao painel);
  logar como yahoo.com (dashboard da AGROTECHNICA, 49 OS) e conferir que não vê outras empresas.
