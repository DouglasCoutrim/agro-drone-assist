import { Navigate, useSearchParams } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useOrganization } from "@/hooks/useOrganization";
import { Loader2, Menu } from "lucide-react";
import OverviewTab from "@/components/admin/OverviewTab";
import TenantsTab from "@/components/admin/TenantsTab";
import PlansTab from "@/components/admin/PlansTab";
import SupportTab from "@/components/admin/SupportTab";
import BroadcastTab from "@/components/admin/BroadcastTab";
import WikiTab from "@/components/admin/WikiTab";
import ConfigTab from "@/components/admin/ConfigTab";
import SiteTab from "@/components/admin/SiteTab";
import RecebimentosTab from "@/components/admin/RecebimentosTab";
import FinanceiroTab from "@/components/admin/FinanceiroTab";
import { PlatformSidebar } from "@/components/layout/PlatformSidebar";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { useState } from "react";
import { Button } from "@/components/ui/button";

const TAB_TITLES: Record<string, string> = {
  overview: "Visão Geral",
  tenants: "Gerenciamento de Clientes",
  plans: "Planos e Preços",
  recebimentos: "Faturas e Recebimentos",
  finance: "Financeiro da Plataforma",
  checkout: "Checkout e Pagamentos",
  support: "Suporte Global",
  broadcast: "Comunicados do Sistema",
  wiki: "Wiki Administrativa",
  site: "Gestão do Site",
  config: "Configurações e Auditoria",
};

export default function AdminMaster() {
  const { loading: authLoading } = useAuth();
  const { isPlatformAdmin, loading } = useOrganization();
  const [searchParams] = useSearchParams();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const rawTab = searchParams.get("tab") || "overview";
  const activeTab = rawTab in TAB_TITLES ? rawTab : "overview";

  if (loading || authLoading)
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="animate-spin text-primary" />
      </div>
    );

  if (!isPlatformAdmin) return <Navigate to="/auth" replace />;

  const renderContent = () => {
    switch (activeTab) {
      case "overview": return <OverviewTab />;
      case "tenants": return <TenantsTab />;
      case "plans": return <PlansTab />;
      case "recebimentos": return <RecebimentosTab initialTab="faturas" />;
      case "finance": return <FinanceiroTab />;
      case "checkout": return <RecebimentosTab initialTab="checkout" />;
      case "support": return <SupportTab />;
      case "broadcast": return <BroadcastTab />;
      case "wiki": return <WikiTab />;
      case "site": return <SiteTab />;
      case "config": return <ConfigTab />;
      default: return <OverviewTab />;
    }
  };

  return (
    <div className="relative isolate flex min-h-screen w-full flex-col overflow-x-clip bg-background pb-[env(safe-area-inset-bottom)] text-foreground selection:bg-primary/20 md:flex-row">
      {/* Fundo claro com grade e brilhos, igual ao restante do sistema */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
        <div className="lp-grid absolute inset-0 opacity-60" />
        <div className="lp-glow absolute -right-32 -top-24 h-[420px] w-[420px] rounded-full bg-emerald-400/10 blur-[130px]" />
      </div>

      <div className="hidden md:block md:sticky md:top-0 md:h-screen border-r border-border">
        <PlatformSidebar />
      </div>

      <main className="flex-1 flex flex-col min-w-0">
        {/* Header contextual */}
        <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between border-b border-emerald-950/[0.06] bg-[#f4f9f6]/85 px-4 backdrop-blur-xl md:px-8">
          <div className="flex items-center gap-4">
            <Sheet open={isSidebarOpen} onOpenChange={setIsSidebarOpen}>
              <SheetTrigger asChild className="md:hidden">
                <Button variant="ghost" size="icon">
                  <Menu className="h-5 w-5" />
                  <span className="sr-only">Abrir menu administrativo</span>
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="w-[280px] border-sidebar-border bg-sidebar p-0 text-sidebar-foreground [&>button]:text-sidebar-foreground/75 [&>button]:hover:bg-sidebar-accent [&>button]:hover:text-sidebar-accent-foreground">
                <PlatformSidebar onNavigate={() => setIsSidebarOpen(false)} />
              </SheetContent>
            </Sheet>
            <h1 className="text-[clamp(0.9rem,4vw,1.125rem)] font-semibold text-foreground truncate max-w-[200px] md:max-w-none">
              {TAB_TITLES[activeTab]}
            </h1>
          </div>
          <div className="flex items-center gap-2 md:gap-4">
            <ThemeToggle />
            <div className="hidden md:block px-3 py-1 rounded-full bg-primary/10 border border-primary/20">
              <span className="text-[11px] text-primary font-medium">Ambiente Seguro</span>
            </div>
          </div>
        </header>

        {/* Content area */}
        <div className="flex-1 p-4 md:p-8 pb-24 md:pb-12">
          <div className="max-w-[1400px] mx-auto animate-in fade-in slide-in-from-bottom-2 duration-500">
            {renderContent()}
          </div>
        </div>
      </main>
    </div>
  );
}
