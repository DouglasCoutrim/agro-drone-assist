import { describe, expect, it } from "vitest";
import { Eye, Pencil, Trash2, Ban, MessageCircle } from "lucide-react";
import { ACTION_ICONS, ACTION_ICON_CLASS, ACTION_BUTTON_CLASS } from "./action-icons";

describe("mapa único de ações", () => {
  it("segue a referência: ver olho, editar lápis, excluir lixeira vermelha", () => {
    expect(ACTION_ICONS.ver.icon).toBe(Eye);
    expect(ACTION_ICONS.editar.icon).toBe(Pencil);
    expect(ACTION_ICONS.excluir.icon).toBe(Trash2);
    expect(ACTION_ICONS.excluir.toneClass).toContain("text-destructive");
    expect(ACTION_ICONS.excluir.sensitive).toBe(true);
  });

  it("cancelar é proibido vermelho e WhatsApp é verde, distintos de excluir", () => {
    expect(ACTION_ICONS.cancelar.icon).toBe(Ban);
    expect(ACTION_ICONS.cancelar.toneClass).toContain("text-destructive");
    expect(ACTION_ICONS.whatsapp.icon).toBe(MessageCircle);
    expect(ACTION_ICONS.whatsapp.toneClass).toContain("emerald");
  });

  it("toda ação tem rótulo em português para tooltip e aria-label", () => {
    for (const [kind, def] of Object.entries(ACTION_ICONS)) {
      expect(def.label.length, kind).toBeGreaterThan(2);
      expect(def.icon, kind).toBeTruthy();
    }
  });

  it("tamanho de ícone e alvo de toque são únicos", () => {
    expect(ACTION_ICON_CLASS).toContain("h-[18px]");
    expect(ACTION_BUTTON_CLASS).toContain("h-11");
    expect(ACTION_BUTTON_CLASS).toContain("w-11");
  });
});

/**
 * Anti-regressão de fonte (Lote 2 UX, Issue #60): editar é lápis (Pencil),
 * nunca o ícone `Edit`; excluir é lixeira vermelha — todo `<Trash2>` fora
 * do mapa único carrega `text-destructive` no próprio ícone, e ação de
 * linha usa `kind="excluir"`/`ActionIconButton` em vez de `icon: Trash2`.
 */
describe("fonte: sem Edit e sem lixeira sem vermelho", () => {
  // Allowlist justificada: arquivo -> motivo de o Trash2 não ser vermelho.
  const ALLOWLIST: Record<string, string> = {
    // Botão variant="destructive" (fundo vermelho): o ícone é branco sobre
    // o vermelho; text-destructive o tornaria invisível.
    "components/fiscal/fiscalShared.tsx": "ícone branco sobre botão destructive",
    // O próprio mapa único: a cor mora em toneClass (text-destructive).
    "lib/action-icons.ts": "mapa único de ações",
  };

  async function arquivosFonte(): Promise<Array<{ caminho: string; texto: string }>> {
    const { readdirSync, readFileSync, statSync } = await import("node:fs");
    const { join, relative } = await import("node:path");
    const raiz = new URL("../", import.meta.url).pathname;
    const saida: Array<{ caminho: string; texto: string }> = [];
    const andar = (dir: string) => {
      for (const nome of readdirSync(dir)) {
        const caminho = join(dir, nome);
        if (statSync(caminho).isDirectory()) andar(caminho);
        else if (/\.(ts|tsx)$/.test(nome) && !/\.test\.(ts|tsx)$/.test(nome)) {
          saida.push({ caminho: relative(raiz, caminho), texto: readFileSync(caminho, "utf8") });
        }
      }
    };
    andar(raiz);
    return saida;
  }

  it("nenhum arquivo importa ou usa o ícone Edit do lucide", async () => {
    const ofensores: string[] = [];
    for (const { caminho, texto } of await arquivosFonte()) {
      if (/import\s*\{[^}]*\bEdit\b[^}]*\}\s*from\s*["']lucide-react["']/.test(texto)) ofensores.push(`${caminho}: import Edit`);
      if (/<Edit[\s/>]/.test(texto)) ofensores.push(`${caminho}: <Edit`);
      if (/icon:\s*Edit\b/.test(texto)) ofensores.push(`${caminho}: icon: Edit`);
    }
    expect(ofensores).toEqual([]);
  });

  it("todo Trash2 renderizado é vermelho (ou está na allowlist)", async () => {
    const ofensores: string[] = [];
    for (const { caminho, texto } of await arquivosFonte()) {
      if (/icon:\s*Trash2\b/.test(texto) && !(caminho in ALLOWLIST)) ofensores.push(`${caminho}: icon: Trash2 (usar kind="excluir")`);
      for (const m of texto.matchAll(/<Trash2\b[^>]*>/g)) {
        if (!m[0].includes("text-destructive") && !(caminho in ALLOWLIST)) {
          ofensores.push(`${caminho}: ${m[0]}`);
        }
      }
    }
    expect(ofensores).toEqual([]);
  });
});
