/**
 * Gate de recursos por plano — fonte única da matriz comercial (2027).
 *
 * A matriz pública vive em `src/lib/plan-catalog.ts` (texto) e os entitlements
 * vivem em `subscription_plans.features` (banco). Este módulo é o espelho puro
 * usado pelo front (via `useFeatureAccess`) e pelas Edge Functions, para os
 * dois lados decidirem igual:
 *
 * - MEI (mei): OS, clientes, orçamentos, financeiro básico (recebimento
 *   simples) e relatórios básicos. Sem estoque, vendas, contas completas,
 *   cobranças, anexos, checklists ou emissão integrada de NFS-e; o apoio à
 *   NFS-e pelo Portal Nacional não é entitlement fiscal.
 * - Essencial (bronze): OS, clientes, estoque, orçamentos, financeiro básico
 *   e relatórios básicos. Sem contas a receber/pagar completas, cobranças,
 *   anexos, checklists ou tags.
 * - Profissional (prata): tudo do Essencial + financeiro completo, contas a
 *   receber/pagar, cobranças, relatórios financeiros, anexos, checklists e tags.
 * - Escala (ouro): tudo do Profissional + relatórios avançados e suporte
 *   prioritário (agenda/propostas/integrações seguem condicionais na landing).
 * - Notas fiscais são módulo separado em qualquer plano: só libera com
 *   `fiscal_module_active` (contratação registrada pela plataforma), VIP ou
 *   cortesia ativa — nunca pelo plano sozinho.
 * - Trial usa os recursos do plano escolhido (a empresa nasce com o slug do
 *   plano e `status = 'trial'`); não é "painel completo".
 * - `plan_features_snapshot` é o grandfathering: empresas existentes quando o
 *   gate entrou receberam o snapshot do que já usavam e não perdem recurso;
 *   empresa nova nasce com snapshot nulo e segue a matriz do plano.
 */

export type PlanFeatureKey =
  | 'os' | 'clientes' | 'estoque' | 'vendas' | 'orcamentos'
  | 'financeiro_basico' | 'relatorios_basicos'
  | 'financeiro' | 'contas_receber' | 'contas_pagar' | 'cobrancas_asaas'
  | 'relatorios_financeiros' | 'anexos' | 'checklists' | 'tags'
  | 'relatorios_avancados' | 'suporte_prioritario'
  | 'whatsapp_templates' | 'mercado_livre' | 'rotas' | 'whitelabel' | 'api_rest'
  | 'fiscal_nfe' | 'fiscal_nfse' | 'fiscal_recepcao' | 'nfse_assistida';

export const ALL_PLAN_FEATURES: PlanFeatureKey[] = [
  'os', 'clientes', 'estoque', 'vendas', 'orcamentos',
  'financeiro_basico', 'relatorios_basicos',
  'financeiro', 'contas_receber', 'contas_pagar', 'cobrancas_asaas',
  'relatorios_financeiros', 'anexos', 'checklists', 'tags',
  'relatorios_avancados', 'suporte_prioritario',
  'whatsapp_templates', 'mercado_livre', 'rotas', 'whitelabel', 'api_rest',
  'fiscal_nfe', 'fiscal_nfse', 'fiscal_recepcao', 'nfse_assistida',
];

const MEI: PlanFeatureKey[] = [
  'os', 'clientes', 'orcamentos', 'financeiro_basico', 'relatorios_basicos', 'nfse_assistida',
];

const ESSENCIAL: PlanFeatureKey[] = [
  'os', 'clientes', 'estoque', 'vendas', 'orcamentos', 'financeiro_basico', 'relatorios_basicos',
];

const PROFISSIONAL: PlanFeatureKey[] = [
  ...ESSENCIAL,
  'financeiro', 'contas_receber', 'contas_pagar', 'cobrancas_asaas',
  'relatorios_financeiros', 'anexos', 'checklists', 'tags',
  // Legado já gravado em subscription_plans.features do prata/ouro: manter
  // para não retirar entitlement configurado pela administração.
  'whatsapp_templates', 'mercado_livre',
];

