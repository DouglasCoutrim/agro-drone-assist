import { useCallback, useEffect, useRef, useState } from "react";

/** Espera a digitação parar antes de propagar o valor (item 8). */
export function useDebouncedValue<T>(value: T, delayMs = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

/**
 * Salvar sozinho como rascunho local (item 7): grava com debounce e devolve
 * o estado para a tela mostrar "Rascunho salvo". Nunca grava no servidor.
 */
export function useAutosaveDraft<T>(key: string, value: T, enabled = true) {
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const first = useRef(true);
  useEffect(() => {
    if (!enabled) return;
    if (first.current) { first.current = false; return; }
    const timer = setTimeout(() => {
      try {
        localStorage.setItem(key, JSON.stringify({ value, savedAt: new Date().toISOString() }));
        setSavedAt(new Date());
      } catch { /* armazenamento indisponível: segue sem rascunho */ }
    }, 600);
    return () => clearTimeout(timer);
  }, [key, value, enabled]);
  const clear = useCallback(() => {
    try { localStorage.removeItem(key); } catch { /* idem */ }
    setSavedAt(null);
  }, [key]);
  return { savedAt, clear };
}

export function readDraft<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return (JSON.parse(raw) as { value: T }).value ?? null;
  } catch {
    return null;
  }
}

/** Avisa antes de fechar/recarregar com alterações não salvas (item 10). */
export function useUnsavedWarning(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);
}

/** Limite de repetição (item 9): segunda chamada enquanto processa é ignorada. */
export function useOnceAction<Args extends unknown[]>(fn: (...args: Args) => Promise<void>) {
  const [running, setRunning] = useState(false);
  const runningRef = useRef(false);
  const run = useCallback(async (...args: Args) => {
    if (runningRef.current) return;
    runningRef.current = true;
    setRunning(true);
    try { await fn(...args); } finally {
      runningRef.current = false;
      setRunning(false);
    }
  }, [fn]);
  return { run, running };
}
