import { useEffect, useState, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { useOrganization } from '@/hooks/useOrganization';
import type { CustomType } from '@/lib/equipment-segments';

export interface OrgSegmentSettings {
  segmentos: string[];
  tipos_custom: CustomType[];
}

const DEFAULTS: OrgSegmentSettings = { segmentos: [], tipos_custom: [] };

export function useOrgSegments() {
  const { organization, loading: orgLoading } = useOrganization();
  const [data, setData] = useState<OrgSegmentSettings>(DEFAULTS);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (orgLoading) return; // empresa resolvendo é carregando, não segmento vazio
    if (!organization) { setLoading(false); return; }
    setLoading(true);
    try {
      const { data: row, error } = await supabase
        .from('organizations' as any)
        .select('settings')
        .eq('id', organization.id)
        .maybeSingle();
      if (error) throw error;
      const s = ((row as any)?.settings || {}) as any;
      setData({
        segmentos: Array.isArray(s.segmentos) ? s.segmentos : [],
        tipos_custom: Array.isArray(s.tipos_custom) ? s.tipos_custom : [],
      });
    } catch (err) {
      console.error("Erro ao carregar segmentos da empresa:", err);
      toast.error("Não foi possível carregar os segmentos da empresa.");
    } finally {
      setLoading(false);
    }
  }, [organization, orgLoading]);

  useEffect(() => { load(); }, [load]);

  const save = useCallback(async (patch: Partial<OrgSegmentSettings>) => {
    if (!organization) return;
    const { data: row } = await supabase
      .from('organizations' as any)
      .select('settings')
      .eq('id', organization.id)
      .maybeSingle();
    const current = ((row as any)?.settings || {}) as any;
    const next = { ...current, ...patch };
    const { error } = await supabase
      .from('organizations' as any)
      .update({ settings: next })
      .eq('id', organization.id);
    if (error) throw error;
    setData(prev => ({ ...prev, ...patch }));
    await load();
  }, [organization, load]);

  return { ...data, loading: loading || orgLoading, save, reload: load };
}
