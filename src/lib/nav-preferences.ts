/**
 * Favoritos e recentes do menu do computador (Modelo C).
 *
 * A preferência é local ao navegador e a chave carrega usuário + empresa:
 * trocar de conta ou de empresa nunca mostra favorito de outra empresa.
 * Só hrefs que continuam visíveis para o papel, bloqueio e plano atuais
 * sobrevivem à leitura — favorito nunca fura permissão.
 */

export interface NavPreferences {
  favorites: string[];
  recents: string[];
}

export const MAX_FAVORITES = 8;
export const MAX_RECENTS = 6;

export const EMPTY_NAV_PREFERENCES: NavPreferences = { favorites: [], recents: [] };

/** Chave isolada por usuário e empresa; sem os dois, não há preferência. */
export function navPreferencesKey(userId: string | null | undefined, organizationId: string | null | undefined): string | null {
  if (!userId || !organizationId) return null;
  return `livreos:nav-pref:v1:${userId}:${organizationId}`;
}

function sanitizeHrefs(value: unknown, visibleHrefs: readonly string[], max: number): string[] {
  if (!Array.isArray(value)) return [];
  const visible = new Set(visibleHrefs);
  const seen = new Set<string>();
  const result: string[] = [];
  for (const href of value) {
    if (typeof href !== "string" || !visible.has(href) || seen.has(href)) continue;
    seen.add(href);
    result.push(href);
    if (result.length >= max) break;
  }
  return result;
}

/** Lê o JSON guardado descartando href invisível, duplicado ou inválido. */
export function parseNavPreferences(raw: string | null, visibleHrefs: readonly string[]): NavPreferences {
  if (!raw) return EMPTY_NAV_PREFERENCES;
  try {
    const parsed = JSON.parse(raw) as Partial<NavPreferences>;
    return {
      favorites: sanitizeHrefs(parsed.favorites, visibleHrefs, MAX_FAVORITES),
      recents: sanitizeHrefs(parsed.recents, visibleHrefs, MAX_RECENTS),
    };
  } catch {
    return EMPTY_NAV_PREFERENCES;
  }
}

/** Alterna favorito; no limite, adicionar novo não expulsa ninguém em silêncio. */
export function toggleFavorite(prefs: NavPreferences, href: string): NavPreferences {
  if (prefs.favorites.includes(href)) {
    return { ...prefs, favorites: prefs.favorites.filter((h) => h !== href) };
  }
  if (prefs.favorites.length >= MAX_FAVORITES) return prefs;
  return { ...prefs, favorites: [...prefs.favorites, href] };
}

/** Registra visita no topo dos recentes, sem repetir e com teto. */
export function recordRecent(prefs: NavPreferences, href: string): NavPreferences {
  const recents = [href, ...prefs.recents.filter((h) => h !== href)].slice(0, MAX_RECENTS);
  if (recents.length === prefs.recents.length && recents.every((h, i) => h === prefs.recents[i])) return prefs;
  return { ...prefs, recents };
}
