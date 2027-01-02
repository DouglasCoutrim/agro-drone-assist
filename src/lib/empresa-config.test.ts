import { describe, expect, it } from "vitest";
import {
  apresentacaoEmpresaConfig,
  mapearEmpresaConfig,
  resultadoLeituraEmpresaConfig,
  validarNomeEmpresa,
} from "./empresa-config";

describe("dados da empresa", () => {
  it("erro de leitura não vira configuração vazia", () => {
    const resultado = resultadoLeituraEmpresaConfig(null, { message: "permission denied" });
    if (resultado.ok === true) throw new Error("erro de leitura virou sucesso");
    expect(resultado.erro).toContain("não foram apagados");
    expect(resultado.erro).not.toContain("permission denied");
  });

  it("consulta com sucesso e sem linha é vazio legítimo", () => {
    const resultado = resultadoLeituraEmpresaConfig(null, null);
    if (resultado.ok === false) throw new Error("vazio legítimo virou erro");
    expect(resultado.config.nome_empresa).toBe("");
  });

  it("mapeia a linha configurada sem perder campo", () => {
    const config = mapearEmpresaConfig({
      id: "cfg-1",
      nome_empresa: "Agrotechnica",
      responsavel: "Responsável fictício",
      cnpj: "00.000.000/0001-00",
      telefone: "(61) 90000-0000",
      endereco: "Rua fictícia, 1",
      taxa_bancada: 50,
      commission_hidden: false,
    });
    expect(config.nome_empresa).toBe("Agrotechnica");
    expect(config.responsavel).toBe("Responsável fictício");
    expect(config.cnpj).toBe("00.000.000/0001-00");
    expect(config.taxa_bancada).toBe("50");
    expect(config.commission_hidden).toBe(false);
  });

  it("nome vazio bloqueia salvar por cima", () => {
    expect(validarNomeEmpresa("")).toBeTruthy();
    expect(validarNomeEmpresa("   ")).toBeTruthy();
    expect(validarNomeEmpresa("Agrotechnica")).toBeUndefined();
  });

  it("empresa resolvendo mostra carregando, nunca o erro antes do conteúdo", () => {
    expect(apresentacaoEmpresaConfig({
      orgLoading: true, configLoading: false, temConfigCarregada: false, erro: "empresa não identificada",
    })).toEqual({ loading: true, error: null });
    expect(apresentacaoEmpresaConfig({
      orgLoading: false, configLoading: true, temConfigCarregada: false, erro: "falha antiga",
    })).toEqual({ loading: true, error: null });
  });

  it("erro só depois que a resolução termina sem carregar", () => {
    expect(apresentacaoEmpresaConfig({
      orgLoading: false, configLoading: false, temConfigCarregada: false, erro: "falha de leitura",
    })).toEqual({ loading: false, error: "falha de leitura" });
  });

  it("recarga com dado já carregado preserva a tela, sem esqueleto nem erro", () => {
    expect(apresentacaoEmpresaConfig({
      orgLoading: true, configLoading: true, temConfigCarregada: true, erro: "falha na recarga",
    })).toEqual({ loading: false, error: null });
  });
});
