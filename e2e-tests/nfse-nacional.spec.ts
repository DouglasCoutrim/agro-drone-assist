import { test, expect } from "@playwright/test";
import {
  buildPayloadNacional,
  tributacaoIss,
  validarNfseNacional,
} from "../supabase/functions/_shared/nfse-nacional.ts";
import { padraoNotaNfse, rotaNfse } from "../supabase/functions/_shared/focus-nfe.ts";

/**
 * Regressão do contrato da NFS-e Nacional (Emissor Nacional / DPS, Focus `/v2/nfsen`).
 * São funções puras do módulo compartilhado das Edge Functions: rodam no worker do Playwright.
 */

const configBase = {
  nfse_habilitado: true,
  cnpj: "12.345.678/0001-95",
  codigo_municipio: "3550308",
  inscricao_municipal: "123456",
  regime_tributario: 1,
  mei: false,
  nfse_regime_especial_tributacao: "0",
  nfse_natureza_operacao: "1",
  nfse_codigo_tributacao_nacional: "071601",
  nfse_codigo_tributario_municipio: "140",
  nfse_codigo_nbs: "1.1901.10.00",
  nfse_codigo_indop: "100301",
  nfse_ibs_cbs_class_trib: "000001",
  nfse_ibs_cbs_cst: "000",
  informacoes_complementares: "",
};

const osBase = {
  numero: "OS-1001",
  clientes: {
    nome: "Fazenda Boa Vista",
    cpf_cnpj: "123.456.789-09",
    email: "fiscal@fazenda.com",
    telefone: "(11) 99999-0000",
    endereco: "",
    numero: "",
    complemento: "",
    bairro: "",
    codigo_municipio: "",
    cep: "",
  },
};

const srvBase = {
  valor_servicos: 1500,
  aliquota: 5,
  iss_retido: false,
  discriminacao: "Pulverização agrícola com drone",
  item_lista_servico: "07.16",
  codigo_tributario_municipio: "140",
  codigo_tributacao_nacional: "071601",
};

test.describe("payload da NFS-e Nacional (DPS)", () => {
  test("prestador ME/EPP do Simples envia opção 3, município IBGE numérico e DPS informada", () => {
    const p = buildPayloadNacional(configBase, osBase, srvBase, 1, 7) as Record<string, any>;
    expect(p.serie_dps).toBe(1);
    expect(p.numero_dps).toBe(7);
    expect(p.emitente_dps).toBe(1);
    expect(p.finalidade_emissao).toBe(0);
    expect(p.codigo_municipio_emissora).toBe(3550308);
    expect(p.codigo_municipio_prestacao).toBe("3550308");
    expect(p.cnpj_prestador).toBe("12345678000195");
    expect(p.inscricao_municipal_prestador).toBe("123456");
    expect(p.codigo_opcao_simples_nacional).toBe("3");
    expect(p.regime_especial_tributacao).toBe("0");
    expect(p.codigo_tributacao_nacional_iss).toBe("071601");
    expect(p.codigo_nbs).toBe("119011000");
    expect(p.codigo_indicador_operacao).toBe("100301");
    expect(p.ibs_cbs_classificacao_tributaria).toBe("000001");
    expect(p.ibs_cbs_situacao_tributaria).toBe("000");
    expect(p.data_emissao).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}-03:00$/);
    expect(p.data_competencia).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  test("MEI envia opção 2 e não optante envia opção 1", () => {
    const mei = buildPayloadNacional({ ...configBase, mei: true }, osBase, srvBase, 1, 1) as Record<string, any>;
    expect(mei.codigo_opcao_simples_nacional).toBe("2");
    const normal = buildPayloadNacional({ ...configBase, regime_tributario: 3 }, osBase, srvBase, 1, 1) as Record<string, any>;
    expect(normal.codigo_opcao_simples_nacional).toBe("1");
  });

  test("tomador pessoa física usa cpf_tomador e omite endereço não preenchido", () => {
    const p = buildPayloadNacional(configBase, osBase, srvBase, 1, 1) as Record<string, any>;
    expect(p.cpf_tomador).toBe("12345678909");
    expect(p.cnpj_tomador).toBeUndefined();
    expect(p.razao_social_tomador).toBe("Fazenda Boa Vista");
    expect(p.telefone_tomador).toBe("11999990000");
    expect(p.logradouro_tomador).toBeUndefined();
    expect(p.codigo_municipio_tomador).toBeUndefined();
    expect(p.cep_tomador).toBeUndefined();
  });

  test("tomador pessoa jurídica usa cnpj_tomador", () => {
    const os = { ...osBase, clientes: { ...osBase.clientes, cpf_cnpj: "98.765.432/0001-10" } };
    const p = buildPayloadNacional(configBase, os, srvBase, 1, 1) as Record<string, any>;
    expect(p.cnpj_tomador).toBe("98765432000110");
    expect(p.cpf_tomador).toBeUndefined();
  });

  test("cTribMun só é enviado com 3 dígitos (valor municipal legado de 4 dígitos é ignorado)", () => {
    const com3 = buildPayloadNacional(configBase, osBase, srvBase, 1, 1) as Record<string, any>;
    expect(com3.codigo_tributacao_municipal_iss).toBe("140");
    const legado = buildPayloadNacional(configBase, osBase, { ...srvBase, codigo_tributario_municipio: "1401" }, 1, 1) as Record<string, any>;
    expect(legado.codigo_tributacao_municipal_iss).toBeUndefined();
  });

  test("tributacao_iss segue a tabela nacional (1 a 4)", () => {
    expect(tributacaoIss("1")).toBe(1);
    expect(tributacaoIss("2")).toBe(2);
    expect(tributacaoIss("3")).toBe(3);
    expect(tributacaoIss("4")).toBe(4);
    expect(tributacaoIss(undefined)).toBe(1);
  });

  test("ISS retido vira tipo_retencao_iss 2 e a alíquota não vai no payload", () => {
    const p = buildPayloadNacional(configBase, osBase, { ...srvBase, iss_retido: true }, 1, 1) as Record<string, any>;
    expect(p.tipo_retencao_iss).toBe(2);
    expect(p.valor_servico).toBe(1500);
    expect(p.aliquota).toBeUndefined();
    expect(p.percentual_aliquota).toBeUndefined();
  });

  test("descrição acima de 1000 caracteres é truncada no limite nacional", () => {
    const p = buildPayloadNacional(configBase, osBase, { ...srvBase, discriminacao: "x".repeat(1200) }, 1, 1) as Record<string, any>;
    expect(p.descricao_servico).toHaveLength(1000);
  });
});

