export interface CopilotSettingsRow {
  enabled?: boolean | null;
  encrypted_api_key?: string | null;
}

/**
 * Regra única de habilitação do LivreOS Copiloto (espelhada pela RPC
 * `copiloto_habilitado` que o frontend consulta): o Copiloto só está ativo
 * quando a empresa tem a chave da API salva E a habilitação explícita.
 */
export function copilotHabilitado(row?: CopilotSettingsRow | null): boolean {
  return Boolean(row?.enabled && row?.encrypted_api_key);
}

/** Só é possível habilitar o Copiloto depois que a chave da API estiver salva. */
export function podeHabilitarCopilot(row?: CopilotSettingsRow | null): boolean {
  return Boolean(row?.encrypted_api_key);
}
