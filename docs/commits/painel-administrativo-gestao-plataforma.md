# Painel administrativo — gestão real de clientes, planos, checkout e pagamentos

Data: 2026-12-27

## Pedido

O painel administrativo (`/admin/dashboard`) estava genérico, não gerenciava planos,
checkout de pagamento nem clientes direito e apresentava erros.

## Erros encontrados e corrigidos

| Onde | Problema | Correção |
|---|---|---|
| `TenantsTab` | Consultava `profiles.role`, coluna que **não existe** (papéis ficam em `user_roles`). A lista de usuários da empresa sempre falhava. | Busca `profiles` e `user_roles` separadamente e monta os papéis por usuário. |
| `ConfigTab` | Consultava e gravava em `platform_config`, tabela que **não existe**. As credenciais Asaas nunca eram salvas e o token era exposto no navegador. | Aba reescrita sem `platform_config`: status do webhook, URL para copiar, ambientes usados nas faturas, lista de administradores e registro de auditoria. O token continua nos segredos das Edge Functions. |
| `TenantsTab` | Alteração de plano testava `plan.slug === 'cortesia'` (não existe). Planos de cortesia (`cobravel = false`) eram cobrados/ativos de forma errada. | Planos comerciais (`cobravel = true`) alteram plano/valor/limites; cortesia usa os RPCs `conceder_cortesia` e `revogar_cortesia` com data final. |
| `OverviewTab` | MRR só somava `subscription_status = 'active'`, ignorando teste, cortesias, bloqueios e VIP; não mostrava faturas vencidas, checkouts nem webhooks. | KPIs e alertas reais (ver abaixo). |
| `AdminMaster` | Título só conhecia as abas antigas; aba desconhecida ficava sem título. | Mapa de títulos com todas as abas e fallback para `overview`. |
| `PlatformSidebar` | `max-h-[400px]` cortava o menu no celular. | Menu usa a altura toda do sheet (`overflow-y-auto`), itens agora têm `tab` explícito. |
| `SupportTab` | Erros ao carregar mensagens eram silenciosos; só existia a ação "Resolver". | Estados de erro/carregamento, filtro por status e ações Assumir / Resolver / Fechar / Reabrir. |
| `SiteTab` | Cartão "Módulo de Upload de Imagens em Desenvolvimento" (placeholder) e imports mortos. | Placeholder removido. |

### Banco (aplicado no projeto conectado)

As tabelas de pagamento não tinham leitura para o painel:

```sql
GRANT SELECT ON TABLE public.checkout_sessions TO authenticated;
GRANT SELECT ON TABLE public.payment_webhook_events TO authenticated;

CREATE POLICY "Platform admins view checkout sessions" ON public.checkout_sessions
  FOR SELECT TO authenticated USING (public.is_platform_admin(auth.uid()));

CREATE POLICY "Platform admins view payment webhook events" ON public.payment_webhook_events
  FOR SELECT TO authenticated USING (public.is_platform_admin(auth.uid()));

CREATE POLICY "Platform admins view all audit log" ON public.admin_audit_log
  FOR SELECT TO authenticated USING (public.is_platform_admin(auth.uid()));
```

`admin_audit_log` não era legível por platform admin (as policies existentes exigiam
`has_role(..., 'admin')` ou organização própria; os platform admins não têm organização).
As políticas são somente de leitura; toda escrita continua por RPC/Edge Function ou pelas
ações já existentes no painel.

## O que o painel passou a gerenciar

- **Visão geral**: MRR de contratos ativos, recebido no mês, a receber/em atraso, clientes
  (ativos/teste/bloqueados), checkouts aguardando, tickets; gráficos de receita recebida e
  novos clientes (6 meses); lista **Precisa de atenção** (faturas vencidas, empresas
  bloqueadas, checkouts com falha, webhooks com falha, tickets) com link para a aba; carteira
  por plano.
- **Clientes (Tenants)**: busca por nome/slug/plano, filtros (ativos, em teste,
  inadimplentes, bloqueados, cortesia ativa, VIP), contagem de equipe por empresa, badges
  (VIP, bloqueado, cortesia, teste expirado, em teste, inadimplente, cancelado, ativo),
  paginação. Diálogo de detalhes com dados da empresa, ações rápidas, usuários + papéis
  (com reset de senha), faturas do tenant e sessões de checkout. Ações: alterar plano
  comercial, conceder/revogar cortesia, bloquear/desbloquear com motivo, VIP — com registro
  em `admin_audit_log`.
- **Planos e preços**: cards com preço mensal, simulação semestral/anual (`computePlanPrice`),
  limites, visibilidade (público/oculto), cobrável/cortesia, uso atual (empresas e receita do
  plano). Edição de nome, preço mensal, anual de referência, limites (`-1` ilimitado), ativo,
  exibição pública e cobrável. Slug travado na edição (é contrato do checkout). Recursos
  aparecem somente leitura — `features` continua sendo permissão, não vitrine.
- **Faturas / Checkout / Webhooks** (`RecebimentosTab`, abas `recebimentos` e `checkout`):
  - Faturas: KPIs, filtro por status e busca, detalhe completo (ciclo, ambiente, forma,
    cobrança Asaas, código de barras com copiar, falha, último evento, sessão de checkout),
    link de cobrança/boleto.
  - Checkout: KPIs (aguardando, pagas, expiradas, com erro), filtro/busca, detalhe da sessão
    com fatura vinculada.
  - Webhooks: KPIs (recebidos, processados, falhas, em processamento), filtro/busca e
    detalhe do evento.
  - Botão **Gerar faturas do mês** chama a Edge Function `generate-monthly-invoices` (rotina
    mensal; contratos semestral/anual entram pelo checkout da assinatura).
- **Configurações e auditoria**: status do webhook Asaas e URL para copiar, orientação para
  trocar credenciais nos segredos das Edge Functions, última cobrança recebida, ambientes
  registrados nas faturas, lista de administradores da plataforma e registro de auditoria
  com busca/filtro por ação.
- **Suporte global**: filtro por status com contadores e ciclo de vida completo do ticket.

## Decisões

- O token Asaas **não** volta para o banco nem para o navegador; a tela orienta e aponta
  para os segredos das Edge Functions.
- Cortesia só é concedida/revogada pelos RPCs existentes (que validam platform admin,
  plano não cobrável e data futura, e registram auditoria).
- `features` não é editável pelo painel.
- `src/integrations/supabase/types.ts` está defasado em relação ao banco (não tem
  `checkout_sessions`, `payment_webhook_events`, `visivel_publicamente`, `cobravel`,
  `cortesia_*` etc.). Seguindo o padrão das telas antigas, as consultas novas usam cast
  `as any` nesses pontos em vez de editar o arquivo gerado.

## Verificação

- Colunas conferidas contra o banco real por SQL (organizations, checkout_sessions,
  payment_webhook_events, tenant_invoices, admin_audit_log).
- Colunas aplicadas/verificadas: grants de `SELECT` a `authenticated` e policies de leitura
  para platform admin.
- **Não executado**: `npm run lint`, `npx tsc --noEmit`, `npm run build`, `npm test` e e2e —
  sem runner de comandos nesta sessão.

## Pendências / próximo

1. Conferir visualmente o painel autenticado como platform admin (desktop e celular).
2. Rodar lint, `tsc`, build e testes no ambiente com runner.
3. Regenerar `src/integrations/supabase/types.ts` em etapa própria e remover os casts
   `as any` das telas administrativas.
4. Testar com dados reais: conceder cortesia, alterar plano, bloquear/desbloquear, gerar
   faturas do mês e conferir o log de auditoria.
