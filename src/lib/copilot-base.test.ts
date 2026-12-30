import { describe, it, expect } from "vitest";
import {
  getAction,
  listActions,
  deriveIdempotencyKey,
  pendingReuseDecision,
} from "../../supabase/functions/_shared/actions.ts";
import {
  decideCopilotAccess,
  type CopilotAccessContext,
} from "../../supabase/functions/_shared/copilot-access.ts";
import {
  resolveEntity,
  resolveActionEntities,
  resolveSaleItems,
} from "../../supabase/functions/_shared/copilot-entities.ts";
import { ACTION_REGISTRY, getMissingFields } from "./ai-agent-actions";

/**
 * Lote 1 do Copiloto operador: permissão igual à tela, resolução sem UUID,
 * prévia fiel e idempotência. Regressões que estes testes travam:
 * bloquear Financeiro na tela e o Copiloto continuar executando; consulta
 * mutando; pedir UUID ao usuário; prévia sem itens/total; duplicar mutação
 * em retry/duplo toque.
 */

const ctxBase: CopilotAccessContext = {
  roles: ["tecnico"],
  blockedHrefs: [],
  orgStatus: "active",
  trialEndsAt: null,
  isVip: false,
  cortesiaAte: null,
  planFeatures: ["contas_receber", "contas_pagar"],
  maxOsPerMonth: 100,
};

describe("permissão igual à da tela", () => {
  it("tela Financeiro bloqueada bloqueia o Copiloto (regressão das flags acesso_*)", () => {
    const ctx = { ...ctxBase, blockedHrefs: ["/financeiro"] };
    const decisao = decideCopilotAccess(ctx, getAction("consultar_financeiro")!.access);
    expect(decisao.allowed).toBe(false);
    expect(decisao.reason).toBe("tela_bloqueada");
    expect(decisao.message).not.toMatch(/acesso_|financeiro\.read/);
  });

  it("Copiloto bloqueado na árvore fecha todas as ações para não-admin", () => {
    const ctx = { ...ctxBase, blockedHrefs: ["/copiloto"] };
    expect(decideCopilotAccess(ctx, getAction("listar_clientes")!.access).allowed).toBe(false);
    expect(decideCopilotAccess(ctx, getAction("criar_cliente")!.access).allowed).toBe(false);
  });

  it("admin passa pela tela bloqueada, igual à tela", () => {
    const ctx = { ...ctxBase, roles: ["admin"], blockedHrefs: ["/financeiro"] };
    expect(decideCopilotAccess(ctx, getAction("consultar_financeiro")!.access).allowed).toBe(true);
  });

  it("consulta lê, mas não muta", () => {
    const ctx = { ...ctxBase, roles: ["consulta"] };
    expect(decideCopilotAccess(ctx, getAction("listar_clientes")!.access).allowed).toBe(true);
    const mutacao = decideCopilotAccess(ctx, getAction("criar_cliente")!.access);
    expect(mutacao.allowed).toBe(false);
    expect(mutacao.reason).toBe("papel");
  });

  it("técnico não acessa área de admin (equipe, comissões, assinatura, exclusão)", () => {
    for (const name of ["listar_usuarios", "calcular_comissoes", "alterar_comissao", "consultar_plano", "excluir_registro"]) {
      expect(decideCopilotAccess(ctxBase, getAction(name)!.access).allowed, name).toBe(false);
    }
  });

  it("recurso fora do plano barra contas a receber/pagar com mensagem de upgrade", () => {
    const ctx = { ...ctxBase, planFeatures: [] as CopilotAccessContext["planFeatures"] };
    const decisao = decideCopilotAccess(ctx, getAction("criar_conta_receber")!.access);
    expect(decisao.allowed).toBe(false);
    expect(decisao.reason).toBe("plano");
  });

  it("empresa bloqueada/cancelada/trial vencido barra consulta e mutação; VIP é isenta", () => {
    const bloqueada = { ...ctxBase, orgStatus: "blocked" };
    expect(decideCopilotAccess(bloqueada, getAction("listar_clientes")!.access).allowed).toBe(false);
    expect(decideCopilotAccess(bloqueada, getAction("criar_cliente")!.access).allowed).toBe(false);
    const trial = { ...ctxBase, orgStatus: "trial", trialEndsAt: "2020-01-01T00:00:00Z" };
    expect(decideCopilotAccess(trial, getAction("listar_clientes")!.access).allowed).toBe(false);
    const vip = { ...bloqueada, isVip: true };
    expect(decideCopilotAccess(vip, getAction("criar_cliente")!.access).allowed).toBe(true);
  });

  it("catálogo oferecido e executor usam a mesma decisão", () => {
    const ctx = { ...ctxBase, blockedHrefs: ["/financeiro", "/contas-receber"] };
    const oferecidas = listActions().filter((a) => decideCopilotAccess(ctx, a.access).allowed);
    expect(oferecidas.map((a) => a.name)).not.toContain("consultar_financeiro");
    expect(oferecidas.map((a) => a.name)).not.toContain("criar_conta_receber");
    expect(oferecidas.map((a) => a.name)).toContain("criar_ordem_servico");
  });
});

