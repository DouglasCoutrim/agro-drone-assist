/**
 * Ponto de integração para monitoramento de erros do front (Plano 1, 2026-12-29).
 *
 * Contexto: um erro de renderização deixava a tela branca, sem nenhum registro
 * útil. O `ErrorBoundary` (src/components/ErrorBoundary.tsx) chama
 * `reportError` ao capturar o erro; aqui o erro é registrado no console com o
 * contexto da rota e, se houver um serviço de monitoramento ligado, repassado
 * a ele.
 *
 * DESLIGADO POR PADRÃO: nenhum serviço está contratado e nenhuma chave fica
 * embutida no código. Sem repórter registrado, `reportError` só escreve no
 * console do navegador — nada sai da máquina do usuário.
 *
 * Como ligar no futuro (quando um serviço for contratado):
 *   1. Instale o SDK do serviço escolhido (ex.: Sentry, Highlight) seguindo a
 *      documentação dele; a chave/DSN deve vir de variável de ambiente do
 *      deploy (ex.: `VITE_...`), nunca escrita neste arquivo nem no repositório.
 *   2. No ponto de entrada do app (`src/main.tsx`), registre o repórter:
 *
 *        import { setErrorReporter } from "@/lib/error-monitoring";
 *        setErrorReporter((report) => {
 *          // Envie SOMENTE `report` (rota, mensagem e stack resumida).
 *          // Não acrescente nome, e-mail, documento, id de usuário/empresa
 *          // nem o conteúdo da tela: o payload é mínimo de propósito (LGPD).
 *        });
 *
 *   3. Para desligar, basta chamar `setErrorReporter(null)` ou remover o
 *      registro — o app volta a registrar só no console.
 *
 * Payload (mínimo, sem dado pessoal):
 *   - `route`: caminho da rota, sem query string/hash e com segmentos que
 *     parecem id/token mascarados (ex.: `/checkout/:token` vira
 *     `/checkout/[mascarado]`).
 *   - `message`: mensagem do erro, truncada e com e-mail/CPF/CNPJ/telefone e
 *     sequências longas de dígitos removidos.
 *   - `stackSummary`: primeiras linhas da stack, truncadas e com a mesma
 *     limpeza (inclusive query strings de URLs).
 */

/** Relatório mínimo de um erro de renderização. Não acrescente dado pessoal. */
export interface ErrorReport {
  /** Rota onde o erro aconteceu, já sanitizada (sem query, ids mascarados). */
  route: string;
  /** Mensagem do erro, truncada e sem dado pessoal identificável. */
  message: string;
  /** Primeiras linhas da stack trace, resumidas e limpas. Ausente se não houver stack. */
  stackSummary?: string;
}

/** Função que recebe o relatório quando um serviço de monitoramento é ligado. */
export type ErrorReporter = (report: ErrorReport) => void;

const MAX_MESSAGE_LENGTH = 300;
const MAX_ROUTE_LENGTH = 200;
const MAX_STACK_LINES = 6;
const MAX_STACK_LINE_LENGTH = 200;

let reporter: ErrorReporter | null = null;

/**
 * Liga (ou desliga, com `null`) o repasse de erros para um serviço externo.
 * Por padrão nenhum repórter está registrado: só o console recebe o erro.
 */
export function setErrorReporter(next: ErrorReporter | null): void {
  reporter = next;
}

/** `true` somente depois que um repórter externo foi registrado. */
export function isErrorMonitoringEnabled(): boolean {
  return reporter !== null;
}

/**
 * Remove dado pessoal identificável de um texto livre (mensagem/stack):
 * e-mails, CPF/CNPJ formatados ou crus, telefones, tokens de autorização e
 * query strings de URLs (que podem carregar token ou busca do usuário).
 */
