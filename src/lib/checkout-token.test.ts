import { describe, it, expect } from "vitest";
import {
  formatoTokenCheckoutValido,
  gerarTokenCheckout,
  hashTokenCheckout,
  hashTokenCheckoutLegado,
  hashesParaBuscaCheckout,
} from "../../supabase/functions/_shared/checkout-token";
import { validarAtualizacaoSessaoCheckout } from "../../supabase/functions/_shared/checkout-session-update";

// Reproduz o token que o signup-tenant antigo gerava (32 bytes em base64url)
// e o hash que ele gravava, para garantir que links já emitidos abrem.
function tokenLegado(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let binary = "";
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

describe("token de checkout (cadastro → onboarding → checkout público)", () => {
  it("token gerado no cadastro é aceito pelo checkout público", async () => {
    const token = gerarTokenCheckout();
    expect(token).toMatch(/^[a-f0-9]{64}$/);
    expect(formatoTokenCheckoutValido(token)).toBe(true);
    // A busca encontra a sessão pelo hash gravado na criação.
    expect(await hashesParaBuscaCheckout(token)).toEqual([await hashTokenCheckout(token)]);
  });

  it("tokens gerados são únicos e imprevisíveis no formato", () => {
    const tokens = new Set(Array.from({ length: 50 }, () => gerarTokenCheckout()));
    expect(tokens.size).toBe(50);
  });

  it("link antigo em base64url continua aceito e acha o hash legado", async () => {
    const token = tokenLegado();
    expect(token).toHaveLength(43);
    expect(formatoTokenCheckoutValido(token)).toBe(true);
    const hashes = await hashesParaBuscaCheckout(token);
    expect(hashes).toContain(await hashTokenCheckoutLegado(token));
    expect(hashes).toContain(await hashTokenCheckout(token));
  });

  it("token inválido continua rejeitado antes de consultar o banco", () => {
    for (const invalido of [
      "",
      "abc",
      "a".repeat(63),
      "a".repeat(65),
      "A".repeat(64), // hex maiúsculo não é o formato emitido
      "g".repeat(64), // fora do alfabeto hex e comprimento errado p/ base64url
      `${"a".repeat(42)}+`, // '+' não faz parte do base64url
      `${"a".repeat(42)}/`,
      null,
      undefined,
      123,
      {},
    ]) {
      expect(formatoTokenCheckoutValido(invalido)).toBe(false);
    }
  });
});

describe("persistência de plano/ciclo no onboarding", () => {
  const sessaoNova = { status: "created", asaas_charge_id: null };

  it("aceita troca de plano, ciclo e add-on em sessão sem cobrança", () => {
    const resultado = validarAtualizacaoSessaoCheckout(sessaoNova, {
      plan_slug: "prata",
      cycle: "anual",
      add_notas_fiscais: true,
    });
    expect(resultado).toEqual({
      ok: true,
      atualizacao: { plan_slug: "prata", billing_cycle: "anual", add_notas_fiscais: true },
    });
  });

  it("rejeita plano e ciclo inválidos", () => {
    expect(validarAtualizacaoSessaoCheckout(sessaoNova, { plan_slug: "diamante", cycle: "mensal" }).ok).toBe(false);
    expect(validarAtualizacaoSessaoCheckout(sessaoNova, { plan_slug: "ouro", cycle: "quinzenal" }).ok).toBe(false);
    expect(validarAtualizacaoSessaoCheckout(sessaoNova, {}).ok).toBe(false);
  });

  it("não altera sessão já paga, cancelada ou com cobrança gerada", () => {
    const body = { plan_slug: "ouro", cycle: "mensal" };
    expect(validarAtualizacaoSessaoCheckout({ status: "paid", asaas_charge_id: "pay_1" }, body).ok).toBe(false);
    expect(validarAtualizacaoSessaoCheckout({ status: "cancelled", asaas_charge_id: null }, body).ok).toBe(false);
    expect(
      validarAtualizacaoSessaoCheckout({ status: "awaiting_payment", asaas_charge_id: "pay_1" }, body).ok,
    ).toBe(false);
    expect(
      validarAtualizacaoSessaoCheckout({ status: "created", asaas_charge_id: "pay_1" }, body).ok,
    ).toBe(false);
  });
});
