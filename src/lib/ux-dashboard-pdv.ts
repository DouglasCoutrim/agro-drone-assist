/**
 * Regras puras de apresentação do Dashboard operacional e do PDV de balcão.
 * Nada aqui grava dados: só ordena o que a tela já carregou.
 */

export interface ItemVendido {
  produto_id: string | null;
  nome_produto?: string | null;
  quantidade?: number | string | null;
}

export interface ItemFrequente {
  produtoId: string;
  nome: string;
  quantidade: number;
  vezes: number;
}

/**
 * Itens mais vendidos a partir dos itens das vendas recentes.
 * Serviços (sem produto_id) ficam de fora porque a grade do PDV adiciona
 * produtos do estoque; empate resolve pela quantidade e depois pelo nome.
 */
export function itensFrequentes(itens: ItemVendido[], limite = 8): ItemFrequente[] {
  const porProduto = new Map<string, ItemFrequente>();
  for (const item of itens) {
    if (!item.produto_id) continue;
    const qtd = Number(item.quantidade) || 0;
    const atual = porProduto.get(item.produto_id);
    if (atual) {
      atual.quantidade += qtd;
      atual.vezes += 1;
      if (!atual.nome && item.nome_produto) atual.nome = item.nome_produto;
    } else {
      porProduto.set(item.produto_id, {
        produtoId: item.produto_id,
        nome: item.nome_produto || "",
        quantidade: qtd,
        vezes: 1,
      });
    }
  }
  return Array.from(porProduto.values())
    .sort((a, b) => b.vezes - a.vezes || b.quantidade - a.quantidade || a.nome.localeCompare(b.nome, "pt-BR"))
    .slice(0, Math.max(0, limite));
}

export type PassoPdv = 1 | 2 | 3;

/**
 * Passo atual do fluxo do PDV: 1 itens, 2 pagamento, 3 documento.
 * Sem itens não há pagamento; com itens, o documento só é o passo atual
 * quando o pagamento em dinheiro já cobre o total (ou não é dinheiro).
 */
export function passoAtualPdv(estado: {
  quantidadeItens: number;
  formaPagamento: string;
  recebido: number;
  total: number;
}): PassoPdv {
  if (estado.quantidadeItens <= 0) return 1;
  if (estado.formaPagamento === "dinheiro" && estado.recebido > 0 && estado.recebido < estado.total) return 2;
  return 3;
}

export interface ContaVencimento {
  vencimento?: string | null;
  status?: string | null;
  saldo?: number | string | null;
  valor?: number | string | null;
}

/**
 * Contas em aberto que vencem hoje ou já venceram, para o bloco
 * "Requer atenção" do Dashboard. `hoje` no formato AAAA-MM-DD local.
 */
export function contasVencendoHoje<T extends ContaVencimento>(
  contas: T[],
  hoje: string,
  statusAbertos: string[],
): T[] {
  return contas
    .filter((c) => c.vencimento && c.vencimento <= hoje && statusAbertos.includes(String(c.status || "")))
    .sort((a, b) => String(a.vencimento).localeCompare(String(b.vencimento)));
}

/** Saldo exibível de uma conta: usa `saldo` quando existe, senão `valor`. */
export function saldoConta(conta: ContaVencimento): number {
  const saldo = Number(conta.saldo);
  if (conta.saldo != null && Number.isFinite(saldo)) return saldo;
  return Number(conta.valor) || 0;
}
