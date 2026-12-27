# Asaas como gestão financeira da plataforma: clientes por tenant, faturas e sincronização pelo painel

Pedido: verificar a documentação do Asaas e implementar a integração de forma que **os tenants
virem clientes (customers) na conta Asaas da plataforma** e que **pelo painel administrativo
sejam geradas as faturas**, com o **gerenciamento financeiro feito no Asaas**.

> Observação: esta sessão não tem acesso à internet, então a página
> `https://docs.asaas.com/reference/comece-por-aqui` não pôde ser aberta. A implementação usa os
> endpoints públicos da API v3 do Asaas e a mesma convenção já adotada no repositório
> (`public-checkout`, `generate-monthly-invoices`, `create-subscription-checkout`):
> cabeçalho `access_token`, `api-sandbox.asaas.com/v3` para chave `$aact_hmlg…` e
> `api.asaas.com/v3` para produção, erro no formato `{ errors: [{ code, description }] }`.
> Se algum contrato divergir do sandbox real, o ajuste fica concentrado em
> `supabase/functions/asaas-admin/index.ts`.

## Regra

- **Asaas é a fonte de verdade** das cobranças e do cadastro financeiro do cliente. As tabelas
  locais (`tenant_invoices`, `checkout_sessions`) continuam sendo **espelho** dos dados.
- Cada empresa (tenant) tem **um** cliente na conta Asaas da plataforma, vinculado em
  `organizations.asaas_customer_id`. O vínculo evita clientes duplicados a cada cobrança e
  permite que toda cobrança saia no mesmo cliente.
- **Nenhum valor, ciclo, desconto ou vencimento foi alterado.**

## Banco (aplicado no projeto conectado)

- `organizations`: novas colunas `asaas_customer_id text`, `asaas_customer_synced_at timestamptz`,
  `asaas_customer_error text` + índice parcial `idx_organizations_asaas_customer`.
- Função `public.protect_org_asaas_fields()` + gatilho `protect_org_asaas_fields`
  (`BEFORE UPDATE`): só **platform admin** (JWT) ou **service_role** (Edge Functions) alteram os
  três campos. O dono da empresa continua podendo atualizar a própria organização sem tocar no
  vínculo (valores inalterados não disparam o erro).
- Sem novas tabelas, sem mudança de RLS/policies de dados existentes.

## Edge Function nova: `asaas-admin`

Exige um `platform_admin` autenticado (JWT verificado no servidor; chamadas por `functions.invoke`).
Recebe `{ action }` no corpo e concentra as operações privilegiadas com o Asaas:

| Ação | O que faz |
|---|---|
| `status` | Consulta `GET /myAccount`. Devolve `configured`, `connected`, `ambiente` (`sandbox`/`producao`) e nome/e-mail da conta. |
| `create-customer` | Para uma empresa: se já houver `asaas_customer_id`, confirma o cliente (`GET /customers/{id}`) e **atualiza** o cadastro (`POST /customers/{id}`); se o vínculo não existir mais no Asaas (404), apaga o vínculo antigo; procura cliente existente por **CPF/CNPJ** e depois por **e-mail**; senão cria (`POST /customers`) com nome da empresa, e-mail do responsável, CPF/CNPJ do `empresa_config`, telefone e `externalReference: org:<id>`. Grava o vínculo e o último erro (se houver). |
| `sync-customers` | Executa o mesmo fluxo para até 60 empresas (ordem de criação). Retorna `total`, `created`, `linked`, `updated`, `failed` e `errors[]`. |
| `sync-invoices` | Lê `GET /payments?limit=100&offset=0` e espelha nas faturas locais: status (`PENDING` → pendente, `OVERDUE` → vencido, `RECEIVED`/`CONFIRMED`/`RECEIVED_IN_CASH`/`DUNNING_RECEIVED` → pago, `REFUNDED`/`REFUND_*` → cancelado), `invoiceUrl` → `payment_url`, `bankSlipUrl` → `bank_slip_url`, `identificationField` → `barcode`, `billingType` → `payment_method`, `pago_em` e limpeza de `failure_reason`. Casa por `asaas_charge_id` ou por `externalReference` `tenant:<org>:<competencia>`. **Não cria** cobranças; devolve `checked`, `updated`, `unmatched`. |
| `cancel-invoice` | Para fatura pendente/vencida com `asaas_charge_id`: remove a cobrança no Asaas (`DELETE /payments/{id}`) e marca a fatura local como `cancelado`. Fatura paga é recusada. |

