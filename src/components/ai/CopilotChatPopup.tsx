import { useEffect } from "react";
import { CopilotChat } from "@/components/ai/CopilotChat";

/**
 * Chat do Copiloto sem competir com a tela atrás:
 * celular em tela cheia; desktop em painel lateral largo, com fundo escurecido.
 */
export function CopilotChatPopup({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // Com uma confirmação aberta, o Esc fecha só a confirmação.
      if (e.key === "Escape" && !document.querySelector('[role="dialog"][data-state="open"]')) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  return (
    <>
      <button
        type="button"
        aria-label="Fechar chat do Copiloto"
        onClick={onClose}
        className="fixed inset-0 z-[120] hidden bg-emerald-950/35 backdrop-blur-[1px] motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200 sm:block"
      />
      <section
        role="dialog"
        aria-modal="true"
        aria-label="LivreOS Copiloto"
        data-testid="copilot-chat-popup"
        className="fixed inset-0 z-[130] flex h-dvh w-full flex-col overflow-hidden bg-background shadow-[0_24px_70px_-24px_rgba(3,20,15,0.55)] motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-4 motion-safe:duration-200 sm:inset-y-0 sm:left-auto sm:right-0 sm:h-dvh sm:w-[min(480px,92vw)] sm:rounded-l-[28px] sm:border-l sm:border-emerald-950/10 sm:slide-in-from-right-8 lg:w-[520px]"
      >
        <CopilotChat className="flex min-h-0 flex-1 flex-col" onClose={onClose} />
      </section>
    </>
  );
}
