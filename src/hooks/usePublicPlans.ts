import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { mergePublicPlans, PUBLIC_PLAN_SLUGS, type DbPlanRow, type PublicPlan } from '@/lib/plan-catalog';

/**
 * Fonte única dos números públicos dos planos: lê `subscription_plans` (preço e limites)
 * e combina com o conteúdo do catálogo (`plan-catalog.ts`). Enquanto a consulta não volta
 * (ou se falhar), devolve o fallback compartilhado — nunca preços duplicados nas telas.
 */
export function usePublicPlans() {
  const [plans, setPlans] = useState<PublicPlan[]>(() => mergePublicPlans([]));
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let ativo = true;
    supabase
      .from('subscription_plans')
      .select('id,slug,monthly_price,max_users,max_os_per_month')
      .eq('active', true)
      .in('slug', [...PUBLIC_PLAN_SLUGS])
      .then(({ data }) => {
        if (!ativo) return;
        setPlans(mergePublicPlans((data as DbPlanRow[] | null) ?? []));
        setLoading(false);
      });
    return () => {
      ativo = false;
    };
  }, []);

  return { plans, loading };
}
