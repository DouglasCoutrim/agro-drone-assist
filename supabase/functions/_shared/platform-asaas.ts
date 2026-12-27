// Credencial da conta Asaas da plataforma.
// A chave salva pelo painel admin fica criptografada (AES-GCM) em uma tabela
// acessível apenas pelo service_role; variáveis de ambiente continuam como fallback.
const TABLE = 'platform_asaas_credentials';
const ROW_ID = 1;

export type AsaasEnvironment = 'sandbox' | 'producao';
export type PlatformAsaasSource = 'database' | 'environment';

export interface PlatformAsaasConfig {
  chave: string;
  base: string;
  ambiente: AsaasEnvironment;
  source: PlatformAsaasSource;
  keyHint: string | null;
  updatedAt: string | null;
}

/** Mesma convenção de `public-checkout`: chaves sandbox do Asaas começam com `$aact_hmlg`. */
export function asaasEnvironmentFor(key: string): AsaasEnvironment {
  return key.startsWith('$aact_hmlg') ? 'sandbox' : 'producao';
}

export function asaasBaseUrl(ambiente: AsaasEnvironment): string {
  return ambiente === 'sandbox' ? 'https://api-sandbox.asaas.com/v3' : 'https://api.asaas.com/v3';
}

export function asaasKeyHint(key: string): string {
  const tail = key.slice(-4);
  return tail ? `••••••••${tail}` : '••••••••';
}

async function encryptionKey() {
  const secret = (Deno.env.get('AI_AGENT_ENCRYPTION_KEY') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '').trim();
  if (!secret) throw new Error('Chave de criptografia das credenciais não configurada.');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret));
  return crypto.subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export async function encryptPlatformSecret(value: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    await encryptionKey(),
    new TextEncoder().encode(value),
  );
  const encryptedBytes = new Uint8Array(encrypted);
  const output = new Uint8Array(iv.length + encryptedBytes.length);
  output.set(iv);
  output.set(encryptedBytes, iv.length);
  return toBase64(output);
}

export async function decryptPlatformSecret(encoded: string): Promise<string> {
  const raw = Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0));
  if (raw.length <= 12) throw new Error('Conteúdo criptografado inválido.');
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: raw.slice(0, 12) },
    await encryptionKey(),
    raw.slice(12),
  );
  return new TextDecoder().decode(plain);
}

/**
 * Lê a credencial da plataforma. Prioriza a chave salva pelo painel admin
 * e usa `PLATFORM_ASAAS_API_KEY`/`ASAAS_API_KEY` como fallback legado.
 */
export async function loadPlatformAsaasConfig(admin: any): Promise<PlatformAsaasConfig | null> {
  try {
    const { data, error } = await admin
      .from(TABLE)
      .select('encrypted_api_key, key_hint, updated_at')
      .eq('id', ROW_ID)
      .maybeSingle();

    if (error) {
      console.warn('[platform-asaas] falha ao ler credencial do painel; tentando ambiente', error.message);
    } else if (data?.encrypted_api_key) {
      try {
        const chave = (await decryptPlatformSecret(String(data.encrypted_api_key))).trim();
        if (chave) {
          const ambiente = asaasEnvironmentFor(chave);
          return {
            chave,
            base: asaasBaseUrl(ambiente),
            ambiente,
            source: 'database',
            keyHint: data.key_hint ? String(data.key_hint) : asaasKeyHint(chave),
            updatedAt: data.updated_at ? String(data.updated_at) : null,
          };
        }
        console.error('[platform-asaas] credencial salva está vazia; tentando ambiente');
      } catch (e: any) {
        console.error('[platform-asaas] falha ao descriptografar credencial do painel; tentando ambiente', e?.message || e);
      }
    }
  } catch (e: any) {
    console.warn('[platform-asaas] credenciais do painel indisponíveis; tentando ambiente', e?.message || e);
  }

  const envKey = (Deno.env.get('PLATFORM_ASAAS_API_KEY') || Deno.env.get('ASAAS_API_KEY') || '').trim();
  if (!envKey) return null;
  const ambiente = asaasEnvironmentFor(envKey);
  return {
    chave: envKey,
    base: asaasBaseUrl(ambiente),
    ambiente,
    source: 'environment',
    keyHint: null,
    updatedAt: null,
  };
}