/** Admin fake com linhas por tabela e filtros eq/or/ilike simplificados. */
function mockAdmin(tabelas: Record<string, any[]>) {
  const from = (table: string) => {
    let rows = [...(tabelas[table] ?? [])];
    const builder: any = {
      select: () => builder,
      eq: (col: string, val: any) => {
        rows = rows.filter((r) => String(r[col]) === String(val));
        return builder;
      },
      or: (filter: string) => {
        const clauses = filter.split(",").map((c) => {
          const [col, , ...rest] = c.split(".");
          return { col, term: rest.join(".").replace(/%/g, "").toLowerCase() };
        });
        rows = rows.filter((r) =>
          clauses.some(({ col, term }) => String(r[col] ?? "").toLowerCase().includes(term)),
        );
        return builder;
      },
      limit: (n: number) => {
        rows = rows.slice(0, n);
        return builder;
      },
      maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
      then: (resolve: any) => resolve({ data: rows, error: null }),
    };
    return builder;
  };
  return { from };
}

const ORG = "org-1";
const clienteMaria = {
  id: "11111111-1111-4111-8111-111111111111",
  organization_id: ORG,
  nome: "Maria Silva",
  telefone: "(11) 98765-4321",
  cpf_cnpj: "123.456.789-09",
  cidade: "Cristalina",
  estado: "GO",
};
const clienteMariaOutra = {
  ...clienteMaria,
  id: "22222222-2222-4222-8222-222222222222",
  nome: "Maria Souza",
  telefone: "(11) 91234-5678",
  cpf_cnpj: "987.654.321-00",
};

