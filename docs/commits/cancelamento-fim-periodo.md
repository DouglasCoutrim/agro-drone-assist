# Cancelamento da assinatura ao fim do período pago

## Problema

`cancel-subscription` marcava a empresa como `canceled` na hora, embora a tela avisasse que o
acesso continuaria até o fim do período pago. Além de contrariar a mensagem, `canceled` não era
bloqueado em nenhum lugar: o `ProtectedRoute` só barrava `blocked`, e as rotinas de cobrança
(`generate-monthly-invoices`) e de bloqueio (`check-overdue-tenants`) ignoravam `canceled`.
Resultado: **cancelar a assinatura dava acesso grátis para sempre**.

## O que mudou

### Banco (`supabase/migrations/20261227190000_cancelamento_fim_periodo.sql`, aplicado)

- `organizations.cancel_at_period_end boolean not null default false` — empresa pediu
  cancelamento; mantém acesso até `next_due_date` e não é mais cobrada.
- `organizations.canceled_at timestamptz` — quando o cancelamento foi solicitado.
- `protect_org_billing_fields()` recriada incluindo os dois campos (somente platform admin e
  service role alteram; o tenant não consegue limpar o agendamento pela Data API).
- `conceder_cortesia()` passa a limpar `cancel_at_period_end`/`canceled_at`.

### Edge Functions

- **`cancel-subscription`** aceita `{ action?: 'cancel' | 'reactivate' }` (padrão `cancel`):
  - **Cancelar (empresa paga):** agenda `cancel_at_period_end = true` e `canceled_at = now()`,
    mantendo `status`/`subscription_status`. Se `next_due_date` estiver vazio, grava
    `addCycleMonths(hoje, billing_cycle)`. Se o período já venceu, cancela na hora. Cancelar duas
    vezes devolve `ok` com `alreadyScheduled: true`. Auditoria `subscription_canceled`
    (`mode: 'end_of_period'`).
  - **Cancelar (teste grátis):** sem período pago → `status = 'canceled'`,
    `subscription_status = 'canceled'`, `blocked_at`, `blocked_reason = 'Assinatura cancelada
    durante o teste grátis.'`. Auditoria `subscription_canceled` (`mode: 'immediate'`).
  - **Reativar:** só com `status = 'active'` e `cancel_at_period_end = true`; limpa a marcação
    (sem cobrança). Auditoria `subscription_reactivated`.
- **`check-overdue-tenants`:** nova etapa — empresas com `cancel_at_period_end = true` e
  `next_due_date` anterior a hoje são suspensas definitivamente (`status = 'canceled'`,
  `subscription_status = 'canceled'`, `cancel_at_period_end = false`, `blocked_at`,
  `blocked_reason = 'Assinatura cancelada ao fim do período pago. Escolha um plano para reativar o
  acesso.'`) e ficam registradas em `admin_audit_log` (`subscription_canceled_effective`).
- **`generate-monthly-invoices`:** ignora empresas com `cancel_at_period_end = true` (não gera
  renovação para quem pediu cancelamento).
- **`asaas-platform-webhook`:** ao confirmar pagamento, limpa `cancel_at_period_end` e
  `canceled_at` (contratar de novo reativa a assinatura).

### Frontend

- **`ProtectedRoute`:** `status === 'canceled'` passa a ser tratado como sem acesso (redireciona
  para `/mensalidade-em-atraso`, como `blocked`; `allowBlocked` continua valendo para
  `/mensalidade-em-atraso` e `/assinatura`).
- **`Assinatura.tsx`:**
  - Faixa de situação: nova mensagem âmbar "Assinatura cancelada. Você mantém o acesso até
    dd/mm/aaaa; não haverá nova cobrança."; `blocked`/`canceled` usam a mensagem de bloqueio.
  - No cartão do plano atual, com cancelamento agendado, o botão principal vira **Reativar
    assinatura** (`action: 'reactivate'`) com reload após sucesso.
  - Diálogo de cancelar explica que o acesso vai até `next_due_date` e depois a conta é suspensa.
  - Cancelar também recarrega a página após sucesso; `assinaturaAtiva` ignora quem está com
    cancelamento agendado (permite escolher outro plano).
