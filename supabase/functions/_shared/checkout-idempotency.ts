// Idempotência da geração de cobrança do checkout público.
//
// A sessão é a chave de idempotência: antes de falar com o Asaas, uma
// requisição faz "claim" atômico da sessão (update condicional no banco,
// espelhando `podeClaimSessaoCheckout`) e grava um marcador com prazo em
// `last_error`. Duplo clique/retry concorrente não passa no claim e recebe
// a cobrança já gerada (ou 409 enquanto ela está sendo gerada). Se o
// processo morrer no meio, o claim expira pelo lease e uma nova tentativa
// pode retomar — a assinatura no Asaas é localizada pelo externalReference
// único da sessão antes de criar outra.

export const CLAIM_PREFIXO = 'claim:';
export const CLAIM_LEASE_MS = 2 * 60 * 1000;

/** Cobrança do Asaas que não pode mais ser paga e pode ser substituída. */
const STATUS_COBRANCA_SUBSTITUIVEL = new Set([
  'REFUNDED',
  'CHARGEBACK_REQUESTED',
  'CHARGEBACK_DISPUTE',
  'DELETED',
]);

export function cobrancaSubstituivel(status: unknown): boolean {
  return STATUS_COBRANCA_SUBSTITUIVEL.has(String(status ?? '').toUpperCase());
}

export function marcadorClaim(claimId: string): string {
  return `${CLAIM_PREFIXO}${claimId}`;
}

export function ehMarcadorClaim(valor: unknown): boolean {
  return typeof valor === 'string' && valor.startsWith(CLAIM_PREFIXO);
}

export interface SessaoClaim {
  status?: string | null;
  asaas_charge_id?: string | null;
  last_error?: string | null;
  updated_at?: string | null;
}

/**
 * A sessão pode ser assumida por uma nova geração de cobrança?
 * - `created`/`failed` sem cobrança: sim (primeira tentativa ou retry).
 * - `awaiting_payment`/`failed` com a cobrança antiga substituível
 *   (estornada/contestada/removida): sim, para gerar a substituta.
 * - `awaiting_payment` com claim expirado (processo morreu no meio): sim.
 * - Qualquer outra situação (paga, cancelada, claim vigente, cobrança
 *   válida já gerada): não — a requisição concorrente reaproveita/aguarda.
 */
export function podeClaimSessaoCheckout(
  sessao: SessaoClaim,
  opts: { cobrancaAntigaSubstituivel?: boolean; agora?: number; leaseMs?: number } = {},
): boolean {
  const agora = opts.agora ?? Date.now();
  const leaseMs = opts.leaseMs ?? CLAIM_LEASE_MS;

  if (sessao.status === 'paid' || sessao.status === 'cancelled' || sessao.status === 'expired') {
    return false;
  }

  if (!sessao.asaas_charge_id) {
    if (sessao.status === 'created' || sessao.status === 'failed') return true;
    if (sessao.status === 'awaiting_payment') {
      // Sem cobrança e aguardando: ou é claim em andamento, ou sobrou de
      // um processo que morreu. Só retoma depois do lease.
      if (!ehMarcadorClaim(sessao.last_error)) return true;
      const atualizadoEm = sessao.updated_at ? new Date(sessao.updated_at).getTime() : 0;
      return !atualizadoEm || agora - atualizadoEm >= leaseMs;
    }
    return false;
  }

  // Já existe cobrança: só gera outra se a antiga não pode mais ser paga
  // e não há claim vigente gerando a substituta.
  if (!opts.cobrancaAntigaSubstituivel) return false;
  if (ehMarcadorClaim(sessao.last_error) && sessao.status === 'awaiting_payment') {
    const atualizadoEm = sessao.updated_at ? new Date(sessao.updated_at).getTime() : 0;
    if (atualizadoEm && agora - atualizadoEm < leaseMs) return false;
  }
  return sessao.status === 'awaiting_payment' || sessao.status === 'failed';
}

/** externalReference único por sessão: permite recuperar a assinatura já criada. */
export function referenciaAssinaturaCheckout(
  organizationId: string,
  competencia: string,
  checkoutSessionId: string,
): string {
  return `tenant:${organizationId}:${competencia}:checkout:${checkoutSessionId}`;
}

export interface FaturaAssinaturaExistente {
  status?: string | null;
  plan_slug?: string | null;
  billing_cycle?: string | null;
  asaas_charge_id?: string | null;
}

/**
 * Checkout do painel (sem sessão): retry/duplo clique com o mesmo
 * plano/ciclo reaproveita a fatura em aberto já com cobrança, em vez de
 * criar outra assinatura. Troca de plano/ciclo gera cobrança nova.
 */
export function podeReaproveitarFaturaAssinatura(
  fatura: FaturaAssinaturaExistente,
  planSlug: string,
  cycle: string,
): boolean {
  return (fatura.status === 'pendente' || fatura.status === 'vencido')
    && Boolean(fatura.asaas_charge_id)
    && fatura.plan_slug === planSlug
    && fatura.billing_cycle === cycle;
}
