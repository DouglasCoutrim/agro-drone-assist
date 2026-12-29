import {
  Archive, Ban, Check, CheckCircle2, Copy, CreditCard, Download, Eye,
  ExternalLink, MessageCircle, Pencil, Phone, Printer, RefreshCw, RotateCcw,
  Send, ShieldCheck, Trash2, Wallet, type LucideIcon,
} from "lucide-react";

/**
 * Mapa único de ações do LivreOS: mesma ação, mesmo ícone, mesma cor,
 * mesmo tamanho e mesmo rótulo em todo o sistema.
 * Referência do Douglas: ver = olho, editar = lápis, excluir = lixeira vermelha.
 */
export type ActionKind =
  | "ver" | "editar" | "excluir" | "cancelar" | "imprimir" | "baixar"
  | "enviar" | "whatsapp" | "duplicar" | "copiar" | "arquivar" | "aprovar"
  | "concluir" | "receber" | "pagar" | "ligar" | "atualizar" | "reabrir"
  | "abrir" | "permissoes";

export interface ActionIconDef {
  icon: LucideIcon;
  /** Rótulo padrão: tooltip e aria-label. */
  label: string;
  /** Classe de cor do ícone. */
  toneClass: string;
  /** Ação sensível: mantém texto visível onde houver espaço e confirmação. */
  sensitive?: boolean;
}

const padrao = "text-foreground/80";
const destrutivo = "text-destructive";
const sucesso = "text-emerald-600";

export const ACTION_ICONS: Record<ActionKind, ActionIconDef> = {
  ver: { icon: Eye, label: "Ver", toneClass: padrao },
  editar: { icon: Pencil, label: "Editar", toneClass: padrao },
  excluir: { icon: Trash2, label: "Excluir", toneClass: destrutivo, sensitive: true },
  cancelar: { icon: Ban, label: "Cancelar", toneClass: destrutivo, sensitive: true },
  imprimir: { icon: Printer, label: "Imprimir", toneClass: padrao },
  baixar: { icon: Download, label: "Baixar", toneClass: padrao },
  enviar: { icon: Send, label: "Enviar", toneClass: sucesso },
  whatsapp: { icon: MessageCircle, label: "WhatsApp", toneClass: sucesso },
  duplicar: { icon: Copy, label: "Duplicar", toneClass: padrao },
  copiar: { icon: Copy, label: "Copiar", toneClass: padrao },
  arquivar: { icon: Archive, label: "Arquivar", toneClass: padrao },
  aprovar: { icon: CheckCircle2, label: "Aprovar", toneClass: sucesso },
  concluir: { icon: Check, label: "Concluir", toneClass: sucesso },
  receber: { icon: Wallet, label: "Receber", toneClass: sucesso },
  pagar: { icon: CreditCard, label: "Pagar", toneClass: padrao },
  ligar: { icon: Phone, label: "Ligar", toneClass: sucesso },
  atualizar: { icon: RefreshCw, label: "Atualizar", toneClass: padrao },
  reabrir: { icon: RotateCcw, label: "Reabrir", toneClass: padrao },
  abrir: { icon: ExternalLink, label: "Abrir", toneClass: padrao },
  permissoes: { icon: ShieldCheck, label: "Permissões", toneClass: padrao },
};

/** Tamanho único do ícone de ação em linha/cartão. */
export const ACTION_ICON_CLASS = "h-[18px] w-[18px] shrink-0";
/** Alvo de toque único do botão de ação. */
export const ACTION_BUTTON_CLASS = "h-10 w-10 shrink-0";
/** Espaçamento único do conjunto de ações. */
export const ACTION_GROUP_CLASS = "flex items-center justify-end gap-1";
