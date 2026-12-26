import { describe, it, expect } from "vitest";
import {
  ACTION_REGISTRY,
  getAction,
  listActions,
  getActionsByRisk,
  getActionsRequiringTypedConfirmation,
  validateActionArgs,
  getMissingFields,
  getRiskBadgeProps,
} from "./ai-agent-actions";

/** Lê o erro de um resultado de validação sem depender de narrowing do TS. */
const errorOf = (result: { ok: boolean }): string => (result as unknown as { error: string }).error;
/** Lê os dados de um resultado de validação sem depender de narrowing do TS. */
const dataOf = (result: { ok: boolean }): any => (result as unknown as { data: any }).data;

describe("catálogo de ações", () => {
  it("toda ação declara nome, permissão, risco e schema", () => {
    for (const [key, action] of Object.entries(ACTION_REGISTRY)) {
      expect(action.name).toBe(key);
      expect(action.permission.length).toBeGreaterThan(0);
      expect(["normal", "financial", "fiscal", "critical"]).toContain(action.risk);
      expect(action.label.length).toBeGreaterThan(0);
      expect(action.description.length).toBeGreaterThan(0);
      expect(action.schema).toBeTypeOf("object");
    }
  });

  it("ações de consulta não exigem confirmação", () => {
    const queries = [
      "listar_clientes",
      "consultar_cliente",
      "listar_fornecedores",
      "listar_produtos_estoque",
      "listar_servicos",
      "consultar_ordens_servico",
      "consultar_vendas",
      "consultar_contas_receber",
      "consultar_contas_pagar",
      "consultar_financeiro",
      "listar_usuarios",
      "consultar_notas_fiscais",
      "calcular_comissoes",
      "consultar_plano",
      "gerar_relatorio",
      "consultar_indicadores",
    ];
    for (const name of queries) {
      expect(getAction(name)?.requiresConfirmation).toBe(false);
    }
  });

  it("ações que alteram dados exigem confirmação", () => {
    const mutations = [
      "criar_cliente",
      "atualizar_cliente",
      "criar_fornecedor",
      "criar_produto",
      "criar_servico",
      "criar_ordem_servico",
      "criar_orcamento",
      "criar_venda",
      "criar_pedido_compra",
      "criar_conta_receber",
      "criar_conta_pagar",
      "registrar_recebimento",
      "registrar_pagamento",
      "movimentar_estoque",
      "alterar_comissao",
      "cancelar_recebimento",
      "estornar_lancamento",
      "cancelar_os",
      "cancelar_venda",
      "excluir_registro",
    ];
    for (const name of mutations) {
      expect(getAction(name)?.requiresConfirmation).toBe(true);
    }
  });

  it("ações críticas exigem confirmação digitada CONFIRMAR", () => {
    const typed = [
      "cancelar_recebimento",
      "estornar_lancamento",
      "cancelar_os",
      "cancelar_venda",
      "excluir_registro",
    ];
    for (const name of typed) {
      expect(getAction(name)?.requiresTypedConfirmation).toBe(true);
    }
    expect(getActionsRequiringTypedConfirmation().length).toBe(typed.length);
  });

  it("ações críticas têm risco financeiro ou crítico", () => {
    for (const action of getActionsRequiringTypedConfirmation()) {
      expect(["financial", "fiscal", "critical"]).toContain(action.risk);
    }
  });

  it("filtra ações por nível de risco", () => {
    const criticals = getActionsByRisk("critical");
    expect(criticals.length).toBeGreaterThan(0);
    expect(criticals.every((a) => a.risk === "critical")).toBe(true);
  });

  it("listActions devolve todas as ações do registro", () => {
    expect(listActions().length).toBe(Object.keys(ACTION_REGISTRY).length);
  });

  it("ação desconhecida retorna undefined", () => {
    expect(getAction("acao_que_nao_existe")).toBeUndefined();
  });
});

describe("validateActionArgs", () => {
  it("rejeita ação desconhecida", () => {
    const result = validateActionArgs("acao_que_nao_existe", {});
    expect(result.ok).toBe(false);
  });

  it("rejeita campo obrigatório ausente", () => {
    const result = validateActionArgs("criar_cliente", { nome: "João" });
    expect(result.ok).toBe(false);
    expect(errorOf(result)).toContain("Telefone");
  });

  it("rejeita campo obrigatório vazio", () => {
    const result = validateActionArgs("criar_cliente", { nome: "", telefone: "11999999999" });
    expect(result.ok).toBe(false);
  });

  it("rejeita tipo incorreto", () => {
    const result = validateActionArgs("criar_cliente", { nome: 123, telefone: "11999999999" });
    expect(result.ok).toBe(false);
  });

  it("rejeita parâmetro desconhecido", () => {
    const result = validateActionArgs("criar_cliente", {
      nome: "João",
      telefone: "11999999999",
      campo_inventado: "x",
    });
    expect(result.ok).toBe(false);
    expect(errorOf(result)).toContain("desconhecido");
  });

  it("aceita argumentos válidos e filtra os opcionais", () => {
    const result = validateActionArgs("criar_cliente", {
      nome: "João Silva",
      telefone: "11999999999",
      email: "joao@exemplo.com",
    });
    expect(result.ok).toBe(true);
    const data = dataOf(result);
    expect(data.nome).toBe("João Silva");
    expect(data.telefone).toBe("11999999999");
    expect(data.email).toBe("joao@exemplo.com");
    expect(data).not.toHaveProperty("cidade");
  });

  it("respeita valor mínimo numérico", () => {
    const result = validateActionArgs("criar_conta_pagar", {
      descricao: "Aluguel",
      categoria: "fixo",
      valor: -100,
      data_vencimento: "2025-01-01",
    });
    expect(result.ok).toBe(false);
  });

  it("valida ações sem campos obrigatórios", () => {
    const result = validateActionArgs("listar_usuarios", {});
    expect(result.ok).toBe(true);
  });

  it("valida booleano no tipo correto", () => {
    const result = validateActionArgs("criar_conta_pagar", {
      descricao: "Internet",
      categoria: "fixo",
      valor: 100,
      data_vencimento: "2025-01-01",
      recorrente: "sim",
    });
    expect(result.ok).toBe(false);
  });
});

describe("getMissingFields", () => {
  it("lista todos os campos obrigatórios de uma ação", () => {
    const missing = getMissingFields("criar_cliente", {});
    expect(missing).toEqual(expect.arrayContaining(["nome", "telefone"]));
  });

  it("não lista campos já preenchidos", () => {
    const missing = getMissingFields("criar_cliente", { nome: "João" });
    expect(missing).not.toContain("nome");
    expect(missing).toContain("telefone");
  });

  it("retorna vazio para ação sem obrigatórios", () => {
    expect(getMissingFields("listar_usuarios", {})).toEqual([]);
  });

  it("retorna vazio para ação desconhecida", () => {
    expect(getMissingFields("acao_que_nao_existe", {})).toEqual([]);
  });
});

describe("getRiskBadgeProps", () => {
  it("usa variante destrutiva para risco crítico", () => {
    expect(getRiskBadgeProps("critical").variant).toBe("destructive");
  });

  it("usa variante de alerta para risco financeiro e fiscal", () => {
    expect(getRiskBadgeProps("financial").variant).toBe("warning");
    expect(getRiskBadgeProps("fiscal").variant).toBe("warning");
  });

  it("usa variante padrão para risco normal", () => {
    expect(getRiskBadgeProps("normal").variant).toBe("default");
  });
});
