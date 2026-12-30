import { describe, it, expect } from "vitest";
import {
  getAction,
  listActions,
  validateArgs,
  hashPayload,
  getUserOrg,
} from "../../supabase/functions/_shared/actions.ts";

type QueryCall = { table: string; method: string };

/** Admin fake: registra escritas e devolve linhas configuradas por tabela. */
function mockAdmin(rows: Record<string, any> = {}) {
  const calls: QueryCall[] = [];

  const from = (table: string) => {
    const builder: any = {
      select: () => builder,
      eq: () => builder,
      order: () => builder,
      limit: () => builder,
      maybeSingle: async () => ({ data: rows[table] ?? null, error: null }),
      single: async () => ({ data: rows[table] ?? null, error: null }),
      insert: () => {
        calls.push({ table, method: "insert" });
        return builder;
      },
      update: () => {
        calls.push({ table, method: "update" });
        return builder;
      },
      delete: () => {
        calls.push({ table, method: "delete" });
        return builder;
      },
    };
    return builder;
  };

  return { admin: { from }, calls };
}

const fakeCaller = { rpc: async () => ({ data: null, error: null }) };

const ctxOf = (admin: any, orgId = "org-1", userId = "user-1") => ({
  admin,
  caller: fakeCaller,
  orgId,
  userId,
});

const QUERY_ACTIONS = new Set([
  "listar_clientes",
  "consultar_cliente",
  "listar_fornecedores",
  "listar_produtos_estoque",
  "listar_servicos",
  "consultar_ordens_servico",
  "consultar_vendas",
  "consultar_compras",
  "consultar_contas_receber",
  "consultar_contas_pagar",
  "consultar_financeiro",
  "listar_usuarios",
  "consultar_notas_fiscais",
  "calcular_comissoes",
  "consultar_plano",
  "gerar_relatorio",
  "consultar_indicadores",
]);

describe("catálogo do backend — invariantes de segurança", () => {
  it("toda ação de mutação exige confirmação", () => {
    for (const action of listActions()) {
      if (QUERY_ACTIONS.has(action.name)) {
        expect(action.requiresConfirmation, action.name).toBe(false);
      } else {
        expect(action.requiresConfirmation, action.name).toBe(true);
      }
    }
  });

  it("ações destrutivas/estornáveis exigem confirmação reforçada", () => {
    const criticas = ["cancelar_recebimento", "estornar_lancamento", "cancelar_os", "cancelar_venda", "excluir_registro"];
    for (const name of criticas) {
      expect(getAction(name)?.requiresTypedConfirmation, name).toBe(true);
    }
  });

  it("ações críticas têm risco elevado", () => {
    for (const action of listActions()) {
      if (action.requiresTypedConfirmation) {
        expect(["financial", "fiscal", "critical"]).toContain(action.risk);
      }
    }
  });

  it("toda ação declara acesso igual ao da tela (href, papéis, operação)", () => {
    for (const action of listActions()) {
      expect(action.access.href.startsWith("/"), action.name).toBe(true);
      expect(action.access.roles.length, action.name).toBeGreaterThan(0);
      if (QUERY_ACTIONS.has(action.name)) {
        expect(action.access.operation, action.name).toBe("leitura");
      } else {
        // Consulta nunca muta pelo Copiloto.
        expect(action.access.roles, action.name).not.toContain("consulta");
      }
    }
  });

  it("nenhuma ação usa as flags legadas acesso_* como permissão", () => {
    for (const action of listActions()) {
      expect(action.permission.startsWith("acesso_"), action.name).toBe(false);
    }
  });
});