describe("resolução de entidade sem UUID", () => {
  it("resolve cliente por nome exato mesmo havendo outra Maria parcial", async () => {
    const admin = mockAdmin({ clientes: [clienteMaria, clienteMariaOutra] });
    const res = await resolveEntity(admin, ORG, "cliente", "Maria Silva");
    expect(res).toEqual({ status: "resolved", id: clienteMaria.id, label: "Maria Silva" });
  });

  it("nome ambíguo devolve candidatos para desambiguação, sem chute", async () => {
    const admin = mockAdmin({ clientes: [clienteMaria, clienteMariaOutra] });
    const res = await resolveEntity(admin, ORG, "cliente", "Maria");
    expect(res.status).toBe("ambiguous");
    if (res.status === "ambiguous") {
      expect(res.candidates).toHaveLength(2);
      expect(res.candidates[0].detail).toContain("4321");
    }
  });

  it("resolve por telefone só com dígitos e por documento", async () => {
    const admin = mockAdmin({ clientes: [clienteMaria, clienteMariaOutra] });
    const porTelefone = await resolveEntity(admin, ORG, "cliente", "11987654321");
    expect(porTelefone.status).toBe("resolved");
    const porDocumento = await resolveEntity(admin, ORG, "cliente", "12345678909");
    expect(porDocumento.status).toBe("resolved");
  });

  it("não encontra em outra organização (tenant)", async () => {
    const admin = mockAdmin({ clientes: [{ ...clienteMaria, organization_id: "outra-org" }] });
    const res = await resolveEntity(admin, ORG, "cliente", "Maria Silva");
    expect(res.status).toBe("not_found");
  });

  it("resolve OS pelo número falado, com ou sem prefixo", async () => {
    const admin = mockAdmin({
      ordens_servico: [
        { id: "os-uuid-1", organization_id: ORG, numero: "OS-00123", status: "recebido", valor_final: 300, modelo_equipamento: "Drone X" },
      ],
    });
    const res = await resolveEntity(admin, ORG, "ordem_servico", "123");
    expect(res.status).toBe("resolved");
  });

  it("ação resolve referência e contexto da tela; faltante obrigatório é legível", async () => {
    const admin = mockAdmin({ clientes: [clienteMaria] });
    const fields = getAction("criar_ordem_servico")!.entityFields;
    const porRef = await resolveActionEntities(admin, ORG, fields, {
      cliente_ref: "Maria Silva",
      descricao_problema: "hélice",
    });
    expect(porRef.status).toBe("ok");
    if (porRef.status === "ok") {
      expect(porRef.args.cliente_id).toBe(clienteMaria.id);
      expect(porRef.args).not.toHaveProperty("cliente_ref");
    }

    const cancelar = getAction("cancelar_os")!.entityFields;
    const pelaTela = await resolveActionEntities(admin, ORG, cancelar, {}, {
      entity: "ordem_servico",
      recordId: "os-da-tela",
    });
    expect(pelaTela.status).toBe("ok");
    if (pelaTela.status === "ok") expect(pelaTela.args.os_id).toBe("os-da-tela");

    const faltante = await resolveActionEntities(admin, ORG, cancelar, {});
    expect(faltante).toEqual({ status: "missing", labels: ["Ordem de serviço"] });
  });

  it("itens de venda pelo nome resolvem para o catálogo; ambíguo pergunta", async () => {
    const admin = mockAdmin({
      itens_estoque: [
        { id: "prod-1", organization_id: ORG, codigo: "F01", descricao: "Filtro de óleo", quantidade: 5, preco_venda: 40 },
        { id: "prod-2", organization_id: ORG, codigo: "F02", descricao: "Filtro de ar", quantidade: 3, preco_venda: 30 },
      ],
      servicos: [],
    });
    const ok = await resolveSaleItems(admin, ORG, [{ nome_produto: "Filtro de óleo", quantidade: 2 }]);
    expect(ok.status).toBe("ok");
    if (ok.status === "ok") expect(ok.itens[0].produto_id).toBe("prod-1");

    const ambiguo = await resolveSaleItems(admin, ORG, [{ nome_produto: "Filtro", quantidade: 1 }]);
    expect(ambiguo.status).toBe("ambiguous");

    const manual = await resolveSaleItems(admin, ORG, [{ nome_produto: "Peça avulsa", quantidade: 1, preco_unitario: 10 }]);
    expect(manual.status).toBe("ok");
    if (manual.status === "ok") expect(manual.itens[0].produto_id).toBeUndefined();
  });
});

describe("idempotência", () => {
  it("mesmo pedido gera a mesma chave; payload ou dia diferente muda", async () => {
    const agora = new Date("2026-12-30T12:00:00-03:00");
    const a = await deriveIdempotencyKey(ORG, "u1", "criar_cliente", { nome: "Maria", telefone: "1" }, agora);
    const b = await deriveIdempotencyKey(ORG, "u1", "criar_cliente", { telefone: "1", nome: "Maria" }, agora);
    const c = await deriveIdempotencyKey(ORG, "u1", "criar_cliente", { nome: "Maria", telefone: "2" }, agora);
    const amanha = await deriveIdempotencyKey(
      ORG, "u1", "criar_cliente", { nome: "Maria", telefone: "1" },
      new Date("2026-12-31T12:00:00-03:00"),
    );
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).not.toBe(amanha);
  });

  it("decisão de reaproveitamento por status da pendente", () => {
    expect(pendingReuseDecision(null)).toBe("create");
    expect(pendingReuseDecision({ status: "awaiting_confirmation" })).toBe("reuse_preview");
    expect(pendingReuseDecision({ status: "confirmed" })).toBe("in_progress");
    expect(pendingReuseDecision({ status: "executing" })).toBe("in_progress");
    expect(pendingReuseDecision({ status: "executed" })).toBe("already_executed");
    expect(pendingReuseDecision({ status: "cancelled" })).toBe("create");
    expect(pendingReuseDecision({ status: "failed" })).toBe("create");
  });
});

