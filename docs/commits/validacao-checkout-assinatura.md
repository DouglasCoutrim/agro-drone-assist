# Validação do checkout de assinatura (teste grátis → assinar)

## Contexto

Revisão do fluxo de ponta a ponta de quem termina o teste grátis e decide assinar, pelos dois
caminhos existentes:

- **Checkout do painel:** `/assinatura` → `create-subscription-checkout` (cria cliente/cobrança
  no Asaas da plataforma, `externalReference = invoice.id`, PIX/boleto/link).
- **Link público:** `/cadastro-empresa` → `/onboarding` → `/checkout-publico/:token`
  (`public-checkout`), também usado pelo botão "Gerar link de pagamento" da tela Assinatura.
- **Retorno:** webhook `asaas-platform-webhook` (autenticado pelo token do painel) e polling
  nas telas; **bloqueio/reativação:** `check-overdue-tenants`; **renovação:**
  `generate-monthly-invoices`.

## Falhas encontradas

1. **Webhook não ativava o plano comprado pelo painel.** Em `PAYMENT_CONFIRMED`/`PAYMENT_RECEIVED`,
   o bloco que grava `plan`, `plan_id`, `monthly_fee`, `max_users`, `max_os_per_month`,
   `billing_cycle`, `cycle_discount` e `subscription_status = 'active'` só rodava quando existia
   `checkout_sessions` ligada à fatura — e, mesmo nesse caso, nunca rodava porque a sessão era
   marcada como `paid` antes da checagem (`sessao.status !== 'paid'`). Resultado: pagamento
   confirmado deixava a empresa com `subscription_status = 'trial'` (e, pagando pelo painel,
   sem trocar de plano/limites).
2. **`create-subscription-checkout` não registrava o plano comprado.** `tenant_invoices` não
   tinha plano; o webhook não tinha como saber qual plano ativar.
3. **Ciclo do vencimento errado em alguns casos.** O webhook usava o `billing_cycle` da empresa
   (que `create-subscription-checkout` gravava **antes** do pagamento) em vez do ciclo da fatura.
4. **Duas faturas em aberto na mesma competência.** Trocar de plano, gerar link e depois escolher
   plano no painel (ou a rotina mensal e o link) criavam cobranças paralelas; a que ficava
   pendente levava ao bloqueio indevido do cliente que pagou (`check-overdue-tenants`).
5. **Faturas pendentes sem cobrança bloqueavam o cliente.** Quando o Asaas falhava (ex.: chave
   ainda não configurada), `create-subscription-checkout` e `generate-monthly-invoices` gravavam
   fatura `pendente` sem `asaas_charge_id` e sem `payment_url` — impossível de pagar e contada
   pelo bloqueio. Havia uma assim na base (tenant de teste `9750d826…`, competência 2026-12).
6. **`public-checkout` estourava o índice único de `checkout_session_id`** ao gerar uma nova
   cobrança para uma sessão que já tinha fatura (tentativa anterior com cobrança removida):
   inseria em vez de reaproveitar a linha.
7. **Cliente Asaas duplicado/incompleto.** `create-subscription-checkout` e
   `generate-monthly-invoices` criavam cliente só com nome/e-mail (sem CPF/CNPJ, celular,
   endereço) e ignoravam `organizations.asaas_customer_id`; o link público também ignorava o
   vínculo quando quem pagava era a própria empresa.
8. **Rotina mensal cobrava quem estava em teste ou já tinha pago o ciclo.** `generate-monthly-invoices`
   não checava `status = 'trial'` com teste vigente nem `next_due_date` futuro (cobraria mensal
   de um cliente anual), e gerava sempre valor mensal ignorando `billing_cycle`.
9. **Retentativa de webhook presa.** Um evento que falhasse ficava `processing` em
   `payment_webhook_events`; a retentativa do Asaas caía no `23505` e era respondida como
   "idempotent", sem processar de novo.
10. **Sem caminho de assinatura para quem está bloqueado.** A tela `/mensalidade-em-atraso` só
    listava faturas (com "Nenhuma fatura encontrada. Entre em contato com o suporte." quando o
    teste expirava) e não levava para `/assinatura` nem atualizava após o pagamento.
