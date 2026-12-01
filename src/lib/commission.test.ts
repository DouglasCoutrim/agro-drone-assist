import { describe, it, expect } from "vitest";
import { calcularRateio, type RateioItemInput } from "./commission";

const servico = (valorTotal: number, custoServico = 0): RateioItemInput => ({
  tipo: "servico",
  valorTotal,
  custoServico,
});
const peca = (valorTotal: number): RateioItemInput => ({ tipo: "produto", valorTotal });

const base = { nfeEmitida: false };

describe("rateio da comissão", () => {
  it("serviço de 800 com nota de 5% divide 760 em partes iguais", () => {
    const r = calcularRateio({ itens: [servico(800)], nfeEmitida: true, aliquota: 5 });
    expect(r.base).toBe(800);
    expect(r.imposto).toBe(40);
    expect(r.saldo).toBe(760);
    expect(r.loja).toBe(380);
    expect(r.comissao).toBe(380);
    expect(r.taxaSemNota).toBe(0);
  });

  it("serviço de 800 com nota de 6% divide 752", () => {
    const r = calcularRateio({ itens: [servico(800)], nfeEmitida: true, aliquota: 6 });
    expect(r.imposto).toBe(48);
    expect(r.loja).toBe(376);
    expect(r.comissao).toBe(376);
  });

  it("peça não entra na base: 900 de serviço + 300 de peça comissiona sobre 900", () => {
    const r = calcularRateio({ ...base, itens: [servico(900), peca(300)] });
    expect(r.totalItens).toBe(1200);
    expect(r.totalServicos).toBe(900);
    expect(r.base).toBe(900);
    expect(r.saldo).toBe(900);
    expect(r.loja).toBe(450);
    expect(r.comissao).toBe(450);
  });

  it("custo do serviço é abatido antes da divisão (nota 6%)", () => {
    const r = calcularRateio({
      itens: [servico(900, 150), peca(150)],
      nfeEmitida: true,
      aliquota: 6,
    });
    // Base = serviços = 900 (a peça não entra). Imposto = 54.
    expect(r.base).toBe(900);
    expect(r.custo).toBe(150);
    expect(r.imposto).toBe(54);
    expect(r.saldo).toBe(696);
    expect(r.loja).toBe(348);
    expect(r.comissao).toBe(348);
  });

  it("sem nota não há nenhuma taxa: o técnico fica com a metade exata", () => {
    const r = calcularRateio({
      ...base,
      itens: [servico(900, 150), peca(150)],
    });
    // Base = serviços = 900, imposto = 0, saldo = 900 - 150 de custo = 750.
    expect(r.base).toBe(900);
    expect(r.imposto).toBe(0);
    expect(r.saldo).toBe(750);
    expect(r.loja).toBe(375);
    expect(r.comissao).toBe(375);
    expect(r.taxaSemNota).toBe(0);
    expect(r.loja + r.comissao).toBe(750);
  });

  it("desconto do cabeçalho não reduz a base: a comissão sai dos serviços cheios", () => {
    // 2.500 de serviço com 750 de desconto: o cliente paga 1.750, mas a base segue 2.500.
    const comValorFinal = calcularRateio({ ...base, itens: [servico(2500)], desconto: 750, valorOs: 2500 });
    expect(comValorFinal.valorOs).toBe(2500);
    expect(comValorFinal.base).toBe(2500);
    expect(comValorFinal.loja).toBe(1250);
    expect(comValorFinal.comissao).toBe(1250);

    const semValorFinal = calcularRateio({ ...base, itens: [servico(2500)], desconto: 750 });
    expect(semValorFinal.valorOs).toBe(1750);
    expect(semValorFinal.base).toBe(2500);
    expect(semValorFinal.comissao).toBe(1250);
  });

  it("base é só o serviço mesmo quando valor_final é zero", () => {
    const r = calcularRateio({ ...base, itens: [servico(900), peca(300)], desconto: 200 });
    expect(r.totalItens).toBe(1200);
    expect(r.totalServicos).toBe(900);
    expect(r.valorOs).toBe(1000);
    expect(r.base).toBe(900);
    expect(r.comissao).toBe(450);
  });

  it("saldo negativo vira zero, sem dívida para o técnico", () => {
    const r = calcularRateio({ ...base, itens: [servico(100, 500)] });
    expect(r.base).toBe(100);
    expect(r.saldo).toBe(0);
    expect(r.loja).toBe(0);
    expect(r.comissao).toBe(0);
  });

  it("OS sem itens não gera comissão", () => {
    const r = calcularRateio({ ...base, itens: [] });
    expect(r.base).toBe(0);
    expect(r.comissao).toBe(0);
  });

  it("OS sem técnico responsável não gera comissão", () => {
    const r = calcularRateio({ ...base, itens: [servico(800)], semTecnico: true });
    expect(r.comissao).toBe(0);
    expect(r.saldo).toBe(0);
    expect(r.loja).toBe(0);
  });

  it("ISS só é descontado com nota emitida, metade de cada lado", () => {
    const comNota = calcularRateio({ itens: [servico(1000)], nfeEmitida: true, aliquota: 5 });
    expect(comNota.imposto).toBe(50);
    // 25 saem da loja e 25 do técnico.
    expect(comNota.loja).toBe(475);
    expect(comNota.comissao).toBe(475);

    // Sem nota, a alíquota informada é ignorada e não existe taxa nenhuma.
    const semNota = calcularRateio({ itens: [servico(1000)], nfeEmitida: false, aliquota: 5 });
    expect(semNota.imposto).toBe(0);
    expect(semNota.comissao).toBe(500);
    expect(semNota.taxaSemNota).toBe(0);
  });
});
