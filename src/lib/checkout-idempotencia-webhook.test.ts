import { describe, it, expect } from "vitest";
import {
  CLAIM_LEASE_MS,
  cobrancaSubstituivel,
  marcadorClaim,
  podeClaimSessaoCheckout,
  podeReaproveitarFaturaAssinatura,
  referenciaAssinaturaCheckout,
  type SessaoClaim,
} from "../../supabase/functions/_shared/checkout-idempotency";
import {
  categoriaEventoWebhook,
  decisaoPagamentoJaRegistrado,
  deveBloquearPorEstorno,
  deveMarcarVencida,
  exigirLinhasAfetadas,
  exigirSemErro,
  pagamentoEstornado,
  respostaFaturaNaoLocalizada,
} from "../../supabase/functions/_shared/platform-webhook-decision";

// Simula o claim atômico do banco: a primeira requisição grava o marcador
// e muda o status; a segunda enxerga o estado já alterado (update
// condicional no Postgres tem o mesmo efeito).
function tentarClaim(sessao: SessaoClaim, agora = Date.now()): SessaoClaim | null {
  if (!podeClaimSessaoCheckout(sessao, { agora })) return null;
  return {
    ...sessao,
    status: "awaiting_payment",
    last_error: marcadorClaim("teste"),
    updated_at: new Date(agora).toISOString(),
  };
}

describe("idempotência do checkout (duplo clique / retry)", () => {
  it("duplo submit não gera duas cobranças: só o primeiro claim passa", () => {
    const sessao: SessaoClaim = { status: "created", asaas_charge_id: null, last_error: null };
    const primeira = tentarClaim(sessao);
    expect(primeira).not.toBeNull();
    // Segunda requisição concorrente enxerga o claim vigente.
    expect(tentarClaim(primeira as SessaoClaim)).toBeNull();
    // Depois da cobrança gerada, retry também não gera outra.
    const comCobranca: SessaoClaim = {
      status: "awaiting_payment",
      asaas_charge_id: "pay_1",
      last_error: null,
    };
    expect(podeClaimSessaoCheckout(comCobranca)).toBe(false);
  });

  it("retry após falha e claim expirado podem retomar; claim vigente não", () => {
    expect(podeClaimSessaoCheckout({ status: "failed", asaas_charge_id: null })).toBe(true);
    const agora = Date.now();
    const claimVigente: SessaoClaim = {
      status: "awaiting_payment",
      asaas_charge_id: null,
      last_error: marcadorClaim("x"),
      updated_at: new Date(agora - 1000).toISOString(),
    };
    expect(podeClaimSessaoCheckout(claimVigente, { agora })).toBe(false);
    const claimExpirado: SessaoClaim = {
      ...claimVigente,
      updated_at: new Date(agora - CLAIM_LEASE_MS - 1000).toISOString(),
    };
    expect(podeClaimSessaoCheckout(claimExpirado, { agora })).toBe(true);
  });

  it("cobrança estornada/contestada pode ser substituída; válida não", () => {
    expect(cobrancaSubstituivel("REFUNDED")).toBe(true);
    expect(cobrancaSubstituivel("CHARGEBACK_REQUESTED")).toBe(true);
    expect(cobrancaSubstituivel("PENDING")).toBe(false);
    expect(cobrancaSubstituivel("RECEIVED")).toBe(false);
    const sessao: SessaoClaim = { status: "awaiting_payment", asaas_charge_id: "pay_1", last_error: null };
    expect(podeClaimSessaoCheckout(sessao, { cobrancaAntigaSubstituivel: true })).toBe(true);
    expect(podeClaimSessaoCheckout(sessao, { cobrancaAntigaSubstituivel: false })).toBe(false);
    expect(podeClaimSessaoCheckout({ status: "paid", asaas_charge_id: "pay_1" }, {
      cobrancaAntigaSubstituivel: true,
    })).toBe(false);
  });

  it("checkout do painel reaproveita fatura em aberto do mesmo plano/ciclo", () => {
    const fatura = { status: "pendente", plan_slug: "prata", billing_cycle: "anual", asaas_charge_id: "pay_1" };
    expect(podeReaproveitarFaturaAssinatura(fatura, "prata", "anual")).toBe(true);
    expect(podeReaproveitarFaturaAssinatura(fatura, "ouro", "anual")).toBe(false);
    expect(podeReaproveitarFaturaAssinatura(fatura, "prata", "mensal")).toBe(false);
    expect(podeReaproveitarFaturaAssinatura({ ...fatura, status: "pago" }, "prata", "anual")).toBe(false);
    expect(podeReaproveitarFaturaAssinatura({ ...fatura, asaas_charge_id: null }, "prata", "anual")).toBe(false);
  });

  it("externalReference é único por sessão e mantém o prefixo tenant:", () => {
    const ref = referenciaAssinaturaCheckout("org-1", "2026-12", "sessao-1");
    expect(ref).toBe("tenant:org-1:2026-12:checkout:sessao-1");
    expect(ref).not.toBe(referenciaAssinaturaCheckout("org-1", "2026-12", "sessao-2"));
  });
});

