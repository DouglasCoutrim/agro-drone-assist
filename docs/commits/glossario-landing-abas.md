# Landing — glossário em abas por categoria (seção compacta)

## Contexto

A seção `#recursos` ("O que cada recurso significa") tinha 18 termos. A primeira redução
trocou a grade de cartões altos por um accordion (`GlossaryAccordion`), mas a lista de 18
linhas continuava deixando o site comprido (principalmente no celular). Agora o glossário
virou **abas por categoria**: a seção tem altura praticamente fixa e mostra só os termos da
categoria escolhida.

## O que mudou

- **`src/lib/plan-catalog.ts`**: `GlossaryItem` ganhou `group`
  (`cadastros | vendas | atendimento | financeiro | gestao`); novos `GLOSSARY_GROUPS`
  (ordem e rótulos das abas) e `groupGlossaryItems(items)` (agrupa preservando a ordem).
  Conteúdo dos 18 termos e descrições não mudou.
  - Cadastros e estoque (3): Clientes, Produtos e serviços, Estoque e peças
  - Vendas (4): Vendas e pedidos, Orçamentos, Propostas comerciais, Pedidos de venda
  - Atendimento (5): Ordens de Serviço, Anexos, Checklists, Tags, Agenda e rotas
  - Financeiro (4): Financeiro, Contas a receber, Contas a pagar, Cobranças
  - Gestão (2): Relatórios, Notas fiscais
- **`src/components/landing/GlossaryTabs.tsx`** (novo, substitui `GlossaryAccordion.tsx`,
  removido): usa `Tabs` do `src/components/ui/tabs.tsx` (shadcn/Radix já instalado).
  Lista de abas em pílulas (fundo branco, aba ativa `#06231a`/branco), com rolagem
  horizontal no celular; painel único branco `rounded-2xl` com os termos em `h3` +
  descrição, em 1/2/3 colunas (`sm:grid-cols-2 lg:grid-cols-3`).
- **`src/pages/Landing.tsx`**: `#recursos` renderiza `<GlossaryTabs items={FEATURE_GLOSSARY} />`
  dentro de um `Reveal`; a linha de orientação "Selecione um recurso..." foi removida
  (as abas já indicam a interação).
- **Testes:** `src/lib/plan-catalog.test.ts` cobre `groupGlossaryItems` (todas as abas na
  ordem, nenhum termo perdido ou duplicado, `Ordens de Serviço` em Atendimento, `Notas
  fiscais` em Gestão, lista vazia). `e2e/planos-publicos.spec.ts` → teste do glossário
  passou a conferir os rótulos das abas, o texto de "Clientes" na aba inicial e os
  headings de "Ordens de Serviço" (Atendimento) e "Notas fiscais" (Gestão) após clicar.

## Por que abas

- Altura previsível (o painel maior, Atendimento, tem 5 itens em 2 linhas no desktop),
  em vez de 18 linhas de accordion ou 18 cartões.
- Os títulos continuam sendo headings `h3` (SEO/leitor de tela), e cada grupo é uma aba
  navegável por teclado (Radix Tabs).

## Pendente

`npm run lint`, `npx tsc --noEmit`, `npm run build`, `npm test` e e2e (sem runner aqui);
conferência visual da seção em desktop e celular (abas rolando na horizontal).
