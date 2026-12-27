import { test, expect } from "@playwright/test";
import { copilotHabilitado, podeHabilitarCopilot } from "../supabase/functions/_shared/copilot-gate.ts";
import { sectionsForRoles } from "../src/components/layout/navConfig";

/**
 * Regressão da regra do LivreOS Copiloto:
 *  - só pode ser habilitado depois que a chave da API estiver salva;
 *  - só fica ativo com chave salva E habilitação explícita;
 *  - o item do menu só aparece quando está habilitado.
 *
 * São funções puras (módulo compartilhado das Edge Functions + configuração do menu):
 * rodam no worker do Playwright, sem navegar.
 */

const copilotNoMenu = (features?: { copilot?: boolean }) =>
  sectionsForRoles(["admin"], [], features).flatMap((s) => s.items.map((i) => i.href)).includes("/copiloto");

test.describe("habilitação do LivreOS Copiloto", () => {
  test("sem chave salva não pode ser habilitado nem fica ativo", () => {
    expect(podeHabilitarCopilot(null)).toBe(false);
    expect(podeHabilitarCopilot({ enabled: false, encrypted_api_key: null })).toBe(false);
    expect(copilotHabilitado({ enabled: true, encrypted_api_key: null })).toBe(false);
    expect(copilotHabilitado({ enabled: true, encrypted_api_key: "" })).toBe(false);
  });

  test("com chave salva pode ser habilitado, mas só fica ativo com a habilitação explícita", () => {
    expect(podeHabilitarCopilot({ enabled: false, encrypted_api_key: "chave-criptografada" })).toBe(true);
    expect(copilotHabilitado({ enabled: false, encrypted_api_key: "chave-criptografada" })).toBe(false);
    expect(copilotHabilitado({ enabled: true, encrypted_api_key: "chave-criptografada" })).toBe(true);
  });

  test("item do menu só aparece depois de habilitado na empresa", () => {
    expect(copilotNoMenu()).toBe(false);
    expect(copilotNoMenu({ copilot: false })).toBe(false);
    expect(copilotNoMenu({ copilot: true })).toBe(true);
  });
});
