# Cobrança da plataforma — ambiente Asaas correto e retorno real da rotina de faturas

## Contexto

Continuação da revisão do painel administrativo: conferir os contratos das Edge Functions
usadas pelo painel/fluxo de pagamento. A auditoria encontrou duas funções com problema de
ambiente e uma resposta que o painel não aproveitava.

## Problemas encontrados

1. **`create-subscription-checkout` lia `platform_config`** (tabela que não existe no banco).
   O erro era ignorado e `asaasBase` caía sempre em produção. Com chave sandbox
   (`$aact_hmlg…`), a cobrança batia na API de produção e falhava. Também criava a fatura
   pendente antes de checar se havia chave Asaas (sobrava fatura órfã quando faltava segredo).
2. **`generate-monthly-invoices` (botão "Gerar faturas do mês" do painel)** usava
   `https://api.asaas.com/v3` fixo — mesmo problema em sandbox — e engolia o erro do Asaas:
   a fatura era criada sem cobrança e o painel dizia apenas "Rotina de faturas executada".
3. **`public-checkout` não checava `subscription_plans.active`** — um plano desativado no
   painel ("não pode ser escolhido") continuava vendável por links já emitidos.
4. **`create-subscription-checkout` também não checava `active`**.

## O que mudou

- **`create-subscription-checkout/index.ts`**: removida a leitura de `platform_config`; chave
  de `PLATFORM_ASAAS_API_KEY`/`ASAAS_API_KEY` e ambiente pelo prefixo (`$aact_hmlg` = sandbox),
  mesma convenção de `public-checkout`. A checagem de chave passou para antes de criar a
  fatura. Plano `active = false` → 409 "Este plano está temporariamente indisponível.".
  A fatura agora grava `billing_cycle`, `asaas_environment`, `bank_slip_url`, `barcode` e
  `failure_reason` (quando o Asaas recusa). Logs com prefixo `[create-subscription-checkout]`.
- **`generate-monthly-invoices/index.ts`**: mesma detecção de ambiente/chave; grava
  `asaas_environment`, `billing_cycle: 'mensal'`, `bank_slip_url`, `barcode` e
  `failure_reason`; erro de cliente/cobrança no Asaas agora é capturado por empresa. Resposta
  continua com `ok`, `created`, `skipped`, `results` e ganha `failed` e `errors[]` (aditivo).
  Logs com prefixo `[generate-monthly-invoices]`.
- **`public-checkout/index.ts`**: `buscarPlano` filtra `active = true`; plano desativado
  retorna 404/409 como "Plano não encontrado / indisponível".
- **`src/components/admin/RecebimentosTab.tsx`**: o toast de "Gerar faturas do mês" usa o
  retorno real — `N fatura(s) gerada(s) · M já existente(s)`; quando há `failed > 0`, avisa
  com `toast.warning` e mostra o primeiro motivo (`errors[0]`).

## Comportamento preservado

- Valores, ciclos, descontos, vencimentos, `externalReference`, formato do payload Asaas e
  campos de resposta usados pelo checkout permanecem iguais. Faturas mensais continuam sendo
  criadas mesmo sem crédito no Asaas (agora com `failure_reason` explícito e aviso no painel).
- Nenhuma mudança de RLS/policies.

## Pendente

Conferência manual com o Asaas sandbox (gerar faturas pelo painel e trocar plano em
Assinatura), além de `lint`/`tsc`/build/testes que não rodam neste ambiente.
