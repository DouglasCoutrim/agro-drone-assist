# Landing — glossário "O que cada recurso significa" virou accordion

## Pedido

A seção `#recursos` (glossário com 18 termos em grade de cartões) ficou longa demais.
Opção pedida: accordion ou slide, escolhendo o que ficar mais profissional.

## Escolha: accordion (e não carrossel)

- Accordion mantém os 18 termos **sempre visíveis como títulos** — o visitante varre a
  lista toda e abre só o que interessar. Carrossel/slide esconde termos atrás de navegação
  e piora acessibilidade e leitura por busca (além de exigir clique para achar um termo).
- O contrato de e2e (`e2e/planos-publicos.spec.ts`) exige os títulos "Ordens de Serviço" e
  "Notas fiscais" e o texto de "Clientes" visíveis sem interação — no accordion os títulos
  continuam no DOM (cabeçalhos `h3` do Radix) e o primeiro item ("Clientes") abre por padrão.

## O que mudou

- **`src/components/landing/GlossaryAccordion.tsx`** (novo): accordion com
  `@radix-ui/react-accordion` (dependência já instalada) — `type="single"` com `collapsible`,
  cartões brancos `rounded-2xl`, chevron que gira ao abrir, animação
  `accordion-down/accordion-up` já existente no `tailwind.config.ts`.
  Layout compacto: 1 coluna no celular, 2 no tablet (`sm`) e 3 no desktop (`lg`)
  — 18 termos caem de 6 linhas de cartões altos para 6 linhas de títulos (~50px cada).
- **`src/pages/Landing.tsx`**: a grade `FEATURE_GLOSSARY.map(...)` foi substituída por
  `<GlossaryAccordion items={FEATURE_GLOSSARY} defaultOpen={FEATURE_GLOSSARY[0]?.term} />`
  dentro de um `Reveal`; adicionada a linha de orientação "Selecione um recurso para ver a
  explicação." abaixo de `SYSTEM_EXPLANATION`.
- Sem mudança de conteúdo (`FEATURE_GLOSSARY` no catálogo) e sem tocar em `#comparar`,
  `#planos` ou qualquer componente de `src/components/ui/`.

## Pendente

`npm run lint`, `npx tsc --noEmit`, `npm run build`, `npm test` e e2e (sem runner aqui);
conferência visual da seção no desktop e no celular (abrindo/fechando itens).
