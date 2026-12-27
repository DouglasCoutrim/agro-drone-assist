import { useEffect } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CopilotChat } from "@/components/ai/CopilotChat";
import copilotMascot from "@/assets/copilot-mascot.gif";

/**
 * Janelinha de chat do Copiloto, no formato dos chats de sites: fica ancorada no
 * canto inferior direito, por cima da tela atual, sem sair da página em que o
 * usuário está.
 */
export function CopilotChatPopup({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // Com uma confirmação (dialog modal) aberta, o Esc fecha só o dialog.
      if (e.key === "Escape" && !document.querySelector('[role="dialog"][data-state="open"]')) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <section
      role="dialog"
      aria-label="LivreOS Copiloto"
      data-testid="copilot-chat-popup"
      className="fixed left-3 right-3 bottom-[calc(var(--bottom-nav-height)+env(safe-area-inset-bottom)+5.5rem)] z-[130] flex h-[min(70dvh,540px)] flex-col overflow-hidden rounded-2xl border border-emerald-950/[0.07] bg-background shadow-[0_24px_70px_-24px_rgba(3,20,15,0.55)] sm:left-auto sm:right-4 sm:w-[380px] lg:right-6 lg:bottom-[6.5rem] lg:h-[min(78dvh,600px)]"
    >
      <header className="flex items-center gap-3 border-b bg-gradient-to-r from-emerald-950 to-emerald-900 px-4 py-3 text-white">
        <img
          src={copilotMascot}
          alt=""
          className="h-11 w-11 shrink-0 object-contain"
        />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">LivreOS Copiloto</p>
          <p className="truncate text-[11px] text-white/70">Assistente da empresa</p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onClose}
          aria-label="Fechar chat do Copiloto"
          className="h-8 w-8 shrink-0 text-white/80 hover:bg-white/10 hover:text-white"
        >
          <X className="h-4 w-4" />
        </Button>
      </header>

      <CopilotChat className="flex min-h-0 flex-1 flex-col" />
    </section>
  );
}