test.describe("validação da NFS-e Nacional", () => {
  test("configuração completa e OS válida não gera problemas", () => {
    expect(validarNfseNacional(configBase, osBase, srvBase)).toEqual([]);
  });

  test("cTribNac ausente ou incompleto bloqueia a emissão", () => {
    const problemas = validarNfseNacional(configBase, osBase, { ...srvBase, codigo_tributacao_nacional: "" });
    expect(problemas.some((m) => m.includes("cTribNac") && m.includes("6 dígitos"))).toBe(true);
  });

  test("discriminação com mais de 1000 caracteres é rejeitada na validação", () => {
    const problemas = validarNfseNacional(configBase, osBase, { ...srvBase, discriminacao: "x".repeat(1001) });
    expect(problemas.some((m) => m.includes("1000 caracteres"))).toBe(true);
  });

  test("correlação 07.16 exige o NBS agrícola 1.1901.10.00", () => {
    const problemas = validarNfseNacional({ ...configBase, nfse_codigo_nbs: "115021000" }, osBase, srvBase);
    expect(problemas.some((m) => m.includes("07.16") && m.includes("1.1901.10.00"))).toBe(true);
  });

  test("tomador sem CPF/CNPJ válido bloqueia a emissão", () => {
    const os = { ...osBase, clientes: { ...osBase.clientes, cpf_cnpj: "123" } };
    const problemas = validarNfseNacional(configBase, os, srvBase);
    expect(problemas.some((m) => m.includes("CPF/CNPJ do tomador"))).toBe(true);
  });

  test("IM e endereço do tomador não são exigidos no padrão nacional", () => {
    const config = { ...configBase, inscricao_municipal: "" };
    const os = { ...osBase, clientes: { ...osBase.clientes, endereco: "", cep: "", codigo_municipio: "" } };
    expect(validarNfseNacional(config, os, srvBase)).toEqual([]);
  });
});

test.describe("rota da NFS-e por nota", () => {
  test("nota nacional usa /v2/nfsen e nota municipal antiga usa /v2/nfse", () => {
    expect(rotaNfse(padraoNotaNfse({ nfse_padrao: "nacional" }, configBase))).toBe("nfsen");
    expect(rotaNfse(padraoNotaNfse({ nfse_padrao: "municipal" }, configBase))).toBe("nfse");
  });

  test("nota sem nfse_padrao cai na configuração e, sem ela, no nacional", () => {
    expect(padraoNotaNfse({}, { nfse_padrao: "municipal" })).toBe("municipal");
    expect(rotaNfse(padraoNotaNfse({}, { nfse_padrao: "municipal" }))).toBe("nfse");
    expect(rotaNfse(padraoNotaNfse({}, {}))).toBe("nfsen");
  });
});
