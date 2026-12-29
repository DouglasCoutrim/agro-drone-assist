/**
 * Decisões puras da rotina de bloqueio (`check-overdue-tenants`).
 *
 * A rotina roda agendada (pg_cron) e também pode ser disparada à mão pelo
 * platform admin, então precisa ser idempotente: rodar duas vezes seguidas
 * não bloqueia quem pagou, não desbloqueia quem não pagou e não duplica
 * auditoria. Quem executa aplica update condicional ao status lido e só
 * audita quando uma linha realmente mudou.
 */

export interface OrgBloqueio {
  status: string | null;
  is_vip?: boolean | null;
  /** Data final da cortesia (AAAA-MM-DD) ou null. */
  cortesia_ate?: string | null;
  trial_ends_at?: string | null;
  cancel_at_period_end?: boolean | null;
  next_due_date?: string | null;
}

/** VIP ou cortesia vigente nunca é bloqueado pela rotina. */
export function orgIsentaDeBloqueio(org: OrgBloqueio, hoje: string): boolean {
  if (org.is_vip === true) return true;
  return !!org.cortesia_ate && String(org.cortesia_ate).slice(0, 10) >= hoje;
}

/**
 * Bloquear por inadimplência? Só fatura em aberto com meio de pagamento e
 * vencida além da carência chega aqui (filtro da consulta). Se toda
 * competência em aberto já tem fatura paga, a cobrança em aberto é duplicada
 * antiga e o cliente adimplente não pode ser suspenso.
 */
export function deveBloquearPorInadimplencia(
  org: OrgBloqueio,
  competenciasEmAberto: readonly string[],
  competenciasPagas: ReadonlySet<string>,
  hoje: string,
): boolean {
  if (!org.status || org.status === 'blocked' || org.status === 'canceled') return false;
  if (orgIsentaDeBloqueio(org, hoje)) return false;
  if (competenciasEmAberto.length === 0) return true;
  return !competenciasEmAberto.every((c) => competenciasPagas.has(c));
}

/** Trial vencido vira bloqueado (uma vez: status já bloqueado não repete). */
export function deveBloquearTrialVencido(org: OrgBloqueio, agora: Date, hoje: string): boolean {
  if (org.status !== 'trial' || !org.trial_ends_at) return false;
  if (orgIsentaDeBloqueio(org, hoje)) return false;
  return new Date(org.trial_ends_at).getTime() < agora.getTime();
}

/** Cancelamento agendado cujo período pago terminou suspende de vez. */
export function deveEfetivarCancelamento(org: OrgBloqueio, hoje: string): boolean {
  if (org.cancel_at_period_end !== true || org.status === 'canceled') return false;
  if (orgIsentaDeBloqueio(org, hoje)) return false;
  return !!org.next_due_date && String(org.next_due_date).slice(0, 10) < hoje;
}