const ESCALA: PlanFeatureKey[] = [
  ...PROFISSIONAL,
  'relatorios_avancados', 'suporte_prioritario',
  'rotas', 'whitelabel', 'api_rest',
];

/** Recursos por slug de plano (fallback quando o banco não responde). */
export const PLAN_FEATURES_BY_SLUG: Record<string, PlanFeatureKey[]> = {
  mei: MEI,
  bronze: ESSENCIAL,
  prata: PROFISSIONAL,
  ouro: ESCALA,
  cortesia: ALL_PLAN_FEATURES,
  // Slug legado de trial sem plano escolhido: cai no Essencial, como os limites.
  trial: ESSENCIAL,
};

export const FISCAL_FEATURES: PlanFeatureKey[] = ['fiscal_nfe', 'fiscal_nfse', 'fiscal_recepcao'];

/** Franquia do módulo fiscal: 100 documentos emitidos ou recebidos por mês. */
export const FISCAL_MONTHLY_DOC_LIMIT = 100;

export interface OrgEntitlementInput {
  plan?: string | null;
  is_vip?: boolean | null;
  /** Data final da cortesia (`YYYY-MM-DD` ou ISO). */
  cortesia_ate?: string | null;
  /** Módulo fiscal contratado e ativado pela plataforma. */
  fiscal_module_active?: boolean | null;
  /** Snapshot de grandfathering; nulo = segue a matriz do plano. */
  plan_features_snapshot?: unknown;
}

function normalizeSlug(plan: unknown): string {
  return String(plan ?? '').trim().toLowerCase();
}

function toFeatureList(value: unknown): PlanFeatureKey[] | null {
  if (!Array.isArray(value)) return null;
  const known = new Set<string>(ALL_PLAN_FEATURES);
  return value.filter((item): item is PlanFeatureKey => typeof item === 'string' && known.has(item));
}

/** Cortesia vale até o fim do dia informado (comparação por data, sem fuso). */
export function cortesiaAtiva(cortesiaAte: unknown, hoje: Date = new Date()): boolean {
  if (typeof cortesiaAte !== 'string' || !cortesiaAte) return false;
  const fim = cortesiaAte.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fim)) return false;
  const hojeYmd = [
    hoje.getFullYear(),
    String(hoje.getMonth() + 1).padStart(2, '0'),
    String(hoje.getDate()).padStart(2, '0'),
  ].join('-');
  return fim >= hojeYmd;
}

/** VIP ou cortesia ativa nunca é barrado por gate de plano pago. */
export function temLiberacaoTotal(org: OrgEntitlementInput, hoje: Date = new Date()): boolean {
  return org.is_vip === true || cortesiaAtiva(org.cortesia_ate, hoje);
}

/**
 * Resolve os recursos efetivos da empresa.
 *
 * Ordem: VIP/cortesia (tudo) → snapshot de grandfathering → features do plano
 * no banco → matriz por slug. O módulo fiscal contratado soma as chaves
 * fiscais em qualquer caminho que não seja liberação total.
 */
export function resolvePlanFeatures(
  org: OrgEntitlementInput,
  planFeaturesFromDb?: unknown,
  hoje: Date = new Date(),
): PlanFeatureKey[] {
  if (temLiberacaoTotal(org, hoje)) return [...ALL_PLAN_FEATURES];

  const snapshot = toFeatureList(org.plan_features_snapshot);
  const fromDb = toFeatureList(planFeaturesFromDb);
  const base = snapshot ?? (fromDb && fromDb.length > 0 ? fromDb : null)
    ?? PLAN_FEATURES_BY_SLUG[normalizeSlug(org.plan)]
    ?? ESSENCIAL;

  const features = new Set<PlanFeatureKey>(base);
  // Legado: snapshot/banco anteriores à chave `vendas` de quem já tinha
  // estoque (Essencial+) não podem perder PDV/pedidos no grandfathering.
  if (features.has('estoque') && !features.has('vendas')) features.add('vendas');
  // MEI migrado com snapshot antigo não perde o apoio à NFS-e do plano.
  if (normalizeSlug(org.plan) === 'mei') features.add('nfse_assistida');
  if (org.fiscal_module_active === true) {
    for (const fiscal of FISCAL_FEATURES) features.add(fiscal);
  } else {
    // Sem módulo contratado, chave fiscal gravada no plano ou no snapshot não
    // libera emissão: fiscal é add-on em qualquer plano da matriz pública.
    // Quem já emitia nasceu com o módulo ativo no grandfathering da migration.
    for (const fiscal of FISCAL_FEATURES) features.delete(fiscal);
  }
  return [...features];
}

