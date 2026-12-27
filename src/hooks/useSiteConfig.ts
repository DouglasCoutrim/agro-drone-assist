import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import {
  DEFAULT_SITE_CONFIG,
  SITE_CONFIG_ROW_KEYS,
  readSiteConfig,
  type SiteConfig,
  type SiteConfigRow,
} from '@/lib/site-config';

/**
 * Lê todo o conteúdo editável do site público (`site_config`) e devolve as seções já
 * normalizadas (hero, contato, navegação, segmentos, módulos, glossário, sistema, planos,
 * FAQ, chamada final e rodapé). Enquanto a consulta não volta (ou se falhar), usa os
 * padrões compartilhados com o painel administrativo.
 */
export function useSiteConfig(): SiteConfig {
  const [config, setConfig] = useState<SiteConfig>(() => DEFAULT_SITE_CONFIG);

  useEffect(() => {
    let ativo = true;
    supabase
      .from('site_config')
      .select('key,value')
      .in('key', SITE_CONFIG_ROW_KEYS)
      .then(({ data }) => {
        if (!ativo || !data) return;
        setConfig(readSiteConfig(data as SiteConfigRow[]));
      });
    return () => {
      ativo = false;
    };
  }, []);

  return config;
}
