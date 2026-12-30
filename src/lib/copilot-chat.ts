import { useSyncExternalStore } from "react";

/**
 * Estado global da janelinha de chat do Copiloto.
 *
 * Fica fora do React para que o botão flutuante (montado no MainLayout) e o item
 * do menu (Sidebar / BottomNav) abram exatamente a mesma janela, sem navegar
 * para uma página.
 */
let open = false;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

export function isCopilotChatOpen() {
  return open;
}

export function openCopilotChat() {
  if (open) return;
  open = true;
  emit();
}

export function closeCopilotChat() {
  if (!open) return;
  open = false;
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useCopilotChatOpen() {
  return useSyncExternalStore(subscribe, isCopilotChatOpen, () => false);
}

/** Arquivo gerado pelo Copiloto para baixar no chat (link assinado curto). */
export interface CopilotFile {
  nome: string;
  formato: "pdf" | "csv";
  tamanho_bytes: number;
  url: string;
  expira_em: string;
  linhas: number;
  total_linhas: number;
  limitado: boolean;
}

export interface CopilotMessage {
  role: "user" | "assistant";
  content: string;
  arquivo?: CopilotFile;
}

export interface CopilotScreenRecord {
  entity: string;
  recordId: string;
}

/**
 * Histórico e registro aberto vivem fora do React: fechar a janelinha ou
 * trocar de tela desmonta o chat, mas a conversa e o contexto continuam.
 */
let messages: CopilotMessage[] = [];
let screenRecord: CopilotScreenRecord | null = null;

export function getCopilotMessages(): CopilotMessage[] {
  return messages;
}

export function setCopilotMessages(next: CopilotMessage[]) {
  messages = next.slice(-50);
}

/** Telas publicam o registro aberto (ex.: OS/cliente no dialog de detalhe). */
export function publishCopilotScreenRecord(record: CopilotScreenRecord | null) {
  screenRecord = record;
  emit();
}

export function getCopilotScreenRecord(): CopilotScreenRecord | null {
  return screenRecord;
}
