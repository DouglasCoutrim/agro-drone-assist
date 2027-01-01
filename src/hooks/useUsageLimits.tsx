import { useEffect, useState, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useOrganization } from './useOrganization';

interface UsageLimits {
  loading: boolean;
  plan: string;
  osUsed: number;
  osLimit: number; // -1 = unlimited
  usersUsed: number;
  usersLimit: number;
  canCreateOS: boolean;
  canInviteUser: boolean;
  refetch: () => Promise<void>;
}

type PlanLimits = { max_users: number; max_os_per_month: number };

const isValidLimit = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= -1;

const normalizePlanSlug = (value: unknown) => {
  const slug = String(value ?? '').trim().toLowerCase();
  return slug === 'trial' ? 'bronze' : slug;
};

const PLAN_LIMITS_BY_SLUG: Record<string, PlanLimits> = {
  mei: { max_users: 1, max_os_per_month: 50 },
  bronze: { max_users: 2, max_os_per_month: 30 },
  prata: { max_users: 5, max_os_per_month: 100 },
  ouro: { max_users: 50, max_os_per_month: 2000 },
  cortesia: { max_users: -1, max_os_per_month: -1 },
};

export function useUsageLimits(): UsageLimits {
  const { organization, isPlatformAdmin, loading: orgLoading } = useOrganization();
  const [state, setState] = useState({
    loading: true,
    osUsed: 0,
    osLimit: 30,
    usersUsed: 0,
    usersLimit: 2,
  });

  const fetchUsage = useCallback(async () => {
    if (orgLoading) return; // empresa resolvendo é carregando, não limite zerado
    if (!organization) {
      setState(s => ({ ...s, loading: false }));
      return;
    }

    const slug = normalizePlanSlug(organization.plan);
    const [planByIdRes, osRes, usersRes] = await Promise.all([
      organization.plan_id
        ? supabase.from('subscription_plans' as any).select('max_users,max_os_per_month').eq('id', organization.plan_id).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      supabase.rpc('count_os_current_month' as any, { _org: organization.id }),
      supabase.rpc('count_active_users' as any, { _org: organization.id }),
    ]);

    // Grandfathering: com plan_id, o snapshot contratado manda sobre o catálogo.
    // Sem plan_id, tentamos o slug antes do snapshot legado.
    let planData = (planByIdRes.data as PlanLimits | null) ?? null;
    if (!planData && slug) {
      const { data } = await supabase
        .from('subscription_plans' as any)
        .select('max_users,max_os_per_month')
        .eq('slug', slug)
        .maybeSingle();
      planData = (data as PlanLimits | null) ?? null;
    }

    const snapshot = isValidLimit(organization.max_users) && isValidLimit(organization.max_os_per_month)
      ? { max_users: organization.max_users, max_os_per_month: organization.max_os_per_month }
      : null;
    const plan: PlanLimits = organization.is_vip
      ? { max_users: -1, max_os_per_month: -1 }
      : (organization.plan_id ? snapshot : null) ?? planData ?? PLAN_LIMITS_BY_SLUG[slug] ?? snapshot ?? { max_users: 2, max_os_per_month: 30 };
    setState({
      loading: false,
      osUsed: (osRes.data as any) ?? 0,
      osLimit: plan.max_os_per_month,
      usersUsed: (usersRes.data as any) ?? 0,
      usersLimit: plan.max_users,
    });
  }, [organization, orgLoading]);

  useEffect(() => { fetchUsage(); }, [fetchUsage]);

  const canCreateOS = isPlatformAdmin || state.osLimit === -1 || state.osUsed < state.osLimit;
  const canInviteUser = isPlatformAdmin || state.usersLimit === -1 || state.usersUsed < state.usersLimit;

  return {
    loading: state.loading || orgLoading,
    plan: organization?.plan ?? 'bronze',
    osUsed: state.osUsed,
    osLimit: state.osLimit,
    usersUsed: state.usersUsed,
    usersLimit: state.usersLimit,
    canCreateOS,
    canInviteUser,
    refetch: fetchUsage,
  };
}
