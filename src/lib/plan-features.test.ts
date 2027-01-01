import { describe, expect, it } from "vitest";
import {
  cortesiaAtiva,
  fiscalMonthRangeSaoPaulo,
  fiscalUsageDecision,
  hasPlanFeature,
  planUpgradeMessage,
  resolvePlanFeatures,
} from "../../supabase/functions/_shared/plan-features";

const HOJE = new Date(2026, 11, 28, 12, 0, 0);

describe("gate de recursos por plano", () => {
  it("MEI fica em OS, clientes, orçamentos e recebimento simples", () => {
    const org = { plan: "mei" };
    for (const feature of ["os", "clientes", "orcamentos", "financeiro_basico", "relatorios_basicos", "nfse_assistida"] as const) {
      expect(hasPlanFeature(org, feature, undefined, HOJE)).toBe(true);
    }
    for (const feature of [
      "estoque", "vendas", "financeiro", "contas_receber", "contas_pagar",
      "cobrancas_asaas", "anexos", "checklists", "fiscal_nfse",
    ] as const) {
      expect(hasPlanFeature(org, feature, undefined, HOJE)).toBe(false);
    }
  });

  it("legado com estoque não perde vendas no grandfathering", () => {
    expect(hasPlanFeature(
      { plan: "bronze", plan_features_snapshot: ["os", "estoque"] },
      "vendas", undefined, HOJE,
    )).toBe(true);
    expect(hasPlanFeature({ plan: "bronze" }, "vendas", ["os", "estoque"], HOJE)).toBe(true);
  });

  it("Essencial fica nos recursos básicos da matriz", () => {
    const org = { plan: "bronze" };
    expect(hasPlanFeature(org, "os", undefined, HOJE)).toBe(true);
    expect(hasPlanFeature(org, "financeiro_basico", undefined, HOJE)).toBe(true);
    expect(hasPlanFeature(org, "relatorios_basicos", undefined, HOJE)).toBe(true);
    for (const feature of [
      "financeiro", "contas_receber", "contas_pagar", "cobrancas_asaas",
      "relatorios_financeiros", "anexos", "checklists", "tags",
    ] as const) {
      expect(hasPlanFeature(org, feature, undefined, HOJE)).toBe(false);
    }
  });

  it("Profissional libera financeiro, cobranças, anexos e checklists", () => {
    const org = { plan: "prata" };
    for (const feature of [
      "financeiro", "contas_receber", "contas_pagar", "cobrancas_asaas",
      "relatorios_financeiros", "anexos", "checklists", "tags",
    ] as const) {
      expect(hasPlanFeature(org, feature, undefined, HOJE)).toBe(true);
    }
    expect(hasPlanFeature(org, "relatorios_avancados", undefined, HOJE)).toBe(false);
  });

  it("Escala soma relatórios avançados e suporte prioritário", () => {
    const org = { plan: "ouro" };
    expect(hasPlanFeature(org, "relatorios_avancados", undefined, HOJE)).toBe(true);
    expect(hasPlanFeature(org, "suporte_prioritario", undefined, HOJE)).toBe(true);
    expect(hasPlanFeature(org, "cobrancas_asaas", undefined, HOJE)).toBe(true);
  });

  it("trial segue o plano escolhido, sem painel completo", () => {
    expect(hasPlanFeature({ plan: "prata" }, "cobrancas_asaas", undefined, HOJE)).toBe(true);
    expect(hasPlanFeature({ plan: "bronze" }, "cobrancas_asaas", undefined, HOJE)).toBe(false);
    expect(hasPlanFeature({ plan: "trial" }, "cobrancas_asaas", undefined, HOJE)).toBe(false);
  });

  it("VIP e cortesia ativa nunca são barrados por gate de plano pago", () => {
    expect(hasPlanFeature({ plan: "bronze", is_vip: true }, "cobrancas_asaas", undefined, HOJE)).toBe(true);
    expect(hasPlanFeature({ plan: "bronze", cortesia_ate: "2026-12-28" }, "cobrancas_asaas", undefined, HOJE)).toBe(true);
    expect(hasPlanFeature({ plan: "cortesia", cortesia_ate: "2027-01-31" }, "fiscal_nfe", undefined, HOJE)).toBe(true);
    // Cortesia vencida volta para a matriz do plano.
    expect(hasPlanFeature({ plan: "bronze", cortesia_ate: "2026-12-27" }, "cobrancas_asaas", undefined, HOJE)).toBe(false);
    expect(cortesiaAtiva("2026-12-28", HOJE)).toBe(true);
    expect(cortesiaAtiva(null, HOJE)).toBe(false);
  });

  it("features do banco mandam quando existem; slug é fallback", () => {
    const org = { plan: "bronze" };
    expect(hasPlanFeature(org, "cobrancas_asaas", ["os", "cobrancas_asaas"], HOJE)).toBe(true);
    expect(hasPlanFeature(org, "anexos", ["os", "cobrancas_asaas"], HOJE)).toBe(false);
    expect(hasPlanFeature(org, "os", [], HOJE)).toBe(true);
    expect(hasPlanFeature(org, "os", null, HOJE)).toBe(true);
  });

  it("snapshot de grandfathering preserva recurso de quem já usava", () => {
    const org = {
      plan: "bronze",
      plan_features_snapshot: ["os", "financeiro", "contas_receber", "anexos", "checklists"],
    };
    expect(hasPlanFeature(org, "financeiro", ["os"], HOJE)).toBe(true);
    expect(hasPlanFeature(org, "anexos", ["os"], HOJE)).toBe(true);
    expect(hasPlanFeature(org, "cobrancas_asaas", ["os"], HOJE)).toBe(false);
  });

  it("fiscal só libera com módulo contratado, em qualquer plano", () => {
    for (const plan of ["bronze", "prata", "ouro"]) {
      expect(hasPlanFeature({ plan }, "fiscal_nfe", undefined, HOJE)).toBe(false);
      expect(hasPlanFeature({ plan, fiscal_module_active: true }, "fiscal_nfe", undefined, HOJE)).toBe(true);
      expect(hasPlanFeature({ plan, fiscal_module_active: true }, "fiscal_nfse", undefined, HOJE)).toBe(true);
      expect(hasPlanFeature({ plan, fiscal_module_active: true }, "fiscal_recepcao", undefined, HOJE)).toBe(true);
    }
    // Chave fiscal gravada no plano/snapshot sem módulo não libera emissão.
    expect(hasPlanFeature({ plan: "ouro" }, "fiscal_nfe", ["fiscal_nfe"], HOJE)).toBe(false);
    expect(hasPlanFeature(
      { plan: "bronze", plan_features_snapshot: ["os", "fiscal_nfe"] },
      "fiscal_nfe",
      undefined,
      HOJE,
    )).toBe(false);
  });

  it("mensagens de upgrade são claras em pt-BR", () => {
    expect(planUpgradeMessage("cobrancas_asaas")).toContain("cobranças");
    expect(planUpgradeMessage("cobrancas_asaas")).toContain("Assinatura");
    expect(planUpgradeMessage("fiscal_nfe")).toContain("módulo de notas fiscais");
  });

  it("resolvePlanFeatures não vaza a lista interna entre chamadas", () => {
    const a = resolvePlanFeatures({ plan: "bronze" }, undefined, HOJE);
    a.push("cobrancas_asaas");
    expect(resolvePlanFeatures({ plan: "bronze" }, undefined, HOJE)).not.toContain("cobrancas_asaas");
  });
});

