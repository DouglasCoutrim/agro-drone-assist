/**
 * Lei de Postel: liberal no que aceita, conservador no que envia.
 * Normalizadores puros compartilhados entre front e Edge Functions.
 * Segurança não afrouxa aqui: quem chama continua validando permissão,
 * tenant, documento e regra de negócio antes de gravar.
 */

export function apenasDigitos(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value).replace(/\D/g, "");
}

/** Telefone BR canônico: só DDD + número (10 ou 11 dígitos), sem +55/0. */
export function normalizarTelefoneBR(value: unknown): string {
  let digitos = apenasDigitos(value);
  if ((digitos.length === 12 || digitos.length === 13) && digitos.startsWith("55")) {
    digitos = digitos.slice(2);
  }
  if ((digitos.length === 11 || digitos.length === 12) && digitos.startsWith("0")) {
    digitos = digitos.slice(1);
  }
  return digitos.slice(0, 11);
}

export function normalizarDocumento(value: unknown): string {
  return apenasDigitos(value).slice(0, 14);
}

export function normalizarCep(value: unknown): string {
  return apenasDigitos(value).slice(0, 8);
}

export function normalizarEmail(value: unknown): string {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

export function normalizarTexto(value: unknown): string {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
}

/** Chave comparável: sem acento, caixa baixa, espaços e separadores uniformes. */
export function chaveComparavel(value: unknown): string {
  return normalizarTexto(value)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[\s_-]+/g, "_");
}

/**
 * Valor monetário/numérico tolerante: aceita 150, "150", "150,00",
 * "150.00", "1.234,56", "1,234.56", "R$ 1.234,56", "(50,00)" negativo.
 * Retorna NaN para lixo, para o chamador decidir o padrão seguro.
 */
export function parseValorTolerante(value: unknown): number {
  if (typeof value === "number") return Number.isFinite(value) ? value : NaN;
  if (value === null || value === undefined) return NaN;
  let s = String(value).trim().replace(/R\$/gi, "").replace(/\s/g, "");
  if (!s) return NaN;
  let negativo = false;
  if (/^\(.*\)$/.test(s)) { negativo = true; s = s.slice(1, -1); }
  if (s.startsWith("-")) { negativo = true; s = s.slice(1); }
  if (s.startsWith("+")) s = s.slice(1);
  if (!/^[\d.,]+$/.test(s)) return NaN;
  const ultimaVirgula = s.lastIndexOf(",");
  const ultimoPonto = s.lastIndexOf(".");
  if (ultimaVirgula > ultimoPonto) {
    s = s.replace(/\./g, "").replace(",", ".");
  } else if (ultimoPonto > ultimaVirgula) {
    const decimais = s.length - ultimoPonto - 1;
    // "1.234" é milhar BR; "150.00"/"150.5" é decimal.
    s = decimais === 3 && ultimaVirgula === -1 ? s.replace(/\./g, "") : s.replace(/,/g, "");
  }
  const n = Number(s);
  if (!Number.isFinite(n)) return NaN;
  return negativo ? -n : n;
}

export function valorOuPadrao(value: unknown, padrao = 0): number {
  const n = parseValorTolerante(value);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : padrao;
}

/** Data tolerante -> yyyy-mm-dd canônico. Aceita ISO, dd/mm/aaaa, dd-mm-aaaa, aaaa/mm/dd. */
export function normalizarDataISO(value: unknown): string | null {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    const a = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, "0");
    const d = String(value.getDate()).padStart(2, "0");
    return `${a}-${m}-${d}`;
  }
  if (typeof value !== "string") return null;
  const s = value.trim();
  let ano = 0, mes = 0, dia = 0;
  let m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(s);
  if (m) { ano = +m[1]; mes = +m[2]; dia = +m[3]; }
  else {
    m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/.exec(s);
    if (!m) return null;
    dia = +m[1]; mes = +m[2]; ano = +m[3];
  }
  const data = new Date(ano, mes - 1, dia);
  if (data.getFullYear() !== ano || data.getMonth() !== mes - 1 || data.getDate() !== dia) return null;
  return `${ano}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
}

/** Booleano tolerante de formulário/URL/webhook. */
export function parseBooleanoTolerante(value: unknown, padrao = false): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;
  if (typeof value === "string") {
    const chave = chaveComparavel(value);
    if (["1", "true", "sim", "s", "yes", "on"].includes(chave)) return true;
    if (["0", "false", "nao", "n", "no", "off", ""].includes(chave)) return false;
  }
  return padrao;
}

/**
 * Enum tolerante: aceita caixa, acento, espaço/hífen e sinônimos declarados;
 * devolve sempre um valor do conjunto fechado ou o padrão seguro.
 */
export function normalizarEnum<T extends string>(
  value: unknown,
  permitidos: readonly T[],
  padrao: T,
  sinonimos: Record<string, T> = {},
): T {
  const chave = chaveComparavel(value);
  for (const permitido of permitidos) {
    if (chaveComparavel(permitido) === chave) return permitido;
  }
  for (const [sinonimo, destino] of Object.entries(sinonimos)) {
    if (chaveComparavel(sinonimo) === chave) return destino;
  }
  return padrao;
}

/** Cabeçalho CSV tolerante -> nome canônico da coluna, ou null se desconhecido. */
export function normalizarCabecalhoCsv(
  cabecalho: unknown,
  colunasCanonicas: readonly string[],
  sinonimos: Record<string, string> = {},
): string | null {
  const chave = chaveComparavel(cabecalho);
  for (const coluna of colunasCanonicas) {
    if (chaveComparavel(coluna) === chave) return coluna;
  }
  for (const [sinonimo, destino] of Object.entries(sinonimos)) {
    if (chaveComparavel(sinonimo) === chave) return destino;
  }
  return null;
}
