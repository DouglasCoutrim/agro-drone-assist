import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Trava de identidade do menu (pedido de Douglas, 2027-01-01): o fundo do
 * menu é escuro no celular, no computador e no administrativo, e nenhum texto
 * do menu fica abaixo do contraste mínimo legível sobre esse fundo.
 */

type Rgb = [number, number, number];

function hslParaRgb(h: number, s: number, l: number): Rgb {
  const sat = s / 100;
  const lig = l / 100;
  const c = (1 - Math.abs(2 * lig - 1)) * sat;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = lig - c / 2;
  const [r, g, b] =
    h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x]
    : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}

function luminancia([r, g, b]: Rgb): number {
  const canal = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * canal(r) + 0.7152 * canal(g) + 0.0722 * canal(b);
}

function contraste(a: Rgb, b: Rgb): number {
  const [maior, menor] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
  return (maior + 0.05) / (menor + 0.05);
}

/** Cor com opacidade (ex.: text-sidebar-foreground/85) sobre o fundo. */
function sobre(fundo: Rgb, frente: Rgb, alfa: number): Rgb {
  return frente.map((v, i) => v * alfa + fundo[i] * (1 - alfa)) as Rgb;
}

function tokensSidebar(css: string, bloco: string): Record<string, Rgb> {
  const inicio = css.indexOf(bloco);
  expect(inicio).toBeGreaterThanOrEqual(0);
  const trecho = css.slice(inicio, css.indexOf("}", inicio));
  const tokens: Record<string, Rgb> = {};
  for (const m of trecho.matchAll(/--sidebar-([\w-]+):\s*([\d.]+)\s+([\d.]+)%\s+([\d.]+)%/g)) {
    tokens[m[1]] = hslParaRgb(Number(m[2]), Number(m[3]), Number(m[4]));
  }
  return tokens;
}

const css = readFileSync(new URL("../index.css", import.meta.url), "utf8");
const temas = [
  ["claro", tokensSidebar(css, ":root {")],
  ["escuro", tokensSidebar(css, ".dark {")],
] as const;

describe("menu escuro com contraste legível", () => {
  it.each(temas)("tema %s: fundo do menu é escuro", (_tema, t) => {
    expect(luminancia(t.background)).toBeLessThan(0.02);
    expect(luminancia(t.accent)).toBeLessThan(0.05);
  });

  it.each(temas)("tema %s: textos do menu passam de 4,5:1", (_tema, t) => {
    const pares: Array<[string, Rgb, Rgb]> = [
      ["item inativo /85 sobre fundo", sobre(t.background, t.foreground, 0.85), t.background],
      ["grupo e busca /80 sobre fundo", sobre(t.background, t.foreground, 0.8), t.background],
      ["rótulo favoritos/recentes /75 sobre fundo", sobre(t.background, t.foreground, 0.75), t.background],
      ["item ativo sobre accent", t["accent-foreground"], t.accent],
      ["item inativo /85 sobre accent (hover)", sobre(t.accent, t.foreground, 0.85), t.accent],
      ["logo branca sobre fundo", [255, 255, 255], t.background],
    ];
    for (const [nome, frente, fundo] of pares) {
      expect(contraste(frente, fundo), nome).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("gaveta do celular e menu administrativo usam o fundo escuro da marca", () => {
    const bottomNav = readFileSync(
      new URL("../components/layout/BottomNav.tsx", import.meta.url),
      "utf8",
    );
    const admin = readFileSync(new URL("../pages/AdminMaster.tsx", import.meta.url), "utf8");
    // Sem bg-sidebar a gaveta herda o fundo claro padrão e a logo branca some.
    expect(bottomNav).toContain("bg-sidebar");
    expect(bottomNav).toContain('tone="onDark"');
    expect(bottomNav).toContain("dark />");
    expect(admin).toContain("bg-sidebar");
  });
});
