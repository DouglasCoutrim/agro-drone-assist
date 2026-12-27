# Correção das listagens (crash `Object.values`), loop de navegação e analytics

## Sintoma reportado

Console do app em produção mostrava:

- `TypeError: Cannot convert undefined or null to object at Object.values` em
  `useUrlState-*.js` (chunk compartilhado que contém `RecordList`), com páginas em branco.
- Dezenas de `[analytics] page_view` seguidos.
- `[Meta Pixel] - Invalid PixelID: a non-numeric string` (placeholder `PIXEL_ID_AQUI`).

## Causas

1. **`RecordList` sem filtros.** `src/pages/Estoque.tsx` renderiza dois `RecordList`
   (Produtos e Inventário) sem passar `filters`/`onFilterChange`/`onClearFilters`. O
   componente acessava `Object.values(filters)` direto (estado vazio e painel de filtros) e
   quebrava com `TypeError` quando `filters` era `undefined` (ex.: listagem vazia, como em
   conta nova).
2. **Loop de navegação no `useUrlState`.** O efeito que grava o estado na URL chamava
   `navigate(...)` sempre que rodava; no React Router v6 a identidade de `useNavigate` muda
   a cada navegação, então gravar a mesma query re-disparava o efeito indefinidamente —
   cada volta gerava um `page_view` do `AnalyticsTracker`. Afetava as quatro páginas com
   `useUrlState` (Clientes, Estoque, Ordens de Serviço e Serviços), explicando “várias
   páginas com erro”.
3. **Analytics de placeholder no `index.html`.** Meta Pixel inicializado com
   `PIXEL_ID_AQUI` e GA com `MEASUREMENT_ID_AQUI` — erro de PixelID no console e
   requisições inúteis a `connect.facebook.net`/`googletagmanager.com`.

## Correções

- `src/lib/record-list.types.ts` — `filters` e `onFilterChange` agora são opcionais.
- `src/components/record-list/RecordList.tsx` — defaults `filters = {}` e
  `onFilterChange = () => {}`, eliminando o `TypeError` em listagens sem filtros.
- `src/hooks/useUrlState.ts` — só chama `navigate` quando a query string gerada difere da
  atual (`nextQuery !== searchParams.toString()`), cortando o loop.
- `src/hooks/useAnalytics.ts` — `page_view` apenas quando o `pathname` muda (mudança de
  filtros/query não conta como página nova).
- `index.html` — removidos os scripts de Meta Pixel e Google Analytics com IDs de exemplo
  (os eventos do app em `src/lib/analytics.ts` continuam detectando `window.fbq`/`gtag`
  quando scripts reais forem adicionados).
- `src/lib/analytics.ts` — `console.log('[analytics] …')` só em `localhost`.

## Verificação

- `run_type_checks` nos arquivos alterados: sem erros (os 42 erros pré-existentes continuam
  apenas em `src/components/record-list/RecordList.test.tsx`).
- `run_build`: passou (`index.html` caiu de 4,89 kB para 4,01 kB).
- Não executado: teste manual em navegador das 4 listagens; recomendação de rota de
  verificação: abrir Clientes, Estoque, Ordens de Serviço e Serviços com conta sem dados e
  com dados, conferir URL (`?page=1&pageSize=10` aparece uma vez, sem loop) e console limpo.

## Pendências

- `src/components/record-list/RecordList.test.tsx` continua com erro de sintaxe (42 erros
  de tipo pré-existentes) — fora do escopo desta correção.
- Se houver IDs reais de Meta Pixel/GA, carregá-los condicionalmente no `index.html` em vez
  de usar placeholders.
