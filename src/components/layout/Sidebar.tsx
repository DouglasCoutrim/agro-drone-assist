import { usePermissions } from "@/hooks/usePermissions";
import { cn } from "@/lib/utils";
import { ShieldCheck } from "lucide-react";
import { Link } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { LivreOSLogo } from "@/components/brand/LivreOSLogo";
import { quickActionsForRoles, sectionsForRoles } from "./navConfig";
import { NavModules, NavQuickActions } from "./NavModules";
import { useCopilotEnabled } from "@/hooks/useCopilotEnabled";
import { useFeatureAccess } from "@/hooks/useFeatureAccess";

interface SidebarProps { className?: string; }

// Platform section removed from main sidebar as requested to avoid confusion with client dashboard

export function Sidebar({ className }: SidebarProps) {
  const { roles, user } = useAuth();
  const { blocked } = usePermissions();
  const copilotEnabled = useCopilotEnabled();
  const { features: planFeatures, loading: planFeaturesLoading } = useFeatureAccess();
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(false);

  useEffect(() => {
    if (user) {
      supabase.from("platform_admins").select("user_id").eq("user_id", user.id).maybeSingle()
        .then(({ data }) => setIsPlatformAdmin(!!data));
    }
  }, [user]);

  return (
    <div className={cn(
      "relative flex h-full flex-col bg-sidebar overflow-hidden flex-shrink-0",
      className
    )} style={{ width: "var(--sidebar-width)" }}>
      {/* Brilho esmeralda no topo, como no painel da marca do login */}
      <div aria-hidden className="pointer-events-none absolute -left-16 -top-24 h-56 w-56 rounded-full bg-emerald-500/20 blur-3xl" />

      {/* Logo */}
      <Link to="/dashboard" className="relative flex items-center border-b border-white/[0.06] px-5 py-5" aria-label="LivreOS Enterprise - início">
        <LivreOSLogo size="md" tone="onDark" />
      </Link>

      {/* Atalhos fixos do balcão, fora da rolagem do menu */}
      <div className="relative px-3 pb-2 pt-3">
        <NavQuickActions dark actions={quickActionsForRoles(roles, blocked, { planFeatures: planFeaturesLoading ? undefined : planFeatures })} />
      </div>

      {/* Navigation */}
      <nav className="relative flex-1 px-3 py-2 space-y-1 overflow-y-auto scrollbar-thin">
        <NavModules dark sections={sectionsForRoles(roles, blocked, { copilot: copilotEnabled, planFeatures: planFeaturesLoading ? undefined : planFeatures })} />
      </nav>

      {isPlatformAdmin && (
        <div className="border-t border-sidebar-border px-3 py-3">
          <Link
            to="/admin/dashboard"
            className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-all duration-150 bg-sidebar-accent text-sidebar-accent-foreground hover:bg-sidebar-primary hover:text-sidebar-primary-foreground mb-2"
          >
            <ShieldCheck className="h-4 w-4 shrink-0" />
            Painel Admin Master
          </Link>
        </div>
      )}
    </div>
  );
}
