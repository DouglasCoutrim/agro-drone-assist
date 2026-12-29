/**
 * Observabilidade do LivreOS (prompt 3, 2026-12-29) — preparada, desligada.
 *
 * Nenhum serviço (Sentry, Datadog, New Relic, OpenTelemetry) está contratado,
 * nenhuma chave fica no código e nada sai do navegador por padrão. Este módulo
 * é a fachada única: quando um serviço for contratado, registra-se um sink
 * aqui (a chave vem de variável de ambiente do deploy) e o restante do app
 * não muda. Erros de renderização continuam passando por
 * `src/lib/error-monitoring.ts` (payload mínimo, sem dado pessoal), que o
 * ErrorBoundary já chama.
 */
import { redactSensitiveText, reportError, sanitizeRoute } from "./error-monitoring";

export interface ObservabilityEvent {
  /** Nome curto e estável do evento, ex.: "os.criada", "checkout.erro". */
  name: string;
  /** Rota sanitizada onde aconteceu. */
  route: string;
  /** Só primitivos curtos, já limpos de dado pessoal. */
  properties: Record<string, string | number | boolean>;
}

export type ObservabilitySink = (event: ObservabilityEvent) => void;

let sink: ObservabilitySink | null = null;

/** Liga (ou desliga, com `null`) o envio para um serviço externo. */
export function setObservabilitySink(next: ObservabilitySink | null): void {
  sink = next;
}

export function isObservabilityEnabled(): boolean {
  return sink !== null;
}

const MAX_PROPERTY_LENGTH = 120;

/** Mantém só primitivos e limpa texto livre (e-mail, documento, token). */
export function sanitizeProperties(
  properties: Record<string, unknown> = {},
): Record<string, string | number | boolean> {
  const clean: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(properties)) {
    if (typeof value === "number" || typeof value === "boolean") {
      clean[key] = value;
    } else if (typeof value === "string") {
      clean[key] = redactSensitiveText(value).slice(0, MAX_PROPERTY_LENGTH);
    }
    // Objetos, arrays e nulos ficam de fora: payload mínimo de propósito.
  }
  return clean;
}

/**
 * Registra um evento de uso/negócio. Desligado por padrão: sem sink, só
 * devolve o evento montado (útil em teste), sem rede e sem console ruidoso.
 */
export function captureEvent(
  name: string,
  properties: Record<string, unknown> = {},
  route?: string,
): ObservabilityEvent {
  const event: ObservabilityEvent = {
    name: name.trim().slice(0, 80) || "evento.sem-nome",
    route: sanitizeRoute(route ?? (typeof window !== "undefined" ? window.location.pathname : "/")),
    properties: sanitizeProperties(properties),
  };
  if (sink) {
    try {
      sink(event);
    } catch {
      console.warn("[LivreOS] Falha ao enviar evento de observabilidade; o app segue normal.");
    }
  }
  return event;
}

/** Erro capturado fora do ErrorBoundary (ex.: promise rejeitada). */
export function captureError(error: unknown, route?: string): void {
  reportError(error, route);
}

const IGNORED_MESSAGES = [
  "ResizeObserver loop completed with undelivered notifications.",
  "ResizeObserver loop limit exceeded",
];

function isIgnored(message: string): boolean {
  return IGNORED_MESSAGES.some((ignored) => message.includes(ignored));
}

/**
 * Liga os ouvintes globais de erro (`window.onerror` via evento `error` e
 * `unhandledrejection`) apontando para o mesmo relatório mínimo do
 * ErrorBoundary. Devolve a função de limpeza. Erros conhecidos e inofensivos
 * do ResizeObserver são ignorados, como já era no `main.tsx`.
 */
export function installGlobalErrorHandlers(target: Window = window): () => void {
  const onError = (event: ErrorEvent) => {
    if (event.message && isIgnored(event.message)) {
      event.stopImmediatePropagation();
      return;
    }
    captureError(event.error ?? event.message);
  };
  const onRejection = (event: PromiseRejectionEvent) => {
    const reason: unknown = event.reason;
    const message = reason instanceof Error ? reason.message : String(reason ?? "");
    if (isIgnored(message)) return;
    captureError(reason);
  };
  target.addEventListener("error", onError);
  target.addEventListener("unhandledrejection", onRejection);
  return () => {
    target.removeEventListener("error", onError);
    target.removeEventListener("unhandledrejection", onRejection);
  };
}
