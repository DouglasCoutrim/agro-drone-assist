# Relatório — Assinatura recorrente no Asaas + Financeiro da plataforma (custo Focus)

## Pedido
1. No checkout (`/assinatura`), o cliente escolhe **cartão de crédito** ou **PIX/boleto** para a
   **recorrência** — ou seja, a mensalidade passa a ser uma **assinatura recorrente** no Asaas
   (cobrada automaticamente a cada ciclo), e não mais uma cobrança avulsa.
2. Visibilidade do **custo da Focus NFe** no painel da plataforma, com o plano atual contratado:
   **Start — R$119,90/mês**, 3 CNPJs/CPFs inclusos, **R$39,90** por CNPJ/CPF adicional,
   **100 documentos por CNPJ** inclusos e **R$0,11** por documento adicional (cada documento
   emitido **ou** recebido conta como uma unidade). Há uma empresa cliente que **não paga
   mensalidade** mas **paga a fatura da Focus** pela plataforma — o custo dela deve aparecer
   como coberto por essa empresa parceira.

## Fase 1 — Assinatura recorrente no Asaas

### Banco (aplicado)
Migration `supabase/migrations/20261227200000_assinatura_recorrente_asaas.sql`:
- `organizations`: `asaas_subscription_id`, `asaas_subscription_status`,
  `asaas_subscription_billing_type` (+ índice em `asaas_subscription_id`).
- `tenant_invoices`: `asaas_subscription_id` (+ índice) — vincula a fatura local à assinatura
  que a originou (primeira cobrança e renovações).
- `protect_org_billing_fields()` recriada incluindo os três campos novos (o tenant não consegue
  alterá-los pela Data API; só platform admin ou service role).

### Edge Functions
- **`_shared/asaas-subscription.ts` (novo)** — `normalizeBillingType` (`credit_card` →
  `CREDIT_CARD`; `pix_boleto`/vazio → `UNDEFINED`), `asaasCycle` (mensal → `MONTHLY`,
  semestral → `SEMIANNUAL`, anual → `YEARLY`), `createPlatformSubscription` (`POST
  /subscriptions`), `findSubscriptionPayment` (busca a 1ª cobrança em
  `GET /payments?subscription=<id>`, com até 5 tentativas de 700 ms) e
  `cancelPlatformSubscription` (`DELETE /subscriptions/{id}`, 404 conta como removida).
- **`create-subscription-checkout`** — aceita `billing_type` (`'cartao'`/`'credit_card'` ou
  `'pix_boleto'`). Cria a assinatura recorrente no Asaas com `nextDueDate = hoje + 3 dias` e
  ciclo do checkout; busca a 1ª cobrança e grava `asaas_charge_id` + `asaas_subscription_id`
  na fatura da competência. Remove a **assinatura anterior** da empresa (evita cobrança em
  dobro) e limpa os campos da org. Guarda a forma de pagamento em
  `organizations.asaas_subscription_billing_type`. PIX QR só é buscado quando não é cartão
  (no cartão devolve `invoice_url` da página do Asaas, onde o cliente informa o cartão; o
  Asaas guarda o cartão e cobra os próximos ciclos automaticamente). Falha na assinatura ou
  na 1ª cobrança cancela a fatura (e a assinatura, para não deixar cobrança órfã).
- **`public-checkout`** (`charge`) — passou a criar **assinatura recorrente** (`billingType:
  UNDEFINED`, para quem paga escolher cartão, PIX ou boleto na página do Asaas) em vez de
  `/payments` avulso; grava `asaas_subscription_id` na fatura da sessão, remove assinatura
  anterior e registra a forma de pagamento na org.
- **`asaas-platform-webhook`**:
  - Resolve faturas de cobranças com `payment.subscription`: procura a empresa por
    `organizations.asaas_subscription_id`, depois fatura da org na competência do `dueDate`,
    depois fatura com `asaas_subscription_id` + competência. Se ainda não existir (renovação
    gerada pelo Asaas), **cria a fatura local** da competência em `pendente` com os links.
  - `PAYMENT_CREATED` / `PAYMENT_UPDATED`: atualiza links e vínculo da fatura (sem ativar
    plano). `PAYMENT_OVERDUE`: marca `vencido` (fluxo de bloqueio continua no
    `check-overdue-tenants`). Eventos de cobrança sem fatura resolvida são marcados
    `processed` (ignorados) em vez de falhar.
  - `PAYMENT_CONFIRMED` / `PAYMENT_RECEIVED`: grava `asaas_subscription_id` na fatura e
    `asaas_subscription_id`/`asaas_subscription_status = ACTIVE` na org; `next_due_date` passa
    a partir do período ainda vigente quando a renovação é antecipada (`max(hoje,
    next_due_date) + ciclo`) e de hoje quando vencido/no vencimento.
