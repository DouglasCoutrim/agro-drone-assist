import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CheckCircle2, AlertCircle, Clock, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { ActionDefinition } from "@/lib/ai-agent-actions";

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

  return (
    <Card className={`shadow-soft border-l-4 ${
      isSuccess ? "border-green-500" : isFailed ? "border-destructive" : "border-primary"
    }`}>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-semibold flex items-center gap-2">
          {isExecuting ? (
            <RefreshCw className="h-4 w-4 animate-spin" />
          ) : isSuccess ? (
            <CheckCircle2 className="h-4 w-4 text-green-600" />
          ) : (
            <AlertCircle className="h-4 w-4 text-destructive" />
          )}
          {isExecuting ? "Executando ação..." : isSuccess ? "Ação executada" : "Falha na execução"}
        </CardTitle>
        <Badge variant={isSuccess ? "success" : isFailed ? "destructive" : "secondary"}>
          {isExecuting ? "Processando" : isSuccess ? "Sucesso" : "Falhou"}
        </Badge>
      </CardHeader>
      <CardContent className="space-y-3">
        {isExecuting && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Clock className="h-4 w-4 animate-spin" />
            Validando e executando a operação no backend...
          </div>
        )}

        {isSuccess && result && (
          <div className="space-y-2">
            <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Resultado</span>
            <div className="rounded-lg bg-muted p-3 text-sm">
              {typeof result === "object" && result !== null ? (
                <pre className="overflow-x-auto text-xs">{JSON.stringify(result, null, 2)}</pre>
              ) : (
                <span>{String(result)}</span>
              )}
            </div>
          </div>
        )}

        {isFailed && error && (
          <div className="rounded-lg border border-destructive/20 bg-destructive/5 p-3">
            <p className="text-sm text-destructive">{error}</p>
          </div>
        )}

        <div className="flex gap-2">
          {isFailed && (
            <Button onClick={onRetry} variant="outline" size="sm">
              Tentar novamente
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={onReset}>
            Nova solicitação
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}