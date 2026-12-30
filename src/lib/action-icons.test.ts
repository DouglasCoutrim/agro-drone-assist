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
