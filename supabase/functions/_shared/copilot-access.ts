/**
 * Permissão do Copiloto igual à da tela (Lote 1 do Copiloto operador).
 *
 * O Copiloto é uma segunda interface para as mesmas operações: papel
 * (admin/tecnico/consulta) + telas bloqueadas por usuário
 * (`user_permissions.rotas_bloqueadas`, a mesma árvore da tela Equipe) +
 * empresa ativa + recurso do plano. As colunas legadas `acesso_*` NÃO decidem
 * mais nada aqui — bloquear Financeiro na tela bloqueia o Copiloto também.
 *
 * Cada ação declara seu acesso (tela, papéis, operação e recurso do plano) no
 * catálogo (`_shared/actions.ts`); catálogo enviado ao modelo e executor usam
 * a MESMA decisão (`decideCopilotAccess`), então nunca divergem.
 */
import { orgAccessDecision } from './user-access.ts';
import {
  planUpgradeMessage,
  resolvePlanFeatures,
  type PlanFeatureKey,
} from './plan-features.ts';

export type CopilotOperation = 'leitura' | 'criacao' | 'edicao' | 'exclusao' | 'financeiro';

export interface CopilotActionAccess {
  /** Tela correspondente à operação (href do menu/ProtectedRoute). */
  href: string;
  /** Papéis que a tela aceita para esta operação. Consulta nunca muta. */
  roles: readonly string[];
  operation: CopilotOperation;
  /** Recurso do plano exigido, quando a tela tem gate comercial. */
  planFeature?: PlanFeatureKey;
}

export const ROLES_TODOS = ['admin', 'tecnico', 'consulta'] as const;
export const ROLES_EQUIPE = ['admin', 'tecnico'] as const;
export const ROLES_ADMIN = ['admin'] as const;

export interface CopilotAccessContext {
  roles: string[];
  blockedHrefs: string[];
  orgStatus: string | null;
  trialEndsAt: string | null;
  isVip: boolean | null;
  cortesiaAte: string | null;
  /** Recursos efetivos do plano (matriz + snapshot + módulo fiscal). */
  planFeatures: PlanFeatureKey[];
  /** Limite de OS/mês do plano (null = sem limite conhecido). */
  maxOsPerMonth: number | null;
}

export interface CopilotAccessDecision {
  allowed: boolean;
  /** Mensagem em português pronta para o chat quando negado. */
  message: string | null;
  reason: 'ok' | 'empresa' | 'papel' | 'tela_bloqueada' | 'plano';
}

const OK: CopilotAccessDecision = { allowed: true, message: null, reason: 'ok' };

/**
 * Decisão pura de acesso a uma ação. Mesma regra da tela:
 * - empresa bloqueada/cancelada/trial vencido barra consulta e mutação
 *   (VIP/cortesia vigente é isenta, como no gate das Edge Functions);
 * - papel precisa estar na lista da operação (consulta só lê);
 * - tela bloqueada na árvore da Equipe barra, exceto admin (admin sempre
 *   passa na tela, então passa aqui — nem mais, nem menos);
 * - recurso fora do plano barra com mensagem de upgrade.
 */
export function decideCopilotAccess(
  ctx: CopilotAccessContext,
  access: CopilotActionAccess,
  now: Date = new Date(),
): CopilotAccessDecision {
  const hoje = now.toISOString().slice(0, 10);
  const isenta = ctx.isVip === true || (!!ctx.cortesiaAte && String(ctx.cortesiaAte).slice(0, 10) >= hoje);
  const org = orgAccessDecision(ctx.orgStatus, ctx.trialEndsAt, now, isenta);
  if (!org.allowed) return { allowed: false, message: org.message, reason: 'empresa' };

  if (!ctx.roles.some((r) => access.roles.includes(r))) {
    return {
      allowed: false,
      message: access.operation === 'leitura'
        ? 'Seu perfil não tem acesso a esta área. Peça ao administrador da empresa para liberar na tela Equipe.'
        : 'Seu perfil pode consultar, mas não pode fazer esta alteração. Peça a alguém da equipe com permissão de edição.',
      reason: 'papel',
    };
  }

  if (!ctx.roles.includes('admin') && ctx.blockedHrefs.includes('/copiloto')) {
    return {
      allowed: false,
      message: 'Seu acesso ao Copiloto foi bloqueado pelo administrador da empresa.',
      reason: 'tela_bloqueada',
    };
  }

  if (!ctx.roles.includes('admin') && ctx.blockedHrefs.includes(access.href)) {
    return {
      allowed: false,
      message: 'Seu acesso a esta tela foi bloqueado pelo administrador da empresa, então também não consigo fazer isso pelo Copiloto.',
      reason: 'tela_bloqueada',
    };
  }

  if (access.planFeature && !ctx.planFeatures.includes(access.planFeature)) {
    return { allowed: false, message: planUpgradeMessage(access.planFeature), reason: 'plano' };
  }

  return OK;
}

