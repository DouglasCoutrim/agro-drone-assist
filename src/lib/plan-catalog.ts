/**
 * Catálogo público de planos e recursos do LivreOS (matriz 2027).
 *
 * Fonte única de CONTEÚDO (nomes, frases, listas de recursos, comparação, glossário e FAQ)
 * para landing, cadastro, checkout e tela de assinatura.
 *
 * Preços e limites NUNCA vivem aqui como verdade: eles vêm da tabela `subscription_plans`
 * (via `usePublicPlans`). As constantes `FALLBACK_PLAN_NUMBERS` existem apenas para o caso
 * de a consulta falhar.
 */

export const PUBLIC_PLAN_SLUGS = ['bronze', 'prata', 'ouro'] as const;
export type PublicPlanSlug = (typeof PUBLIC_PLAN_SLUGS)[number];

/**
 * Módulo opcional de notas fiscais (add-on).
 * Valor decidido por Douglas em 2026-12-28: R$ 79,90/mês por CNPJ, incluindo até 100 notas.
 * O módulo é contratado separadamente — o seletor público apenas soma o valor na simulação e
 * registra a preferência do cliente; a ativação é feita pelo suporte.
 */
export const NOTAS_FISCAIS_MODULE = {
  slug: 'notas_fiscais',
  name: 'Módulo de notas fiscais',
  monthly_price: 79.9,
  priceLabel: 'R$ 79,90/mês por CNPJ',
  note: 'Contratado separadamente em qualquer plano, com até 100 notas fiscais emitidas ou recebidas por mês, para 1 empresa.',
} as const;

export interface PlanCatalogEntry {
  slug: PublicPlanSlug;
  name: string;
  tagline: string;
  youCan: string[];
  notIncludedLabel: string;
  notIncluded: string[];
  ctaLabel: string;
}

export const PLAN_CATALOG: Record<PublicPlanSlug, PlanCatalogEntry> = {
  bronze: {
    slug: 'bronze',
    name: 'Essencial',
    tagline: 'Para começar a organizar a empresa.',
    youCan: [
      'Cadastrar clientes',
      'Cadastrar produtos e serviços',
      'Controlar o estoque',
      'Registrar vendas e orçamentos',
      'Acompanhar o painel da empresa',
      'Usar Ordens de Serviço',
      'Ter 2 pessoas da equipe com acesso',
      'Registrar até 30 Ordens de Serviço por mês',
    ],
    notIncludedLabel: 'Não inclui',
    notIncluded: ['Contas a receber completas', 'Módulo de notas fiscais', 'Integrações', 'Suporte prioritário'],
    ctaLabel: 'Começar teste grátis',
  },
  prata: {
    slug: 'prata',
    name: 'Profissional',
    tagline: 'Para empresas com equipe, vendas e controle financeiro.',
    youCan: [
      'Fazer tudo do Essencial',
      'Ter 5 pessoas da equipe com acesso',
      'Registrar até 100 Ordens de Serviço por mês',
      'Controlar contas a receber',
      'Acompanhar contas a pagar',
      'Criar cobranças',
      'Consultar relatórios financeiros',
      'Anexar fotos e arquivos aos atendimentos',
      'Usar checklists e etiquetas',
      'Organizar o histórico dos atendimentos',
    ],
    notIncludedLabel: 'Não inclui automaticamente',
    notIncluded: ['Notas fiscais', 'WhatsApp oficial', 'Sistema com sua marca', 'Integrações de alto volume'],
    ctaLabel: 'Escolher este plano',
  },
  ouro: {
    slug: 'ouro',
    name: 'Escala',
    tagline: 'Para empresas com equipe maior e uma operação mais intensa.',
    youCan: [
      'Fazer tudo do Profissional',
      'Ter 50 pessoas da equipe com acesso',
      'Registrar Ordens de Serviço no uso normal da empresa',
      'Acompanhar relatórios avançados',
      'Usar propostas e pedidos de venda quando liberados',
      'Utilizar integrações dentro do limite informado',
      'Receber prioridade na análise de chamados',
      'Contratar módulos adicionais conforme sua necessidade',
    ],
    notIncludedLabel: 'Contratado separadamente',
    notIncluded: [
      'Notas fiscais',
      'WhatsApp oficial',
      'Sistema com sua marca',
      'Implantação personalizada',
      'Integrações especiais',
    ],
    ctaLabel: 'Começar teste grátis',
  },
};