describe("prévia fiel", () => {
  const ctxOf = (admin: any) => ({ admin, caller: { rpc: async () => ({ data: null, error: null }) }, orgId: ORG, userId: "u1" });

  it("venda mostra itens, preço do catálogo e total", async () => {
    const admin = mockAdmin({
      itens_estoque: [
        { id: "prod-1", organization_id: ORG, descricao: "Filtro de óleo", preco_venda: 40, quantidade: 5 },
      ],
      clientes: [clienteMaria],
    });
    const preview = await getAction("criar_venda")!.preview(
      {
        cliente_id: clienteMaria.id,
        itens: JSON.stringify([{ produto_id: "prod-1", quantidade: 2, preco_unitario: 999 }]),
        forma_pagamento: "pix",
      },
      ctxOf(admin),
    );
    expect(preview.summary.Cliente).toBe("Maria Silva");
    expect(preview.summary.Itens.join(" ")).toContain("Filtro de óleo");
    expect(preview.summary.Total).toBe(80);
  });

  it("atualizar cliente mostra antes → depois", async () => {
    const admin = mockAdmin({ clientes: [clienteMaria] });
    const preview = await getAction("atualizar_cliente")!.preview(
      { cliente_id: clienteMaria.id, telefone: "(11) 90000-0000", cidade: "Luziânia" },
      ctxOf(admin),
    );
    expect(preview.summary.Telefone).toContain("→");
    expect(preview.summary.Telefone).toContain("4321");
    expect(preview.summary.Cidade).toContain("Luziânia");
  });

  it("excluir mostra o registro pelo nome, nunca UUID cru", async () => {
    const admin = mockAdmin({ clientes: [clienteMaria] });
    const preview = await getAction("excluir_registro")!.preview(
      { tabela: "clientes", registro_id: clienteMaria.id },
      ctxOf(admin),
    );
    expect(preview.summary.Registro).toBe("Maria Silva");
    expect(JSON.stringify(preview.summary)).not.toContain(clienteMaria.id);
  });

  it("orçamento mostra itens e avisa divergência com o valor", async () => {
    const admin = mockAdmin({ clientes: [clienteMaria] });
    const preview = await getAction("criar_orcamento")!.preview(
      {
        cliente_id: clienteMaria.id,
        descricao: "Revisão",
        valor: 500,
        itens: JSON.stringify([{ nome_produto: "Hélice", quantidade: 2, preco_unitario: 100 }]),
      },
      ctxOf(admin),
    );
    expect(preview.summary.Itens.join(" ")).toContain("Hélice");
    expect(preview.warnings.join(" ")).toMatch(/não bate/);
  });
});

describe("paridade front × backend", () => {
  it("mesmas ações, risco, confirmação e permissão semântica", () => {
    const backend = listActions();
    expect(Object.keys(ACTION_REGISTRY).sort()).toEqual(backend.map((a) => a.name).sort());
    for (const action of backend) {
      const front = ACTION_REGISTRY[action.name];
      expect(front.risk, action.name).toBe(action.risk);
      expect(front.permission, action.name).toBe(action.permission);
      expect(front.requiresConfirmation, action.name).toBe(action.requiresConfirmation);
      expect(Boolean(front.requiresTypedConfirmation), action.name).toBe(
        Boolean(action.requiresTypedConfirmation),
      );
    }
  });

  it("campos de entidade do backend existem no schema do front (id + referência)", () => {
    for (const action of listActions()) {
      for (const field of action.entityFields ?? []) {
        expect(ACTION_REGISTRY[action.name].schema[field.field], `${action.name}.${field.field}`).toBeDefined();
        expect(ACTION_REGISTRY[action.name].schema[field.refField], `${action.name}.${field.refField}`).toBeDefined();
      }
    }
  });

  it("faltante de entidade pede referência legível, nunca ID", () => {
    expect(getMissingFields("cancelar_os", {})).toEqual(["os_ref"]);
    expect(getMissingFields("cancelar_os", { os_ref: "123" })).toEqual([]);
    expect(getMissingFields("criar_ordem_servico", { descricao_problema: "x" })).toEqual(["cliente_ref"]);
  });
});
