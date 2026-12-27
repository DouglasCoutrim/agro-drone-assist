import { Bot, Sparkles } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { cn } from "@/lib/utils";
import { useCopilotEnabled } from "@/hooks/useCopilotEnabled";

export function FloatingCopilotButton() {
  const location = useLocation();
  const enabled = useCopilotEnabled();
  // O botão só aparece depois que o administrador habilita o Copiloto na empresa.
  if (!enabled || location.pathname === "/copiloto") return null;

  return (
    <Link
      to="/copiloto"
      aria-label="Abrir LivreOS Copiloto"
      title="Abrir LivreOS Copiloto"
      className={cn(
        "group fixed right-4 z-[120] flex items-center gap-2 rounded-full border border-primary/20",
        "bg-primary px-4 py-3 text-primary-foreground shadow-lg shadow-primary/25",
        "transition-all duration-200 hover:-translate-y-0.5 hover:bg-primary/90 hover:shadow-xl",
        "bottom-[calc(var(--bottom-nav-height)+env(safe-area-inset-bottom)+1rem)] lg:bottom-6",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2",
      )}
    >
      <span className="relative flex h-7 w-7 items-center justify-center rounded-full bg-primary-foreground/15">
        <Bot className="h-4 w-4" />
        <Sparkles className="absolute -right-2 -top-2 h-3 w-3 text-amber-200 transition-transform group-hover:rotate-12" />
      </span>
      <span className="hidden text-sm font-semibold sm:inline">Copiloto</span>
    </Link>
  );
}
