import { describe, expect, it } from "vitest";
import {
  contarNotas,
  documentoExibicao,
  notaComErro,
  notaCorrespondeBusca,
  rotuloEnum,
  telefoneExibicao,
  variacaoPercentual,
} from "./ux-indicadores";

describe("variacaoPercentual", () => {
  it("não inventa percentual sem base anterior", () => {
    expect(variacaoPercentual(100, 0)).toBeNull();
    expect(variacaoPercentual(0, 0)).toBeNull();
  });
  it("calcula com base real", () => {
    expect(variacaoPercentual(150, 100)).toBe(50);
    expect(variacaoPercentual(50, 100)).toBe(-50);
  });
});

describe("máscaras de exibição", () => {
  it("formata telefone e documento com dígitos suficientes", () => {
    expect(telefoneExibicao("61991147599")).toBe("(61) 99114-7599");
    expect(documentoExibicao("12345678901")).toBe("123.456.789-01");
    expect(documentoExibicao("12345678000199")).toBe("12.345.678/0001-99");
  });
  it("preserva valor incompleto e usa traço no vazio", () => {
    expect(telefoneExibicao("123")).toBe("123");
    expect(documentoExibicao("")).toBe("-");
    expect(telefoneExibicao(null)).toBe("-");
  });
});

describe("rotuloEnum", () => {
  it("traduz status conhecidos e humaniza desconhecidos", () => {
    expect(rotuloEnum("aguardando_peca")).toBe("Aguardando peça");
    expect(rotuloEnum("drone_agricola")).toBe("Drone agricola");
    expect(rotuloEnum("")).toBe("Não informado");
  });
});

describe("notas fiscais", () => {
  const notas = [
    { status: "rejeitado", numero: 10, cliente_nome: "João Silva", cliente_cpf_cnpj: "12345678901", chave_acesso: "3526" },
    { status: "denegado", numero: 11, cliente_nome: "Maria" },
    { status: "processando", numero: 12, cliente_nome: "Ana" },
    { status: "autorizado", numero: 13, cliente_nome: "Pedro" },
  ];
  it("conta erro e processando", () => {
    expect(contarNotas(notas)).toEqual({ comErro: 2, processando: 1 });
    expect(notaComErro(notas[0])).toBe(true);
    expect(notaComErro(notas[3])).toBe(false);
  });
  it("busca por cliente sem acento, número e documento", () => {
    expect(notaCorrespondeBusca(notas[0], "joao")).toBe(true);
    expect(notaCorrespondeBusca(notas[0], "10")).toBe(true);
    expect(notaCorrespondeBusca(notas[0], "123.456")).toBe(true);
    expect(notaCorrespondeBusca(notas[0], "maria")).toBe(false);
    expect(notaCorrespondeBusca(notas[0], "")).toBe(true);
  });
});
