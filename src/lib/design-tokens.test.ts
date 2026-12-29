import { describe, expect, it } from "vitest";
import { ds } from "./design-tokens";

describe("design tokens", () => {
  it("título de página usa a escala única 22/28px", () => {
    expect(ds.pageTitle).toContain("text-[22px]");
    expect(ds.pageTitle).toContain("md:text-[28px]");
  });
  it("cabeçalho de página é faixa própria, distinta do conteúdo", () => {
    expect(ds.pageHeaderBand).toContain("border");
    expect(ds.pageHeaderBand).toContain("shadow");
    expect(ds.pageHeaderBand).toContain("bg-gradient");
  });
  it("diálogo tem cabeçalho e rodapé separados do conteúdo", () => {
    expect(ds.dialogHeader).toContain("border-b");
    expect(ds.dialogFooter).toContain("border-t");
  });
  it("ícone padrão e alvo de toque são únicos", () => {
    expect(ds.icon).toBe("h-4 w-4 shrink-0");
    expect(ds.touchTarget).toContain("min-h-11");
  });
});