describe("contador fiscal mensal", () => {
  it("libera até o 100º documento e bloqueia a partir de 100 usados", () => {
    expect(fiscalUsageDecision(0)).toMatchObject({ allowed: true, remaining: 100 });
    expect(fiscalUsageDecision(99)).toMatchObject({ allowed: true, remaining: 1 });
    const bloqueado = fiscalUsageDecision(100);
    expect(bloqueado.allowed).toBe(false);
    expect(bloqueado.remaining).toBe(0);
    expect(bloqueado.message).toContain("100 notas fiscais");
    expect(bloqueado.message).toContain("não foi alterada");
    expect(fiscalUsageDecision(150).allowed).toBe(false);
  });

  it("janela do mês é America/Sao_Paulo", () => {
    // 2026-12-28 12:00 em São Paulo = 15:00 UTC.
    const { startIso, endIso } = fiscalMonthRangeSaoPaulo(new Date("2026-12-28T15:00:00.000Z"));
    expect(startIso).toBe("2026-12-01T03:00:00.000Z");
    expect(endIso).toBe("2027-01-01T03:00:00.000Z");
    // Virada: 2027-01-01 02:30 UTC ainda é dezembro em São Paulo.
    const virada = fiscalMonthRangeSaoPaulo(new Date("2027-01-01T02:30:00.000Z"));
    expect(virada.startIso).toBe("2026-12-01T03:00:00.000Z");
  });
});