/** Célula da tabela de comparação. O valor `—` significa "Não incluído neste plano". */
export type ComparisonCell = string;
export const NOT_INCLUDED_CELL = '—';

export interface PlanComparisonRow {
  feature: string;
  bronze: ComparisonCell;
  prata: ComparisonCell;
  ouro: ComparisonCell;
}

const MODULO_FISCAL_CELL = `Módulo separado · ${NOTAS_FISCAIS_MODULE.priceLabel}`;

export const PLAN_COMPARISON_ROWS: PlanComparisonRow[] = [
  { feature: 'Pessoas da equipe com acesso', bronze: '2', prata: '5', ouro: '50' },
  { feature: 'Clientes cadastrados', bronze: 'Incluído', prata: 'Incluído', ouro: 'Incluído' },
  { feature: 'Produtos e serviços', bronze: 'Incluído', prata: 'Incluído', ouro: 'Incluído' },
  { feature: 'Estoque e peças', bronze: 'Incluído', prata: 'Incluído', ouro: 'Incluído' },
  { feature: 'Vendas e pedidos', bronze: 'Incluído', prata: 'Incluído', ouro: 'Incluído' },
  { feature: 'Orçamentos', bronze: 'Incluído', prata: 'Incluído', ouro: 'Incluído' },
  { feature: 'Ordens de Serviço', bronze: 'Incluído', prata: 'Incluído', ouro: 'Incluído' },
  {
    feature: 'Quantidade de Ordens de Serviço',
    bronze: '30 por mês',
    prata: '100 por mês',
    ouro: 'Uso normal da empresa',
  },
  { feature: 'Financeiro', bronze: 'Básico', prata: 'Completo', ouro: 'Completo' },
  { feature: 'Contas a receber', bronze: NOT_INCLUDED_CELL, prata: 'Incluído', ouro: 'Incluído' },
  {
    feature: 'Contas a pagar',
    bronze: NOT_INCLUDED_CELL,
    prata: 'Incluído quando disponível no plano publicado',
    ouro: 'Incluído quando disponível no plano publicado',
  },
  { feature: 'Cobranças', bronze: NOT_INCLUDED_CELL, prata: 'Incluído', ouro: 'Incluído' },
  { feature: 'Relatórios', bronze: 'Básicos', prata: 'Financeiros e operacionais', ouro: 'Avançados' },
  { feature: 'Anexos em atendimentos', bronze: NOT_INCLUDED_CELL, prata: 'Incluído', ouro: 'Incluído' },
  { feature: 'Checklists de atendimento', bronze: NOT_INCLUDED_CELL, prata: 'Incluído', ouro: 'Incluído' },
  { feature: 'Tags e organização', bronze: NOT_INCLUDED_CELL, prata: 'Incluído', ouro: 'Incluído' },
  {
    feature: 'Agenda e rotas',
    bronze: NOT_INCLUDED_CELL,
    prata: NOT_INCLUDED_CELL,
    ouro: 'Quando o módulo estiver liberado e estável',
  },
  {
    feature: 'Propostas comerciais',
    bronze: NOT_INCLUDED_CELL,
    prata: NOT_INCLUDED_CELL,
    ouro: 'Incluído quando o fluxo estiver publicado',
  },
  {
    feature: 'Pedidos de venda',
    bronze: NOT_INCLUDED_CELL,
    prata: NOT_INCLUDED_CELL,
    ouro: 'Incluído quando o fluxo estiver publicado',
  },
  {
    feature: 'Integração com outros sistemas',
    bronze: NOT_INCLUDED_CELL,
    prata: NOT_INCLUDED_CELL,
    ouro: 'Limite documentado',
  },
  {
    feature: 'Sistema com a marca da empresa',
    bronze: NOT_INCLUDED_CELL,
    prata: NOT_INCLUDED_CELL,
    ouro: 'Contratado separadamente',
  },
  { feature: 'Suporte', bronze: 'Padrão', prata: 'Padrão', ouro: 'Prioridade de análise' },
  {
    feature: 'Notas fiscais',
    bronze: MODULO_FISCAL_CELL,
    prata: MODULO_FISCAL_CELL,
    ouro: MODULO_FISCAL_CELL,
  },
];