- **`cancel-subscription`** — ao cancelar (empresa paga) **remove a assinatura no Asaas**
  (`DELETE /subscriptions/{id}`, erro 502 se falhar) e limpa `asaas_subscription_id`/`status`
  mantendo `cancel_at_period_end` e acesso até `next_due_date`. Cancelamento imediato (teste
  grátis/período vencido) também remove a assinatura. **Reativar** recria a assinatura no
  Asaas com o plano, ciclo e forma de pagamento salvos, `nextDueDate` no vencimento já pago e
  uma cobrança para a competência seguinte.
- **`generate-monthly-invoices`** — ignora empresas com `asaas_subscription_id` preenchido
  (são cobradas pela assinatura no Asaas); a rotina mensal vira fallback para quem está sem
  assinatura recorrente (ex.: checkout abandonado).

### Frontend
- **`src/pages/Assinatura.tsx`** — bloco **"Forma de pagamento da assinatura recorrente"**
  com duas opções em card (cartão de crédito = cobrança automática; PIX ou boleto = cobrança
  gerada a cada ciclo). Envia `billing_type` ao `create-subscription-checkout`. No card
  "Aguardando pagamento": com cartão, mostra texto + botão **"Informar cartão e pagar no
  Asaas →"** (sem QR/boleto); com PIX/boleto, mantém QR, copia e cola, boleto e link.
  Texto do link de pagamento atualizado (renovação fica como assinatura recorrente no Asaas).
- **`src/components/admin/TenantsTab.tsx`** — card "Assinatura recorrente (Asaas)" no
  detalhe da empresa (id + forma de pagamento, ou "Sem assinatura ativa · …"); aviso de
  "gerar fatura do mês" agora cita assinatura recorrente.
- **`src/hooks/useOrganization.tsx`** e **`src/integrations/supabase/types.ts`** — campos
  novos (`organizations.asaas_subscription_*`, `tenant_invoices.asaas_subscription_id`).

## Fase 2 — Financeiro da plataforma (custo Focus)

### Banco (aplicado)
Migration `supabase/migrations/20261227210000_financeiro_plataforma.sql`:
- `platform_cost_settings` (linha única `id = true`): `focus_base_fee` (119.90),
  `focus_included_cnpjs` (3), `focus_included_docs_per_cnpj` (100), `focus_extra_cnpj_fee`
  (39.90), `focus_extra_doc_fee` (0.11), `focus_payer_organization_id` (empresa parceira que
  paga a fatura Focus), `updated_at`.
- `platform_focus_bills`: fatura real da Focus lançada por competência (`competencia` única,
  `valor`, `observacao`).
- Grants para `authenticated` (RLS restrita) e `service_role`; RLS ligada com policy única
  `is_platform_admin(auth.uid())` em ambas.
- RPC `platform_finance_overview(p_competencia)` (SECURITY DEFINER, valida
  `is_platform_admin`): por empresa devolve plano, status, `monthly_fee`, ciclo,
  `fiscal_habilitado` (`nfe_config.habilitado`), `docs_emitidos` (status
  `autorizado`/`cancelado` em `nota_fiscal_emitida` pelo mês de `emitida_em` em
  America/Sao_Paulo) e `docs_recebidos` (`notas_recebidas` pelo mês de
  `coalesce(recebido_em, data_emissao)`).

