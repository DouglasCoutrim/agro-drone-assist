/**
 * Interface otimista segura: a tela reflete a ação imediatamente e, se o
 * servidor recusar, o estado anterior volta com mensagem honesta.
 * Nunca usar para fingir sucesso em dinheiro, nota fiscal ou exclusão
 * irreversível — nesses casos a confirmação do servidor manda.
 */

export interface OptimisticResult {
  ok: boolean;
  error?: unknown;
}

/**
 * Aplica `optimistic` já, executa `commit` no servidor e, em erro,
 * restaura `snapshot` via `revert`. Retorna se o servidor confirmou.
 */
export async function runOptimistic<T>(options: {
  snapshot: T;
  optimistic: () => void;
  commit: () => PromiseLike<{ error: unknown } | void>;
  revert: (snapshot: T) => void;
  onError?: (error: unknown) => void;
}): Promise<OptimisticResult> {
  options.optimistic();
  try {
    const result = await options.commit();
    const error = result && typeof result === "object" ? result.error : null;
    if (error) throw error;
    return { ok: true };
  } catch (error) {
    options.revert(options.snapshot);
    options.onError?.(error);
    return { ok: false, error };
  }
}

/** Marca um item como lido/atualizado sem mutar a lista original. */
export function patchItem<T extends { id: string }>(items: T[], id: string, patch: Partial<T>): T[] {
  return items.map((item) => (item.id === id ? { ...item, ...patch } : item));
}

/** Remove um item sem mutar a lista original (exclusão reversível na tela). */
export function removeItem<T extends { id: string }>(items: T[], id: string): T[] {
  return items.filter((item) => item.id !== id);
}
