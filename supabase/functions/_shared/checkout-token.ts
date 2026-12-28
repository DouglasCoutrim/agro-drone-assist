// Token do link público de checkout (checkout_sessions).
//
// Fonte única do formato: 32 bytes aleatórios (256 bits) em hex minúsculo
// (64 caracteres). No banco fica só o SHA-256 do token, também em hex.
//
// Compatibilidade: sessões criadas pelo signup-tenant antes da unificação
// usavam token e hash em base64url (43 caracteres). Links já emitidos nesse
// formato continuam válidos: a validação aceita os dois formatos e a busca
// considera os dois hashes possíveis. A entropia é a mesma (256 bits); o que
// muda é só a codificação.

const HEX_TOKEN = /^[a-f0-9]{64}$/;
const BASE64URL_TOKEN = /^[A-Za-z0-9_-]{43}$/;

function bytesParaHex(bytes: Uint8Array): string {
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function bytesParaBase64Url(bytes: Uint8Array): string {
  let binary = '';
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function sha256(token: string): Promise<Uint8Array> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return new Uint8Array(digest);
}

/** Gera um token novo de checkout no formato atual (hex de 64). */
export function gerarTokenCheckout(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return bytesParaHex(bytes);
}

/** Hash gravado em checkout_sessions.token_hash para tokens novos (hex). */
export async function hashTokenCheckout(token: string): Promise<string> {
  return bytesParaHex(await sha256(token));
}

/** Hash legado (base64url) usado pelas sessões criadas pelo signup antigo. */
export async function hashTokenCheckoutLegado(token: string): Promise<string> {
  return bytesParaBase64Url(await sha256(token));
}

/**
 * Formato aceito no link público: hex de 64 (atual) ou base64url de 43
 * (links emitidos pelo cadastro antes da unificação). Qualquer outro
 * formato é rejeitado antes de consultar o banco.
 */
export function formatoTokenCheckoutValido(token: unknown): token is string {
  return typeof token === 'string' && (HEX_TOKEN.test(token) || BASE64URL_TOKEN.test(token));
}

/**
 * Hashes candidatos para localizar a sessão pelo token apresentado.
 * Token hex só pode ter hash hex; token base64url pode ter hash legado
 * (sessões do signup antigo) ou hex, então os dois são consultados.
 */
export async function hashesParaBuscaCheckout(token: string): Promise<string[]> {
  if (HEX_TOKEN.test(token)) return [await hashTokenCheckout(token)];
  const [legado, atual] = await Promise.all([
    hashTokenCheckoutLegado(token),
    hashTokenCheckout(token),
  ]);
  return [legado, atual];
}