export const PLAN_COMPARISON_NOTES = [
  '“Não incluído neste plano” indica que o recurso não faz parte do plano selecionado.',
  'No plano Escala, as Ordens de Serviço são para o uso normal da empresa, com limite técnico de 2.000 por mês.',
  `O módulo de notas fiscais é contratado separadamente por ${NOTAS_FISCAIS_MODULE.priceLabel}: até 100 notas fiscais emitidas ou recebidas por mês, para 1 empresa.`,
];

export type GlossaryGroupId = 'cadastros' | 'vendas' | 'atendimento' | 'financeiro' | 'gestao';

export interface GlossaryItem {
  term: string;
  description: string;
  group: GlossaryGroupId;
}

/** Abas do glossário na Landing, nesta ordem. */
export const GLOSSARY_GROUPS: { id: GlossaryGroupId; label: string }[] = [
  { id: 'cadastros', label: 'Cadastros e estoque' },
  { id: 'vendas', label: 'Vendas' },
  { id: 'atendimento', label: 'Atendimento' },
  { id: 'financeiro', label: 'Financeiro' },
  { id: 'gestao', label: 'Gestão' },
];

export const FEATURE_GLOSSARY: GlossaryItem[] = [
  { term: 'Clientes', group: 'cadastros', description: 'Cadastre pessoas e empresas, telefone, e-mail, endereço e histórico de relacionamento.' },
  { term: 'Produtos e serviços', group: 'cadastros', description: 'Cadastre o que sua empresa vende ou realiza, com preço, descrição e categoria.' },
  {
    term: 'Estoque e peças',
    group: 'cadastros',
    description: 'Acompanhe os produtos disponíveis, entradas, saídas, reposição e peças utilizadas em vendas ou atendimentos.',
  },
  {
    term: 'Vendas e pedidos',
    group: 'vendas',
    description: 'Registre o que foi vendido, para quem foi vendido, quais produtos ou serviços foram incluídos e qual é o valor total.',
  },
  { term: 'Orçamentos', group: 'vendas', description: 'Prepare uma proposta de preço antes de confirmar a venda ou o serviço.' },
  {
    term: 'Propostas comerciais',
    group: 'vendas',
    description: 'Crie uma proposta mais completa para enviar ao cliente, com itens, valores e condições.',
  },
  {
    term: 'Pedidos de venda',
    group: 'vendas',
    description: 'Transforme uma negociação aprovada em um pedido para acompanhar confirmação, faturamento e entrega.',
  },
  {
    term: 'Ordens de Serviço',
    group: 'atendimento',
    description:
      'Registre um atendimento completo. Pode ser uma visita, manutenção, instalação, reparo, aplicação agrícola ou outro trabalho realizado para um cliente.',
  },
  {
    term: 'Anexos',
    group: 'atendimento',
    description: 'Guarde fotos, comprovantes, laudos e outros arquivos relacionados a um cliente, venda ou atendimento.',
  },
  { term: 'Checklists', group: 'atendimento', description: 'Use uma lista de conferência para garantir que nenhuma etapa de um atendimento seja esquecida.' },
  {
    term: 'Tags',
    group: 'atendimento',
    description: 'Use etiquetas como “urgente”, “garantia”, “aguardando peça” ou “retorno” para encontrar registros mais rápido.',
  },
  {
    term: 'Agenda e rotas',
    group: 'atendimento',
    description: 'Organize compromissos e deslocamentos da equipe quando o módulo estiver liberado para o plano contratado.',
  },
  { term: 'Financeiro', group: 'financeiro', description: 'Acompanhe o dinheiro que a empresa precisa receber, pagar e movimentar.' },
  { term: 'Contas a receber', group: 'financeiro', description: 'Veja valores que seus clientes ainda precisam pagar, vencimentos e recebimentos.' },
  { term: 'Contas a pagar', group: 'financeiro', description: 'Registre despesas e compromissos que a empresa precisa pagar.' },
  {
    term: 'Cobranças',
    group: 'financeiro',
    description: 'Crie cobranças para clientes e acompanhe o pagamento, conforme os meios disponíveis no sistema.',
  },
  {
    term: 'Relatórios',
    group: 'gestao',
    description: 'Consulte informações sobre vendas, serviços, estoque, recebimentos e resultados da empresa.',
  },
  {
    term: 'Notas fiscais',
    group: 'gestao',
    description: 'Emita ou consulte notas fiscais conforme o tipo de nota habilitado, a configuração da empresa e o módulo contratado.',
  },
];

