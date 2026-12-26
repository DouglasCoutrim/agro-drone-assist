import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Plus, Clock, AlertTriangle } from "lucide-react";
import { AgentRiskBadge } from "./AgentRiskBadge";
import type { ActionPreview, ActionDefinition } from "@/lib/ai-agent-actions";

interface AgentActionPreviewProps {
  preview: ActionPreview;
  action: ActionDefinition;
  onConfirm: () => void;
  onEdit: () => void;
  onCancel: () => void;
}

export function AgentActionPreview({ preview, action, onConfirm, onEdit, onCancel }: AgentActionPreviewProps) {
  const expiresAt = new Date(preview.expires_at);
  const expiresFormatted = expiresAt.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <Card className="shadow-soft border-l-4 border-primary">
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-semibold flex items-center gap-2">
          <Plus className="h-4 w-4" />
          Ação preparada: {action.label}
        </CardTitle>
        <div className="flex items-center gap-2">
          <AgentRiskBadge risk={preview.risk_level} />
          <Badge variant={preview.requires_confirmation ? "secondary" : "outline"}>
            {preview.requires_confirmation ? "Requer confirmação" : "Sem confirmação"}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Resumo da operação
          </span>
          <div className="grid gap-2 text-sm">
            {Object.entries(preview.summary).map(([key, value]) => (
              <div key={key} className="flex justify-between border-b border-b-muted/30 pb-1 text-sm">
                <span className="text-muted-foreground">{key}</span>
                <span className="font-medium">{String(value)}</span>
              </div>
            ))}
          </div>
        </div>

        {preview.warnings.length > 0 && (
          <div className="rounded-lg border border-yellow-200 bg-yellow-50 p-3">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 text-yellow-600" />
              <div className="text-sm text-yellow-800">
                <p className="font-semibold">Atenção</p>
                <ul className="mt-1 list-inside list-disc text-sm">
                  {preview.warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        )}

        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span className="flex items-center gap-1">
            <Clock className="h-3 w-3" />
            Expira em: {expiresFormatted}
          </span>
          <span>ID: {preview.action_id.slice(0, 8)}...</span>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button onClick={onConfirm} className="flex-1">
            Confirmar ação
          </Button>
          {preview.available_actions.includes("edit") && (
            <Button onClick={onEdit} variant="outline" className="flex-1">
              Editar
            </Button>
          )}
          {preview.available_actions.includes("cancel") && (
            <Button onClick={onCancel} variant="outline" className="flex-1">
              Cancelar
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
