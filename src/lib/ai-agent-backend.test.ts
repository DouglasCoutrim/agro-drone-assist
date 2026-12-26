import { describe, it, expect } from "vitest";
import {
  getAction,
  listActions,
  validateArgs,
  hashPayload,
  getUserOrg,
  checkPermission,
  checkPlanLimit,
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

  it("ações de consulta não declaram permissões de mutação", () => {
    for (const action of listActions()) {
      if (QUERY_ACTIONS.has(action.name)) {
        expect(action.permission.startsWith("acesso_"), action.name).toBe(true);
      }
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

describe("checkPermission", () => {
  it("usa os padrões do app quando não há linha em user_permissions", async () => {
    const { admin } = mockAdmin({});
    await expect(checkPermission(admin, "u1", "acesso_clientes")).resolves.toBe(true);
    await expect(checkPermission(admin, "u1", "acesso_financeiro")).resolves.toBe(false);
  });

  it("respeita a linha de permissões do usuário", async () => {
    const { admin } = mockAdmin({ user_permissions: { acesso_financeiro: true } });
    await expect(checkPermission(admin, "u1", "recebimento.registrar")).resolves.toBe(true);
  });

  it("mapeia permissões de ação para a coluna correta", async () => {
    const { admin } = mockAdmin({ user_permissions: { acesso_financeiro: false, acesso_os: true } });
    await expect(checkPermission(admin, "u1", "os.cancelar")).resolves.toBe(true);
    await expect(checkPermission(admin, "u1", "venda.cancelar")).resolves.toBe(false);
  });

  it("nega permissão desconhecida", async () => {
    const { admin } = mockAdmin({});
    await expect(checkPermission(admin, "u1", "root.acesso_total")).resolves.toBe(false);
  });
});

describe("checkPlanLimit", () => {
  it("bloqueia organização com status blocked", async () => {
    const { admin } = mockAdmin({ organizations: { status: "blocked", blocked_at: null, active: true } });
    const res = await checkPlanLimit(admin, "org-1");
    expect(res.ok).toBe(false);
  });

  it("libera organização ativa", async () => {
    const { admin } = mockAdmin({ organizations: { status: "active", blocked_at: null, active: true } });
    const res = await checkPlanLimit(admin, "org-1");
    expect(res.ok).toBe(true);
  });

  it("bloqueia quando a organização não existe", async () => {
    const { admin } = mockAdmin({});
    const res = await checkPlanLimit(admin, "org-inexistente");
    expect(res.ok).toBe(false);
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
    ).rejects.toThrow(/Cliente não encontrado/);
    expect(calls).toEqual([]);
  });

  it("prévia de excluir_registro rejeita tabela fora da lista permitida", async () => {
    const { admin } = mockAdmin();
    const action = getAction("excluir_registro")!;
    await expect(
      action.preview({ tabela: "organizations", registro_id: "x" }, ctxOf(admin)),
    ).rejects.toThrow(/não permitida/);
  });
});
