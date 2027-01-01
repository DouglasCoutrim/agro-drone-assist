import { usePermissions } from "@/hooks/usePermissions";
import { Menu, Search } from "lucide-react";
import { useLocation, Link } from "react-router-dom";
import { cn } from "@/lib/utils";
import { useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import { taskSectionsForRoles, isMobileTabActive, mobileTabsForRoles } from "./navConfig";
import { NavModules } from "./NavModules";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useCopilotEnabled } from "@/hooks/useCopilotEnabled";
import { useFeatureAccess } from "@/hooks/useFeatureAccess";
import { openGlobalSearch } from "./openSearch";
import { LivreOSLogo } from "@/components/brand/LivreOSLogo";

/**
 * Celular (Modelo B): barra inferior com os destinos do balcão e gaveta
 * lateral por tarefa — Atender, Vender, Controlar e Configurar — com busca
 * no topo e um grupo aberto por vez. Quem não pode vender não vê a aba.
 */
export function BottomNav() {
  const { pathname } = useLocation();
  const { roles } = useAuth();
  const { blocked } = usePermissions();
  const [menuOpen, setMenuOpen] = useState(false);
  const copilotEnabled = useCopilotEnabled();
  const { features: planFeatures, loading: planFeaturesLoading } = useFeatureAccess();
  const planFeaturesArg = planFeaturesLoading ? undefined : planFeatures;
  const taskSections = taskSectionsForRoles(roles, blocked, { copilot: copilotEnabled, planFeatures: planFeaturesArg });
  const tabs = mobileTabsForRoles(roles, blocked, { planFeatures: planFeaturesArg });
  const menuActive = menuOpen || !tabs.some(tab => isMobileTabActive(tab.href, pathname));

  return (
    <>
      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent
          side="left"
          className="lg:hidden flex w-[min(88vw,360px)] flex-col overflow-y-auto border-sidebar-border bg-sidebar pb-[calc(env(safe-area-inset-bottom)+1rem)] text-sidebar-foreground [&>button]:text-sidebar-foreground/75 [&>button]:hover:bg-sidebar-accent [&>button]:hover:text-sidebar-accent-foreground"
        >
          <SheetHeader className="border-sidebar-border text-left">
            <SheetTitle className="sr-only">Menu</SheetTitle>
            <LivreOSLogo size="sm" tone="onDark" />
          </SheetHeader>
          <button
            type="button"
            onClick={() => { setMenuOpen(false); openGlobalSearch(); }}
            className="mt-4 flex min-h-11 w-full items-center gap-3 rounded-full border border-white/[0.1] bg-white/[0.06] px-4 text-sm text-sidebar-foreground/80 transition-colors hover:border-emerald-400/40 hover:text-sidebar-accent-foreground"
          >
            <Search className="h-4 w-4 shrink-0" />
            <span className="flex-1 text-left">Buscar tela, cliente ou OS…</span>
          </button>
          <nav aria-label="Menu por tarefa" className="mt-3">
            <NavModules sections={taskSections} onNavigate={() => setMenuOpen(false)} dark />
          </nav>
        </SheetContent>
      </Sheet>

      <nav aria-label="Navegação principal"
        className="fixed bottom-0 left-0 right-0 z-[100] w-full border-t border-emerald-950/[0.07] bg-white/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-14px_40px_-26px_rgba(3,20,15,0.4)] backdrop-blur-xl lg:hidden">
        <div className="mx-auto flex h-[var(--bottom-nav-height)] max-w-xl items-stretch px-1">
          {tabs.map(tab => {
            const active = isMobileTabActive(tab.href, pathname);
            const Icon = tab.icon;
            return (
              <Link key={tab.href} to={tab.href} aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex min-h-14 flex-1 flex-col items-center justify-center gap-1 rounded-t-2xl px-1 py-2 transition-transform active:scale-95",
                  active ? "text-primary" : "text-muted-foreground",
                )}>
                {active && <span aria-hidden className="absolute inset-x-4 top-0 h-1 rounded-b-full bg-primary" />}
                <Icon className="h-6 w-6" strokeWidth={active ? 2.4 : 2} />
                <span className={cn("text-[11px] leading-none", active ? "font-bold" : "font-medium")}>{tab.title}</span>
              </Link>
            );
          })}
          <button type="button" aria-label="Menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}
            className={cn(
              "relative flex min-h-14 flex-1 flex-col items-center justify-center gap-1 rounded-t-2xl px-1 py-2 transition-transform active:scale-95",
              menuActive ? "text-primary" : "text-muted-foreground",
            )}>
            {menuActive && <span aria-hidden className="absolute inset-x-4 top-0 h-1 rounded-b-full bg-primary" />}
            <Menu className="h-6 w-6" strokeWidth={menuActive ? 2.4 : 2} />
            <span className={cn("text-[11px] leading-none", menuActive ? "font-bold" : "font-medium")}>Menu</span>
          </button>
        </div>
      </nav>
    </>
  );
}