### Frontend
- **`src/components/admin/FinanceiroTab.tsx` (novo)** — aba **Financeiro da Plataforma**:
  - Seletor de competência (mês) e KPIs: receita prevista (MRR das empresas ativas faturáveis,
    excluindo VIP e cancelando), recebido no mês (soma de `tenant_invoices` pagas no mês),
    custo Focus estimado, custo líquido da plataforma e resultado fixo estimado.
  - **Fatura Focus do mês**: lança/remove o valor real por competência (sobrepõe a estimativa).
  - **Parâmetros do plano Focus**: edita base, CNPJs inclusos, docs por CNPJ, CNPJ adicional,
    documento adicional e a empresa parceira que paga a fatura.
  - **Margem por empresa**: tabela com plano, mensalidade, fiscal, emitidos, recebidos,
    excedente (além dos 100 por CNPJ), custo Focus dos excedentes e margem (mensalidade −
    custo).
  - Cálculo da estimativa: `base + max(0, CNPJs fiscais − inclusos) × CNPJ adicional + Σ
    max(0, docs da empresa − 100) × 0,11`. Com empresa parceira definida, o valor da fatura
    (real ou estimada) é tratado como **coberto por ela** e o custo líquido da plataforma
    fica zero.
- **`src/pages/AdminMaster.tsx`** — nova aba `tab=finance` ("Financeiro da Plataforma").
- **`src/components/layout/PlatformSidebar.tsx`** — item "Financeiro da Plataforma" (ícone
  `Wallet`) na seção FINANCEIRO.

## Follow-up — consistência da assinatura com ações do painel
- **`_shared/asaas-subscription.ts`**: novo `updatePlatformSubscription` (`POST /subscriptions/{id}`
  com valor/ciclo/descrição e `updatePendingPayments: false` para preservar a cobrança do ciclo
  já gerada).
- **`asaas-admin`**: nova ação `sync-subscription` (platform admin). Lê a empresa e decide:
  - VIP, cortesia ativa, plano não cobrável, `monthly_fee` zero ou empresa `canceled` → remove a
    assinatura no Asaas e limpa `asaas_subscription_id`/`_status` (deixa de cobrar);
  - caso contrário → atualiza valor (`amountForCycle(monthly_fee, billing_cycle)`), ciclo e
    descrição da assinatura existente (404 limpa o vínculo local).
  - Auditoria `asaas_subscription_synced` / `asaas_subscription_sync_failed`.
- **`TenantsTab`**: chama `sync-subscription` depois de **Alterar plano**, **Conceder cortesia**
  e **Liberação VIP** (quando a empresa tem assinatura), com aviso `toast.warning` se o Asaas
  falhar; textos dos diálogos explicam a sincronização.
- **`asaas-platform-webhook`**: renovação só cria fatura local se a empresa não estiver
  `canceled` nem com `cancel_at_period_end = true` (evita fatura fantasma após cancelamento).
- **`CheckoutPublico`**: item “Renovação” agora explica que a assinatura é recorrente (PIX,
  boleto ou cartão, à escolha na página de pagamento) e que a próxima cobrança é automática.

## Verificação
- `run_type_checks` sem erros nos arquivos novos/alterados (restam 42 erros pré-existentes
  fora do escopo). SQL aplicado e consulta da RPC validada com dados reais (AGROTECHNICA:
  18 emitidos + 7 recebidos em 2026-12).
- `run_build` (produção, snapshot isolado) passou. Edge Functions publicadas pelo Dyad:
  `_shared/asaas-subscription.ts`, `create-subscription-checkout`, `public-checkout`,
  `asaas-platform-webhook`, `cancel-subscription`, `generate-monthly-invoices`
  (`asaas-admin` republicada com a ação `sync-subscription`).

## Pendências / validação manual recomendada
- Sem runner: `npm run lint`, `npm run build`, testes unitários e e2e não executados.
- As funções alteradas são publicadas pelo deploy automático do Dyad; acompanhar
  `supabase/functions/*` logs após o deploy.
- **Validar no sandbox do Asaas**: `POST /subscriptions` com `billingType: "UNDEFINED"` e com
  `cycle: "SEMIANNUAL"` (risco de a API não aceitar um dos dois; se recusar, retornar erro
  claro ao usuário — o checkout já exibe a mensagem da API).
- No painel, definir a empresa parceira em **Financeiro da Plataforma → Parâmetros do plano
  Focus** (provável AGROTECHNICA, que é VIP/cortesia, sem mensalidade e com fiscal habilitado)
  e lançar a fatura real da Focus no mês.
