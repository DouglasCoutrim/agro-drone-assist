/**
 * Indicadores do topo da tela de Estoque.
 *
 * Os KPIs representam TODO o estoque cadastrado na loja, nunca a página ou o
 * filtro de busca da lista. A tela busca as colunas mínimas de todos os itens
 * da organização (sem busca, sem paginação da lista) e este cálculo puro
 * separa revenda de inventário.
 */
export interface ItemEstoqueKpi {
  descricao: string;
  quantidade: number;
  estoque_minimo: number;
  custo_unitario: number;
  finalidade?: string | null;
}

export interface KpisEstoque {
  totalProdutos: number;
  totalInventario: number;
  itensEstoqueBaixo: ItemEstoqueKpi[];
  valorTotalCusto: number;
}

const ehRevenda = (finalidade?: string | null) => (finalidade || "revenda") === "revenda";

export function calcularKpisEstoque(itens: ItemEstoqueKpi[]): KpisEstoque {
  const produtos = itens.filter((item) => ehRevenda(item.finalidade));
  return {
    totalProdutos: produtos.length,
    totalInventario: itens.length - produtos.length,
    // Mesmo critério de antes: quantidade no mínimo ou abaixo dele.
    itensEstoqueBaixo: produtos.filter((item) => item.quantidade <= item.estoque_minimo),
    valorTotalCusto: produtos.reduce(
      (acc, item) => acc + item.quantidade * item.custo_unitario,
      0,
    ),
  };
}
