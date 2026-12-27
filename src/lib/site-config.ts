/**
 * Conteúdo editável do site público (tabela `site_config`).
 * O painel administrativo grava `landing_hero` e `site_contact`; a Landing lê os mesmos registros.
 */

export interface LandingHeroConfig {
  badge: string;
  title: string;
  highlight: string;
  description: string;
  ctaPrimary: string;
}

export interface SiteContactConfig {
  whatsapp: string;
  email: string;
  instagram: string;
  address: string;
}

export interface SiteConfigRow {
  key: string;
  value: unknown;
}

export const DEFAULT_LANDING_HERO: LandingHeroConfig = {
  badge: 'Sistema de gestão para empresas que vivem de operação',
  title: 'Menos planilhas.',
  highlight: 'Mais negócio.',
  description:
    'Controle suas vendas, estoque, clientes, dinheiro e atendimentos em um só lugar. O LivreOS organiza a rotina da sua empresa para você decidir com clareza, sem depender de planilhas espalhadas.',
  ctaPrimary: 'Começar 7 dias grátis',
};

export const DEFAULT_SITE_CONTACT: SiteContactConfig = {
  whatsapp: '',
  email: '',
  instagram: '',
  address: '',
};

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

const asText = (value: unknown, fallback: string): string => (typeof value === 'string' ? value : fallback);

export function parseLandingHero(value: unknown): LandingHeroConfig {
  const raw = asRecord(value);
  return {
    badge: asText(raw.badge, DEFAULT_LANDING_HERO.badge),
    title: asText(raw.title, DEFAULT_LANDING_HERO.title),
    highlight: asText(raw.highlight, DEFAULT_LANDING_HERO.highlight),
    description: asText(raw.description, DEFAULT_LANDING_HERO.description),
    ctaPrimary: asText(raw.cta_primary, DEFAULT_LANDING_HERO.ctaPrimary),
  };
}

export function parseSiteContact(value: unknown): SiteContactConfig {
  const raw = asRecord(value);
  return {
    whatsapp: asText(raw.whatsapp, DEFAULT_SITE_CONTACT.whatsapp).trim(),
    email: asText(raw.email, DEFAULT_SITE_CONTACT.email).trim(),
    instagram: asText(raw.instagram, DEFAULT_SITE_CONTACT.instagram).trim(),
    address: asText(raw.address, DEFAULT_SITE_CONTACT.address).trim(),
  };
}

export function readSiteConfig(rows: SiteConfigRow[] | null | undefined): {
  hero: LandingHeroConfig;
  contact: SiteContactConfig;
} {
  const heroRow = (rows ?? []).find((row) => row.key === 'landing_hero');
  const contactRow = (rows ?? []).find((row) => row.key === 'site_contact');
  return {
    hero: parseLandingHero(heroRow?.value),
    contact: parseSiteContact(contactRow?.value),
  };
}

/** Link de conversa no WhatsApp; `null` quando não há números configurados. */
export function whatsappUrl(phone: string): string | null {
  const digits = phone.replace(/\D/g, '');
  return digits ? `https://wa.me/${digits}` : null;
}

/** URL do perfil no Instagram aceitando `@usuario` ou o link completo. */
export function instagramUrl(handle: string): string | null {
  const cleaned = handle
    .trim()
    .replace(/^https?:\/\/(www\.)?instagram\.com\//i, '')
    .replace(/^@+/, '')
    .replace(/[/?#].*$/, '')
    .trim();
  return cleaned ? `https://instagram.com/${cleaned}` : null;
}
