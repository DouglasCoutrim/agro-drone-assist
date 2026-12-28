import { describe, it, expect } from "vitest";
import {
  inicioPeriodoRelatorio,
  fimExclusivoRelatorio,
  dentroDoPeriodo,
  resumirFinanceiro,
  gerarCsvRelatorio,
  parametrosDesfazerAuditoria,
  validarConfigOperacional,
} from "./relatorios";

describe("período do relatório", () => {
  const agora = new Date(2026, 11, 28, 15, 30); // 28/12/2026 local

  it("mês começa no dia 1 às 00:00, não em 'agora'", () => {
    expect(inicioPeriodoRelatorio("mes", agora)).toEqual(new Date(2026, 11, 1));
  });

  it("semana, trimestre e ano recuam a partir do início do dia", () => {
    expect(inicioPeriodoRelatorio("semana", agora)).toEqual(new Date(2026, 11, 21));
    expect(inicioPeriodoRelatorio("trimestre", agora)).toEqual(new Date(2026, 8, 28));
    expect(inicioPeriodoRelatorio("ano", agora)).toEqual(new Date(2026, 0, 1));
  });

  it("inclui a borda inicial e o dia inteiro de hoje, exclui antes e o dia seguinte", () => {
    const inicio = inicioPeriodoRelatorio("mes", agora);
    const fim = fimExclusivoRelatorio(agora);
    expect(dentroDoPeriodo(new Date(2026, 11, 1, 0, 0, 0), inicio, fim)).toBe(true);
    expect(dentroDoPeriodo(new Date(2026, 10, 30, 23, 59, 59), inicio, fim)).toBe(false);
    expect(dentroDoPeriodo(new Date(2026, 11, 28, 23, 59, 59), inicio, fim)).toBe(true);
    expect(dentroDoPeriodo(new Date(2026, 11, 29, 0, 0, 0), inicio, fim)).toBe(false);
    expect(dentroDoPeriodo(null, inicio, fim)).toBe(false);
    expect(dentroDoPeriodo("data-invalida", inicio, fim)).toBe(false);
  });
});

describe("financeiro do relatório", () => {
  it("ignora lançamentos estornados em receita, despesa e categoria", () => {
    const r = resumirFinanceiro([
      { tipo: "receita", valor: 100, categoria: "OS" },
      { tipo: "receita", valor: 50, categoria: "OS", estornado_em: "2026-12-20T10:00:00Z" },
      { tipo: "despesa", valor: 30, categoria: "Peças" },
      { tipo: "despesa", valor: 20, categoria: "Peças", estornado_em: "2026-12-21T10:00:00Z" },
    ]);
    expect(r.receitas).toBe(100);
    expect(r.despesas).toBe(30);
    expect(r.porCategoria).toEqual({ OS: { receita: 100, despesa: 0 }, "Peças": { receita: 0, despesa: 30 } });
  });
});

describe("CSV do relatório", () => {
  it("gera CSV com indicadores, seções e escape de aspas/fórmula", () => {
    const csv = gerarCsvRelatorio({
      periodo: "Este Mês",
      geradoEm: "28/12/2026",
      stats: { osAbertas: 2, osConcluidas: 5, faturamento: 1234.5, despesas: 300, totalClientes: 10, totalItensEstoque: 40 },
      osByStatus: [{ name: "Concluída", value: 5 }],
      osByEquip: [{ name: "drone", value: 5 }],
      finData: [{ name: "OS", receita: 1234.5, despesa: 0 }],
      lowStock: [{ descricao: 'Peça "X"; =1+1', quantidade: 1, estoque_minimo: 3 }],
      topClientes: [{ nome: "=Cliente", total: 4 }],
    });
    expect(csv).toContain('"Faturamento";"1234,50"');
    expect(csv).toContain('"OS por status";"Quantidade"');
    expect(csv).toContain('"Concluída";"5"');
    expect(csv).toContain('"Peça ""X""; =1+1";"1";"3"');
    expect(csv).toContain('"\'=Cliente";"4"');
  });
});

describe("desfazer da auditoria", () => {
  it("usa o parâmetro _audit_id da RPC", () => {
    expect(parametrosDesfazerAuditoria("abc-123")).toEqual({ _audit_id: "abc-123" });
  });
});

describe("configurações operacionais da empresa", () => {
  it("round-trip: valores salvos voltam iguais, com espaços aparados", () => {
    const r = validarConfigOperacional({
      taxa_bancada: " R$ 50,00 ",
      prazo_diagnostico: " 3 dias úteis ",
      garantia: " 90 dias sobre o serviço executado ",
    });
    expect(r).toEqual({
      ok: true,
      valores: { taxa_bancada: "R$ 50,00", prazo_diagnostico: "3 dias úteis", garantia: "90 dias sobre o serviço executado" },
    });
  });

  it("aceita campos vazios e rejeita taxa negativa ou não numérica", () => {
    expect(validarConfigOperacional({ taxa_bancada: "", prazo_diagnostico: "", garantia: "" }).ok).toBe(true);
    expect(validarConfigOperacional({ taxa_bancada: "-10", prazo_diagnostico: "", garantia: "" }).ok).toBe(false);
    expect(validarConfigOperacional({ taxa_bancada: "abc", prazo_diagnostico: "", garantia: "" }).ok).toBe(false);
  });
});