interface QueryResult {
  data: unknown;
  error: { message: string } | null;
}

interface QueryBuilder extends PromiseLike<QueryResult> {
  select(columns: string): QueryBuilder;
  eq(column: string, value: string): QueryBuilder;
  maybeSingle(): PromiseLike<QueryResult>;
}

export interface CopilotAccessAdmin {
  from(table: string): QueryBuilder;
}

/**
 * Carrega papéis, telas bloqueadas, empresa e recursos do plano.
 * Erro de banco lança — quem chama falha fechado, nunca libera.
 */
export async function loadCopilotAccessContext(
  admin: CopilotAccessAdmin,
  userId: string,
  orgId: string,
): Promise<CopilotAccessContext> {
  const [rolesRes, permsRes, orgRes] = await Promise.all([
    admin.from('user_roles').select('role').eq('user_id', userId),
    admin.from('user_permissions').select('rotas_bloqueadas').eq('user_id', userId).maybeSingle(),
    admin
      .from('organizations')
      .select('status, trial_ends_at, is_vip, cortesia_ate, plan, plan_id, fiscal_module_active, plan_features_snapshot, max_os_per_month')
      .eq('id', orgId)
      .maybeSingle(),
  ]);
  if (rolesRes.error) throw new Error(`falha ao verificar papéis: ${rolesRes.error.message}`);
  if (permsRes.error) throw new Error(`falha ao verificar permissões: ${permsRes.error.message}`);
  if (orgRes.error) throw new Error(`falha ao verificar a empresa: ${orgRes.error.message}`);

  const org = orgRes.data as {
    status: string | null;
    trial_ends_at: string | null;
    is_vip: boolean | null;
    cortesia_ate: string | null;
    plan: string | null;
    plan_id: string | null;
    fiscal_module_active: boolean | null;
    plan_features_snapshot: unknown;
    max_os_per_month: number | null;
  } | null;
  if (!org) throw new Error('Empresa não encontrada.');

  // Features gravadas no plano (banco) têm precedência sobre a matriz por slug,
  // igual ao gate de plano das outras Edge Functions.
  const planQuery = admin.from('subscription_plans').select('features');
  const planRes = org.plan_id
    ? await planQuery.eq('id', org.plan_id).maybeSingle()
    : await planQuery.eq('slug', String(org.plan ?? '')).maybeSingle();
  if (planRes.error) throw new Error(`falha ao verificar os recursos do plano: ${planRes.error.message}`);
  const planFeaturesFromDb = (planRes.data as { features?: unknown } | null)?.features;

  return {
    roles: ((rolesRes.data as { role: string }[] | null) ?? []).map((r) => r.role),
    blockedHrefs: ((permsRes.data as { rotas_bloqueadas?: string[] } | null)?.rotas_bloqueadas) ?? [],
    orgStatus: org.status,
    trialEndsAt: org.trial_ends_at,
    isVip: org.is_vip,
    cortesiaAte: org.cortesia_ate,
    planFeatures: resolvePlanFeatures(org, planFeaturesFromDb),
    maxOsPerMonth: typeof org.max_os_per_month === 'number' ? org.max_os_per_month : null,
  };
}