export interface GlossaryGroupSection {
  id: GlossaryGroupId;
  label: string;
  items: GlossaryItem[];
}

/** Agrupa o glossário pelas abas da Landing, preservando a ordem das abas e dos termos. */
export function groupGlossaryItems(items: GlossaryItem[]): GlossaryGroupSection[] {
  return GLOSSARY_GROUPS
    .map((group) => ({ ...group, items: items.filter((item) => item.group === group.id) }))
    .filter((group) => group.items.length > 0);
}

export const NOTAS_FISCAIS_INFO = {
  title: 'Módulo de notas fiscais',
  summary: 'Contratado separadamente em qualquer plano.',
  priceLabel: NOTAS_FISCAIS_MODULE.priceLabel,
  offer: 'Até 100 notas fiscais emitidas ou recebidas por mês, para 1 empresa.',
  types: [
    'Nota fiscal de produto',
    'Nota fiscal de serviço',
    'Consulta de notas fiscais emitidas para a empresa',
    'Devolução de compra ou venda, se o fluxo estiver liberado',
    'Outros tipos somente quando estiverem testados e disponíveis',
  ],
};

export const PUBLIC_PITCH = 'Controle suas vendas, estoque, clientes, dinheiro e atendimentos em um só lugar.';

export const SYSTEM_EXPLANATION =
  'O LivreOS é um sistema de gestão para empresas. Ele reúne vendas, clientes, produtos, estoque, financeiro e serviços em um só lugar. Recursos de Ordem de Serviço ajudam a registrar atendimentos, visitas, manutenções e trabalhos realizados.';

export interface PublicFaqItem {
  question: string;
  answer: string;
}

export const PUBLIC_FAQ: PublicFaqItem[] = [
  {
    question: 'Preciso cadastrar cartão para testar?',
    answer: 'Não. O teste dura 7 dias e começa sem cartão de crédito. Você decide se quer continuar depois desse período.',
  },
  {
    question: 'O que acontece depois dos 7 dias de teste?',
    answer:
      'Você escolhe um plano para continuar usando. Se decidir não continuar, não precisa cadastrar cartão e a empresa não é cobrada.',
  },
  {
    question: 'Como funciona o módulo de notas fiscais?',
    answer:
      `É contratado separadamente em qualquer plano por ${NOTAS_FISCAIS_MODULE.priceLabel} e inclui até 100 notas fiscais emitidas ou recebidas por mês, para 1 empresa. Na página de planos você pode marcar o módulo para ver o valor total antes de decidir.`,
  },
  {
    question: 'Posso mudar de plano depois?',
    answer:
      'Sim. Você pode mudar de plano conforme a equipe, o volume de Ordens de Serviço e os recursos necessários para a operação.',
  },
  {
    question: 'Como cancelo minha assinatura?',
    answer:
      'Dentro do sistema, na tela Assinatura. O acesso continua até o fim do período já pago e depois a empresa pode ser reativada quando você quiser.',
  },
  {
    question: 'Como peço ajuda?',
    answer:
      'Pelo menu Suporte, dentro do sistema. No plano Escala, os chamados têm prioridade de análise.',
  },
  {
    question: 'Consigo exportar os dados da empresa?',
    answer: 'Sim. Os relatórios do sistema podem ser exportados em CSV e PDF para conferência ou arquivo.',
  },
  {
    question: 'O LivreOS é só para assistência técnica?',
    answer:
      'Não. O LivreOS serve para lojas, empresas agropecuárias, prestadores de serviço e assistências técnicas. As Ordens de Serviço ajudam a registrar visitas, manutenções, instalações, reparos e aplicações agrícolas.',
  },
  {
    question: 'O que acontece depois do cadastro?',
    answer:
      'Você entra no painel e o primeiro passo é cadastrar seu primeiro cliente. Depois pode cadastrar produtos, registrar uma venda ou criar uma Ordem de Serviço.',
  },
];

