import { usePermissions } from "@/hooks/usePermissions";
import { cn } from "@/lib/utils";
import { Search, ShieldCheck, Star } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { LivreOSLogo } from "@/components/brand/LivreOSLogo";
import {
  activeHrefForPathname,
  sectionTitleForPathname,
  sectionsForRoles,
  type NavItem,
} from "./navConfig";
import { useCopilotEnabled } from "@/hooks/useCopilotEnabled";
import { useFeatureAccess } from "@/hooks/useFeatureAccess";
import { useNavPreferences } from "./useNavPreferences";
import { openGlobalSearch } from "./openSearch";
import { openCopilotChat } from "@/lib/copilot-chat";
import { MAX_FAVORITES } from "@/lib/nav-preferences";

interface SidebarProps { className?: string; }

/** Rótulo curto do trilho de assuntos; o nome completo fica no painel. */
const RAIL_LABEL: Record<string, string> = {
  "Início": "Início",
  "Oficina": "Oficina",
  "Vendas": "Vendas",
  "Notas Fiscais": "Notas",
  "Estoque": "Estoque",
  "Financeiro": "Financ.",
  "Configurações": "Config.",
  "Ajuda": "Ajuda",
};

function DesktopItem({
  item,
  active,
  favorite,
  onToggleFavorite,
}: {
  item: NavItem;
  active: boolean;
  favorite: boolean;
  onToggleFavorite: (href: string) => void;
}) {
  const rowClass = cn(
    "relative flex min-h-11 min-w-0 flex-1 touch-manipulation items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[14px] transition-colors duration-75 active:scale-[0.99]",
    active
      ? "bg-sidebar-accent font-semibold text-sidebar-accent-foreground"
      : "text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
  );
  const content = (
    <>
      {active && (
        <span aria-hidden="true" className="absolute left-0 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-full bg-sidebar-primary" />
      )}
      <item.icon className="h-[18px] w-[18px] shrink-0" />
      <span className="truncate">{item.title}</span>
    </>
  );
  return (
    <div className="flex items-center gap-0.5">
      {item.feature === "copilot" ? (
        <button type="button" onClick={openCopilotChat} className={rowClass}>
          {content}
        </button>
      ) : (
        <Link to={item.href} aria-current={active ? "page" : undefined} className={rowClass}>
          {content}
        </Link>
      )}
      <button
        type="button"
        onClick={() => onToggleFavorite(item.href)}
        aria-pressed={favorite}
        aria-label={favorite ? `Remover ${item.title} dos favoritos` : `Favoritar ${item.title}`}
        title={favorite ? "Remover dos favoritos" : "Favoritar"}
        className={cn(
          "flex h-11 w-9 shrink-0 items-center justify-center rounded-lg transition-colors",
          favorite ? "text-amber-300" : "text-sidebar-foreground/35 hover:text-amber-200",
        )}
      >
        <Star className="h-4 w-4" fill={favorite ? "currentColor" : "none"} />
      </button>
    </div>
  );
}

/**
 * Computador (Modelo C): trilho de assuntos à esquerda e painel com busca,
 * favoritos da pessoa, recentes automáticos e as telas do assunto escolhido.
 * Favorito e recente só mostram item que o papel, o bloqueio e o plano já
 * liberam; a preferência é por usuário + empresa (useNavPreferences).
 */
