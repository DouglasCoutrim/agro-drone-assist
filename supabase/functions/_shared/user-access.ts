/**
 * Gate de acesso do usuário no servidor (Edge Functions sensíveis).
 *
 * Modelo vigente de permissões do LivreOS: papel (admin/tecnico/consulta em
 * `user_roles`) + árvore de telas bloqueadas por usuário
 * (`user_permissions.rotas_bloqueadas`, editada na tela Equipe). As colunas
 * legadas `acesso_*` NÃO são a fonte da navegação — só o Copiloto as usa.
 *
 * Este gate fecha no servidor o que a UI já mostra: quem teve a tela
 * bloqueada pelo administrador não executa a ação chamando a função direto,
 * e empresa bloqueada/cancelada ou com trial vencido não opera função
 * sensível mesmo sem a rotina de bloqueio ter rodado.
 * Admin da empresa nunca é barrado pela árvore; Master não usa estas funções.
 */

export interface UserAccessInput {
  roles: readonly string[];
  /** Hrefs bloqueados para o usuário (rotas_bloqueadas). */
  blockedHrefs: readonly string[];
  orgStatus: string | null;
  trialEndsAt: string | null;
  isVip?: boolean | null;
  cortesiaAte?: string | null;
}

export interface UserAccessDecision {
  allowed: boolean;
  message: string | null;
}

/** Empresa sem acesso operacional: bloqueada, cancelada ou trial vencido. */
export function orgAccessDecision(
  orgStatus: string | null,
  trialEndsAt: string | null,
  now: Date = new Date(),
  isenta = false,
): UserAccessDecision {
  // VIP/cortesia vigente nunca é barrado, mesmo se o status ficou para trás.
  if (isenta) return { allowed: true, message: null };
  if (orgStatus === 'blocked' || orgStatus === 'canceled') {
    return {
      allowed: false,
      message: 'Empresa sem acesso ativo. Regularize a assinatura para continuar.',
    };
  }
  if (orgStatus === 'trial' && trialEndsAt && new Date(trialEndsAt).getTime() < now.getTime()) {
    return {
      allowed: false,
      message: 'Período de teste expirado. Escolha um plano para continuar.',
    };
  }
  return { allowed: true, message: null };
}

/**
 * Decisão pura: papel mínimo + tela não bloqueada + empresa ativa.
 * `href` é a tela correspondente à ação (ex.: '/cobrancas').
 */
export function userAccessDecision(
  input: UserAccessInput,
  options: { allowedRoles: readonly string[]; href?: string },
  now: Date = new Date(),
): UserAccessDecision {
  const hoje = now.toISOString().slice(0, 10);
  const isenta = input.isVip === true || (!!input.cortesiaAte && String(input.cortesiaAte).slice(0, 10) >= hoje);
  const org = orgAccessDecision(input.orgStatus, input.trialEndsAt, now, isenta);
  if (!org.allowed) return org;
  if (!input.roles.some((r) => options.allowedRoles.includes(r))) {
    return { allowed: false, message: 'Sem permissão para executar esta ação.' };
  }
  if (options.href && !input.roles.includes('admin') && input.blockedHrefs.includes(options.href)) {
    return {
      allowed: false,
      message: 'Seu acesso a esta tela foi bloqueado pelo administrador da empresa.',
    };
  }
  return { allowed: true, message: null };
}

interface QueryResult {
  data: unknown;
  error: { message: string } | null;
}

export interface UserAccessQueryBuilder extends PromiseLike<QueryResult> {
  select(columns: string): UserAccessQueryBuilder;
  eq(column: string, value: string): UserAccessQueryBuilder;
  maybeSingle(): PromiseLike<QueryResult>;
}

export interface UserAccessAdmin {
  from(table: string): UserAccessQueryBuilder;
}

/**
 * Carrega papéis, telas bloqueadas e status da empresa e decide.
 * Erro de banco lança — quem chama falha fechado, nunca libera.
 */
export async function verificarAcessoUsuario(
  admin: UserAccessAdmin,
  userId: string,
  orgId: string,
  options: { allowedRoles: readonly string[]; href?: string },
): Promise<UserAccessDecision> {
  const [rolesRes, permsRes, orgRes] = await Promise.all([
    admin.from('user_roles').select('role').eq('user_id', userId),
    admin.from('user_permissions').select('rotas_bloqueadas').eq('user_id', userId).maybeSingle(),
    admin.from('organizations').select('status, trial_ends_at, is_vip, cortesia_ate').eq('id', orgId).maybeSingle(),
  ]);
  if (rolesRes.error) throw new Error(`falha ao verificar papéis: ${rolesRes.error.message}`);
  if (permsRes.error) throw new Error(`falha ao verificar permissões: ${permsRes.error.message}`);
  if (orgRes.error) throw new Error(`falha ao verificar a empresa: ${orgRes.error.message}`);

  const roles = ((rolesRes.data as { role: string }[] | null) ?? []).map((r) => r.role);
  const blockedHrefs =
    ((permsRes.data as { rotas_bloqueadas?: string[] } | null)?.rotas_bloqueadas) ?? [];
  const org = orgRes.data as { status: string | null; trial_ends_at: string | null; is_vip?: boolean | null; cortesia_ate?: string | null } | null;
  if (!org) return { allowed: false, message: 'Empresa não encontrada.' };

  return userAccessDecision(
    { roles, blockedHrefs, orgStatus: org.status, trialEndsAt: org.trial_ends_at, isVip: org.is_vip, cortesiaAte: org.cortesia_ate },
    options,
  );
}