Todas as ações gravam `admin_audit_log`: `asaas_customer_synced`, `asaas_customers_synced`,
`asaas_invoices_synced`, `asaas_invoice_canceled`. Logs do servidor prefixados com `[asaas-admin]`.

## Edge Functions ajustadas

- **`generate-monthly-invoices`**: aceita corpo opcional `{ organization_id }` para gerar só a
  empresa pedida (sem corpo, gera para todas como antes); seleciona `asaas_customer_id` e **reusa
  o cliente já vinculado** (só busca/cria quando não há vínculo); ao encontrar/criar cliente numa
  empresa sem vínculo, grava `asaas_customer_id`/`asaas_customer_synced_at` em `organizations`.
  O restante (competência, vencimento dia 10, valor `monthly_fee`, `externalReference`) não mudou.
- **`public-checkout`** e **`create-subscription-checkout`**: ao resolver o cliente Asaas no
  checkout, vinculam o id em `organizations.asaas_customer_id` (apenas quando ainda está vazio).
- `cancel-subscription`, `check-overdue-tenants`, `asaas-platform-webhook`: sem alteração.

## Painel administrativo

- **`TenantsTab`**
  - Botão **Sincronizar clientes no Asaas** (topo da lista) → `sync-customers`, com toast
    "N empresas verificadas · X criadas · Y vinculadas · Z atualizadas" e aviso quando há erro.
  - Detalhe da empresa: bloco **Cliente no Asaas** (id do cliente, data de sincronização, último
    erro) + botão **Cadastrar no Asaas / Atualizar no Asaas** (`create-customer`).
  - Botão **Gerar fatura do mês** no detalhe da empresa → `generate-monthly-invoices` com
    `{ organization_id }` (fatura e cobrança no Asaas para a competência atual).
- **`RecebimentosTab`**
  - Botão **Sincronizar com o Asaas** (ao lado de "Gerar faturas do mês") → `sync-invoices`, com
    toast de cobranças conferidas/atualizadas e aviso de cobranças sem fatura local.
  - Detalhe da fatura: botão **Cancelar no Asaas** (só para fatura com cobrança vinculada e status
    diferente de pago/cancelado) com confirmação → `cancel-invoice`.
- **`ConfigTab`**
  - Cartão "Integração Asaas" ganha o bloco **Conexão com a conta Asaas** (ação `status`):
    "Conectado · Produção/Sandbox" com nome/e-mail da conta, ou aviso de token ausente/recusado.
    Se a consulta de status falhar, a tela continua abrindo (o bloco só mostra o erro).
  - Rótulos novos de auditoria: "Cliente sincronizado no Asaas", "Clientes sincronizados no
    Asaas (lote)", "Faturas conferidas no Asaas", "Cobrança cancelada no Asaas".

## Decisões

- **Uma Edge Function com ações** em vez de várias funções: menos superfície pública, um só ponto
  de verificação de `platform_admin`, sem expor token no navegador (o token continua só nos
  segredos das Edge Functions).
- O vínculo cliente ↔ tenant é **protegido por gatilho** porque a policy de UPDATE de
  `organizations` permite ao próprio admin do tenant editar a empresa.
- `sync-invoices` só espelha dados de cobrança; a liberação de plano/bloqueio continua com o
  `asaas-platform-webhook` (fonte única de efeito de negócio do pagamento).
- A sincronização de clientes reaproveita cliente por CPF/CNPJ e, na falta deste, por e-mail — o
  mesmo critério que o checkout já usava por e-mail, agora evitando duplicidades antes de criar.
- Nenhum campo sensível (CPF/CNPJ, token) é exibido no painel; o painel mostra apenas o id do
  cliente no Asaas e o status da conexão.

## Pendências / verificação

- Esta sessão não tem runner de comandos: `npm run lint`, `npx tsc --noEmit`, `npm run build`,
  `npm test` e `npm run test:e2e` **não foram executados**.
- Teste manual com a conta Asaas configurada (preferencialmente sandbox):
  1. `Configurações e Auditoria` → conferir "Conectado · Sandbox/Produção" com a conta certa.
  2. `Clientes` → "Sincronizar clientes no Asaas" e conferir os ids em cada empresa.
  3. Detalhe de uma empresa → "Gerar fatura do mês" e abrir o link da cobrança.
  4. `Checkout e pagamentos` → "Sincronizar com o Asaas" (status atualizado) e
     "Cancelar no Asaas" numa fatura pendente.
- Se o Asaas recusar algum campo de cadastro (ex.: telefone fora do padrão), a mensagem aparece
  no bloco "Cliente no Asaas" (coluna `asaas_customer_error`) e na auditoria.
