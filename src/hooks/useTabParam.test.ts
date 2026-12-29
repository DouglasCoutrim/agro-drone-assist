import { describe, it, expect } from "vitest";
import { resolveTab } from "./useTabParam";

describe("aba guardada na URL", () => {
  const valid = ["dados", "termos", "fiscal"];
  it("reabre a aba da URL", () => {
    expect(resolveTab("fiscal", valid, "dados")).toBe("fiscal");
  });
  it("sem parâmetro ou aba desconhecida cai na padrão", () => {
    expect(resolveTab(null, valid, "dados")).toBe("dados");
    expect(resolveTab("inventada", valid, "dados")).toBe("dados");
  });
});
