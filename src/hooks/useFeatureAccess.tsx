import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { useOrganization } from './useOrganization';
import {
  ALL_PLAN_FEATURES,
  resolvePlanFeatures,
  type PlanFeatureKey,
} from '../../supabase/functions/_shared/plan-features';

export type FeatureKey = PlanFeatureKey;

/**
 * Recursos do plano da empresa, resolvidos pela mesma regra do servidor
 * (`_shared/plan-features.ts`): VIP/cortesia libera tudo, snapshot de
 * grandfathering preserva quem já usava, fiscal só com módulo contratado.
 */
export function useFeatureAccess() {
  const { organization, isPlatformAdmin, loading: orgLoading } = useOrganization();
  const [features, setFeatures] = useState<FeatureKey[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (orgLoading) return;
    if (isPlatformAdmin) {
      setFeatures([...ALL_PLAN_FEATURES]);
      setLoading(false);
      return;
    }
    if (!organization) { setFeatures([]); setLoading(false); return; }

    let cancelled = false;
    (async () => {
      const query = supabase.from('subscription_plans' as any).select('features');
      const { data, error } = organization.plan_id
        ? await query.eq('id', organization.plan_id).maybeSingle()
        : await query.eq('slug', organization.plan).maybeSingle();
      if (cancelled) return;
      if (error) {
        console.error('Erro ao carregar recursos do plano:', error);
        toast.error("Não foi possível verificar os recursos do seu plano. Tente novamente.");
        // Em falha, resolve só pelo slug/snapshot local: nunca libera além da matriz.
        setFeatures(resolvePlanFeatures(organization));
        setLoading(false);
        return;
      }
      setFeatures(resolvePlanFeatures(organization, (data as { features?: unknown } | null)?.features));
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [organization, isPlatformAdmin, orgLoading]);

  const has = (key: FeatureKey) => features.includes(key);
  return { features, has, loading: loading || orgLoading };
}
