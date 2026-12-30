import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ActionDefinition } from "@/lib/ai-agent-actions";
import { presentationEntries, sanitizeCopilotText } from "@/lib/copilot-presentation";

interface AgentActionResultProps {
  status: "executing" | "executed" | "failed";
  result?: any;
  error?: string;
  action: ActionDefinition;
  onRetry: () => void;
  onReset: () => void;
}

export function AgentActionResult({ status, result, error, action, onRetry, onReset }: AgentActionResultProps) {
  const isExecuting = status === "executing";
  const isSuccess = status === "executed";
  const isFailed = status === "failed";
  const entries = isSuccess ? presentationEntries(result, 8) : [];

  return (
    <section
      aria-label={isExecuting ? "Executando" : isSuccess ? "Ação concluída" : "Ação não concluída"}
      className={`overflow-hidden rounded-2xl border bg-card shadow-sm ${
        isSuccess
          ? "border-emerald-200 dark:border-emerald-900/60"
          : isFailed
            ? "border-destructive/30"
            : "border-primary/25"
      }`}
    >
      <div className="flex items-start gap-3 px-4 py-3">
        <span
          className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
            isSuccess
              ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
              : isFailed
                ? "bg-destructive/10 text-destructive"
                : "bg-primary/10 text-primary"
          }`}
        >
          {isExecuting ? (
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
          ) : isSuccess ? (
            <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
          ) : (
            <AlertCircle className="h-5 w-5" aria-hidden="true" />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-bold text-foreground">
            {isExecuting ? "Executando…" : isSuccess ? "Pronto, concluí" : "Não consegui concluir"}
          </h3>
          <p className="text-sm text-muted-foreground">{action.label}</p>
        </div>
      </div>

      <div className="space-y-3 px-4 pb-4">
        {isExecuting && (
          <p className="text-sm text-muted-foreground" role="status">
            Aguarde um instante. Não feche esta conversa enquanto eu termino.
          </p>
        )}

        {isSuccess && entries.length > 0 && (
          <dl className="divide-y divide-border/60 rounded-xl bg-muted/50 px-3 py-1">
            {entries.map((entry) => (
              <div
                key={entry.label}
                className="grid gap-0.5 py-2 sm:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] sm:gap-4"
              >
                <dt className="text-xs font-medium text-muted-foreground">{entry.label}</dt>
                <dd className="min-w-0 break-words text-sm font-semibold text-foreground sm:text-right">
                  {entry.value}
                </dd>
              </div>
            ))}
          </dl>
        )}

        {isFailed && error && (
          <div className="rounded-xl border border-destructive/20 bg-destructive/5 p-3" role="alert">
            <p className="text-sm text-destructive">{sanitizeCopilotText(error)}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Confira os dados e peça novamente quando estiver pronto.
            </p>
          </div>
        )}

        {!isExecuting && (
          <div className="flex flex-wrap gap-2">
            {isFailed && (
              <Button type="button" onClick={onRetry} variant="outline" className="min-h-11">
                Voltar ao chat
              </Button>
            )}
            <Button type="button" onClick={onReset} variant={isSuccess ? "default" : "ghost"} className="min-h-11">
              Nova solicitação
            </Button>
          </div>
        )}
      </div>
    </section>
  );
}
