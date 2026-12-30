import { AlertCircle, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { sanitizeCopilotText } from "@/lib/copilot-presentation";

interface AgentActionErrorProps {
  title: string;
  message: string;
  onRetry?: () => void;
  onDismiss?: () => void;
  retryLabel?: string;
}

export function AgentActionError({
  title,
  message,
  onRetry,
  onDismiss,
  retryLabel = "Tentar novamente",
}: AgentActionErrorProps) {
  return (
    <section
      aria-label="Erro"
      role="alert"
      className="overflow-hidden rounded-2xl border border-destructive/30 bg-card shadow-sm"
    >
      <div className="flex items-start gap-3 px-4 py-3">
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-destructive/10 text-destructive">
          <AlertCircle className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-bold text-foreground">{sanitizeCopilotText(title)}</h3>
          <p className="mt-1 break-words text-sm leading-relaxed text-muted-foreground">
            {sanitizeCopilotText(message)}
          </p>
        </div>
      </div>
      {(onRetry || onDismiss) && (
        <div className="flex flex-wrap gap-2 px-4 pb-4">
          {onRetry && (
            <Button type="button" onClick={onRetry} className="min-h-11">
              <RotateCcw aria-hidden="true" />
              {retryLabel}
            </Button>
          )}
          {onDismiss && (
            <Button type="button" onClick={onDismiss} variant="ghost" className="min-h-11 text-muted-foreground">
              <X aria-hidden="true" />
              Fechar aviso
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
