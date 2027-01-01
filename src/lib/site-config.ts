/**
 * Conteúdo editável do site público (tabela `site_config`).
 *
 * Cada seção/bloco da Landing tem uma chave própria na tabela (`landing_hero`, `landing_segments`,
 * `landing_modules`, ...). O painel administrativo (`SiteTab`) grava cada chave e a Landing lê as
 * mesmas linhas por `useSiteConfig`. Quando uma chave não existe (ou o valor está inválido), os
 * padrões abaixo — idênticos ao conteúdo original da página — são usados.
 */
import {
  FEATURE_GLOSSARY,
  GLOSSARY_GROUPS,
  NOTAS_FISCAIS_INFO,
  PLAN_CATALOG,
  PLAN_COMPARISON_NOTES,
  PLAN_COMPARISON_ROWS,
  PUBLIC_FAQ,
  PUBLIC_PLAN_SLUGS,
  SYSTEM_EXPLANATION,
  type GlossaryGroupId,
  type GlossaryItem,
  type PlanComparisonRow,
  type PublicFaqItem,
  type PublicPlanSlug,
} from './plan-catalog';

export interface LandingHeroConfig {
  badge: string;
  title: string;
  highlight: string;
  description: string;
  ctaPrimary: string;
  ctaSecondary: string;
  trustItems: string[];
  mockupCaption: string;
}

export interface SiteContactConfig {
  whatsapp: string;
  email: string;
  instagram: string;
  address: string;
}

export interface SiteSeoConfig {
  title: string;
  description: string;
}

export interface NavLinkConfig {
  label: string;
  href: string;
}

export interface LandingNavConfig {
  links: NavLinkConfig[];
  loginLabel: string;
  signupLabel: string;
  appLabel: string;
  mobileLoginLabel: string;
  mobileSignupLabel: string;
}

export interface SegmentItemConfig {
  title: string;
  text: string;
}

export interface LandingSegmentsConfig {
  title: string;
  subtitle: string;
  items: SegmentItemConfig[];
}

/** Ordem fixa dos cards do bento; cada id tem um visual próprio na Landing. */
export const MODULE_CARD_IDS = ['vendas', 'estoque', 'financeiro', 'os', 'clientes'] as const;
export type ModuleCardId = (typeof MODULE_CARD_IDS)[number];

export interface ModuleCardConfig {
  id: ModuleCardId;
  title: string;
  text: string;
}

export interface LandingModulesConfig {
  badge: string;
  title: string;
  description: string;
  cards: ModuleCardConfig[];
}

export interface LandingGlossaryConfig {
  badge: string;
  title: string;
  description: string;
  items: GlossaryItem[];
}

export interface PillarConfig {
  title: string;
  text: string;
}

export interface LandingSystemConfig {
  badge: string;
  title: string;
  description: string;
  modulesLeft: string[];
  modulesRight: string[];
  baseTitle: string;
  baseText: string;
  baseTags: string[];
  pillars: PillarConfig[];
}

export interface PlanOverrideConfig {
  name: string;
  tagline: string;
  ctaLabel: string;
  youCan: string[];
  notIncludedLabel: string;
  notIncluded: string[];
}

export interface PricingNotasConfig {
  title: string;
  titleSuffix: string;
  offer: string;
  summary: string;
  note: string;
  coverageTitle: string;
  types: string[];
}

export interface LandingPricingConfig {
  badge: string;
  title: string;
  description: string;
  cycleHint: string;
  featuredBadge: string;
  youCanLabel: string;
  addonTitle: string;
  addonText: string;
  compareLinkLabel: string;
  footnote: string;
  notas: PricingNotasConfig;
  compareTitle: string;
  compareDescription: string;
  plans: Record<PublicPlanSlug, PlanOverrideConfig>;
  comparisonRows: PlanComparisonRow[];
  comparisonNotes: string[];
}

export interface LandingFaqConfig {
  eyebrow: string;
  title: string;
  description: string;
  ctaLabel: string;
  items: PublicFaqItem[];
}

export interface LandingCtaConfig {
  badge: string;
  title: string;
  description: string;
  ctaLabel: string;
  secondaryLabel: string;
}

