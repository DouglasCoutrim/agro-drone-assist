import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AgentRiskBadge } from "./AgentRiskBadge";
import type { ActionPreview, ActionDefinition } from "@/lib/ai-agent-actions";
import { presentationEntries, sanitizeCopilotText } from "@/lib/copilot-presentation";

interface AgentConfirmationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  preview: ActionPreview;
  action: ActionDefinition;
  onConfirm: (typedConfirmation?: string) => void;
  onCancel: () => void;
}

export function AgentConfirmationDialog({
  open,
  onOpenChange,
  preview,
  action,
  onConfirm,
  onCancel,
}: AgentConfirmationDialogProps) {
  const [typedConfirmation, setTypedConfirmation] = useState("");
  const requiresTyped = Boolean(action.requiresTypedConfirmation);
  const entries = presentationEntries(preview.summary, 10);
  const warnings = preview.warnings.map((warning) => sanitizeCopilotText(warning)).filter(Boolean);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>{requiresTyped ? "Confirmação reforçada" : "Confirmar esta ação?"}</DialogTitle>
          <DialogDescription>
            {action.label}. Confira os dados abaixo antes de prosseguir.
          </DialogDescription>
        </DialogHeader>

        {preview.risk_level !== "normal" && (
          <div className="flex items-center gap-2 text-sm">
            <span className="text-muted-foreground">Cuidado:</span>
            <AgentRiskBadge risk={preview.risk_level} />
          </div>
        )}

        {entries.length > 0 && (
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

        {warnings.length > 0 && (
          <ul className="list-disc space-y-1 rounded-xl border border-amber-200 bg-amber-50 p-3 pl-8 text-sm text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100">
            {warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        )}

        {requiresTyped && (
          <div className="space-y-2 rounded-xl border border-destructive/20 bg-destructive/5 p-3">
            <Label htmlFor="copilot-typed-confirmation" className="text-destructive">
              Digite CONFIRMAR para prosseguir
            </Label>
            <Input
              id="copilot-typed-confirmation"
              type="text"
              value={typedConfirmation}
              onChange={(e) => setTypedConfirmation(e.target.value.toUpperCase())}
              placeholder="CONFIRMAR"
              className="min-h-11 text-center font-mono text-base uppercase sm:text-sm"
              autoComplete="off"
              autoCapitalize="characters"
            />
          </div>
        )}

        <DialogFooter>
          <Button type="button" onClick={() => onCancel()} variant="outline" className="min-h-11">
            Voltar
          </Button>
          <Button
            type="button"
            onClick={() => onConfirm(requiresTyped ? typedConfirmation : undefined)}
            disabled={requiresTyped && typedConfirmation !== "CONFIRMAR"}
            variant={requiresTyped ? "destructive" : "default"}
            className="min-h-11"
          >
            {requiresTyped ? "Confirmar mesmo assim" : "Confirmar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
