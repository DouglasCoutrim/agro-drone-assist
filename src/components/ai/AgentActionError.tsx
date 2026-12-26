import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";

interface AgentActionErrorProps {
  title: string;
  message: string;
  onRetry?: () => void;
  onDismiss?: () => void;
}

export function AgentActionError({ title, message, onRetry, onDismiss }: AgentActionErrorProps) {
  return (
    <Card className="shadow-soft border-destructive/50">
      <CardHeader className="flex items-center gap-2">
        <AlertCircle className="h-5 w-5 text-destructive" />
        <CardTitle className="text-destructive">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-sm">{message}</p>
        <div className="flex gap-2 mt-4">
          {onRetry && <Button onClick={onRetry} variant="outline" size="sm">Tentar novamente</Button>}
          {onDismiss && <Button onClick={onDismiss} variant="outline" size="sm">Fechar</Button>}
        </div>
      </CardContent>
    </Card>
  );
}