export interface FooterLinkConfig {
  label: string;
  href: string;
}

export interface LandingFooterConfig {
  description: string;
  productTitle: string;
  productLinks: FooterLinkConfig[];
  accessTitle: string;
  loginLabel: string;
  signupLabel: string;
  passwordLabel: string;
  copyright: string;
  tagline: string;
}

export interface SiteConfig {
  hero: LandingHeroConfig;
  contact: SiteContactConfig;
  seo: SiteSeoConfig;
  nav: LandingNavConfig;
  segments: LandingSegmentsConfig;
  modules: LandingModulesConfig;
  glossary: LandingGlossaryConfig;
  system: LandingSystemConfig;
  pricing: LandingPricingConfig;
  faq: LandingFaqConfig;
  cta: LandingCtaConfig;
  footer: LandingFooterConfig;
}

export type SiteConfigSectionKey = keyof SiteConfig;

/** Chave de cada seção na tabela `site_config`. */
export const SITE_CONFIG_KEYS: Record<SiteConfigSectionKey, string> = {
  hero: 'landing_hero',
  contact: 'site_contact',
  seo: 'landing_seo',
  nav: 'landing_nav',
  segments: 'landing_segments',
  modules: 'landing_modules',
  glossary: 'landing_glossary',
  system: 'landing_system',
  pricing: 'landing_pricing',
  faq: 'landing_faq',
  cta: 'landing_cta',
  footer: 'landing_footer',
};

export const SITE_CONFIG_ROW_KEYS: string[] = Object.values(SITE_CONFIG_KEYS);

export interface SiteConfigRow {
  key: string;
  value: unknown;
}

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

export const DEFAULT_LANDING_HERO: LandingHeroConfig = {
  badge: 'Sistema de gestão para empresas que vivem de operação',
  title: 'Menos planilhas.',
  highlight: 'Mais negócio.',
  description:
    'Controle suas vendas, estoque, clientes, dinheiro e atendimentos em um só lugar. O LivreOS organiza a rotina da sua empresa para você decidir com clareza, sem depender de planilhas espalhadas.',
  ctaPrimary: 'Começar 7 dias grátis',
  ctaSecondary: 'Entrar no sistema',
  trustItems: ['Sem cartão de crédito', 'Cancele quando quiser', 'Suporte incluso'],
  mockupCaption: 'Demonstração do painel · dados ilustrativos',
};

export const DEFAULT_SITE_CONTACT: SiteContactConfig = {
  whatsapp: '',
  email: '',
  instagram: '',
  address: '',
};

export const DEFAULT_SITE_SEO: SiteSeoConfig = {
  title: 'LivreOS | Controle vendas, estoque, clientes, dinheiro e atendimentos',
  description: SYSTEM_EXPLANATION,
};

export const DEFAULT_LANDING_NAV: LandingNavConfig = {
  links: [
    { label: 'Módulos', href: '#modulos' },
    { label: 'Recursos', href: '#recursos' },
    { label: 'Planos', href: '#planos' },
    { label: 'Dúvidas', href: '#faq' },
  ],
  loginLabel: 'Entrar no sistema',
  signupLabel: 'Criar minha conta',
  appLabel: 'Acessar painel',
  mobileLoginLabel: 'Entrar',
  mobileSignupLabel: 'Testar grátis',
};

export const DEFAULT_LANDING_SEGMENTS: LandingSegmentsConfig = {
  title: 'Feito para quem vive a operação',
  subtitle: 'Da loja ao campo, o LivreOS se adapta ao jeito da sua empresa.',
  items: [
    { title: 'Lojas e comércio', text: 'Venda, estoque, clientes e caixa com menos retrabalho.' },
    { title: 'Empresas agropecuárias', text: 'Produtos, compras e relacionamento com o produtor organizados.' },
    { title: 'Prestadores de serviço', text: 'Orçamentos, atendimento e financeiro em um só fluxo.' },
    { title: 'Assistências técnicas', text: 'Ordens de serviço, peças e histórico de cada equipamento.' },
  ],
};