- **`MensalidadeAtraso.tsx`:** reconhece o motivo de cancelamento (título "Assinatura cancelada",
  texto próprio para fim do período / teste grátis e botão "Escolher um plano e assinar").
- **`useOrganization` / `types.ts`:** novos campos `cancel_at_period_end` e `canceled_at`.

### Painel administrativo

- **`TenantsTab`:** badge "Cancelada (acesso até dd/mm/aaaa)", filtro "Cancelando", bloco
  "Cancelamento agendado" no detalhe (acesso até + data da solicitação), bloco de bloqueio
  também para `canceled`, ação "Reativar acesso" para empresa cancelada. Desbloquear/reativar,
  alterar plano e conceder cortesia limpam `cancel_at_period_end`/`canceled_at`.
- **`OverviewTab`:** MRR exclui empresas com `cancel_at_period_end = true`.

## Comportamento por estado

| Estado | Acesso | Cobrança nova | Como sai do estado |
|---|---|---|---|
| Ativa | sim | sim (rotina mensal) | cancelar → "cancelada (acesso até)" |
| Cancelada (acesso até `next_due_date`) | sim até a data | não | reativar (grátis) / pagar novo plano / rotina ao vencer |
| Cancelada vencida | não (redireciona) | não | escolher plano + pagar |
| Teste grátis cancelado | não | não | escolher plano + pagar |

## Validação

- `run_type_checks` nos arquivos alterados: sem erros (o projeto tem 42 erros pré-existentes fora
  do escopo).
- `supabase/functions/check-overdue-tenants/index.test.ts` atualizado (nova consulta a
  `organizations` na sequência esperada).
- **Não executado:** `npm run lint`, `npm run build`, `npm test`, `bun test` e e2e.

### Roteiro manual

1. Empresa ativa com `next_due_date` futura → `/assinatura` → Cancelar assinatura → conferir
   `organizations` (`cancel_at_period_end = true`, `canceled_at`, `status` continua `active`),
   `admin_audit_log` (`subscription_canceled`), faixa âmbar e botão **Reativar assinatura**.
2. Clicar **Reativar assinatura** → `cancel_at_period_end = false`, `canceled_at` nulo, auditoria
   `subscription_reactivated`, faixa volta para "Assinatura ativa".
3. Cancelar de novo e rodar `generate-monthly-invoices` → a empresa não aparece em `results`.
4. Ajustar `next_due_date` para ontem → rodar `check-overdue-tenants` → `status = 'canceled'`,
   `subscription_status = 'canceled'`, `cancel_at_period_end = false`, `blocked_reason`,
   `blocked_at`, auditoria `subscription_canceled_effective`. Abrir o app → redireciona para
   `/mensalidade-em-atraso` com título "Assinatura cancelada" e "Escolher um plano e assinar".
5. De `/mensalidade-em-atraso` → `/assinatura` → gerar cobrança → (sandbox) pagar → webhook ativa:
   `status = 'active'`, `subscription_status = 'active'`, `blocked_*` nulos,
   `cancel_at_period_end = false`, `canceled_at` nulo, `next_due_date` novo.
6. Empresa em teste grátis cancelar → cancelamento imediato (`status = 'canceled'`) e
   redirecionamento para `/mensalidade-em-atraso` com texto de teste grátis.
7. Tenant tentando `PATCH organizations` com `cancel_at_period_end = false` pela Data API →
   recusado pelo gatilho (`42501`).
8. Painel admin: badge "Cancelada (acesso até …)", filtro "Cancelando", detalhe com "Cancelamento
   agendado", desbloquear/reativar limpa o agendamento, MRR não inclui a empresa.

## Fora de escopo

- Estorno/refund de pagamento no cancelamento.
- Cancelamento feito pelo platform admin: continua sendo bloqueio direto (agora também limpa o
  agendamento).
