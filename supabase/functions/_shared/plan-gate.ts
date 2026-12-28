/**
 * Aplicação do gate de plano no servidor (Edge Functions).
 *
 * Lê a empresa e as features do plano com a service role e decide com o
 * helper puro de `_shared/plan-features.ts` — a mesma regra do front.
 * Erro de banco nunca vira liberação: quem chama deve falhar fechado.
 */
import {
  fiscalMonthRangeSaoPaulo,
  fiscalUsageDecision,
  hasPlanFeature,
  planUpgradeMessage,
  type FiscalUsageDecision,
  type OrgEntitlementInput,
  type PlanFeatureKey,
} from './plan-features.ts';

interface QueryResult {
  data: unknown;
  error: { message: string } | null;
  count?: number | null;
}

interface QueryBuilder extends PromiseLike<QueryResult> {
  select(columns: string, options?: { count?: string; head?: boolean }): QueryBuilder;
  eq(column: string, value: string): QueryBuilder;
  in(column: string, values: string[]): QueryBuilder;
  gte(column: string, value: string): QueryBuilder;
  lt(column: string, value: string): QueryBuilder;
  is(column: string, value: null): QueryBuilder;
  maybeSingle(): PromiseLike<QueryResult>;
}

export interface PlanGateAdmin {
  from(table: string): QueryBuilder;
}

export interface PlanGateResult {
  allowed: boolean;
  /** Mensagem pt-BR pronta para responder 403 quando bloqueado. */
  message: string | null;
  org: (OrgEntitlementInput & { id: string; plan_id?: string | null }) | null;
}

const ORG_COLUMNS = 'id, plan, plan_id, is_vip, cortesia_ate, fiscal_module_active, plan_features_snapshot';

async function loadOrg(admin: PlanGateAdmin, orgId: string) {
  const { data, error } = await admin
    .from('organizations')
    .select(ORG_COLUMNS)
    .eq('id', orgId)
    .maybeSingle();
  if (error) throw new Error(`falha ao verificar o plano da empresa: ${error.message}`);
  return (data as PlanGateResult['org']) ?? null;
}

async function loadPlanFeatures(
  admin: PlanGateAdmin,
  org: NonNullable<PlanGateResult['org']>,
): Promise<unknown> {
  const query = admin.from('subscription_plans').select('features');
  const { data, error } = org.plan_id
    ? await query.eq('id', org.plan_id).maybeSingle()
    : await query.eq('slug', String(org.plan ?? '')).maybeSingle();
  if (error) throw new Error(`falha ao verificar os recursos do plano: ${error.message}`);
  return (data as { features?: unknown } | null)?.features;
}

/** Verifica um recurso do plano para a empresa. Lança em erro de banco. */
export async function verificarGatePlano(
  admin: PlanGateAdmin,
  orgId: string,
  feature: PlanFeatureKey,
): Promise<PlanGateResult> {
  const org = await loadOrg(admin, orgId);
  if (!org) {
    return { allowed: false, message: 'Empresa não encontrada para verificar o plano.', org: null };
  }
  const planFeatures = await loadPlanFeatures(admin, org);
  const allowed = hasPlanFeature(org, feature, planFeatures);
  return { allowed, message: allowed ? null : planUpgradeMessage(feature), org };
}

/**
 * Conta os documentos fiscais do mês corrente (America/Sao_Paulo):
 * emitidos (autorizado, cancelado ou ainda processando — processando já
 * reservou documento no provedor) + recebidos, como cobra a Focus.
 */
export async function contarDocumentosFiscaisDoMes(
  admin: PlanGateAdmin,
  orgId: string,
  now: Date = new Date(),
): Promise<number> {
  const { startIso, endIso } = fiscalMonthRangeSaoPaulo(now);
  const emitidas = await admin
    .from('nota_fiscal_emitida')
    .select('id', { count: 'exact', head: true })
    .eq('organization_id', orgId)
    .in('status', ['autorizado', 'cancelado', 'processando'])
    .gte('emitida_em', startIso)
    .lt('emitida_em', endIso);
  if (emitidas.error) {
    throw new Error(`falha ao contar notas emitidas do mês: ${emitidas.error.message}`);
  }
  // Recebidas contam por coalesce(recebido_em, data_emissao), como no
  // financeiro da plataforma: duas contagens sem sobreposição.
  const recebidas = await admin
    .from('notas_recebidas')
    .select('id', { count: 'exact', head: true })
    .eq('organization_id', orgId)
    .gte('recebido_em', startIso)
    .lt('recebido_em', endIso);
  if (recebidas.error) {
    throw new Error(`falha ao contar notas recebidas do mês: ${recebidas.error.message}`);
  }
  const recebidasSemData = await admin
    .from('notas_recebidas')
    .select('id', { count: 'exact', head: true })
    .eq('organization_id', orgId)
    .is('recebido_em', null)
    .gte('data_emissao', startIso)
    .lt('data_emissao', endIso);
  if (recebidasSemData.error) {
    throw new Error(`falha ao contar notas recebidas do mês: ${recebidasSemData.error.message}`);
  }
  return (emitidas.count ?? 0) + (recebidas.count ?? 0) + (recebidasSemData.count ?? 0);
}

export interface FiscalGateResult extends PlanGateResult {
  usage: FiscalUsageDecision | null;
}

/**
 * Gate completo de emissão/recebimento fiscal: módulo contratado (ou
 * VIP/cortesia/grandfathering) + franquia de 100 documentos/mês.
 * Consulta e cancelamento de nota já emitida NÃO passam por aqui.
 */
export async function verificarGateFiscal(
  admin: PlanGateAdmin,
  orgId: string,
  feature: PlanFeatureKey,
  now: Date = new Date(),
): Promise<FiscalGateResult> {
  const gate = await verificarGatePlano(admin, orgId, feature);
  if (!gate.allowed) return { ...gate, usage: null };
  const used = await contarDocumentosFiscaisDoMes(admin, orgId, now);
  const usage = fiscalUsageDecision(used);
  return { ...gate, allowed: usage.allowed, message: usage.message, usage };
}
