import { cn } from "@/lib/utils";
import { useCopilotEnabled } from "@/hooks/useCopilotEnabled";
import { closeCopilotChat, openCopilotChat, useCopilotChatOpen } from "@/lib/copilot-chat";
import { CopilotChatPopup } from "@/components/ai/CopilotChatPopup";
import copilotMascot from "@/assets/copilot-mascot.gif";

/**
 * Mascote flutuante do Copiloto, recolhido por padrão: botão pequeno no
 * canto, sem cobrir ações nem colunas de tabela (o conteúdo tem margem de
 * segurança no MainLayout). Só aparece depois que o administrador habilita
 * o Copiloto na empresa; clicar abre a janelinha de chat sobre a tela atual.
 */
export function FloatingCopilotButton() {
  const enabled = useCopilotEnabled();
  const open = useCopilotChatOpen();
  if (!enabled) return null;

  if (open) return <CopilotChatPopup onClose={closeCopilotChat} />;

  return (
    <button
      type="button"
      onClick={openCopilotChat}
      aria-label="Abrir LivreOS Copiloto"
      title="Abrir LivreOS Copiloto"
      data-testid="copilot-launcher"
      className={cn(
        "group fixed right-3 z-[120] flex h-11 w-11 items-center justify-center rounded-full border border-primary/20 print:hidden lg:right-4 lg:h-12 lg:w-12",
        "bg-white shadow-[0_18px_40px_-18px_rgba(16,185,129,0.9)] ring-2 ring-primary/30",
        "transition-transform duration-200 hover:-translate-y-0.5 hover:ring-primary/60 active:scale-95",
        "bottom-[calc(var(--bottom-nav-height)+env(safe-area-inset-bottom)+0.75rem)] opacity-90 hover:opacity-100 lg:bottom-4",
        "focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/40",
      )}
    >
      <img
        src={copilotMascot}
        alt=""
        className="h-9 w-9 object-contain lg:h-10 lg:w-10"
      />
    </button>
  );
}
