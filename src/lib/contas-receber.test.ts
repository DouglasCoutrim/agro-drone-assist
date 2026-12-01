import { describe, it, expect } from "vitest";
import {
  calcularKpisContasReceber,
  estaAtrasada,
  estaQuitada,
  saldoEmAberto,
  type ContaReceberBase,
} from "./contas-receber";

const HOJE = "2026-06-15";

function conta(over: Partial<ContaReceberBase> = {}): ContaReceberBase {
  const base: Omit<ContaReceberBase, "saldo"> = {
    status: "aberto",
    valor: 100,
    valor_recebido: 0,
    vencimento: "2026-06-20",
    ...over,
  };
  return { ...base, saldo: over.saldo ?? Math.round((base.valor - base.valor_recebido) * 100) / 100 };
}

describe("contas a receber", () => {
  it("calcula o saldo em aberto usando a coluna gerada", () => {
    expect(saldoEmAberto(conta({ valor: 250, valor_recebido: 50 }))).toBe(200);
  });

  it("cai para valor - recebido quando a coluna saldo não vem", () => {
    expect(saldoEmAberto({ valor: 250, valor_recebido: 50, saldo: undefined as unknown as number })).toBe(200);
  });

  it("marca atraso somente em conta aberta com vencimento vencido e saldo", () => {
    expect(estaAtrasada(conta({ vencimento: "2026-06-10" }), HOJE)).toBe(true);
    expect(estaAtrasada(conta({ vencimento: HOJE }), HOJE)).toBe(false);
    expect(estaAtrasada(conta({ vencimento: "2026-06-01", status: "quitado", valor_recebido: 100 }), HOJE)).toBe(false);
    expect(estaAtrasada(conta({ vencimento: "2026-06-01", status: "cancelado" }), HOJE)).toBe(false);
    expect(estaAtrasada(conta({ vencimento: "2026-06-01", valor_recebido: 100 }), HOJE)).toBe(false);
  });

  it("considera quitada quando o saldo zera, mesmo com status aberto", () => {
    expect(estaQuitada(conta({ status: "quitado", valor_recebido: 100 }))).toBe(true);
    expect(estaQuitada(conta({ valor_recebido: 100 }))).toBe(true);
    expect(estaQuitada(conta({ valor_recebido: 40 }))).toBe(false);
  });

  it("soma os indicadores ignorando canceladas", () => {
    const kpis = calcularKpisContasReceber(
      [
        conta({ valor: 100, vencimento: "2026-07-01" }),
        conta({ valor: 200, vencimento: "2026-06-01" }),
        conta({ valor: 300, valor_recebido: 100, vencimento: "2026-06-05" }),
        conta({ valor: 400, valor_recebido: 400, status: "quitado", vencimento: "2026-05-01" }),
        conta({ valor: 500, status: "cancelado", vencimento: "2026-01-01" }),
      ],
      HOJE,
    );
    expect(kpis.aVencer).toBe(100);
    expect(kpis.atrasado).toBe(200 + 200);
    expect(kpis.recebido).toBe(100 + 400);
    expect(kpis.totalAberto).toBe(100 + 200 + 200);
  });
});
