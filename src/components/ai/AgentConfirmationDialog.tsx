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
import { AgentRiskBadge } from "./AgentRiskBadge";
import type { ActionPreview, ActionDefinition } from "@/lib/ai-agent-actions";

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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>{requiresTyped ? "Confirmação reforçada" : "Confirmar ação"}</DialogTitle>
          <DialogDescription>
            Você está prestes a executar "{action.label}". Confirme que deseja prosseguir.
          </DialogDescription>
        </DialogHeader>

        <div className="mb-2 flex items-center gap-2 text-sm">
          Nível de risco: <AgentRiskBadge risk={preview.risk_level} />
        </div>

        {requiresTyped && (
          <div className="mb-4 rounded-lg border border-destructive/20 bg-destructive/5 p-3">
            <p className="mb-1 text-sm font-medium text-destructive">
              Esta é uma operação crítica. Digite a palavra <span className="font-mono">CONFIRMAR</span> abaixo para prosseguir.
            </p>
            <input
              type="text"
              value={typedConfirmation}
              onChange={(e) => setTypedConfirmation(e.target.value.toUpperCase())}
              placeholder="CONFIRMAR"
              className="w-full rounded border px-2 py-1 text-center font-mono text-sm uppercase"
              autoComplete="off"
            />
          </div>
        )}

        <div className="mb-4 text-sm text-muted-foreground">
          <p>Resumo:</p>
          <ul className="mt-1 list-inside list-disc">
            {Object.entries(preview.summary).map(([key, value]) => (
              <li key={key}>
                <strong>{key}:</strong> {String(value)}
              </li>
            ))}
          </ul>
        </div>

        <DialogFooter>
          <Button onClick={() => onCancel()} variant="outline">
            Cancelar
          </Button>
          <Button
            onClick={() => onConfirm(requiresTyped ? typedConfirmation : undefined)}
            disabled={requiresTyped && typedConfirmation !== "CONFIRMAR"}
            className={requiresTyped ? "bg-destructive text-destructive-foreground hover:bg-destructive/90" : ""}
          >
            {requiresTyped ? "Confirmar (digite CONFIRMAR)" : "Confirmar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
