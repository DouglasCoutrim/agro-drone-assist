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
