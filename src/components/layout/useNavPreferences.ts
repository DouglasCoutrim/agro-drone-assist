import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useOrganization } from "@/hooks/useOrganization";
import {
  EMPTY_NAV_PREFERENCES,
  navPreferencesKey,
  parseNavPreferences,
  recordRecent,
  toggleFavorite,
  type NavPreferences,
} from "@/lib/nav-preferences";
import { activeHrefForPathname, type NavItem, type NavSection } from "./navConfig";

/**
 * Favoritos e recentes do menu do computador, guardados no navegador com
 * chave por usuário + empresa. Sem empresa identificada nada é lido nem
 * gravado, para preferência de uma empresa nunca aparecer em outra.
 * Item que o papel, o bloqueio ou o plano escondeu some da leitura.
 */
export function useNavPreferences(sections: NavSection[]) {
  const { user } = useAuth();
  const { organizationId } = useOrganization();
  const { pathname } = useLocation();
  const key = navPreferencesKey(user?.id, organizationId);

  const visibleItems = useMemo(() => sections.flatMap((s) => s.items), [sections]);
  const visibleHrefs = useMemo(() => visibleItems.map((i) => i.href), [visibleItems]);
  const visibleKey = visibleHrefs.join("|");

  const [prefs, setPrefs] = useState<NavPreferences>(EMPTY_NAV_PREFERENCES);
  const loadedKeyRef = useRef<string | null>(null);

  // Carrega quando usuário/empresa ou o conjunto visível muda (papel, plano).
  useEffect(() => {
    if (!key) {
      loadedKeyRef.current = null;
      setPrefs(EMPTY_NAV_PREFERENCES);
      return;
    }
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(key);
    } catch {
      raw = null;
    }
    loadedKeyRef.current = key;
    setPrefs(parseNavPreferences(raw, visibleKey ? visibleKey.split("|") : []));
  }, [key, visibleKey]);

  const persist = useCallback(
    (next: NavPreferences) => {
      setPrefs(next);
      if (!key) return;
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        // Navegador sem armazenamento: a preferência vale só nesta sessão.
      }
    },
    [key],
  );

  // Recente automático: rota aberta que é item visível do menu.
  const activeHref = activeHrefForPathname(sections, pathname);
  useEffect(() => {
    if (!key || !activeHref || loadedKeyRef.current !== key) return;
    setPrefs((current) => {
      const next = recordRecent(current, activeHref);
      if (next !== current) {
        try {
          localStorage.setItem(key, JSON.stringify(next));
        } catch {
          // Sem armazenamento: recente fica só em memória.
        }
      }
      return next;
    });
  }, [key, activeHref]);

  const onToggleFavorite = useCallback(
    (href: string) => persist(toggleFavorite(prefs, href)),
    [persist, prefs],
  );

  const byHref = useMemo(() => new Map(visibleItems.map((i) => [i.href, i])), [visibleItems]);
  const favoriteItems: NavItem[] = prefs.favorites.flatMap((href) => {
    const item = byHref.get(href);
    return item ? [item] : [];
  });
  // Recente que já é favorito não repete na tela.
  const recentItems: NavItem[] = prefs.recents
    .filter((href) => !prefs.favorites.includes(href))
    .flatMap((href) => {
      const item = byHref.get(href);
      return item ? [item] : [];
    });

  return { favoriteItems, recentItems, favorites: prefs.favorites, onToggleFavorite };
}
