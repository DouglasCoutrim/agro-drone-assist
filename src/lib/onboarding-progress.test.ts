import { describe, expect, it } from "vitest";
import { ETAPAS_ONBOARDING, progressoOnboarding } from "./onboarding-progress";

describe("progressoOnboarding", () => {
  it("tem 4 etapas, sem a etapa só de conferência", () => {
    expect(ETAPAS_ONBOARDING.map((e) => e.id)).toEqual([
      "boas-vindas",
      "perfil",
      "plano",
      "pagamento",
    ]);
  });

  it("primeira etapa mostra onde está e qual é a próxima", () => {
    expect(progressoOnboarding("boas-vindas")).toEqual({
      atual: 1,
      total: 4,
      percentual: 25,
      rotuloAtual: "Boas-vindas",
      proxima: "Seu perfil",
    });
  });

  it("última etapa não promete próxima nem finge 100% antes de concluir", () => {
    const p = progressoOnboarding("pagamento");
    expect(p.atual).toBe(4);
    expect(p.proxima).toBeNull();
    expect(p.percentual).toBe(100);
  });

  it("percentual avança a cada etapa", () => {
    const percents = ETAPAS_ONBOARDING.map((e) => progressoOnboarding(e.id).percentual);
    expect(percents).toEqual([25, 50, 75, 100]);
  });
});