export interface FallbackPlanNumbers {
  monthly_price: number;
  max_users: number;
  max_os_per_month: number;
}

/** Usado apenas se a consulta ao banco falhar. Os valores oficiais vêm de `subscription_plans`. */
export const FALLBACK_PLAN_NUMBERS: Record<PublicPlanSlug, FallbackPlanNumbers> = {
  bronze: { monthly_price: 49.9, max_users: 2, max_os_per_month: 30 },
  prata: { monthly_price: 99.9, max_users: 5, max_os_per_month: 100 },
  ouro: { monthly_price: 199.9, max_users: 50, max_os_per_month: 2000 },
};

// ---------------------------------------------------------------------------
// Ciclos de pagamento e simulação de valor (plano x ciclo x módulo de notas)
// ---------------------------------------------------------------------------

export interface BillingCycleConfig {
  value: 'mensal' | 'semestral' | 'anual';
  label: string;
  months: number;
  discount: number;
  badge: string | null;
}

/** Mesma regra usada por `public-checkout` e `create-subscription-checkout`. */
export const BILLING_CYCLES: BillingCycleConfig[] = [
  { value: 'mensal', label: 'Mensal', months: 1, discount: 0, badge: null },
  { value: 'semestral', label: 'Semestral', months: 6, discount: 0.1, badge: '-10%' },
  { value: 'anual', label: 'Anual', months: 12, discount: 0.2, badge: '-20%' },
];

export type BillingCycle = BillingCycleConfig['value'];

export function isBillingCycle(value: unknown): value is BillingCycle {
  return value === 'mensal' || value === 'semestral' || value === 'anual';
}

export function getBillingCycle(cycle: BillingCycle): BillingCycleConfig {
  return BILLING_CYCLES.find((item) => item.value === cycle) ?? BILLING_CYCLES[0];
}

export function cyclePeriodLabel(cycle: BillingCycle): string {
  if (cycle === 'semestral') return 'a cada 6 meses';
  if (cycle === 'anual') return 'por ano';
  return 'por mês';
}

export function cycleDiscountText(cycle: BillingCycle): string {
  if (cycle === 'semestral') return '10% de desconto';
  if (cycle === 'anual') return '20% de desconto';
  return 'sem desconto';
}

export interface PlanPriceBreakdown {
  cycle: BillingCycle;
  months: number;
  discount: number;
  planTotal: number;
  addonMonthly: number;
  addonTotal: number;
  total: number;
  monthlyEquivalent: number;
}

function roundMoney(value: number): number {
  return Number(value.toFixed(2));
}

/**
 * Calcula o valor do plano no ciclo escolhido. O desconto do ciclo vale para o plano;
 * o módulo de notas fiscais, quando marcado, entra pelo valor mensal cheio multiplicado
 * pelos meses do ciclo.
 */
export function computePlanPrice(
  monthlyPrice: number,
  cycle: BillingCycle,
  includeNotasFiscais = false,
): PlanPriceBreakdown {
  const cfg = getBillingCycle(cycle);
  const planMonthly = Number(monthlyPrice) || 0;
  const addonMonthly = includeNotasFiscais ? NOTAS_FISCAIS_MODULE.monthly_price : 0;
  const planTotal = roundMoney(planMonthly * cfg.months * (1 - cfg.discount));
  const addonTotal = roundMoney(addonMonthly * cfg.months);
  const total = roundMoney(planTotal + addonTotal);
  return {
    cycle: cfg.value,
    months: cfg.months,
    discount: cfg.discount,
    planTotal,
    addonMonthly,
    addonTotal,
    total,
    monthlyEquivalent: roundMoney(total / cfg.months),
  };
}

