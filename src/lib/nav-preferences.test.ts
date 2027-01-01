import { describe, expect, it } from "vitest";
import {
  MAX_FAVORITES,
  MAX_RECENTS,
  navPreferencesKey,
  parseNavPreferences,
  recordRecent,
  toggleFavorite,
} from "./nav-preferences";

const VISIBLE = ["/dashboard", "/ordens-servico", "/pdv", "/clientes", "/estoque", "/financeiro", "/relatorios", "/empresa", "/equipe"];

describe("preferências do menu (favoritos e recentes)", () => {
  it("chave isola usuário e empresa e exige os dois", () => {
    expect(navPreferencesKey("user-1", "org-1")).toBe("livreos:nav-pref:v1:user-1:org-1");
    expect(navPreferencesKey("user-1", "org-2")).not.toBe(navPreferencesKey("user-1", "org-1"));
    expect(navPreferencesKey("user-2", "org-1")).not.toBe(navPreferencesKey("user-1", "org-1"));
    expect(navPreferencesKey(null, "org-1")).toBeNull();
    expect(navPreferencesKey("user-1", null)).toBeNull();
    expect(navPreferencesKey(undefined, undefined)).toBeNull();
  });

  it("leitura descarta href invisível, duplicado e JSON quebrado", () => {
    const raw = JSON.stringify({
      favorites: ["/pdv", "/equipe", "/pdv", 42, "/clientes"],
      recents: ["/estoque", "/rota-removida", "/estoque"],
    });
    // /equipe fora dos visíveis simula papel sem acesso ou tela bloqueada.
    const visible = VISIBLE.filter((h) => h !== "/equipe");
    expect(parseNavPreferences(raw, visible)).toEqual({
      favorites: ["/pdv", "/clientes"],
      recents: ["/estoque"],
    });
    expect(parseNavPreferences("{quebrado", VISIBLE)).toEqual({ favorites: [], recents: [] });
    expect(parseNavPreferences(null, VISIBLE)).toEqual({ favorites: [], recents: [] });
  });

  it("favorito alterna e respeita o teto sem expulsar ninguém", () => {
    let prefs = { favorites: [] as string[], recents: [] as string[] };
    prefs = toggleFavorite(prefs, "/pdv");
    expect(prefs.favorites).toEqual(["/pdv"]);
    prefs = toggleFavorite(prefs, "/pdv");
    expect(prefs.favorites).toEqual([]);

    const full = { favorites: VISIBLE.slice(0, MAX_FAVORITES), recents: [] };
    expect(toggleFavorite(full, "/equipe")).toBe(full);
    expect(toggleFavorite(full, full.favorites[0]).favorites).toHaveLength(MAX_FAVORITES - 1);
  });

  it("recente sobe para o topo, não repete e respeita o teto", () => {
    let prefs = { favorites: [] as string[], recents: [] as string[] };
    for (const href of VISIBLE) prefs = recordRecent(prefs, href);
    expect(prefs.recents).toHaveLength(MAX_RECENTS);
    expect(prefs.recents[0]).toBe(VISIBLE[VISIBLE.length - 1]);
    prefs = recordRecent(prefs, "/dashboard");
    expect(prefs.recents[0]).toBe("/dashboard");
    expect(new Set(prefs.recents).size).toBe(prefs.recents.length);
    expect(recordRecent(prefs, "/dashboard")).toBe(prefs);
  });
});
