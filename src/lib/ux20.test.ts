import { describe, expect, it } from "vitest";
import {
  buildCsv,
  matchesSearch,
  normalizeSearchText,
  referralLink,
  referralMessage,
  sanitizeSearchTerm,
  searchVariants,
  shortcutRoute,
  usageLabel,
  usagePercent,
} from "./ux20";

describe("busca que acha tudo", () => {
  it("ignora acento e caixa em nome parcial", () => {
    expect(matchesSearch("joao", ["João da Silva"])).toBe(true);
    expect(matchesSearch("SILVA", ["João da Silva"])).toBe(true);
    expect(matchesSearch("maria", ["João da Silva"])).toBe(false);
  });
  it("acha telefone e documento com ou sem máscara", () => {
    expect(matchesSearch("61991147599", ["(61) 99114-7599"])).toBe(true);
    expect(matchesSearch("(61) 99114", ["61991147599"])).toBe(true);
    expect(matchesSearch("12345678901", ["123.456.789-01"])).toBe(true);
  });
  it("acha código parcial e normaliza texto", () => {
    expect(matchesSearch("abc-12", ["ABC-1234"])).toBe(true);
    expect(normalizeSearchText("  Peça   AÇO ")).toBe("peca aco");
  });
  it("sanitiza termo para filtro PostgREST e gera variantes", () => {
    expect(sanitizeSearchTerm("a,b(c)%_")).toBe("a b c");
    expect(searchVariants("João (61) 99114-7599")).toContain("61991147599");
    expect(searchVariants("João")).toContain("Joao");
  });
});

describe("plano da pessoa", () => {
  it("calcula percentual e rótulo, inclusive ilimitado", () => {
    expect(usagePercent(25, 30)).toBe(83);
    expect(usagePercent(40, 30)).toBe(100);
    expect(usagePercent(10, -1)).toBeNull();
    expect(usageLabel(25, 30)).toBe("25 de 30 usados");
    expect(usageLabel(10, -1)).toBe("10 usados · sem limite");
  });
});

describe("indicação honesta", () => {
  it("monta link com referência e mensagem sem recompensa", () => {
    const link = referralLink("https://www.livreos.net/", "minha-loja");
    expect(link).toBe("https://www.livreos.net/cadastro-empresa?ref=minha-loja");
    expect(referralMessage(link)).toContain("7 dias grátis, sem cartão");
    expect(referralMessage(link).toLowerCase()).not.toContain("desconto");
  });
});

describe("atalhos e CSV em lote", () => {
  it("mapeia atalhos principais", () => {
    expect(shortcutRoute("o")).toBe("/ordens-servico");
    expect(shortcutRoute("V")).toBe("/pdv");
    expect(shortcutRoute("x")).toBeNull();
  });
  it("gera CSV seguro para Excel", () => {
    const csv = buildCsv(["nome", "telefone"], [["=cmd", "(61) 99114-7599"], ['Ana "Maria"', "123"]]);
    expect(csv).toContain('"\'=cmd"');
    expect(csv).toContain('"Ana ""Maria"""');
    expect(csv.startsWith("\uFEFF")).toBe(true);
  });
});
