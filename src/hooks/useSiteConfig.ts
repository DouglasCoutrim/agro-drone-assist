import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import {
  DEFAULT_LANDING_HERO,
  DEFAULT_SITE_CONTACT,
  readSiteConfig,
  type LandingHeroConfig,
  type SiteConfigRow,
  type SiteContactConfig,
} from '@/lib/site-config';

const SITE_CONFIG_KEYS = ['landing_hero', 'site_contact'];

/**
 * Lê o conteúdo editável do site público (`site_config`) e devolve os textos do hero
 * e os dados de contato já normalizados. Enquanto a consulta não volta (ou se falhar),
 * usa o conteúdo padrão compartilhado com o painel administrativo.
 */
export function useSiteConfig(): { hero: LandingHeroConfig; contact: SiteContactConfig } {
  const [config, setConfig] = useState(() => ({
    hero: DEFAULT_LANDING_HERO,
    contact: DEFAULT_SITE_CONTACT,
  }));

  useEffect(() => {
    let ativo = true;
    supabase
      .from('site_config')
      .select('key,value')
      .in('key', SITE_CONFIG_KEYS)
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