export const DEFAULT_LANDING_MODULES: LandingModulesConfig = {
  badge: 'Módulos que conversam entre si',
  title: 'Tudo o que a operação precisa, na mesma tela.',
  description:
    'Vendas, estoque, financeiro, clientes e ordens de serviço compartilham a mesma base. Você vende e o estoque, o caixa e o histórico do cliente se atualizam juntos.',
  cards: [
    {
      id: 'vendas',
      title: 'Vendas e PDV',
      text: 'Venda em segundos, com estoque, caixa e histórico do cliente atualizados na hora.',
    },
    {
      id: 'estoque',
      title: 'Estoque inteligente',
      text: 'Entradas, saídas e mínimo de cada item sob controle, com alerta antes de faltar.',
    },
    {
      id: 'financeiro',
      title: 'Financeiro conectado',
      text: 'Receitas, despesas e contas a receber na mesma visão do que foi vendido.',
    },
    {
      id: 'os',
      title: 'Ordens de serviço',
      text: 'Do recebimento à entrega: status, peças, técnico responsável e prazos claros.',
    },
    {
      id: 'clientes',
      title: 'Clientes e histórico',
      text: 'Cada compra, orçamento e atendimento fica registrado no cadastro do cliente.',
    },
  ],
};

export const DEFAULT_LANDING_GLOSSARY: LandingGlossaryConfig = {
  badge: 'Sem termos técnicos',
  title: 'O que cada recurso significa',
  description: SYSTEM_EXPLANATION,
  items: clone(FEATURE_GLOSSARY),
};

export const DEFAULT_LANDING_SYSTEM: LandingSystemConfig = {
  badge: 'Amplitude sob controle',
  title: 'Tudo o que a empresa precisa, sem sistemas separados.',
  description:
    'Você não precisa de vários sistemas para vender, controlar o estoque, receber e atender bem. No LivreOS tudo parte da mesma base e cresce junto com a sua operação.',
  modulesLeft: ['Vendas e PDV', 'Estoque', 'Financeiro', 'Cobranças'],
  modulesRight: ['Clientes', 'Ordens de serviço', 'Notas fiscais (à parte)', 'Relatórios'],
  baseTitle: 'Base única de dados',
  baseText: 'O mesmo cadastro alimenta todos os módulos. Sem retrabalho, sem informação duplicada.',
  baseTags: ['Multiempresa', 'Por usuário', 'Auditável'],
  pillars: [
    {
      title: 'Base única de dados',
      text: 'Cadastre produto, cliente ou serviço uma vez. Todos os módulos enxergam a mesma informação, sem duplicar cadastros.',
    },
    {
      title: 'Cresça sem trocar de sistema',
      text: 'Comece no plano que cabe hoje e suba de plano ou contrate o módulo fiscal quando a operação pedir. Seus dados continuam no mesmo lugar.',
    },
    {
      title: 'Acesso controlado',
      text: 'Cada pessoa vê o que precisa. Permissões por perfil e por módulo, com histórico de alterações para auditar quando quiser.',
    },
  ],
};

function defaultPlanOverride(slug: PublicPlanSlug): PlanOverrideConfig {
  const entry = PLAN_CATALOG[slug];
  return {
    name: entry.name,
    tagline: entry.tagline,
    ctaLabel: entry.ctaLabel,
    youCan: [...entry.youCan],
    notIncludedLabel: entry.notIncludedLabel,
    notIncluded: [...entry.notIncluded],
  };
}

