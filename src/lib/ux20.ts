/** Utilidades compartilhadas dos 20 itens de UX (2026-12-29). */

export function normalizeSearchText(value: unknown): string {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function onlyDigits(value: unknown): string {
  return String(value ?? "").replace(/\D/g, "");
}

/** Busca tolerante: acento/caixa, nome parcial e telefone/documento com ou sem máscara. */
export function matchesSearch(query: string, fields: readonly unknown[]): boolean {
  const q = normalizeSearchText(query);
  if (!q) return true;
  const qDigits = onlyDigits(query);
  return fields.some((field) => {
    const text = normalizeSearchText(field);
    if (text.includes(q)) return true;
    const fieldDigits = onlyDigits(field);
    return qDigits.length >= 3 && fieldDigits.includes(qDigits);
  });
}

/** Termo seguro para montar filtros PostgREST `.or(...)` sem quebrar a sintaxe. */
export function sanitizeSearchTerm(value: string): string {
  return value.replace(/[%_,()\\"]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
}

export function searchVariants(value: string): string[] {
  const clean = sanitizeSearchTerm(value);
  const noAccent = clean.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const digits = onlyDigits(value);
  return [...new Set([clean, noAccent, digits].filter((v) => v.length >= 2))];
}

export function usagePercent(used: number, limit: number): number | null {
  if (limit < 0) return null;
  if (limit === 0) return used > 0 ? 100 : 0;
  return Math.min(100, Math.max(0, Math.round((used / limit) * 100)));
}

export function usageLabel(used: number, limit: number): string {
  return limit < 0 ? `${used} usados · sem limite` : `${used} de ${limit} usados`;
}

export function referralLink(origin: string, organizationSlug?: string | null): string {
  const base = origin.replace(/\/$/, "");
  const ref = organizationSlug ? `?ref=${encodeURIComponent(organizationSlug)}` : "";
  return `${base}/cadastro-empresa${ref}`;
}

export function referralMessage(link: string): string {
  return `Uso o LivreOS para organizar ordens de serviço, estoque e financeiro da assistência. Tem 7 dias grátis, sem cartão: ${link}`;
}

export const KEYBOARD_SHORTCUTS = [
  { keys: "Ctrl/⌘ + K", label: "Buscar em todo o sistema" },
  { keys: "Alt + D", label: "Ir para o Dashboard" },
  { keys: "Alt + O", label: "Ir para Ordens de Serviço" },
  { keys: "Alt + C", label: "Ir para Clientes" },
  { keys: "Alt + V", label: "Nova venda (PDV)" },
  { keys: "Alt + F", label: "Ir para Financeiro" },
  { keys: "?", label: "Mostrar atalhos de teclado" },
  { keys: "Esc", label: "Fechar janela ou busca" },
] as const;

export function shortcutRoute(key: string): string | null {
  const routes: Record<string, string> = {
    d: "/dashboard",
    o: "/ordens-servico",
    c: "/clientes",
    v: "/pdv",
    f: "/financeiro",
  };
  return routes[key.toLowerCase()] ?? null;
}

export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

function csvCell(value: unknown): string {
  const text = String(value ?? "");
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildCsv(headers: readonly string[], rows: readonly (readonly unknown[])[]): string {
  return "\uFEFF" + [headers, ...rows].map((row) => row.map(csvCell).join(";")).join("\r\n");
}

export function downloadCsv(filename: string, headers: readonly string[], rows: readonly (readonly unknown[])[]) {
  const blob = new Blob([buildCsv(headers, rows)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename.endsWith(".csv") ? filename : `${filename}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
