// Decisões puras do webhook da plataforma (asaas-platform-webhook).
//
// O webhook é a fonte que ativa/bloqueia empresas: evento duplicado,
// fora de ordem ou com erro de banco não pode ativar duas vezes, bloquear
// quem pagou nem ser confirmado como processado sem ter sido aplicado.

export type CategoriaEventoWebhook =
  | 'pagamento' // confirmação de pagamento (ativa a empresa)
  | 'estorno' // estorno/chargeback (reverte a ativação)
  | 'vencimento' // cobrança vencida
  | 'informativo' // criação/atualização/remoção de cobrança
  | 'desconhecido';

const EVENTOS_PAGAMENTO = new Set(['PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED']);
const EVENTOS_ESTORNO = new Set([
  'PAYMENT_REFUNDED',
  'PAYMENT_CHARGEBACK_REQUESTED',
  'PAYMENT_CHARGEBACK_DISPUTE',
  'PAYMENT_AWAITING_CHARGEBACK_REVERSAL',
]);
const STATUS_PAGAMENTO_ESTORNADO = new Set([
  'REFUNDED',
  'REFUND_REQUESTED',
  'REFUND_IN_PROGRESS',
  'CHARGEBACK_REQUESTED',
  'CHARGEBACK_DISPUTE',
  'AWAITING_CHARGEBACK_REVERSAL',
]);

export function categoriaEventoWebhook(evento: unknown): CategoriaEventoWebhook {
  const nome = String(evento ?? '').toUpperCase();
  if (EVENTOS_PAGAMENTO.has(nome)) return 'pagamento';
  if (EVENTOS_ESTORNO.has(nome)) return 'estorno';
  if (nome === 'PAYMENT_OVERDUE') return 'vencimento';
  if (nome === 'PAYMENT_CREATED' || nome === 'PAYMENT_UPDATED' || nome === 'PAYMENT_DELETED' || nome === 'PAYMENT_RESTORED') {
    return 'informativo';
  }
  return 'desconhecido';
}

/** O pagamento, pelo status atual, já foi estornado/contestado no Asaas. */
export function pagamentoEstornado(statusPagamento: unknown): boolean {
  return STATUS_PAGAMENTO_ESTORNADO.has(String(statusPagamento ?? '').toUpperCase());
}

/**
 * Fatura não localizada: evento de dinheiro (pagamento/estorno) não pode
 * ser confirmado com 200 — o Asaas não retentaria e o pagamento sumiria.
 * Responde 503 para o Asaas retentar (retentativas são limitadas pelo
 * provedor) e o evento fica registrado como `failed` para reprocessamento
 * manual. Evento informativo/vencimento sem fatura local é ignorado:
 * não há nada a ativar/bloquear e a fatura nasce pelo checkout/rotina.
 */
export function respostaFaturaNaoLocalizada(evento: unknown): { statusHttp: number; registrarFalha: boolean } {
  const categoria = categoriaEventoWebhook(evento);
  if (categoria === 'pagamento' || categoria === 'estorno') {
    return { statusHttp: 503, registrarFalha: true };
  }
  return { statusHttp: 200, registrarFalha: false };
}

export interface FaturaResumo {
  status?: string | null;
  competencia?: string | null;
  vencimento?: string | null;
  pago_em?: string | null;
  last_webhook_event?: string | null;
}

export interface OrgResumo {
  status?: string | null;
  subscription_status?: string | null;
  next_due_date?: string | null;
}

/**
 * PAYMENT_OVERDUE atrasado/fora de ordem não pode marcar como vencida uma
 * fatura já paga/cancelada, nem uma competência já quitada por outra
 * fatura, nem bloquear quem está ativo com período vigente além do
 * vencimento desta cobrança (renovação antecipada já paga).
 */
export function deveMarcarVencida(
  fatura: FaturaResumo,
  opts: { competenciaJaPaga?: boolean; org?: OrgResumo | null } = {},
): boolean {
  if (fatura.status !== 'pendente') return false;
  if (opts.competenciaJaPaga) return false;
  const org = opts.org;
  if (
    org?.status === 'active'
    && org.next_due_date
    && fatura.vencimento
    && String(org.next_due_date).slice(0, 10) > String(fatura.vencimento).slice(0, 10)
  ) {
    return false;
  }
  return true;
}

/**
 * Estorno/chargeback só bloqueia a empresa se a fatura estornada é a que
 * sustenta o período atual: se existe outra fatura paga da mesma
 * competência ou de competência posterior, o acesso continua.
 */
export function deveBloquearPorEstorno(
  fatura: FaturaResumo,
  opts: { outraFaturaPagaVigente?: boolean } = {},
): boolean {
  if (opts.outraFaturaPagaVigente) return false;
  if (fatura.status === 'pago' || fatura.status === 'pendente' || fatura.status === 'vencido') return true;
  // Retentativa após falha entre cancelar a fatura e bloquear a empresa:
  // fatura cancelada que já foi paga continua sustentando o bloqueio.
  // Cancelada sem pagamento (substituída) não bloqueia ninguém.
  return fatura.status === 'cancelado' && Boolean(fatura.pago_em);
}

/**
 * Pagamento confirmado sobre fatura já paga: é duplicado (CONFIRMED +
 * RECEIVED, ou retentativa) e não pode avançar o vencimento de novo.
 * Só retoma a ativação quando é a retentativa do mesmo evento e a
 * empresa ainda não foi ativada (falha entre gravar a fatura e ativar).
 */
export function decisaoPagamentoJaRegistrado(
  fatura: FaturaResumo,
  webhookEventId: string,
  org: OrgResumo | null,
): 'ignorar' | 'retomar_ativacao' {
  if (fatura.status !== 'pago') return 'retomar_ativacao';
  const mesmoEvento = fatura.last_webhook_event === webhookEventId;
  const orgAtiva = org?.status === 'active' && org?.subscription_status === 'active';
  if (mesmoEvento && !orgAtiva) return 'retomar_ativacao';
  return 'ignorar';
}

/** Erro de banco nunca vira sucesso: lança para o webhook responder 500 e retentar. */
export function exigirSemErro<T extends { error: unknown }>(resultado: T, contexto: string): T {
  if (resultado.error) {
    const detalhe = resultado.error instanceof Error
      ? resultado.error.message
      : (resultado.error as { message?: string })?.message || String(resultado.error);
    throw new Error(`${contexto}: ${detalhe}`);
  }
  return resultado;
}

/** Update condicional que não atingiu nenhuma linha também é falha, não sucesso. */
export function exigirLinhasAfetadas(
  resultado: { data: unknown; error: unknown },
  contexto: string,
): void {
  exigirSemErro(resultado, contexto);
  if (!Array.isArray(resultado.data) || resultado.data.length === 0) {
    throw new Error(`${contexto}: nenhuma linha atualizada`);
  }
}