export const DEFAULT_LANDING_PRICING: LandingPricingConfig = {
  badge: 'Planos sem surpresa',
  title: 'Pague pelo que sua operação precisa.',
  description:
    'Todos os planos começam com 7 dias grátis, sem cartão de crédito. Cada plano mostra exatamente o que inclui — e o que não inclui.',
  cycleHint:
    'Escolha o ciclo de pagamento e marque o módulo de notas fiscais em qualquer plano para ver o valor atualizado.',
  featuredBadge: 'Recomendado',
  youCanLabel: 'Você pode',
  addonTitle: 'Incluir módulo de notas fiscais',
  addonText: '+ {preco_notas}/mês por CNPJ · até 100 notas fiscais por mês · contratado separadamente',
  compareLinkLabel: 'Ver todos os recursos',
  footnote:
    'Desconto do ciclo no valor do plano: semestral 10% · anual 20%. O módulo de notas fiscais é contratado separadamente ({preco_notas}), sem desconto do ciclo, e aparece somado na simulação acima. O valor do ciclo escolhido também é conferido na tela Assinatura antes de pagar.',
  notas: {
    title: NOTAS_FISCAIS_INFO.title,
    titleSuffix: '· contratado separadamente',
    offer: NOTAS_FISCAIS_INFO.offer,
    summary: NOTAS_FISCAIS_INFO.summary,
    note: 'Marque a opção “Incluir módulo de notas fiscais” em qualquer plano para ver o valor atualizado. A contratação e a ativação são feitas com o suporte.',
    coverageTitle: 'O módulo cobre',
    types: [...NOTAS_FISCAIS_INFO.types],
  },
  compareTitle: 'Compare os planos recurso por recurso',
  compareDescription:
    'Todos os recursos importantes estão na tabela. O que não faz parte de um plano aparece como “Não incluído neste plano”.',
  plans: {
    mei: defaultPlanOverride('mei'),
    bronze: defaultPlanOverride('bronze'),
    prata: defaultPlanOverride('prata'),
    ouro: defaultPlanOverride('ouro'),
  },
  comparisonRows: PLAN_COMPARISON_ROWS.map((row) => ({ ...row })),
  comparisonNotes: [...PLAN_COMPARISON_NOTES],
};

export const DEFAULT_LANDING_FAQ: LandingFaqConfig = {
  eyebrow: 'Dúvidas frequentes',
  title: 'Tudo claro antes de começar.',
  description:
    'Ainda ficou alguma dúvida? Crie sua conta e teste o plano escolhido durante 7 dias, sem compromisso.',
  ctaLabel: 'Criar minha conta',
  items: PUBLIC_FAQ.map((item) => ({ ...item })),
};

export const DEFAULT_LANDING_CTA: LandingCtaConfig = {
  badge: '7 dias grátis · sem cartão de crédito',
  title: 'Coloque sua operação em ordem.',
  description:
    'Teste o LivreOS por 7 dias e veja como um sistema de gestão simples organiza vendas, estoque, clientes, dinheiro e atendimentos.',
  ctaLabel: 'Começar agora, sem cartão',
  secondaryLabel: 'Já tenho conta · Entrar',
};

export const DEFAULT_LANDING_FOOTER: LandingFooterConfig = {
  description:
    'Sistema de gestão para empresas que vivem de operação: vendas, estoque, financeiro, clientes e ordens de serviço em um só lugar.',
  productTitle: 'Produto',
  productLinks: [
    { label: 'Módulos', href: '#modulos' },
    { label: 'Recursos', href: '#recursos' },
    { label: 'O sistema', href: '#sistema' },
    { label: 'Planos', href: '#planos' },
    { label: 'Comparar planos', href: '#comparar' },
    { label: 'Dúvidas', href: '#faq' },
  ],
  accessTitle: 'Acesso',
  loginLabel: 'Entrar no sistema',
  signupLabel: 'Criar minha conta',
  passwordLabel: 'Recuperar senha',
  copyright: '© {ano} LivreOS · Todos os direitos reservados.',
  tagline: 'Feito para empresas que vivem de operação.',
};

export const DEFAULT_SITE_CONFIG: SiteConfig = {
  hero: DEFAULT_LANDING_HERO,
  contact: DEFAULT_SITE_CONTACT,
  seo: DEFAULT_SITE_SEO,
  nav: DEFAULT_LANDING_NAV,
  segments: DEFAULT_LANDING_SEGMENTS,
  modules: DEFAULT_LANDING_MODULES,
  glossary: DEFAULT_LANDING_GLOSSARY,
  system: DEFAULT_LANDING_SYSTEM,
  pricing: DEFAULT_LANDING_PRICING,
  faq: DEFAULT_LANDING_FAQ,
  cta: DEFAULT_LANDING_CTA,
  footer: DEFAULT_LANDING_FOOTER,
};

