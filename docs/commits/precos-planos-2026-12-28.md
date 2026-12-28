# Nova tabela de preços dos planos (2026-12-28)

**Decisão de Douglas:** baixar a tabela para atrair clientes, considerando que hoje
ele não paga Supabase (plano gratuito) e a empresa parceira paga a fatura da Focus.

| Plano | Slug | Mensal | Anual (-20%) | Pessoas | OS/mês |
|---|---|---|---|---|---|
| Essencial | `bronze` | R$ 49,90 | R$ 479,04 | 2 | 30 |
| Profissional | `prata` | R$ 99,90 | R$ 959,04 | 5 | 100 |
| Escala | `ouro` | R$ 199,90 | R$ 1.919,04 | 50 | 2.000 (limite técnico) |

Módulo de notas fiscais (add-on): **R$ 79,90/mês por CNPJ** (antes R$ 179,90),
até 100 notas/mês, contratado separadamente — continua sem cobrança/ativação
automática (gate do módulo é o risco 4 da auditoria, separado).

Limites mantidos da matriz vigente (Escala 50 pessoas desde 2026-12-26;
o valor 15 que aparece em documentos anteriores foi substituído naquela data).

## Fontes de preço alinhadas

- **Banco (catálogo):** migration
  `supabase/migrations/20261228083000_precos_planos_2026_12_28.sql` congela
  `subscription_plans` (nome, mensal, anual, limites) com verificação que falha
  se algum slug público faltar. É a fonte que landing, cadastro, onboarding,
  checkout público, tela de Assinatura e painel Master leem.
- **Fallback do front:** `FALLBACK_PLAN_NUMBERS` em `src/lib/plan-catalog.ts`
  com os mesmos valores, para exibido = cobrado se a consulta ao banco falhar.
- **Add-on fiscal:** `NOTAS_FISCAIS_MODULE` (valor, rótulo, comparação, notas e
  FAQ derivam da constante; landing usa o token `{preco_notas}` do site-config).
- **Fallback do cadastro:** `signup-tenant` ganhou mapa por slug com a tabela
  nova (antes qualquer slug sem linha no banco caía nos números do Essencial
  antigo, R$ 79,90).

## Clientes existentes: preço snapshot preservado

- A migration **não** toca `organizations.monthly_fee`/limites snapshot.
- `generate-monthly-invoices` e o sync de assinatura do painel já cobravam pelo
  snapshot; assinaturas recorrentes no Asaas não mudam sozinhas.
- Correções de proteção neste PR:
  - `asaas-platform-webhook`: ao confirmar pagamento, o snapshot
    `monthly_fee` passa a ser derivado do valor da fatura paga
    (`monthlyPriceFromCycleAmount`), não do catálogo do dia — mudança de preço
    não altera silenciosamente a mensalidade de quem já era cliente.
  - `cancel-subscription` (reativar): recria a assinatura pelo snapshot
    `monthly_fee` da empresa; catálogo só se não houver snapshot.
- Troca de plano explícita (tela Assinatura, painel Master) continua usando o
  preço vigente do catálogo, como deve ser.

## Ordem de deploy

1. **Migration primeiro** (catálogo no banco), junto das Edge Functions
   alteradas (`signup-tenant`, `asaas-platform-webhook`, `cancel-subscription`).
2. **Front depois.** Se o front novo subir antes da migration, a landing lê o
   banco antigo e exibe a tabela anterior enquanto o fallback já é o novo —
   divergência exibido × cobrado até a migration rodar. Com a migration antes,
   o front antigo exibe os preços novos vindos do banco e só o fallback dele
   (usado se a consulta falhar) fica defasado por minutos.

## Verificação

Gate local completo (typecheck, lint, testes, build) e testes de catálogo,
ciclo e preservação de snapshot em `src/lib/plan-catalog.test.ts` e
`src/lib/subscription-cycle.test.ts`. Migration **não** aplicada em produção
nesta etapa.
