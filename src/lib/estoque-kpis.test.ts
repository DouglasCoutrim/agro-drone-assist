import { describe, expect, it } from "vitest";
import { calcularKpisEstoque, type ItemEstoqueKpi } from "./estoque-kpis";

const item = (parcial: Partial<ItemEstoqueKpi>): ItemEstoqueKpi => ({
  descricao: "Item",
  quantidade: 10,
  estoque_minimo: 2,
  custo_unitario: 5,
  finalidade: "revenda",
  ...parcial,
});

describe("calcularKpisEstoque", () => {
  it("conta todo o estoque da loja, separando revenda de inventário", () => {
    const kpis = calcularKpisEstoque([
      item({ descricao: "Tela" }),
      item({ descricao: "Bateria", finalidade: null }),
      item({ descricao: "Furadeira", finalidade: "ferramenta" }),
      item({ descricao: "Álcool", finalidade: "uso_interno" }),
    ]);
    expect(kpis.totalProdutos).toBe(2);
    expect(kpis.totalInventario).toBe(2);
  });

  it("estoque baixo usa quantidade no mínimo ou abaixo, só na revenda", () => {
    const kpis = calcularKpisEstoque([
      item({ descricao: "No mínimo", quantidade: 2, estoque_minimo: 2 }),
      item({ descricao: "Zerado", quantidade: 0, estoque_minimo: 1 }),
      item({ descricao: "Ok", quantidade: 3, estoque_minimo: 2 }),
      item({ descricao: "Ferramenta baixa", quantidade: 0, estoque_minimo: 1, finalidade: "ferramenta" }),
    ]);
    expect(kpis.itensEstoqueBaixo.map((i) => i.descricao)).toEqual(["No mínimo", "Zerado"]);
  });

  it("valor em estoque soma quantidade x custo de toda a revenda", () => {
    const kpis = calcularKpisEstoque([
      item({ quantidade: 10, custo_unitario: 5.5 }),
      item({ quantidade: 3, custo_unitario: 100 }),
      item({ quantidade: 2, custo_unitario: 999, finalidade: "uso_interno" }),
    ]);
    expect(kpis.valorTotalCusto).toBeCloseTo(355);
  });

  it("filtro de busca da lista não altera os KPIs: cálculo recebe o estoque todo", () => {
    const estoqueTodo = [
      item({ descricao: "Tela iPhone", quantidade: 1, estoque_minimo: 2, custo_unitario: 200 }),
      item({ descricao: "Bateria Samsung", quantidade: 20, estoque_minimo: 2, custo_unitario: 50 }),
      item({ descricao: "Cabo USB", quantidade: 30, estoque_minimo: 5, custo_unitario: 10 }),
    ];
    // A lista filtrada mostraria só 1 item; o KPI continua sobre os 3.
    const filtrados = estoqueTodo.filter((i) => i.descricao.includes("Tela"));
    expect(filtrados).toHaveLength(1);
    const kpis = calcularKpisEstoque(estoqueTodo);
    expect(kpis.totalProdutos).toBe(3);
    expect(kpis.itensEstoqueBaixo).toHaveLength(1);
    expect(kpis.valorTotalCusto).toBeCloseTo(1500);
  });

  it("estoque vazio gera zeros reais", () => {
    expect(calcularKpisEstoque([])).toEqual({
      totalProdutos: 0,
      totalInventario: 0,
      itensEstoqueBaixo: [],
      valorTotalCusto: 0,
    });
  });
});