// ---------------------------------------------------------------------------
// Parsers — aceitam o JSON gravado no painel e completam o que faltar com o padrão.
// ---------------------------------------------------------------------------

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

const asText = (value: unknown, fallback: string): string => (typeof value === 'string' ? value : fallback);

/** Lê um dos dois nomes (snake_case gravado ou camelCase). */
const pickText = (raw: Record<string, unknown>, keys: string[], fallback: string): string => {
  for (const key of keys) {
    if (typeof raw[key] === 'string') return raw[key] as string;
  }
  return fallback;
};

const asTextList = (value: unknown, fallback: string[]): string[] => {
  if (!Array.isArray(value)) return [...fallback];
  return value
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter((item) => item.length > 0);
};

const asRecordArray = (value: unknown): Record<string, unknown>[] | null =>
  Array.isArray(value) ? value.map((item) => asRecord(item)) : null;

export function parseLandingHero(value: unknown): LandingHeroConfig {
  const raw = asRecord(value);
  return {
    badge: asText(raw.badge, DEFAULT_LANDING_HERO.badge),
    title: asText(raw.title, DEFAULT_LANDING_HERO.title),
    highlight: asText(raw.highlight, DEFAULT_LANDING_HERO.highlight),
    description: asText(raw.description, DEFAULT_LANDING_HERO.description),
    ctaPrimary: pickText(raw, ['cta_primary', 'ctaPrimary'], DEFAULT_LANDING_HERO.ctaPrimary),
    ctaSecondary: pickText(raw, ['cta_secondary', 'ctaSecondary'], DEFAULT_LANDING_HERO.ctaSecondary),
    trustItems: raw.trust_items !== undefined || raw.trustItems !== undefined
      ? asTextList(raw.trust_items ?? raw.trustItems, DEFAULT_LANDING_HERO.trustItems)
      : [...DEFAULT_LANDING_HERO.trustItems],
    mockupCaption: pickText(raw, ['mockup_caption', 'mockupCaption'], DEFAULT_LANDING_HERO.mockupCaption),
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

export function parseSiteSeo(value: unknown): SiteSeoConfig {
  const raw = asRecord(value);
  return {
    title: asText(raw.title, DEFAULT_SITE_SEO.title),
    description: asText(raw.description, DEFAULT_SITE_SEO.description),
  };
}

const parseLinkConfig = (value: unknown, fallback: NavLinkConfig[]): NavLinkConfig[] => {
  const list = asRecordArray(value);
  if (!list) return fallback.map((link) => ({ ...link }));
  return list
    .map((raw) => ({ label: asText(raw.label, '').trim(), href: asText(raw.href, '').trim() }))
    .filter((link) => link.label.length > 0 && link.href.length > 0);
};

export function parseLandingNav(value: unknown): LandingNavConfig {
  const raw = asRecord(value);
  return {
    links: raw.links !== undefined ? parseLinkConfig(raw.links, DEFAULT_LANDING_NAV.links) : DEFAULT_LANDING_NAV.links.map((l) => ({ ...l })),
    loginLabel: asText(raw.loginLabel, DEFAULT_LANDING_NAV.loginLabel),
    signupLabel: asText(raw.signupLabel, DEFAULT_LANDING_NAV.signupLabel),
    appLabel: asText(raw.appLabel, DEFAULT_LANDING_NAV.appLabel),
    mobileLoginLabel: asText(raw.mobileLoginLabel, DEFAULT_LANDING_NAV.mobileLoginLabel),
    mobileSignupLabel: asText(raw.mobileSignupLabel, DEFAULT_LANDING_NAV.mobileSignupLabel),
  };
}

export function parseLandingSegments(value: unknown): LandingSegmentsConfig {
  const raw = asRecord(value);
  const list = asRecordArray(raw.items);
  const items = list
    ? list
        .map((item) => ({ title: asText(item.title, '').trim(), text: asText(item.text, '').trim() }))
        .filter((item) => item.title.length > 0 || item.text.length > 0)
    : DEFAULT_LANDING_SEGMENTS.items.map((item) => ({ ...item }));
  return {
    title: asText(raw.title, DEFAULT_LANDING_SEGMENTS.title),
    subtitle: asText(raw.subtitle, DEFAULT_LANDING_SEGMENTS.subtitle),
    items,
  };
}

export function parseLandingModules(value: unknown): LandingModulesConfig {
  const raw = asRecord(value);
  const list = asRecordArray(raw.cards) ?? [];
  const cards = DEFAULT_LANDING_MODULES.cards.map((def) => {
    const found = list.find((item) => item.id === def.id);
    return {
      id: def.id,
      title: found ? asText(found.title, def.title) : def.title,
      text: found ? asText(found.text, def.text) : def.text,
    };
  });
  return {
    badge: asText(raw.badge, DEFAULT_LANDING_MODULES.badge),
    title: asText(raw.title, DEFAULT_LANDING_MODULES.title),
    description: asText(raw.description, DEFAULT_LANDING_MODULES.description),
    cards,
  };
}

const GLOSSARY_GROUP_IDS = GLOSSARY_GROUPS.map((group) => group.id);

const parseGlossaryItem = (raw: Record<string, unknown>): GlossaryItem | null => {
  const term = asText(raw.term, '').trim();
  if (!term) return null;
  const rawGroup = asText(raw.group, 'cadastros');
  const group = (GLOSSARY_GROUP_IDS as string[]).includes(rawGroup)
    ? (rawGroup as GlossaryGroupId)
    : 'cadastros';
  return { term, description: asText(raw.description, '').trim(), group };
};

export function parseLandingGlossary(value: unknown): LandingGlossaryConfig {
  const raw = asRecord(value);
  const list = asRecordArray(raw.items);
  const items = list
    ? list.map(parseGlossaryItem).filter((item): item is GlossaryItem => item !== null)
    : DEFAULT_LANDING_GLOSSARY.items.map((item) => ({ ...item }));
  return {
    badge: asText(raw.badge, DEFAULT_LANDING_GLOSSARY.badge),
    title: asText(raw.title, DEFAULT_LANDING_GLOSSARY.title),
    description: asText(raw.description, DEFAULT_LANDING_GLOSSARY.description),
    items,
  };
}

export function parseLandingSystem(value: unknown): LandingSystemConfig {
  const raw = asRecord(value);
  const list = asRecordArray(raw.pillars);
  const pillars = list
    ? list
        .map((item) => ({ title: asText(item.title, '').trim(), text: asText(item.text, '').trim() }))
        .filter((item) => item.title.length > 0 || item.text.length > 0)
    : DEFAULT_LANDING_SYSTEM.pillars.map((item) => ({ ...item }));
  return {
    badge: asText(raw.badge, DEFAULT_LANDING_SYSTEM.badge),
    title: asText(raw.title, DEFAULT_LANDING_SYSTEM.title),
    description: asText(raw.description, DEFAULT_LANDING_SYSTEM.description),
    modulesLeft: raw.modulesLeft !== undefined
      ? asTextList(raw.modulesLeft, DEFAULT_LANDING_SYSTEM.modulesLeft)
      : [...DEFAULT_LANDING_SYSTEM.modulesLeft],
    modulesRight: raw.modulesRight !== undefined
      ? asTextList(raw.modulesRight, DEFAULT_LANDING_SYSTEM.modulesRight)
      : [...DEFAULT_LANDING_SYSTEM.modulesRight],
    baseTitle: asText(raw.baseTitle, DEFAULT_LANDING_SYSTEM.baseTitle),
    baseText: asText(raw.baseText, DEFAULT_LANDING_SYSTEM.baseText),
    baseTags: raw.baseTags !== undefined
      ? asTextList(raw.baseTags, DEFAULT_LANDING_SYSTEM.baseTags)
      : [...DEFAULT_LANDING_SYSTEM.baseTags],
    pillars,
  };
}

const parsePlanOverride = (value: unknown, fallback: PlanOverrideConfig): PlanOverrideConfig => {
  const raw = asRecord(value);
  return {
    name: asText(raw.name, fallback.name),
    tagline: asText(raw.tagline, fallback.tagline),
    ctaLabel: asText(raw.ctaLabel, fallback.ctaLabel),
    youCan: raw.youCan !== undefined ? asTextList(raw.youCan, fallback.youCan) : [...fallback.youCan],
    notIncludedLabel: asText(raw.notIncludedLabel, fallback.notIncludedLabel),
    notIncluded: raw.notIncluded !== undefined ? asTextList(raw.notIncluded, fallback.notIncluded) : [...fallback.notIncluded],
  };
};

const parseNotas = (value: unknown): PricingNotasConfig => {
  const raw = asRecord(value);
  const def = DEFAULT_LANDING_PRICING.notas;
  return {
    title: asText(raw.title, def.title),
    titleSuffix: asText(raw.titleSuffix, def.titleSuffix),
    offer: asText(raw.offer, def.offer),
    summary: asText(raw.summary, def.summary),
    note: asText(raw.note, def.note),
    coverageTitle: asText(raw.coverageTitle, def.coverageTitle),
    types: raw.types !== undefined ? asTextList(raw.types, def.types) : [...def.types],
  };
};

const parseComparisonRows = (value: unknown): PlanComparisonRow[] => {
  const list = asRecordArray(value);
  if (!list) return DEFAULT_LANDING_PRICING.comparisonRows.map((row) => ({ ...row }));
  const defaults = new Map(DEFAULT_LANDING_PRICING.comparisonRows.map((row) => [row.feature, row]));
  return list
    .map((raw) => {
      const feature = asText(raw.feature, '').trim();
      const fallback = defaults.get(feature);
      // Conteúdo salvo antes do Plano MEI não tem a célula `mei`: completa
      // pelo padrão da mesma linha, sem apagar o texto editado dos demais.
      return {
        feature,
        mei: asText(raw.mei, fallback?.mei ?? '').trim(),
        bronze: asText(raw.bronze, '').trim(),
        prata: asText(raw.prata, '').trim(),
        ouro: asText(raw.ouro, '').trim(),
      };
    })
    .filter((row) => row.feature.length > 0);
};

export function parseLandingPricing(value: unknown): LandingPricingConfig {
  const raw = asRecord(value);
  const def = DEFAULT_LANDING_PRICING;
  const rawPlans = asRecord(raw.plans);
  const plans = {} as Record<PublicPlanSlug, PlanOverrideConfig>;
  for (const slug of PUBLIC_PLAN_SLUGS) {
    plans[slug] = parsePlanOverride(rawPlans[slug], def.plans[slug]);
  }
  return {
    badge: asText(raw.badge, def.badge),
    title: asText(raw.title, def.title),
    description: asText(raw.description, def.description),
    cycleHint: asText(raw.cycleHint, def.cycleHint),
    featuredBadge: asText(raw.featuredBadge, def.featuredBadge),
    youCanLabel: asText(raw.youCanLabel, def.youCanLabel),
    addonTitle: asText(raw.addonTitle, def.addonTitle),
    addonText: asText(raw.addonText, def.addonText),
    compareLinkLabel: asText(raw.compareLinkLabel, def.compareLinkLabel),
    footnote: asText(raw.footnote, def.footnote),
    notas: parseNotas(raw.notas),
    compareTitle: asText(raw.compareTitle, def.compareTitle),
    compareDescription: asText(raw.compareDescription, def.compareDescription),
    plans,
    comparisonRows: parseComparisonRows(raw.comparisonRows),
    comparisonNotes: raw.comparisonNotes !== undefined
      ? asTextList(raw.comparisonNotes, def.comparisonNotes)
      : [...def.comparisonNotes],
  };
}

export function parseLandingFaq(value: unknown): LandingFaqConfig {
  const raw = asRecord(value);
  const def = DEFAULT_LANDING_FAQ;
  const list = asRecordArray(raw.items);
  const items = list
    ? list
        .map((item) => ({
          question: asText(item.question, '').trim(),
          answer: asText(item.answer, '').trim(),
        }))
        .filter((item) => item.question.length > 0 || item.answer.length > 0)
    : def.items.map((item) => ({ ...item }));
  return {
    eyebrow: asText(raw.eyebrow, def.eyebrow),
    title: asText(raw.title, def.title),
    description: asText(raw.description, def.description),
    ctaLabel: asText(raw.ctaLabel, def.ctaLabel),
    items,
  };
}

export function parseLandingCta(value: unknown): LandingCtaConfig {
  const raw = asRecord(value);
  const def = DEFAULT_LANDING_CTA;
  return {
    badge: asText(raw.badge, def.badge),
    title: asText(raw.title, def.title),
    description: asText(raw.description, def.description),
    ctaLabel: asText(raw.ctaLabel, def.ctaLabel),
    secondaryLabel: asText(raw.secondaryLabel, def.secondaryLabel),
  };
}

export function parseLandingFooter(value: unknown): LandingFooterConfig {
  const raw = asRecord(value);
  const def = DEFAULT_LANDING_FOOTER;
  return {
    description: asText(raw.description, def.description),
    productTitle: asText(raw.productTitle, def.productTitle),
    productLinks: raw.productLinks !== undefined
      ? parseLinkConfig(raw.productLinks, def.productLinks)
      : def.productLinks.map((link) => ({ ...link })),
    accessTitle: asText(raw.accessTitle, def.accessTitle),
    loginLabel: asText(raw.loginLabel, def.loginLabel),
    signupLabel: asText(raw.signupLabel, def.signupLabel),
    passwordLabel: asText(raw.passwordLabel, def.passwordLabel),
    copyright: asText(raw.copyright, def.copyright),
    tagline: asText(raw.tagline, def.tagline),
  };
}

export function readSiteConfig(rows: SiteConfigRow[] | null | undefined): SiteConfig {
  const byKey = new Map<string, unknown>();
  for (const row of rows ?? []) {
    if (row && typeof row.key === 'string') byKey.set(row.key, row.value);
  }
  const get = (section: SiteConfigSectionKey) => byKey.get(SITE_CONFIG_KEYS[section]);
  return {
    hero: parseLandingHero(get('hero')),
    contact: parseSiteContact(get('contact')),
    seo: parseSiteSeo(get('seo')),
    nav: parseLandingNav(get('nav')),
    segments: parseLandingSegments(get('segments')),
    modules: parseLandingModules(get('modules')),
    glossary: parseLandingGlossary(get('glossary')),
    system: parseLandingSystem(get('system')),
    pricing: parseLandingPricing(get('pricing')),
    faq: parseLandingFaq(get('faq')),
    cta: parseLandingCta(get('cta')),
    footer: parseLandingFooter(get('footer')),
  };
}

/**
 * Converte a seção do formulário do painel para o JSON gravado em `site_config`.
 * `landing_hero` mantém o formato snake_case original (compatível com os registros antigos).
 */
export function serializeSiteSection(section: SiteConfigSectionKey, value: unknown): unknown {
  if (section === 'hero') {
    const hero = value as LandingHeroConfig;
    return {
      badge: hero.badge.trim(),
      title: hero.title.trim(),
      highlight: hero.highlight.trim(),
      description: hero.description.trim(),
      cta_primary: hero.ctaPrimary.trim(),
      cta_secondary: hero.ctaSecondary.trim(),
      trust_items: hero.trustItems.map((item) => item.trim()).filter(Boolean),
      mockup_caption: hero.mockupCaption.trim(),
    };
  }
  if (section === 'contact') {
    const contact = value as SiteContactConfig;
    return {
      whatsapp: contact.whatsapp.trim(),
      email: contact.email.trim(),
      instagram: contact.instagram.trim(),
      address: contact.address.trim(),
    };
  }
  return clone(value);
}

/** Substitui tokens `{nome}` do texto configurado (ex.: `{preco_notas}`, `{ano}`). */
export function applySiteTokens(text: string, tokens: Record<string, string>): string {
  return text.replace(/\{([a-z0-9_]+)\}/gi, (match, key: string) => (key in tokens ? tokens[key] : match));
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