describe("validateArgs (backend)", () => {
  it("rejeita parâmetro desconhecido", () => {
    const result = validateArgs({ nome: { type: "string", required: true } }, { nome: "x", hack: "y" });
    expect(result.ok).toBe(false);
  });

  it("rejeita argumento não-objeto", () => {
    expect(validateArgs({}, null).ok).toBe(false);
    expect(validateArgs({}, ["x"]).ok).toBe(false);
  });

  it("rejeita tipo incorreto e obrigatório ausente", () => {
    const schema = { valor: { type: "number" as const, required: true } };
    expect(validateArgs(schema, { valor: "10" }).ok).toBe(false);
    expect(validateArgs(schema, {}).ok).toBe(false);
    expect(validateArgs(schema, { valor: 10 }).ok).toBe(true);
  });

  it("respeita mínimo numérico", () => {
    const schema = { valor: { type: "number" as const, min: 0.01 } };
    expect(validateArgs(schema, { valor: 0 }).ok).toBe(false);
    expect(validateArgs(schema, { valor: 0.01 }).ok).toBe(true);
  });

  it("remove campos vazios opcionais", () => {
    const schema = { nome: { type: "string" as const, required: true }, email: { type: "string" as const } };
    const result = validateArgs(schema, { nome: "Ana", email: "" }) as any;
    expect(result.ok).toBe(true);
    expect(result.data).not.toHaveProperty("email");
  });
});

describe("hashPayload", () => {
  it("é determinístico para o mesmo payload", async () => {
    const a = await hashPayload({ cliente_id: "123", valor: 10 });
    const b = await hashPayload({ cliente_id: "123", valor: 10 });
    expect(a).toBe(b);
  });

  it("muda quando o payload muda", async () => {
    const a = await hashPayload({ cliente_id: "123", valor: 10 });
    const b = await hashPayload({ cliente_id: "123", valor: 11 });
    expect(a).not.toBe(b);
  });
});

describe("getUserOrg", () => {
  it("retorna a organização do perfil da sessão", async () => {
    const { admin } = mockAdmin({ profiles: { organization_id: "org-abc" } });
    await expect(getUserOrg(admin, "user-1")).resolves.toBe("org-abc");
  });

  it("falha quando o usuário não tem organização", async () => {
    const { admin } = mockAdmin({});
    await expect(getUserOrg(admin, "user-1")).rejects.toThrow();
  });
});

describe("previews — nunca alteram dados", () => {
  it("prévia de criar_cliente não chama insert/update/delete", async () => {
    const { admin, calls } = mockAdmin();
    const action = getAction("criar_cliente")!;
    const preview = await action.preview({ nome: "Maria", telefone: "11999999999" }, ctxOf(admin));
    expect(calls).toEqual([]);
    expect(preview.summary.Nome).toBe("Maria");
  });

  it("prévia de registrar_recebimento não escreve e traz aviso quando OS cancelada", async () => {
    const { admin, calls } = mockAdmin({ ordens_servico: { numero: "OS-100", status: "cancelada" } });
    const action = getAction("registrar_recebimento")!;
    const preview = await action.preview({ os_id: "os-1", valor: 200 }, ctxOf(admin));
    expect(calls).toEqual([]);
    expect(preview.summary.OS).toBe("OS-100");
    expect(preview.warnings.join(" ")).toMatch(/cancelada/i);
  });

  it("prévia de cancelar_recebimento alerta operação irreversível", async () => {
    const { admin, calls } = mockAdmin({
      contas_receber: { descricao: "OS 1", valor_recebido: 100, saldo: 0 },
    });
    const action = getAction("cancelar_recebimento")!;
    const preview = await action.preview({ conta_id: "c1", motivo: "erro" }, ctxOf(admin));
    expect(calls).toEqual([]);
    expect(preview.warnings.length).toBeGreaterThan(0);
  });

  it("prévia de criar_ordem_servico falha com cliente de outra organização/inexistente", async () => {
    const { admin, calls } = mockAdmin({});
    const action = getAction("criar_ordem_servico")!;
    await expect(
      action.preview({ cliente_id: "c-de-outra-org", descricao_problema: "hélice" }, ctxOf(admin)),
    ).rejects.toThrow(/Não encontrei esse cliente/);
    expect(calls).toEqual([]);
  });

  it("prévia de excluir_registro rejeita tabela fora da lista permitida", async () => {
    const { admin } = mockAdmin();
    const action = getAction("excluir_registro")!;
    await expect(
      action.preview({ tabela: "organizations", registro_id: "x" }, ctxOf(admin)),
    ).rejects.toThrow(/não pode ser excluído/);
  });
});
