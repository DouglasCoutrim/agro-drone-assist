/**
 * Intenção idempotente da tela.
 *
 * A chave nasce na primeira tentativa de um conteúdo e fica guardada na
 * sessão enquanto a resposta não confirma sucesso. Duplo clique, retry após
 * timeout e recarregar a tela reaproveitam a mesma chave; mudar o conteúdo
 * gera outra intenção; confirmar sucesso limpa a chave para uma operação
 * nova legítima, mesmo que idêntica, poder acontecer depois.
 */

const PREFIXO = "livreos:idempotencia:";
const memoria = new Map<string, string>();

export function canonicalJsonIdempotencia(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(canonicalJsonIdempotencia).join(",")}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).filter((k) => obj[k] !== undefined).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJsonIdempotencia(obj[k])}`).join(",")}}`;
}

function fingerprint(texto: string): string {
  // FNV-1a duplo só para nomear a intenção na sessão; a trava de verdade e o
  // hash do conteúdo ficam no servidor.
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let i = 0; i < texto.length; i++) {
    const c = texto.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ (c + i), 0x85ebca6b) >>> 0;
  }
  return `${a.toString(16).padStart(8, "0")}${b.toString(16).padStart(8, "0")}`;
}

function storageKey(escopo: string, conteudo: unknown): string {
  const escopoLimpo = escopo.replace(/[^a-zA-Z0-9:_-]/g, "-").slice(0, 80);
  return `${PREFIXO}${escopoLimpo}:${fingerprint(canonicalJsonIdempotencia(conteudo))}`;
}

function novaChave(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `intencao-${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}

export function obterChaveIdempotencia(escopo: string, conteudo: unknown): string {
  const chaveStorage = storageKey(escopo, conteudo);
  try {
    const existente = sessionStorage.getItem(chaveStorage);
    if (existente) return existente;
    const nova = novaChave();
    sessionStorage.setItem(chaveStorage, nova);
    return nova;
  } catch {
    const existente = memoria.get(chaveStorage);
    if (existente) return existente;
    const nova = novaChave();
    memoria.set(chaveStorage, nova);
    return nova;
  }
}

export function concluirChaveIdempotencia(escopo: string, conteudo: unknown): void {
  const chaveStorage = storageKey(escopo, conteudo);
  memoria.delete(chaveStorage);
  try {
    sessionStorage.removeItem(chaveStorage);
  } catch {
    // Sem storage, a memória acima já foi limpa.
  }
}

/** Extrai mensagem em português de erro de função/RPC sem vazar detalhe interno. */
export async function mensagemErroFuncao(
  erro: unknown,
  dados?: unknown,
  padrao = "Não foi possível concluir a operação. Confira o resultado antes de repetir.",
): Promise<string> {
  const dadosObj = dados as any;
  if (Array.isArray(dadosObj?.problemas) && dadosObj.problemas.length) return dadosObj.problemas.join("\n");
  if (typeof dadosObj?.error === "string" && dadosObj.error) return dadosObj.error;
  const qualquer = erro as any;
  try {
    const corpo = await qualquer?.context?.clone?.().json?.();
    if (Array.isArray(corpo?.problemas) && corpo.problemas.length) return corpo.problemas.join("\n");
    if (typeof corpo?.error === "string" && corpo.error) return corpo.error;
  } catch {
    // Segue para a mensagem local.
  }
  const bruto = typeof erro === "string" ? erro : String(qualquer?.message ?? "");
  const texto = bruto.toLowerCase();
  if (texto.includes("failed to fetch") || texto.includes("network")) {
    return "Sem conexão durante a operação. Confira o resultado antes de repetir; a mesma tentativa não será duplicada.";
  }
  if (texto.includes("duplicate key") || texto.includes("unique constraint") || texto.includes("23505")) {
    return "Esta operação já foi registrada. Confira o resultado antes de repetir.";
  }
  if (texto.includes("edge function returned") || texto.includes("non-2xx")) return padrao;
  if (/^[A-ZÀ-Ú][^<>]{0,220}[.!]?$/.test(bruto) && !/(sql|postgres|supabase|stack|token|secret)/i.test(bruto)) {
    return bruto;
  }
  return padrao;
}
