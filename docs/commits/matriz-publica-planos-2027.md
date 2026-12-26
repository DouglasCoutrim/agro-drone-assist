# Matriz pública de funcionalidades e planos (2027)

**Data:** 2026-12-26
**Fonte de conteúdo:** `MATRIZ_PUBLICA_FUNCIONALIDADES_LIVREOS_2027.md`
**Escopo aprovado:** landing + cadastro (+ onboarding) + checkout público + tela de assinatura.
Central de Ajuda e contador/limite de notas fiscais ficaram fora desta etapa (por decisão do usuário).

---

## 1. Banco de dados (`subscription_plans`)

Slugs mantidos (`bronze`, `prata`, `ouro`) para não quebrar organizações, cobranças e edge functions.
Somente nomes, preços e limites foram atualizados:

| Slug | Nome público | Mensal | Anual (‑20%) | Pessoas | OS/mês |
|---|---|---|---|---|---|
| `bronze` | Essencial | R$ 79,90 | R$ 767,04 | 2 | 30 |
| `prata` | Profissional | R$ 149,90 | R$ 1.439,04 | 5 | 100 |
| `ouro` | Escala | R$ 299,90 | R$ 2.879,04 | 15 | 2.000 |

- `features` **não** foi alterado (o array controla permissões/entitlements, como `cobrancas_asaas` na
  `create-customer-charge`). Permissões e regras financeiras seguem intactas.
- `yearly_price` = `monthly_price × 12 × 0,8` (mesma regra do valor anterior).
- `active`, `visivel_publicamente` e `cobravel` mantidos.
- Os limites gravados em `organizations` (snapshot por empresa) não foram alterados em massa.

## 2. Fonte única de conteúdo e de números

- **Conteúdo:** `src/lib/plan-catalog.ts` — nomes públicos, frases, listas completas “Você pode”,
  itens não incluídos, tabela de comparação (23 linhas), legenda (`—` → **Não incluído neste plano**),
  glossário de 18 recursos, oferta do módulo de notas fiscais, pitch, explicação do sistema e FAQ.
- **Números:** continuam vindo de `subscription_plans` pelo hook `src/hooks/usePublicPlans.ts`
  (preço mensal, pessoas, limite de OS). `FALLBACK_PLAN_NUMBERS` só é usado se a consulta falhar.
- **Componente compartilhado:** `src/components/plans/PlanComparison.tsx` — tabela no desktop e
  blocos expansíveis no celular, com as notas de rodapé (inclui o limite técnico de 2.000 OS/mês do
  Escala e a oferta de notas fiscais).
- **Testes unitários:** `src/lib/plan-catalog.test.ts` (nomes, conteúdo permitido/proibido, oferta
  fiscal, célula “não incluído”, formatação, merge com o banco e fallback).

## 3. Telas atualizadas

### Landing (`src/pages/Landing.tsx`)
- Cards de plano com: nome, frase, preço mensal, pessoas + limite de OS, lista completa de recursos,
  itens não incluídos, botão com ação clara (`Começar teste grátis` / `Escolher este plano`) e link
  **Ver todos os recursos** → `#comparar`.
- Nova seção **Módulo de notas fiscais** (`#notas-fiscais`) com a frase exata
  “Até 100 notas fiscais emitidas ou recebidas por mês, para 1 empresa.” e os tipos cobertos.
- Nova seção **Comparar planos recurso por recurso** (`#comparar`) com `PlanComparison`.
- Nova seção **O que cada recurso significa** (`#recursos`) com o glossário sem termos técnicos.
- FAQ passa a usar `PUBLIC_FAQ` (teste sem cartão, após 7 dias, notas fiscais, troca de plano,
  cancelamento, ajuda, exportação, segmentos e pós-cadastro).
- Textos alinhados à regra de comunicação (“Controle suas vendas, estoque, clientes, dinheiro e
  atendimentos em um só lugar.”), sem “ERP modular”, “OS ilimitadas”, “API REST” ou “white label”.
- `index.html` (title/description/og/twitter) atualizado para a mesma linguagem.
- Todos os `data-testid` existentes preservados; novo `landing-plan-cta-<slug>`.
- Continua consultando apenas `subscription_plans` (via hook), sem dados de tenant.

### Cadastro (`src/pages/CadastroEmpresa.tsx`)
- Usa `usePublicPlans` (sem preços/limites duplicados); `?plan=` aceita os slugs públicos.
- Resumo do plano escolhido (`data-testid="signup-plan-summary"`):
  “Você escolheu o plano Profissional. / Valor: R$ 149,90 por mês. / Inclui: 5 pessoas da equipe e
  até 100 Ordens de Serviço por mês. / Teste inicial: 7 dias sem cartão.”