describe("webhook da plataforma", () => {
  it("evento duplicado de pagamento é no-op e não avança vencimento de novo", () => {
    const fatura = { status: "pago", pago_em: "2026-12-28T00:00:00Z", last_webhook_event: "evt_1" };
    const orgAtiva = { status: "active", subscription_status: "active", next_due_date: "2027-01-28" };
    // Retentativa do mesmo evento já aplicado.
    expect(decisaoPagamentoJaRegistrado(fatura, "evt_1", orgAtiva)).toBe("ignorar");
    // CONFIRMED depois do RECEIVED (outro evento, mesma fatura paga).
    expect(decisaoPagamentoJaRegistrado(fatura, "evt_2", orgAtiva)).toBe("ignorar");
    // Falha entre gravar a fatura e ativar: retentativa retoma a ativação.
    expect(decisaoPagamentoJaRegistrado(fatura, "evt_1", { status: "blocked", subscription_status: "past_due" }))
      .toBe("retomar_ativacao");
    // Fatura ainda não paga processa normalmente.
    expect(decisaoPagamentoJaRegistrado({ status: "pendente" }, "evt_1", orgAtiva)).toBe("retomar_ativacao");
  });

  it("fatura não localizada em evento de dinheiro responde 503 e registra falha", () => {
    for (const evento of ["PAYMENT_RECEIVED", "PAYMENT_CONFIRMED", "PAYMENT_REFUNDED", "PAYMENT_CHARGEBACK_REQUESTED"]) {
      expect(respostaFaturaNaoLocalizada(evento)).toEqual({ statusHttp: 503, registrarFalha: true });
    }
    for (const evento of ["PAYMENT_CREATED", "PAYMENT_UPDATED", "PAYMENT_OVERDUE"]) {
      expect(respostaFaturaNaoLocalizada(evento)).toEqual({ statusHttp: 200, registrarFalha: false });
    }
  });

  it("estorno/chargeback reverte a ativação, salvo outra fatura paga vigente", () => {
    expect(categoriaEventoWebhook("PAYMENT_REFUNDED")).toBe("estorno");
    expect(categoriaEventoWebhook("PAYMENT_CHARGEBACK_REQUESTED")).toBe("estorno");
    expect(pagamentoEstornado("REFUNDED")).toBe(true);
    expect(pagamentoEstornado("RECEIVED")).toBe(false);
    expect(deveBloquearPorEstorno({ status: "pago", pago_em: "2026-12-01T00:00:00Z" })).toBe(true);
    expect(deveBloquearPorEstorno(
      { status: "pago", pago_em: "2026-12-01T00:00:00Z" },
      { outraFaturaPagaVigente: true },
    )).toBe(false);
    // Retentativa após cancelar a fatura e antes de bloquear.
    expect(deveBloquearPorEstorno({ status: "cancelado", pago_em: "2026-12-01T00:00:00Z" })).toBe(true);
    // Fatura substituída, nunca paga, não bloqueia.
    expect(deveBloquearPorEstorno({ status: "cancelado", pago_em: null })).toBe(false);
  });

  it("PAYMENT_OVERDUE atrasado não marca fatura paga nem bloqueia quem pagou", () => {
    const orgAtiva = { status: "active", subscription_status: "active", next_due_date: "2027-01-28" };
    expect(deveMarcarVencida({ status: "pago", vencimento: "2026-12-10" }, { org: orgAtiva })).toBe(false);
    expect(deveMarcarVencida({ status: "cancelado", vencimento: "2026-12-10" })).toBe(false);
    expect(deveMarcarVencida(
      { status: "pendente", vencimento: "2026-12-10" },
      { competenciaJaPaga: true },
    )).toBe(false);
    // Renovação antecipada paga: período vigente além desta cobrança.
    expect(deveMarcarVencida({ status: "pendente", vencimento: "2026-12-10" }, { org: orgAtiva })).toBe(false);
    // Vencimento real de fatura em aberto marca vencida.
    expect(deveMarcarVencida(
      { status: "pendente", vencimento: "2026-12-10" },
      { org: { status: "active", next_due_date: "2026-12-10" } },
    )).toBe(true);
    expect(deveMarcarVencida({ status: "pendente", vencimento: "2026-12-10" })).toBe(true);
  });

  it("erro de update não finge sucesso", () => {
    expect(() => exigirSemErro({ data: null, error: { message: "boom" } }, "update"))
      .toThrow("update: boom");
    expect(exigirSemErro({ data: [1], error: null }, "update").data).toEqual([1]);
    expect(() => exigirLinhasAfetadas({ data: [], error: null }, "update"))
      .toThrow("nenhuma linha atualizada");
    expect(() => exigirLinhasAfetadas({ data: null, error: { message: "boom" } }, "update"))
      .toThrow("update: boom");
    expect(() => exigirLinhasAfetadas({ data: [{ id: "1" }], error: null }, "update")).not.toThrow();
  });
});
