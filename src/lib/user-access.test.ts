import { describe, expect, it } from "vitest";
import {
  orgAccessDecision,
  userAccessDecision,
  verificarAcessoUsuario,
  type UserAccessAdmin,
  type UserAccessQueryBuilder,
} from "../../supabase/functions/_shared/user-access";

const base = {
  roles: ["tecnico"],
  blockedHrefs: [] as string[],
  orgStatus: "active",
  trialEndsAt: null,
};

describe("gate de acesso do usuário no servidor", () => {
  it("consulta não executa ação de cobranças", () => {
    const d = userAccessDecision(
      { ...base, roles: ["consulta"] },
      { allowedRoles: ["admin", "tecnico"], href: "/cobrancas" },
    );
    expect(d.allowed).toBe(false);
  });

  it("técnico com a tela bloqueada na árvore não executa pela API", () => {
    const d = userAccessDecision(
      { ...base, blockedHrefs: ["/cobrancas"] },
      { allowedRoles: ["admin", "tecnico"], href: "/cobrancas" },
    );
    expect(d.allowed).toBe(false);
    expect(d.message).toContain("administrador");
  });

  it("admin nunca é barrado pela árvore de bloqueio", () => {
    const d = userAccessDecision(
      { ...base, roles: ["admin"], blockedHrefs: ["/cobrancas", "/financeiro"] },
      { allowedRoles: ["admin", "tecnico"], href: "/cobrancas" },
    );
    expect(d.allowed).toBe(true);
  });

  it("técnico liberado executa", () => {
    expect(
      userAccessDecision(base, { allowedRoles: ["admin", "tecnico"], href: "/cobrancas" }).allowed,
    ).toBe(true);
  });

  it("empresa bloqueada ou cancelada não opera função sensível", () => {
    expect(orgAccessDecision("blocked", null).allowed).toBe(false);
    expect(orgAccessDecision("canceled", null).allowed).toBe(false);
    expect(orgAccessDecision("active", null).allowed).toBe(true);
  });

  it("trial vencido bloqueia mesmo sem a rotina ter rodado; trial vigente libera", () => {
    const now = new Date("2026-12-28T12:00:00Z");
    expect(orgAccessDecision("trial", "2026-12-20T00:00:00Z", now).allowed).toBe(false);
    expect(orgAccessDecision("trial", "2027-01-05T00:00:00Z", now).allowed).toBe(true);
  });

  it("verificarAcessoUsuario lê papéis, bloqueios e status e nega sem permissão", async () => {
    const rows: Record<string, unknown> = {
      user_roles: [{ role: "consulta" }],
      user_permissions: { rotas_bloqueadas: [] },
      organizations: { status: "active", trial_ends_at: null },
    };
    const admin: UserAccessAdmin = {
      from(table: string) {
        const builder = {
          select: () => builder,
          eq: () => builder,
          maybeSingle: async () => ({ data: rows[table], error: null }),
          then: (resolve: (v: { data: unknown; error: null }) => unknown) =>
            Promise.resolve({ data: rows[table], error: null }).then(resolve),
        };
        return builder as unknown as UserAccessQueryBuilder;
      },
    };
    const d = await verificarAcessoUsuario(admin, "u1", "org1", {
      allowedRoles: ["admin", "tecnico"],
      href: "/fiscal/nfe/venda",
    });
    expect(d.allowed).toBe(false);
  });

  it("erro de banco lança (falha fechado, nunca libera)", async () => {
    const admin: UserAccessAdmin = {
      from() {
        const builder = {
          select: () => builder,
          eq: () => builder,
          maybeSingle: async () => ({ data: null, error: { message: "boom" } }),
          then: (resolve: (v: { data: null; error: { message: string } }) => unknown) =>
            Promise.resolve({ data: null, error: { message: "boom" } }).then(resolve),
        };
        return builder as unknown as UserAccessQueryBuilder;
      },
    };
    await expect(
      verificarAcessoUsuario(admin, "u1", "org1", { allowedRoles: ["admin"] }),
    ).rejects.toThrow();
  });
});
