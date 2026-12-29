import { describe, expect, it } from "vitest";
import {
  deveBloquearPorInadimplencia,
  deveBloquearTrialVencido,
  deveEfetivarCancelamento,
} from "../../supabase/functions/_shared/overdue-tenants";
import { orgAccessDecision, userAccessDecision } from "../../supabase/functions/_shared/user-access";

const hoje = "2026-12-28";
const agora = new Date("2026-12-28T12:00:00Z");

describe("rotina de bloqueio: idempotência e guardas", () => {
  it("bloqueia inadimplente sem fatura paga na competência", () => {
    expect(deveBloquearPorInadimplencia({ status: "active" }, ["2026-12"], new Set(), hoje)).toBe(true);
  });

  it("não bloqueia quem pagou a competência (cobrança duplicada antiga)", () => {
    expect(
      deveBloquearPorInadimplencia({ status: "active" }, ["2026-12"], new Set(["2026-12"]), hoje),
    ).toBe(false);
  });

  it("bloqueia se só parte das competências em aberto foi paga", () => {
    expect(
      deveBloquearPorInadimplencia(
        { status: "active" },
        ["2026-11", "2026-12"],
        new Set(["2026-12"]),
        hoje,
      ),
    ).toBe(true);
  });

  it("segunda execução é no-op: já bloqueada/cancelada não bloqueia de novo", () => {
    expect(deveBloquearPorInadimplencia({ status: "blocked" }, ["2026-12"], new Set(), hoje)).toBe(false);
    expect(deveBloquearPorInadimplencia({ status: "canceled" }, ["2026-12"], new Set(), hoje)).toBe(false);
    expect(
      deveBloquearTrialVencido(
        { status: "blocked", trial_ends_at: "2026-12-20T00:00:00Z" },
        agora,
        hoje,
      ),
    ).toBe(false);
    expect(
      deveEfetivarCancelamento(
        { status: "canceled", cancel_at_period_end: true, next_due_date: "2026-12-20" },
        hoje,
      ),
    ).toBe(false);
  });

  it("VIP e cortesia vigente nunca são bloqueados pela rotina", () => {
    expect(
      deveBloquearPorInadimplencia({ status: "active", is_vip: true }, ["2026-12"], new Set(), hoje),
    ).toBe(false);
    expect(
      deveBloquearPorInadimplencia(
        { status: "active", cortesia_ate: "2027-01-31" },
        ["2026-12"],
        new Set(),
        hoje,
      ),
    ).toBe(false);
    expect(
      deveBloquearTrialVencido(
        { status: "trial", trial_ends_at: "2026-12-20T00:00:00Z", is_vip: true },
        agora,
        hoje,
      ),
    ).toBe(false);
  });

  it("cortesia vencida volta a poder bloquear", () => {
    expect(
      deveBloquearPorInadimplencia(
        { status: "active", cortesia_ate: "2026-12-01" },
        ["2026-12"],
        new Set(),
        hoje,
      ),
    ).toBe(true);
  });

  it("trial vencido bloqueia; trial vigente não", () => {
    expect(
      deveBloquearTrialVencido({ status: "trial", trial_ends_at: "2026-12-27T00:00:00Z" }, agora, hoje),
    ).toBe(true);
    expect(
      deveBloquearTrialVencido({ status: "trial", trial_ends_at: "2027-01-04T00:00:00Z" }, agora, hoje),
    ).toBe(false);
  });

  it("cancelamento só efetiva depois do fim do período pago", () => {
    expect(
      deveEfetivarCancelamento(
        { status: "active", cancel_at_period_end: true, next_due_date: "2026-12-27" },
        hoje,
      ),
    ).toBe(true);
    expect(
      deveEfetivarCancelamento(
        { status: "active", cancel_at_period_end: true, next_due_date: "2027-01-10" },
        hoje,
      ),
    ).toBe(false);
    expect(
      deveEfetivarCancelamento(
        { status: "active", cancel_at_period_end: false, next_due_date: "2026-12-27" },
        hoje,
      ),
    ).toBe(false);
  });
});

describe("gate de empresa bloqueada no servidor", () => {
  it("bloqueada/cancelada/trial vencido não opera função sensível", () => {
    expect(orgAccessDecision("blocked", null, agora).allowed).toBe(false);
    expect(orgAccessDecision("canceled", null, agora).allowed).toBe(false);
    expect(orgAccessDecision("trial", "2026-12-20T00:00:00Z", agora).allowed).toBe(false);
    expect(orgAccessDecision("active", null, agora).allowed).toBe(true);
  });

  it("VIP/cortesia vigente opera mesmo com status atrasado", () => {
    const d = userAccessDecision(
      {
        roles: ["admin"],
        blockedHrefs: [],
        orgStatus: "blocked",
        trialEndsAt: null,
        isVip: true,
      },
      { allowedRoles: ["admin"] },
      agora,
    );
    expect(d.allowed).toBe(true);
    const c = userAccessDecision(
      {
        roles: ["admin"],
        blockedHrefs: [],
        orgStatus: "blocked",
        trialEndsAt: null,
        cortesiaAte: "2027-01-31",
      },
      { allowedRoles: ["admin"] },
      agora,
    );
    expect(c.allowed).toBe(true);
  });
});