- Botão “Começar teste grátis” e rodapé informando que notas fiscais são contratadas à parte.

### Onboarding (`src/pages/Onboarding.tsx`)
- Passa a usar catálogo + hook (removidos nomes, preços e listas hardcoded, inclusive “OS ilimitadas”).
- Resumo do plano na etapa de pagamento e mensagem final da matriz:
  “Sua empresa está pronta. Próximo passo: cadastre seu primeiro cliente. Depois você poderá
  cadastrar produtos, registrar uma venda ou criar uma Ordem de Serviço.”

### Checkout público (`src/pages/CheckoutPublico.tsx`)
- Novo cartão “O que está incluído no plano X” (lista completa + “Não inclui”).
- Novo cartão “Antes de pagar, você já sabe”: ciclo e vencimento da próxima cobrança, cancelamento
  na tela Assinatura, ajuda pelo menu Suporte, exportação dos relatórios em CSV/PDF e oferta exata
  do módulo de notas fiscais.
- Tela de pagamento confirmado com a mensagem pós-pagamento da matriz.
- Exibe preço mensal e resumo de pessoas/OS; em ciclo semestral/anual mostra o equivalente mensal.
- Edge Function `public-checkout` passou a devolver, de forma aditiva, `mensal`, `max_users` e
  `max_os_per_month` dentro de `plano` (a tela usa fallback se a função ainda não tiver sido
  redeployada).

### Tela de Assinatura (`src/pages/Assinatura.tsx`)
- Removida a lista `PLANS` hardcoded (que trazia preços errados: 39,90 / 59,90 / 69,90).
- Usa `usePublicPlans` + catálogo: nomes, frase, preço do ciclo (mensal/semestral/anual com
  equivalente mensal), pessoas/OS, lista completa, não incluídos e botão “Plano atual” /
  “Escolher este plano” (sem “Assinar agora”).
- Botão “Ver todos os recursos” abre diálogo com `PlanComparison`.
- Cabeçalho usa `planDisplayName(organization.plan)` (mostra “Essencial”, “Profissional” etc.).
- Aviso do módulo de notas fiscais abaixo dos cards.

### Outros ajustes de consistência
- `src/components/UpgradePlanModal.tsx`: usa catálogo + hook (preços/nomes corretos, sem “OS
  ilimitadas”/“API REST”/“white label”).
- `src/hooks/useUsageLimits.tsx`: fallback do `ouro` agora é 15 pessoas / 2.000 OS e os dados do
  banco têm prioridade sobre o mapa hardcoded (o mapa antes sobrescrevia o banco).
- Edge Functions:
  - `signup-tenant`: mensagem de plano inválido → “Essencial, Profissional ou Escala”; fallback de
    preço 79,90.
  - `create-user`: fallback do `ouro` 10 → 15; banco tem prioridade sobre o mapa hardcoded.

## 4. Recursos condicionais (decisão do usuário: explicitar)

Os textos deixam claro “quando liberado/publicado”, “limite documentado” e “contratado
separadamente”. Não há anúncio de: OS ilimitadas, API REST, white label incluso, WhatsApp oficial,
Mercado Livre, suporte 24h, rotas liberadas ou contagem/limite de notas fiscais.

## 5. Pendências de verificação (sem runner de comandos nesta sessão)

Executar no ambiente com terminal:

- `npm test` (inclui `src/lib/plan-catalog.test.ts`)
- `npm run lint`
- `npx tsc --noEmit` / `npm run build`
- `npm run test:e2e` (novo `e2e/planos-publicos.spec.ts` + `e2e/dominios.spec.ts`)

Conferência manual sugerida: abrir a landing (desktop e 390px), escolher os três planos, conferir o
resumo no cadastro, gerar um link de pagamento e abrir `/checkout/<token>` sem pagar (para ver os
cartões de incluído/não incluído e “Antes de pagar”), e abrir a tela Assinatura autenticado.

## 6. Fora do escopo desta etapa

- Central de Ajuda (artigos/tours) — a matriz será aplicada depois.
- Contador “Você usou 18 de 100 notas fiscais…” e bloqueio ao exceder — apenas texto informativo.
- Alteração do array `features` / regras de permissão.

## Atualização posterior (2026-12-26)

- O plano Escala passou a ter **50 pessoas** (antes 15).
- Foram adicionados o seletor de ciclo **mensal/semestral/anual** e o módulo de notas fiscais
  (**R$ 179,90/mês por CNPJ**) como opção marcável em cada plano.
- Detalhes em `docs/commits/planos-2027-ciclo-notas-fiscais-50-pessoas.md`.