export function redactSensitiveText(text: string): string {
  return text
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[email removido]")
    .replace(/\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/g, "[documento removido]")
    .replace(/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, "[documento removido]")
    .replace(/\(\d{2}\)\s?9?\d{4}-?\d{4}\b/g, "[telefone removido]")
    .replace(/\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi, "Bearer [token removido]")
    .replace(/\b(token|authorization|senha|password|secret|api[_-]?key)=([^\s&]+)/gi, "$1=[removido]")
    .replace(/(https?:\/\/[^\s)'"]+)\?[^\s)'"]*/g, "$1")
    .replace(/\b\d{11,}\b/g, "[numero removido]");
}

const UUID_SEGMENT = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Segmento de rota que parece id/token (e não um nome de tela) é mascarado. */
function isSensitiveSegment(segment: string): boolean {
  if (UUID_SEGMENT.test(segment)) return true;
  if (/^\d+$/.test(segment)) return true; // id numérico
  if (segment.includes("@")) return true; // e-mail na rota
  if (segment.includes(".")) return true; // ex.: JWT ou arquivo com token
  // Token longo (hex/base64url): comprido, sem espaços e com dígito.
  // Nomes de tela longos ("mensalidade-em-atraso") não têm dígito e ficam.
  if (segment.length >= 16 && /^[A-Za-z0-9_-]+$/.test(segment) && /\d/.test(segment)) return true;
  return false;
}

/**
 * Sanitiza a rota para o relatório: mantém só o caminho (sem query/hash, que
 * podem trazer busca ou token) e mascara segmentos que parecem id/token.
 */
export function sanitizeRoute(route: string | undefined | null): string {
  let pathname = (route ?? "").trim();
  if (!pathname) return "/";
  if (/^https?:\/\//i.test(pathname)) {
    try {
      pathname = new URL(pathname).pathname;
    } catch {
      pathname = pathname.split(/[?#]/)[0];
    }
  } else {
    pathname = pathname.split(/[?#]/)[0];
  }
  if (!pathname.startsWith("/")) pathname = `/${pathname}`;
  const sanitized = pathname
    .split("/")
    .map((segment) => (segment && isSensitiveSegment(segment) ? "[mascarado]" : segment))
    .join("/");
  return sanitized.slice(0, MAX_ROUTE_LENGTH) || "/";
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

/** Resume a stack: primeiras linhas, cada uma truncada e limpa. */
export function summarizeStack(stack: string | undefined | null): string | undefined {
  if (!stack) return undefined;
  const lines = stack
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, MAX_STACK_LINES)
    .map((line) => truncate(redactSensitiveText(line), MAX_STACK_LINE_LENGTH));
  return lines.length > 0 ? lines.join("\n") : undefined;
}

/** Monta o relatório mínimo (rota, mensagem, stack resumida) de um erro. */
export function buildErrorReport(error: unknown, route?: string): ErrorReport {
  const rawMessage =
    error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const message = truncate(redactSensitiveText(rawMessage.trim()), MAX_MESSAGE_LENGTH) || "Erro desconhecido";
  const fallbackRoute =
    route ?? (typeof window !== "undefined" ? window.location.pathname : "/");
  const stackSummary = summarizeStack(error instanceof Error ? error.stack : undefined);
  return {
    route: sanitizeRoute(fallbackRoute),
    message,
    ...(stackSummary ? { stackSummary } : {}),
  };
}

/**
 * Registra um erro de renderização: sempre no console (com o contexto da
 * rota) e, somente se um repórter externo tiver sido registrado com
 * `setErrorReporter`, também no serviço de monitoramento. Nunca lança:
 * falha do monitoramento não pode derrubar a tela de erro.
 */
export function reportError(error: unknown, route?: string): ErrorReport {
  const report = buildErrorReport(error, route);
  console.error("[LivreOS] Erro de renderização", report);
  if (reporter) {
    try {
      reporter(report);
    } catch {
      console.warn("[LivreOS] Falha ao repassar o erro ao monitoramento; a tela de erro segue exibida.");
    }
  }
  return report;
}
