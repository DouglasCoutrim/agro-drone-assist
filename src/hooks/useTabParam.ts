import { useCallback } from "react";
import { useSearchParams } from "react-router-dom";

/** Aba válida da URL, ou a padrão quando o parâmetro falta ou é desconhecido. */
export function resolveTab(param: string | null, valid: readonly string[], fallback: string): string {
  return param && valid.includes(param) ? param : fallback;
}

/**
 * Aba ativa guardada na URL (?aba=...): voltar para a tela, recarregar ou
 * compartilhar o link reabre a mesma aba. Trocar de aba não cria histórico.
 */
export function useTabParam(valid: readonly string[], fallback: string) {
  const [params, setParams] = useSearchParams();
  const tab = resolveTab(params.get("aba"), valid, fallback);
  const setTab = useCallback((next: string) => {
    setParams((prev) => {
      const copy = new URLSearchParams(prev);
      if (next === fallback) copy.delete("aba");
      else copy.set("aba", next);
      return copy;
    }, { replace: true });
  }, [fallback, setParams]);
  return [tab, setTab] as const;
}
