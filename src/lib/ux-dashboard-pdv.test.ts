import { describe, expect, it } from "vitest";
import { contasVencendoHoje, itensFrequentes, passoAtualPdv, saldoConta } from "./ux-dashboard-pdv";

describe("itensFrequentes", () => {
  it("ordena por vezes vendido, depois quantidade, e ignora serviço sem produto", () => {
    const itens = [
      { produto_id: "a", nome_produto: "Cabo", quantidade: 1 },
      { produto_id: "b", nome_produto: "Bateria", quantidade: 5 },
      { produto_id: "a", nome_produto: "Cabo", quantidade: 2 },
      { produto_id: null, nome_produto: "Mão de obra", quantidade: 9 },
      { produto_id: "c", nome_produto: "Tela", quantidade: 1 },
    ];
    expect(itensFrequentes(itens).map((i) => i.produtoId)).toEqual(["a", "b", "c"]);
    expect(itensFrequentes(itens)[0]).toMatchObject({ quantidade: 3, vezes: 2 });
  });

  it("respeita o limite e lista vazia", () => {
    expect(itensFrequentes([], 8)).toEqual([]);
    expect(itensFrequentes([{ produto_id: "a", quantidade: 1 }], 0)).toEqual([]);
  });
});

describe("passoAtualPdv", () => {
  it("sem itens fica no passo de itens", () => {
    expect(passoAtualPdv({ quantidadeItens: 0, formaPagamento: "pix", recebido: 0, total: 0 })).toBe(1);
  });

  it("dinheiro recebido menor que o total fica no pagamento", () => {
    expect(passoAtualPdv({ quantidadeItens: 2, formaPagamento: "dinheiro", recebido: 50, total: 80 })).toBe(2);
  });

  it("com itens e pagamento resolvido vai para o documento", () => {
    expect(passoAtualPdv({ quantidadeItens: 1, formaPagamento: "pix", recebido: 0, total: 80 })).toBe(3);
    expect(passoAtualPdv({ quantidadeItens: 1, formaPagamento: "dinheiro", recebido: 100, total: 80 })).toBe(3);
    expect(passoAtualPdv({ quantidadeItens: 1, formaPagamento: "dinheiro", recebido: 0, total: 80 })).toBe(3);
  });
});

describe("contasVencendoHoje", () => {
  const contas = [
    { vencimento: "2026-12-29", status: "pendente", saldo: 10 },
    { vencimento: "2026-12-28", status: "pendente", saldo: 20 },
    { vencimento: "2026-12-30", status: "pendente", saldo: 30 },
    { vencimento: "2026-12-20", status: "pago", saldo: 40 },
    { vencimento: null, status: "pendente", saldo: 50 },
  ];

  it("traz vencidas e de hoje em aberto, da mais antiga para a mais nova", () => {
    expect(contasVencendoHoje(contas, "2026-12-29", ["pendente", "atrasado"]).map((c) => c.saldo)).toEqual([20, 10]);
  });

  it("saldoConta prefere saldo e cai para valor", () => {
    expect(saldoConta({ saldo: "12.5", valor: 99 })).toBe(12.5);
    expect(saldoConta({ saldo: null, valor: 99 })).toBe(99);
    expect(saldoConta({})).toBe(0);
  });
});