export function hasPlanFeature(
  org: OrgEntitlementInput,
  feature: PlanFeatureKey,
  planFeaturesFromDb?: unknown,
  hoje: Date = new Date(),
): boolean {
  return resolvePlanFeatures(org, planFeaturesFromDb, hoje).includes(feature);
}

const FEATURE_LABELS: Partial<Record<PlanFeatureKey, string>> = {
  estoque: 'estoque e peças',
  vendas: 'vendas e PDV',
  financeiro: 'o financeiro completo',
  contas_receber: 'contas a receber',
  contas_pagar: 'contas a pagar',
  cobrancas_asaas: 'cobranças',
  relatorios_financeiros: 'relatórios financeiros',
  relatorios_avancados: 'relatórios avançados',
  anexos: 'anexos em atendimentos',
  checklists: 'checklists de atendimento',
  tags: 'tags e organização',
  fiscal_nfe: 'a emissão de NF-e',
  fiscal_nfse: 'a emissão de NFS-e',
  nfse_assistida: 'o apoio à NFS-e pelo Portal Nacional',
  fiscal_recepcao: 'o recebimento de notas fiscais',
};

/** Mensagem de upgrade em pt-BR, pronta para tela e resposta de Edge Function. */
export function planUpgradeMessage(feature: PlanFeatureKey): string {
  if (FISCAL_FEATURES.includes(feature)) {
    return 'O módulo de notas fiscais não está contratado nesta empresa. Contrate o módulo na tela Assinatura ou fale com o suporte para liberar a emissão.';
  }
  const label = FEATURE_LABELS[feature] ?? 'este recurso';
  return `Seu plano atual não inclui ${label}. Faça upgrade na tela Assinatura para usar este recurso.`;
}

export interface FiscalUsageDecision {
  allowed: boolean;
  used: number;
  limit: number;
  remaining: number;
  message: string | null;
}

/**
 * Decide se mais um documento fiscal pode ser emitido/recebido no mês.
 * A matriz promete "até 100 notas emitidas ou recebidas por mês": a 101ª é
 * bloqueada com mensagem de contratação, sem perder a OS/venda de origem.
 */
export function fiscalUsageDecision(used: number, limit: number = FISCAL_MONTHLY_DOC_LIMIT): FiscalUsageDecision {
  const safeUsed = Number.isFinite(used) && used > 0 ? Math.trunc(used) : 0;
  const remaining = Math.max(0, limit - safeUsed);
  if (safeUsed >= limit) {
    return {
      allowed: false,
      used: safeUsed,
      limit,
      remaining: 0,
      message: `Você atingiu o limite de ${limit} notas fiscais emitidas ou recebidas neste mês do módulo contratado. Fale com o suporte para ampliar a franquia ou aguarde o próximo mês. A ordem de serviço/venda não foi alterada.`,
    };
  }
  return { allowed: true, used: safeUsed, limit, remaining, message: null };
}

/**
 * Janela do mês corrente em America/Sao_Paulo (UTC-3, sem horário de verão),
 * como instantes ISO para filtrar `emitida_em`/`recebido_em` no banco.
 */
export function fiscalMonthRangeSaoPaulo(now: Date = new Date()): { startIso: string; endIso: string } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(now);
  const year = Number(parts.find((p) => p.type === 'year')?.value);
  const month = Number(parts.find((p) => p.type === 'month')?.value);
  const start = new Date(Date.UTC(year, month - 1, 1, 3, 0, 0));
  const end = new Date(Date.UTC(year, month, 1, 3, 0, 0));
  return { startIso: start.toISOString(), endIso: end.toISOString() };
}
