import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";

export interface Organization {
  id: string;
  name: string;
  slug: string;
  plan: string;
  plan_id: string | null;
  is_vip: boolean;
  status: string;
  subscription_status?: string | null;
  trial_ends_at: string | null;
  next_due_date: string | null;
  monthly_fee: number;
  blocked_at: string | null;
  blocked_reason: string | null;
  cancel_at_period_end?: boolean | null;
  canceled_at?: string | null;
  asaas_subscription_id?: string | null;
  asaas_subscription_status?: string | null;
  asaas_subscription_billing_type?: string | null;
  max_users: number;
  max_os_per_month: number;
  cortesia_ate?: string | null;
  fiscal_module_active?: boolean | null;
  plan_features_snapshot?: unknown;
}

const orgCache = new Map<string, { organization: Organization | null; isPlatformAdmin: boolean }>();
const orgInflight = new Map<string, Promise<{ organization: Organization | null; isPlatformAdmin: boolean }>>();

export function useOrganization() {
  const { user } = useAuth();
  const cached = user ? orgCache.get(user.id) : undefined;
  const [organization, setOrganization] = useState<Organization | null>(cached?.organization ?? null);
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(cached?.isPlatformAdmin ?? false);
  // Guarda para qual usuário o resultado já foi resolvido. Enquanto não bate com o
  // `user` atual, `loading` continua verdadeiro — evita que o ProtectedRoute decida
  // com isPlatformAdmin=false (ex.: após F5) e mande o platform admin para /dashboard.
  const [resolvedUserId, setResolvedUserId] = useState<string | null>(cached && user ? user.id : null);
  const [fetching, setFetching] = useState(!cached);

  useEffect(() => {
    if (!user) {
      orgCache.clear();
      setOrganization(null);
      setIsPlatformAdmin(false);
      setResolvedUserId(null);
      setFetching(false);
      return;
    }

    let cancelled = false;
    // O cache serve apenas para renderização imediata. A consulta continua
    // sendo feita para refletir alterações de plano feitas pelo administrador.
    const hit = orgCache.get(user.id);
    if (hit) {
      setOrganization(hit.organization);
      setIsPlatformAdmin(hit.isPlatformAdmin);
    }
    setFetching(true);
    let p = orgInflight.get(user.id);
    if (!p) {
      p = (async () => {
      let org: Organization | null = null;
      let isPA = false;
      try {
        const { data: pa, error: paErr } = await supabase.rpc("is_platform_admin", {
          _user_id: user.id,
        });
        if (paErr) throw paErr;
        isPA = pa === true;

        {
          // Admin da plataforma que também pertence a uma empresa continua
          // com a empresa do perfil carregada; quem barra tela de tenant
          // para platform admin é o ProtectedRoute, não a ausência de org.
          const { data: profile, error: profileErr } = await supabase
            .from("profiles")
            .select("organization_id")
            .eq("id", user.id)
            .maybeSingle();
          if (profileErr) throw profileErr;

          if (profile?.organization_id) {
            const { data: orgData, error: orgErr } = await supabase
              .from("organizations" as any)
              .select("*")
              .eq("id", profile.organization_id)
              .maybeSingle();
            if (orgErr) throw orgErr;
            org = (orgData as any) ?? null;
          }
        }
      } catch (e) {
        console.error("useOrganization error:", e);
        return { organization: org, isPlatformAdmin: isPA, failed: true } as any;
      }
      return { organization: org, isPlatformAdmin: isPA };
      })();
      orgInflight.set(user.id, p);
    }
    p.then((r: any) => {
      orgInflight.delete(user.id);
      if (!r.failed) orgCache.set(user.id, { organization: r.organization, isPlatformAdmin: r.isPlatformAdmin });
      if (!cancelled) {
        setIsPlatformAdmin(r.isPlatformAdmin);
        setOrganization(r.organization);
        setResolvedUserId(user.id);
        setFetching(false);
      }
    });

    return () => { cancelled = true; };
  }, [user]);

  const loading = fetching || (!!user && resolvedUserId !== user.id);
  return { organization, isPlatformAdmin, loading };
}
