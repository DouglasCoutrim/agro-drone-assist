import { usePermissions } from "@/hooks/usePermissions";
import { Menu, Plus, Wrench, ShoppingCart, FileText, UserPlus, Package, type LucideIcon } from "lucide-react";
import { useLocation, Link, useNavigate } from "react-router-dom";
import { cn } from "@/lib/utils";
import { useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import { sectionsForRoles, canAccessHref, isMobileTabActive, mobileTabsForRoles, quickActionsForRoles } from "./navConfig";
import { NavModules, NavQuickActions } from "./NavModules";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useCopilotEnabled } from "@/hooks/useCopilotEnabled";
import { useFeatureAccess } from "@/hooks/useFeatureAccess";

const STAFF = ["admin", "tecnico"];
const addActions: { label: string; href: string; icon: LucideIcon; roles: string[] }[] = [
  { label: "Nova OS", href: "/ordens-servico", icon: Wrench, roles: ["admin", "tecnico", "consulta"] },
  { label: "Nova venda", href: "/pdv", icon: ShoppingCart, roles: STAFF },
  { label: "Orçamento", href: "/orcamentos", icon: FileText, roles: STAFF },
  { label: "Cliente", href: "/clientes", icon: UserPlus, roles: ["admin", "tecnico", "consulta"] },
  { label: "Estoque", href: "/estoque", icon: Package, roles: ["admin", "tecnico", "consulta"] },
];

/**
 * Barra inferior do celular: Início, OS, Vender, Clientes e Mais.
 * Quem não pode vender (papel ou tela bloqueada) simplesmente não vê a aba;
 * todo o restante da navegação, inclusive adicionar, fica dentro do Mais.
 */
export function BottomNav() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { roles } = useAuth();
  const { blocked } = usePermissions();
  const [moreOpen, setMoreOpen] = useState(false);
  const copilotEnabled = useCopilotEnabled();
  const { features: planFeatures, loading: planFeaturesLoading } = useFeatureAccess();
  const planFeaturesArg = planFeaturesLoading ? undefined : planFeatures;
  const sections = sectionsForRoles(roles, blocked, { copilot: copilotEnabled, planFeatures: planFeaturesArg });
  const tabs = mobileTabsForRoles(roles, blocked, { planFeatures: planFeaturesArg });
  const actions = addActions.filter(a => roles.some(r => a.roles.includes(r)) && canAccessHref(a.href, roles, blocked));
  const moreActive = moreOpen || !tabs.some(tab => isMobileTabActive(tab.href, pathname));

  return (
    <>
      <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
        <SheetContent side="bottom" className="lg:hidden max-h-[85dvh] overflow-y-auto rounded-t-3xl pb-[calc(env(safe-area-inset-bottom)+1rem)]">
          <SheetHeader><SheetTitle>Mais</SheetTitle></SheetHeader>
          <div className="mt-3">
            <NavQuickActions actions={quickActionsForRoles(roles, blocked, { planFeatures: planFeaturesArg })} onNavigate={() => setMoreOpen(false)} />
          </div>
          {actions.length > 0 && (
            <div className="mt-4">
              <p className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                <Plus className="h-3.5 w-3.5" /> Adicionar
              </p>
              <div className="grid grid-cols-3 gap-3">
                {actions.map(a => (
                  <button key={a.label} onClick={() => { setMoreOpen(false); navigate(a.href); }}
                    className="flex min-h-20 flex-col items-center justify-center gap-2 rounded-2xl border border-emerald-950/[0.07] bg-white p-3 text-sm font-medium shadow-[0_14px_34px_-28px_rgba(3,20,15,0.5)] active:scale-95">
                    <span className="flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-br from-emerald-400 to-lime-300 text-emerald-950"><a.icon className="h-5 w-5" /></span>
                    {a.label}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="mt-2"><NavModules sections={sections} onNavigate={() => setMoreOpen(false)} /></div>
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
          <button type="button" aria-label="Mais" aria-expanded={moreOpen} onClick={() => setMoreOpen(true)}
            className={cn(
              "relative flex min-h-14 flex-1 flex-col items-center justify-center gap-1 rounded-t-2xl px-1 py-2 transition-transform active:scale-95",
              moreActive ? "text-primary" : "text-muted-foreground",
            )}>
            {moreActive && <span aria-hidden className="absolute inset-x-4 top-0 h-1 rounded-b-full bg-primary" />}
            <Menu className="h-6 w-6" strokeWidth={moreActive ? 2.4 : 2} />
            <span className={cn("text-[11px] leading-none", moreActive ? "font-bold" : "font-medium")}>Mais</span>
          </button>
        </div>
      </nav>
    </>
  );
}
