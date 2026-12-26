# Planos 2027: Escala com 50 pessoas, ciclo mensal/semestral/anual e módulo de notas fiscais

**Data:** 2026-12-26
**Continuação de:** `docs/commits/matriz-publica-planos-2027.md` (esta entrega substitui o limite de 15
pessoas do Escala por 50 e acrescenta o seletor de ciclo e o módulo de notas fiscais).

---

## 1. Banco de dados

- `subscription_plans` → `ouro` (**Escala**): `max_users` 15 → **50**. Preços e `features` mantidos.
  Organizações ativas do Escala passam a ver 50 pessoas porque `useUsageLimits` prefere os limites
  do plano vindos do banco.
- `checkout_sessions` ganhou a coluna aditiva `add_notas_fiscais boolean not null default false`
  (grava se o cliente marcou o módulo no cadastro). Sessões antigas ficam `false`.

## 2. Fonte única (`src/lib/plan-catalog.ts`)

- `BILLING_CYCLES` — **Mensal** (sem desconto), **Semestral** (10% no plano), **Anual** (20% no
  plano). Mesma regra já usada por `public-checkout`, `create-subscription-checkout` e webhook.
- `NOTAS_FISCAIS_MODULE` — nome, valor e rótulo do módulo: **R$ 179,90/mês por CNPJ** (valor
  recomendado em `ANALISE_CUSTOS_E_PLANOS.md`), com a oferta “Até 100 notas fiscais emitidas ou
  recebidas por mês, para 1 empresa.”.
- `computePlanPrice(monthlyPrice, cycle, includeNotasFiscais)` — devolve `planTotal`, `addonMonthly`,
  `addonTotal`, `total` e `monthlyEquivalent`. O desconto do ciclo vale para o plano; o módulo entra
  pelo valor mensal cheio × meses do ciclo.
- Helpers: `isBillingCycle`, `getBillingCycle`, `cyclePeriodLabel`, `cycleDiscountText`.
- Escala atualizado para 50 pessoas no texto do card (`youCan`), na linha de comparação, no
  fallback e nos testes (`plan-catalog.test.ts`).
- Comparação: a linha “Notas fiscais” agora mostra “Módulo separado · R$ 179,90/mês por CNPJ” e a
  nota de rodapé traz o valor; FAQ do módulo também cita o valor.

## 3. Landing

- Seletor de ciclo **Mensal / Semestral (-10%) / Anual (-20%)** acima dos cards
  (`landing-cycle-*`). Todos os cards recalculam o valor.
- Cada card tem a caixa **Incluir módulo de notas fiscais** (`landing-addon-<slug>`) com
  “+ R$ 179,90/mês por CNPJ · até 100 notas fiscais por mês · contratado separadamente”.
- Preço do card (`landing-plan-price-<slug>`): valor do ciclo no tamanho principal + rótulo do
  período; quando o ciclo não é mensal aparece o equivalente mensal com o desconto
  (`landing-plan-equivalent-<slug>`); quando há módulo ou ciclo não mensal aparece a quebra
  “Plano R$ X/mês + notas fiscais R$ 179,90/mês” (com aviso de que o módulo não tem desconto do ciclo).
- Com o módulo marcado, o item de notas fiscais sai da lista “Não inclui” / “Contratado
  separadamente” do card.
- CTA leva `?plan=<slug>&ciclo=<cycle>` e, quando marcado, `&notas_fiscais=1`. Analytics
  `signup_start` recebe `cycle` e `notas_fiscais` (opcionais no tipo do evento).
- Seção do módulo (`#notas-fiscais`) passa a exibir o valor (`notas-fiscais-price`) e texto de
  simulação/contratação com o suporte.

## 4. Cadastro, onboarding, checkout e assinatura

- **Cadastro**: lê `ciclo` e `notas_fiscais` da URL; tem seletor de ciclo (`signup-cycle-*`) e
  caixa do módulo (`signup-addon-notas`); o resumo (`signup-plan-summary`) mostra valor do plano no
  ciclo (com equivalente mensal), ciclo e desconto, módulo (+ R$ 179,90/mês) e total com módulo.
  Envia `cycle` e `add_notas_fiscais` ao `signup-tenant` e repassa ambos para o onboarding.
  O formato padrão mensal sem módulo continua idêntico ao da matriz (“Valor: R$ 149,90 por mês.”).
- **Onboarding**: lê `ciclo` e `notas_fiscais`; o passo de planos mostra o valor no ciclo escolhido
  e o resumo do pagamento repete valor, ciclo, módulo e total.
- **Checkout público**: `public-checkout` (info) devolve `add_notas_fiscais`; a página mostra o
  módulo marcado no resumo e explica que o valor do link cobre apenas o plano (módulo contratado
  separadamente, ativado com o suporte).
- **Assinatura**: passou a usar `BILLING_CYCLES`/`computePlanPrice` do catálogo (sem lista local de
  ciclos) e mostra o valor do módulo opcional em cada card e no rodapé.

## 5. Backend

- `signup-tenant`: aceita `cycle` (valida `mensal|semestral|anual`, padrão `mensal`) e
  `add_notas_fiscais`; grava em `checkout_sessions.billing_cycle` e `add_notas_fiscais`, e define
  `organizations.billing_cycle` já na criação. Resposta inclui `cycle` e `add_notas_fiscais`.
- `public-checkout`: `info` devolve `add_notas_fiscais`; cobrança continua calculada pelo ciclo da
  sessão (o módulo não é cobrado neste link).
- `asaas-platform-webhook`: o avanço de `next_due_date` agora usa o ciclo da sessão de checkout
  quando existe (antes usava o ciclo antigo da organização, o que fazia um pagamento anual/semestral
  vindo do cadastro avançar só 1 mês).
- `create-user`: fallback do `ouro` 15 → 50.
- `useUsageLimits`: mapa `ouro` 50 pessoas / 2.000 OS.

## 6. Decisão comercial registrada

O módulo de notas fiscais **não é cobrado automaticamente** nesta etapa: o cliente marca a opção,
vê o valor atualizado na landing/cadastro e a preferência viaja até a sessão de checkout. A cobrança
do link cobre apenas o plano; a contratação/ativação do módulo é feita com o suporte (coerente com a
matriz, que proíbe vender emissão fiscal sem contador mensal). A reserva fica registrada em
`checkout_sessions.add_notas_fiscais` para a próxima etapa (cobrança + ativação do módulo).

## 7. Testes e verificação

- Unitários: `src/lib/plan-catalog.test.ts` (Escala 50, ciclos, cálculo por ciclo, módulo em cada
  ciclo, célula da comparação com valor).
- E2E: `e2e/planos-publicos.spec.ts` atualizado (CTA com ciclo, ciclo alterando preço, módulo
  alterando preço e link, Escala 50 pessoas, valor do módulo, cadastro com ciclo+módulo e troca
  interativa).
- **Pendente de execução** (sem runner de comandos nesta sessão): `npm test`, `npm run lint`,
  `tsc`/`npm run build`, `npm run test:e2e`.

## 8. Limitação conhecida (fora do escopo)

`generate-monthly-invoices` (rotina manual do Super Admin) continua gerando faturas mensais a partir
de `organizations.monthly_fee`, sem considerar ciclo semestral/anual. O ciclo escolhido é aplicado no
checkout, no valor cobrado e no `next_due_date` pagos via link/cadastro, mas a rotina mensal precisa
ser ajustada em etapa própria antes de ser usada em escala com ciclos maiores.
