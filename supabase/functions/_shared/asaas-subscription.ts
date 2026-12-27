// Assinaturas recorrentes no Asaas (recurso "Assinaturas": POST /subscriptions).
// Cada empresa tem uma assinatura no Asaas; a primeira cobrança é gerada na criação e as
// demais são emitidas automaticamente a cada ciclo.
import { normalizeCycle, type BillingCycle } from './subscription-cycle.ts';

export type AsaasBillingType = 'CREDIT_CARD' | 'UNDEFINED';
export type AsaasSubscriptionCycle = 'MONTHLY' | 'SEMIANNUAL' | 'YEARLY';

export interface AsaasCredential {
  base: string;
  chave: string;
}

/** Aceita 'credit_card'/'CREDIT_CARD' (cartão recorrente) ou 'pix_boleto'/'UNDEFINED' (cliente escolhe). */
export function normalizeBillingType(value: unknown): AsaasBillingType {
  const raw = String(value ?? '').trim().toUpperCase();
  return raw === 'CREDIT_CARD' || raw === 'CARTAO' || raw === 'CARD' ? 'CREDIT_CARD' : 'UNDEFINED';
}

export function billingTypeLabel(value: unknown): string {
  return normalizeBillingType(value) === 'CREDIT_CARD' ? 'Cartão de crédito' : 'PIX / Boleto';
}

/** Ciclo interno (mensal/semestral/anual) → ciclo do Asaas. */
export function asaasCycle(cycle: unknown): AsaasSubscriptionCycle {
  const c: BillingCycle = normalizeCycle(cycle);
  if (c === 'semestral') return 'SEMIANNUAL';
  if (c === 'anual') return 'YEARLY';
  return 'MONTHLY';
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export interface CreateSubscriptionInput {
  customer: string;
  billingType: AsaasBillingType;
  cycle: unknown;
  value: number;
  nextDueDate: string;
  description: string;
  externalReference: string;
}

export interface CreateSubscriptionResult {
  id: string | null;
  status: string | null;
  error: string | null;
}

/** Cria a assinatura recorrente no Asaas. Devolve o id `sub_...` ou o erro da API. */
export async function createPlatformSubscription(
  asaas: AsaasCredential,
  input: CreateSubscriptionInput,
): Promise<CreateSubscriptionResult> {
  const res = await fetch(`${asaas.base}/subscriptions`, {
    method: 'POST',
    headers: { access_token: asaas.chave, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      customer: input.customer,
      billingType: input.billingType,
      value: input.value,
      nextDueDate: input.nextDueDate,
      cycle: asaasCycle(input.cycle),
      description: input.description,
      externalReference: input.externalReference,
    }),
  }).catch(() => null);

  const body = res ? await res.json().catch(() => null) : null;
  if (!res || !res.ok || !body?.id) {
    const detalhe = body?.errors?.[0]?.description
      || `Falha ao criar a assinatura no Asaas (${res?.status ?? 'sem resposta'})`;
    return { id: null, status: null, error: detalhe };
  }
  return { id: String(body.id), status: body.status ? String(body.status) : null, error: null };
}

/**
 * Busca a primeira cobrança gerada pela assinatura. O Asaas pode levar alguns instantes
 * para disponibilizá-la, então tenta algumas vezes com intervalo curto.
 */
export async function findSubscriptionPayment(
  asaas: AsaasCredential,
  subscriptionId: string,
  opts: { attempts?: number; delayMs?: number } = {},
): Promise<any | null> {
  const attempts = opts.attempts ?? 5;
  const delayMs = opts.delayMs ?? 700;
  const headers = { access_token: asaas.chave };

  for (let i = 0; i < attempts; i++) {
    const body = await fetch(
      `${asaas.base}/payments?subscription=${encodeURIComponent(subscriptionId)}&limit=1`,
      { headers },
    ).then((r) => r.json()).catch(() => null);
    const pagamento = Array.isArray(body?.data) ? body.data[0] : null;
    if (pagamento?.id) return pagamento;
    if (i < attempts - 1) await sleep(delayMs);
  }
  return null;
}

/**
 * Atualiza valor/ciclo/descrição de uma assinatura existente (ex.: troca de plano no painel).
 * `updatePendingPayments: false` preserva a cobrança do ciclo atual que já foi gerada.
 */
export async function updatePlatformSubscription(
  asaas: AsaasCredential,
  subscriptionId: string,
  input: { value: number; cycle: unknown; description?: string },
): Promise<{ ok: boolean; status: number; error: string | null }> {
  const res = await fetch(
    `${asaas.base}/subscriptions/${encodeURIComponent(subscriptionId)}`,
    {
      method: 'POST',
      headers: { access_token: asaas.chave, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        value: input.value,
        cycle: asaasCycle(input.cycle),
        ...(input.description ? { description: input.description } : {}),
        updatePendingPayments: false,
      }),
    },
  ).catch(() => null);

  const body = res ? await res.json().catch(() => null) : null;
  if (!res || !res.ok) {
    const detalhe = body?.errors?.[0]?.description
      || `Falha ao atualizar a assinatura no Asaas (${res?.status ?? 'sem resposta'})`;
    return { ok: false, status: res?.status ?? 0, error: detalhe };
  }
  return { ok: true, status: res.status, error: null };
}

/** Remove a assinatura no Asaas (para as cobranças futuras). 404 conta como removida. */
export async function cancelPlatformSubscription(
  asaas: AsaasCredential,
  subscriptionId: string,
): Promise<{ ok: boolean; status: number }> {
  if (!subscriptionId) return { ok: true, status: 404 };
  const res = await fetch(
    `${asaas.base}/subscriptions/${encodeURIComponent(subscriptionId)}`,
    { method: 'DELETE', headers: { access_token: asaas.chave } },
  ).catch(() => null);
  if (!res) return { ok: false, status: 0 };
  return { ok: res.ok || res.status === 404, status: res.status };
}
