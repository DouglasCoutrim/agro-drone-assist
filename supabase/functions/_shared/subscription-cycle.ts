// Regras de ciclo de assinatura da plataforma (espelham `src/lib/plan-catalog.ts`).
// Usadas pelo checkout (criar cobrança) e pelo webhook (ativar plano e avançar o vencimento).
export type BillingCycle = 'mensal' | 'semestral' | 'anual';

const CYCLES: Record<BillingCycle, { meses: number; desconto: number }> = {
  mensal: { meses: 1, desconto: 0 },
  semestral: { meses: 6, desconto: 0.10 },
  anual: { meses: 12, desconto: 0.20 },
};

export function normalizeCycle(value: unknown): BillingCycle {
  return value === 'semestral' || value === 'anual' ? value : 'mensal';
}

export function cycleMonths(cycle: unknown): number {
  return CYCLES[normalizeCycle(cycle)].meses;
}

export function cycleDiscount(cycle: unknown): number {
  return CYCLES[normalizeCycle(cycle)].desconto;
}

/** Valor total do ciclo a partir do preço mensal do plano. */
export function amountForCycle(monthlyPrice: number, cycle: unknown): number {
  const c = normalizeCycle(cycle);
  return Number((Number(monthlyPrice) * CYCLES[c].meses * (1 - CYCLES[c].desconto)).toFixed(2));
}

/**
 * Preço mensal de tabela embutido no valor de uma fatura do ciclo.
 * Usado para preservar o snapshot de quem já era cliente: a fatura paga manda,
 * não o catálogo vigente no dia do webhook (que pode ter mudado de preço).
 */
export function monthlyPriceFromCycleAmount(cycleAmount: number, cycle: unknown): number {
  const c = normalizeCycle(cycle);
  const amount = Number(cycleAmount);
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  return Number((amount / (CYCLES[c].meses * (1 - CYCLES[c].desconto))).toFixed(2));
}

/** Data local (UTC no Edge Runtime) em yyyy-mm-dd. */
export function ymd(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function competenciaOf(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

/** Avança a data base pelo ciclo, sem estourar o dia quando o mês seguinte é mais curto. */
export function addCycleMonths(base: Date, cycle: unknown): string {
  const meses = cycleMonths(cycle);
  const dia = base.getDate();
  const alvo = new Date(base.getTime());
  alvo.setDate(1);
  alvo.setMonth(alvo.getMonth() + meses);
  const ultimoDia = new Date(alvo.getFullYear(), alvo.getMonth() + 1, 0).getDate();
  alvo.setDate(Math.min(dia, ultimoDia));
  return ymd(alvo);
}
