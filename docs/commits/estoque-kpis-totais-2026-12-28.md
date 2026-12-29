# KPIs de Estoque sobre o estoque todo (2026-12-28)

Os indicadores do topo da tela de Estoque derivavam da página filtrada da
lista (busca + paginação de 10), então filtrar mudava Produtos e Peças,
Estoque Baixo, Valor em Estoque e Itens no Inventário.

Correção: consulta dedicada das colunas mínimas de todos os itens da
organização, em lotes de 1.000, sem busca e sem paginação da lista; cálculo
puro em `src/lib/estoque-kpis.ts`. Skeleton durante a carga, atualização após
criar, editar, excluir, importar e transferir. O alerta de estoque baixo
também passou a usar o total real. A variação falsa de 1% do KPI de estoque
baixo virou texto simples.