export interface DbPlanRow {
  id?: string | null;
  slug?: string | null;
  monthly_price?: number | string | null;
  max_users?: number | null;
  max_os_per_month?: number | null;
}

export interface PublicPlan {
  slug: PublicPlanSlug;
  id: string | null;
  name: string;
  tagline: string;
  monthly_price: number;
  max_users: number;
  max_os_per_month: number;
  catalog: PlanCatalogEntry;
  fromDatabase: boolean;
}

export function isPublicPlanSlug(value: unknown): value is PublicPlanSlug {
  return typeof value === 'string' && (PUBLIC_PLAN_SLUGS as readonly string[]).includes(value.toLowerCase());
}

export function isNotIncludedCell(cell: ComparisonCell): boolean {
  return cell === NOT_INCLUDED_CELL;
}

export function comparisonCellLabel(cell: ComparisonCell): string {
  return isNotIncludedCell(cell) ? 'Não incluído neste plano' : cell;
}

export function formatPlanPrice(value: number): string {
  return `R$ ${Number(value).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function peopleCountLabel(maxUsers: number): string {
  if (maxUsers === -1) return 'Pessoas da equipe ilimitadas';
  return `${maxUsers} ${maxUsers === 1 ? 'pessoa' : 'pessoas'} da equipe`;
}

export function osLimitLabel(maxOs: number): string {
  if (maxOs === -1) return 'Ordens de Serviço sem limite mensal';
  if (maxOs >= 2000) return 'Ordens de Serviço no uso normal da empresa';
  return `até ${maxOs} Ordens de Serviço por mês`;
}

/** Ex.: "5 pessoas da equipe e até 100 Ordens de Serviço por mês". */
export function includedSummary(maxUsers: number, maxOs: number): string {
  return `${peopleCountLabel(maxUsers)} e ${osLimitLabel(maxOs)}`;
}

/** Nome público do plano a partir do slug (ou do próprio nome, quando desconhecido). */
export function planDisplayName(value: unknown): string {
  const raw = String(value ?? '').trim();
  const slug = raw.toLowerCase();
  if (isPublicPlanSlug(slug)) return PLAN_CATALOG[slug].name;
  if (slug === 'trial') return 'Teste grátis';
  if (slug === 'piloto') return 'Piloto (cortesia)';
  if (slug === 'isento') return 'Isento';
  return raw || '—';
}

/** Número vindo do banco; ausente/nulo/vazio vira NaN para cair no fallback (Number(null) seria 0). */
function dbNumber(value: unknown): number {
  if (value === null || value === undefined || value === '') return Number.NaN;
  return Number(value);
}

export function mergePublicPlans(rows: DbPlanRow[] | null | undefined): PublicPlan[] {
  const list = Array.isArray(rows) ? rows : [];
  return PUBLIC_PLAN_SLUGS.map((slug) => {
    const entry = PLAN_CATALOG[slug];
    const fallback = FALLBACK_PLAN_NUMBERS[slug];
    const row = list.find((item) => String(item?.slug ?? '').toLowerCase() === slug);
    const price = dbNumber(row?.monthly_price);
    const maxUsers = dbNumber(row?.max_users);
    const maxOs = dbNumber(row?.max_os_per_month);
    return {
      slug,
      id: row?.id ?? null,
      name: entry.name,
      tagline: entry.tagline,
      monthly_price: Number.isFinite(price) && price > 0 ? price : fallback.monthly_price,
      max_users: Number.isFinite(maxUsers) && maxUsers >= -1 ? Math.trunc(maxUsers) : fallback.max_users,
      max_os_per_month: Number.isFinite(maxOs) && maxOs >= -1 ? Math.trunc(maxOs) : fallback.max_os_per_month,
      catalog: entry,
      fromDatabase: Boolean(row),
    };
  });
}