11. **Botão do plano ficava desabilitado no teste grátis.** O cadastro já grava o plano escolhido
    em `organizations.plan`, e a tela Assinatura desabilitava o botão do plano atual — o cliente
    em teste (ex.: `ouro`) não conseguia assinar o próprio plano pelo botão principal.

## O que mudou

- **Banco (aplicado via SQL):** `tenant_invoices.plan_slug` (plano comprado na fatura),
  com backfill a partir de `organizations.plan`. Fatura `a958960d…` (competência 2026-12, sem
  cobrança) foi marcada `cancelado` com o motivo, para liberar nova cobrança.
- **Novos helpers em `supabase/functions/_shared/`:**
  - `subscription-cycle.ts`: `normalizeCycle`, `cycleMonths`, `cycleDiscount`,
    `amountForCycle`, `ymd`, `competenciaOf`, `addCycleMonths` (não estoura o dia do mês).
  - `asaas-customer.ts`: `loadOrgContact`, `customerPayloadFromContact` e
    `ensurePlatformCustomer` (reaproveita `organizations.asaas_customer_id` → procura por
    CPF/CNPJ → e-mail → cria com cadastro completo e `externalReference: org:<id>`).
  - `platform-invoices.ts`: `cancelarFaturasEmAberto` (remove a cobrança no Asaas, quando
    existe, e marca `cancelado` localmente; mantém a fatura se o Asaas não confirmar a remoção).
- **`asaas-platform-webhook`:**
  - Localiza a fatura por `asaas_charge_id`, por `externalReference` igual ao **id** da fatura
    (formato do `create-subscription-checkout`) e por `tenant:<org>:<competencia>` (última
    criada, sem `maybeSingle` em múltiplas linhas).
  - A fatura manda o plano/ciclo (`invoice.plan_slug` → sessão → empresa); grava a sessão como
    `paid`; ativa a empresa (`status = active`, `subscription_status = active`, desbloqueia,
    `billing_cycle`, `cycle_discount`, `next_due_date` pelo ciclo) e, quando o plano é público
    (`bronze`/`prata`/`ouro`), reaplica `plan`, `plan_id`, `monthly_fee` e limites a partir de
    `subscription_plans`.
  - Cancela outras faturas em aberto da mesma competência (evita bloqueio de cliente adimplente).
  - Retentativa de evento que falhou/ficou em `processing` é reprocessada; só evento já
    `processed` responde `idempotent`.
- **`create-subscription-checkout`:** resolve o cliente por `ensurePlatformCustomer`, cancela
  cobranças em aberto da competência, grava `plan_slug` na fatura, cria a cobrança com
  `externalReference = invoice.id` e não altera mais `billing_cycle`/`cycle_discount` da empresa
  antes do pagamento. Se a cobrança falhar, a fatura nasce `cancelado` (não bloqueia).
- **`public-checkout`:** `info` traz `celular`/`documento`/`email_contato` na sugestão;
  `charge` reaproveita o cliente da empresa quando quem paga é a própria empresa, cancela
  cobranças em aberto da competência, grava `plan_slug`, reaproveita a fatura da sessão (índice
  único) em vez de inserir outra.
- **`generate-monthly-invoices`:** pula teste grátis vigente e empresa com `next_due_date`
  posterior ao vencimento da fatura; usa o ciclo da empresa (`amountForCycle` + `billing_cycle`
  + `plan_slug`); usa `ensurePlatformCustomer`; fatura sem cobrança nasce `cancelado` e não
  conta como "já existe" na competência (permite nova tentativa).
- **`check-overdue-tenants`:** só considera faturas com `asaas_charge_id` ou `payment_url`
  (pagáveis), não bloqueia quem tem fatura paga da mesma competência e mantém a rotina de
  bloqueio do teste expirado.
- **`asaas-admin`:** passou a usar `loadOrgContact`/`customerPayloadFromContact` do helper
  compartilhado (mesmo payload de cliente do checkout).
