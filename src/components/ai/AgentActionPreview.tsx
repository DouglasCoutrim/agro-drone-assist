import { AlertTriangle, ClipboardCheck, Clock, Pencil, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AgentRiskBadge } from "./AgentRiskBadge";
import type { ActionPreview, ActionDefinition } from "@/lib/ai-agent-actions";
import { presentationEntries, sanitizeCopilotText } from "@/lib/copilot-presentation";

interface AgentActionPreviewProps {
  preview: ActionPreview;
  action: ActionDefinition;
  onConfirm: () => void;
  onEdit: () => void;
  onCancel: () => void;
}

export function AgentActionPreview({ preview, action, onConfirm, onEdit, onCancel }: AgentActionPreviewProps) {
  const expiresAt = new Date(preview.expires_at);
  const expiresFormatted = Number.isNaN(expiresAt.getTime())
    ? null
    : expiresAt.toLocaleString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      });
  const entries = presentationEntries(preview.summary, 30);
  const warnings = preview.warnings.map((warning) => sanitizeCopilotText(warning)).filter(Boolean);

  return (
    <section
      aria-label={`Prévia: ${action.label}`}
      className="overflow-hidden rounded-2xl border border-primary/25 bg-card shadow-sm"
    >
      <div className="flex items-start gap-3 border-b border-border/70 bg-primary/[0.06] px-4 py-3">
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
          <ClipboardCheck className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-bold text-foreground">Confira antes de confirmar</h3>
          <p className="truncate text-sm text-muted-foreground">{action.label}</p>
        </div>
        {preview.risk_level !== "normal" && <AgentRiskBadge risk={preview.risk_level} />}
      </div>

      <div className="space-y-3 px-4 py-3">
        {entries.length > 0 ? (
          <dl className="divide-y divide-border/60">
            {entries.map((entry) => (
              <div
                key={entry.label}
                className="grid gap-0.5 py-2 first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] sm:gap-4"
              >
                <dt className="text-xs font-medium text-muted-foreground">{entry.label}</dt>
                <dd className="min-w-0 break-words text-sm font-semibold text-foreground sm:text-right">
                  {entry.value}
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="text-sm text-muted-foreground">Nenhum detalhe adicional para mostrar.</p>
        )}

        {warnings.length > 0 && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div className="min-w-0 text-sm">
                <p className="font-semibold">Atenção</p>
                <ul className="mt-1 list-disc space-y-1 pl-5">
                  {warnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        )}

        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Nada foi alterado ainda.
          {expiresFormatted ? ` Esta prévia vale até ${expiresFormatted}.` : ""}
        </p>

        <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
          <Button type="button" onClick={onConfirm} className="min-h-11">
            Confirmar
          </Button>
          {preview.available_actions.includes("edit") && (
            <Button type="button" onClick={onEdit} variant="outline" className="min-h-11">
              <Pencil aria-hidden="true" />
              Editar pedido
            </Button>
          )}
          {preview.available_actions.includes("cancel") && (
            <Button type="button" onClick={onCancel} variant="ghost" className="min-h-11 text-muted-foreground">
              <X aria-hidden="true" />
              Cancelar
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}