export function Sidebar({ className }: SidebarProps) {
  const { roles, user } = useAuth();
  const { blocked } = usePermissions();
  const { pathname } = useLocation();
  const copilotEnabled = useCopilotEnabled();
  const { features: planFeatures, loading: planFeaturesLoading } = useFeatureAccess();
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(false);

  const sections = useMemo(
    () => sectionsForRoles(roles, blocked, {
      copilot: copilotEnabled,
      planFeatures: planFeaturesLoading ? undefined : planFeatures,
    }),
    [roles, blocked, copilotEnabled, planFeatures, planFeaturesLoading],
  );
  const { favoriteItems, recentItems, favorites, onToggleFavorite } = useNavPreferences(sections);
  const activeHref = activeHrefForPathname(sections, pathname);
  const activeSection = sectionTitleForPathname(sections, pathname);
  const [selected, setSelected] = useState<string | null>(null);

  // O painel acompanha a tela aberta; tocar num assunto troca o painel.
  useEffect(() => {
    if (activeSection) setSelected(activeSection);
  }, [activeSection]);

  const currentSection =
    sections.find((s) => s.title === selected) ?? sections[0] ?? null;

  useEffect(() => {
    if (user) {
      supabase.from("platform_admins").select("user_id").eq("user_id", user.id).maybeSingle()
        .then(({ data }) => setIsPlatformAdmin(!!data));
    }
  }, [user]);

  return (
    <div className={cn(
      "relative flex h-full flex-shrink-0 overflow-hidden bg-sidebar",
      className
    )} style={{ width: "calc(var(--sidebar-width) + 72px)" }}>
      {/* Brilho esmeralda no topo, como no painel da marca do login */}
      <div aria-hidden className="pointer-events-none absolute -left-16 -top-24 h-56 w-56 rounded-full bg-emerald-500/20 blur-3xl" />

      {/* Trilho de assuntos */}
      <div className="relative flex w-[72px] shrink-0 flex-col border-r border-white/[0.06]">
        <Link to="/dashboard" className="flex items-center justify-center border-b border-white/[0.06] px-2 py-4" aria-label="LivreOS Enterprise - início">
          <LivreOSLogo size="xs" tone="onDark" />
        </Link>
        <nav aria-label="Assuntos" className="flex flex-1 flex-col gap-1 overflow-y-auto px-1.5 py-2 scrollbar-thin">
          {sections.map((section) => {
            const Icon = section.items[0]?.icon;
            const on = currentSection?.title === section.title;
            return (
              <button
                key={section.title}
                type="button"
                onClick={() => setSelected(section.title)}
                aria-pressed={on}
                aria-label={section.title}
                className={cn(
                  "flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl px-1 py-2 text-[11px] font-medium transition-colors",
                  on
                    ? "bg-sidebar-accent font-semibold text-sidebar-accent-foreground"
                    : "text-sidebar-foreground/65 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                )}
              >
                {Icon && <Icon className="h-5 w-5" />}
                <span className="leading-none">{RAIL_LABEL[section.title] ?? section.title}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Painel: busca, favoritos, recentes e telas do assunto */}
      <div className="relative flex min-w-0 flex-1 flex-col">
        <div className="border-b border-white/[0.06] px-3 py-3">
          <button
            type="button"
            onClick={openGlobalSearch}
            className="flex min-h-11 w-full items-center gap-2.5 rounded-full border border-white/[0.08] bg-white/[0.06] px-3.5 text-sm text-sidebar-foreground/70 transition-colors hover:border-emerald-400/40 hover:text-sidebar-foreground"
          >
            <Search className="h-4 w-4 shrink-0" />
            <span className="flex-1 truncate text-left">Buscar…</span>
            <kbd className="rounded-md border border-white/10 bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px]">Ctrl+K</kbd>
          </button>
        </div>

        <nav aria-label="Menu" className="flex-1 overflow-y-auto px-2.5 py-2 scrollbar-thin">
          <p className="px-2 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-sidebar-foreground/60">
            Favoritos
          </p>
          {favoriteItems.length > 0 ? (
            <div className="space-y-0.5">
              {favoriteItems.map((item) => (
                <DesktopItem
                  key={item.href}
                  item={item}
                  active={item.href === activeHref}
                  favorite
                  onToggleFavorite={onToggleFavorite}
                />
              ))}
            </div>
          ) : (
            <p className="px-2 pb-1 text-[13px] leading-snug text-sidebar-foreground/55">
              Toque na estrela de uma tela para fixar aqui (até {MAX_FAVORITES}).
            </p>
          )}

          {recentItems.length > 0 && (
            <>
              <p className="px-2 pb-1 pt-4 text-[11px] font-semibold uppercase tracking-wider text-sidebar-foreground/60">
                Recentes
              </p>
              <div className="space-y-0.5">
                {recentItems.map((item) => (
                  <DesktopItem
                    key={item.href}
                    item={item}
                    active={item.href === activeHref}
                    favorite={favorites.includes(item.href)}
                    onToggleFavorite={onToggleFavorite}
                  />
                ))}
              </div>
            </>
          )}

          {currentSection && (
            <>
              <p className="px-2 pb-1 pt-4 text-[11px] font-semibold uppercase tracking-wider text-sidebar-foreground/60">
                {currentSection.title}
              </p>
              <div className="space-y-0.5">
                {currentSection.items.map((item) => (
                  <DesktopItem
                    key={item.href}
                    item={item}
                    active={item.href === activeHref}
                    favorite={favorites.includes(item.href)}
                    onToggleFavorite={onToggleFavorite}
                  />
                ))}
              </div>
            </>
          )}
        </nav>

        {isPlatformAdmin && (
          <div className="border-t border-sidebar-border px-3 py-3">
            <Link
              to="/admin/dashboard"
              className="mb-2 flex min-h-11 items-center gap-2.5 rounded-lg bg-sidebar-accent px-3 py-2 text-sm font-medium text-sidebar-accent-foreground transition-all duration-150 hover:bg-sidebar-primary hover:text-sidebar-primary-foreground"
            >
              <ShieldCheck className="h-4 w-4 shrink-0" />
              Painel Admin Master
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
