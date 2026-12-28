import { describe, it, expect } from "vitest";
import { computePlanPrice } from "./plan-catalog";
import {
  addCycleMonths,
  amountForCycle,
  cycleDiscount,
  cycleMonths,
  monthlyPriceFromCycleAmount,
  normalizeCycle,
} from "../../supabase/functions/_shared/subscription-cycle";

describe("ciclos de assinatura (checkout + webhook da plataforma)", () => {
  it("calcula o mesmo valor do catálogo público em todos os ciclos", () => {
    for (const cycle of ["mensal", "semestral", "anual"] as const) {
      for (const monthly of [49.9, 99.9, 199.9]) {
        expect(amountForCycle(monthly, cycle)).toBe(computePlanPrice(monthly, cycle, false).planTotal);
      }
    }
  });

  it("recupera o preço mensal da fatura paga, sem seguir mudança posterior do catálogo", () => {
    // Fatura emitida na tabela antiga continua valendo o preço antigo no snapshot.
    expect(monthlyPriceFromCycleAmount(149.9, "mensal")).toBe(149.9);
    expect(monthlyPriceFromCycleAmount(amountForCycle(149.9, "semestral"), "semestral")).toBe(149.9);
    expect(monthlyPriceFromCycleAmount(amountForCycle(299.9, "anual"), "anual")).toBe(299.9);
    expect(monthlyPriceFromCycleAmount(amountForCycle(99.9, "anual"), "anual")).toBe(99.9);
    expect(monthlyPriceFromCycleAmount(0, "mensal")).toBe(0);
    expect(monthlyPriceFromCycleAmount(Number.NaN, "mensal")).toBe(0);
  });

  it("avança o vencimento pelo ciclo sem estourar o dia do mês", () => {
    expect(addCycleMonths(new Date(2027, 0, 31), "mensal")).toBe("2027-02-28");
    expect(addCycleMonths(new Date(2027, 0, 15), "semestral")).toBe("2027-07-15");
    expect(addCycleMonths(new Date(2027, 11, 20), "anual")).toBe("2028-12-20");
    expect(addCycleMonths(new Date(2027, 0, 10), "anual")).toBe("2028-01-10");
  });

  it("trata ciclo desconhecido como mensal", () => {
    expect(normalizeCycle("anual")).toBe("anual");
    expect(normalizeCycle("qualquer")).toBe("mensal");
    expect(normalizeCycle(null)).toBe("mensal");
    expect(cycleMonths("semestral")).toBe(6);
    expect(cycleDiscount("semestral")).toBe(0.1);
    expect(cycleDiscount("anual")).toBe(0.2);
    expect(cycleDiscount("mensal")).toBe(0);
  });
});