- **Frontend:**
  - `Assinatura.tsx`: faixa de situação (teste grátis até…, assinatura ativa com próxima
    renovação, cancelada, bloqueada), recarga da página ao confirmar o pagamento (para refletir
    status/plano/limites e liberar o acesso) e botão **Assinar este plano** habilitado para
    empresa em teste/bloqueada mesmo quando o plano escolhido é o mesmo do cadastro ("Plano
    atual" e "Cancelar assinatura" só valem para assinatura paga e ativa).
  - `MensalidadeAtraso.tsx`: botão **Escolher um plano e assinar** (→ `/assinatura`, rota que já
    permite empresa bloqueada) e **Já paguei — atualizar acesso**.
  - `CheckoutPublico.tsx`: `valor`/`vencimento` calculados antes do polling (dependências do
    efeito corretas).
  - `TenantsTab.tsx`: mensagem própria quando a cobrança não é gerada no Asaas.
  - `useOrganization.tsx`: expõe `subscription_status`.
- **Testes:** `src/lib/subscription-cycle.test.ts` (valores do ciclo iguais ao catálogo público e
  avanço de vencimento no fim do mês); mock de `check-overdue-tenants` atualizado (`or`, `neq`).

## Regras atuais (fonte de verdade)

- A **fatura** (`tenant_invoices`) é o registro do que foi comprado: `plan_slug`, `billing_cycle`,
  `valor` e `competencia`. O webhook ativa exatamente isso.
- `organizations.plan/monthly_fee/limites` só mudam ao confirmar pagamento (ou por ação do
  platform admin).
- **Uma cobrança em aberto por empresa/competência**: ao emitir nova cobrança ou confirmar
  pagamento, as demais da mesma competência são canceladas no Asaas e localmente.
- Fatura sem cobrança/link no Asaas não bloqueia (`check-overdue-tenants`).
- `next_due_date` = data do pagamento + meses do ciclo; `cycle_discount` = desconto do ciclo.

## Roteiro de validação manual

1. `POST /functions/v1/asaas-admin` `{ "action": "status" }` (platform admin): chave e token do
   webhook configurados, ambiente coerente (sandbox/produção).
2. Tenant com teste expirado (ex.: `9750d826…`): entrar → deve cair em `/mensalidade-em-atraso`
   → **Escolher um plano e assinar** → `/assinatura` mostra a faixa "Teste grátis…/Acesso
   suspenso" → escolher plano/ciclo → deve aparecer PIX/boleto/link.
3. Conferir no banco: uma única fatura `pendente` na competência, com `plan_slug`, `billing_cycle`,
   `valor` do ciclo e `asaas_charge_id` preenchido; `checkout_sessions` sem órfãos.
4. Pagar no sandbox (PIX/boleto) e confirmar: `tenant_invoices.status = 'pago'`,
   `payment_webhook_events.status = 'processed'`, `organizations` com `status = active`,
   `subscription_status = active`, `plan = <escolhido>`, `monthly_fee` do plano, limites do plano,
   `next_due_date` = hoje + meses do ciclo, `blocked_at`/`blocked_reason` nulos.
5. Reenviar o mesmo evento do webhook (Asaas "reprocessar"): deve responder `idempotent` sem
   alterar nada.
6. Rodar `generate-monthly-invoices` no mesmo mês: a empresa deve ser pulada (`skipped`); em
   teste vigente também; empresa anual paga não deve gerar fatura antes de `next_due_date`.
7. Rodar `check-overdue-tenants`: a empresa recém-paga não pode ser bloqueada; uma empresa com
   fatura vencida com cobrança há mais de 5 dias deve ser bloqueada.
8. Link público: `/checkout-publico/:token` → gerar cobrança → conferir que a fatura da sessão
   foi reaproveitada/criada com `plan_slug`, que o pagamento ativa plano/ciclo e que a tela de
   sucesso aparece no polling.

## Pendente

- Sem runner neste ambiente: `npm run lint`, `npx tsc --noEmit`, `npm run build`, `npm test`,
  e2e e `bun test` (testes de `supabase/functions`).
- Não foi possível disparar pagamentos reais no Asaas aqui; o roteiro acima precisa ser
  executado no sandbox com a chave configurada.
- `cancel-subscription` continua marcando `status = 'canceled'` na hora (o texto da tela diz que
  o acesso vai até o fim do período pago) — comportamento anterior, fora do escopo desta rodada.
