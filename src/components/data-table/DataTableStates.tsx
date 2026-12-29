import { ReactNode } from "react";
import { AlertTriangle, SearchX } from "lucide-react";
import { Button } from "@/components/ui/button";

interface DataTableSkeletonProps {
  columns?: number;
  rows?: number;
}

export function DataTableSkeleton({ columns = 5, rows = 5 }: DataTableSkeletonProps) {
  return (
    <div className="space-y-0" role="status" aria-label="Carregando registros">
      <div
        className="grid gap-4 border-b-2 border-border bg-muted px-4 py-3"
        style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
      >
        {Array.from({ length: columns }, (_, index) => (
          <div key={index} className="h-3 animate-pulse rounded bg-muted-foreground/20" />
        ))}
      </div>
      <div className="space-y-0">
        {Array.from({ length: rows }, (_, row) => (
          <div
            key={row}
            className="grid gap-4 border-b border-border/70 px-4 py-4"
            style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
          >
            {Array.from({ length: columns }, (_, column) => (
              <div key={column} className="h-3 animate-pulse rounded bg-muted" />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

interface DataTableEmptyProps {
  message?: string;
  filtered?: boolean;
  icon?: ReactNode;
  action?: { label: string; onClick: () => void };
}

export function DataTableEmpty({
  message = "Nenhum registro encontrado",
  filtered = false,
  icon,
  action,
}: DataTableEmptyProps) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-6 py-12 text-center">
      <div className="text-muted-foreground">
        {icon || (filtered ? <SearchX className="h-8 w-8" /> : <SearchX className="h-8 w-8" />)}
      </div>
      <div>
        <p className="font-medium text-foreground">{message}</p>
        {filtered
          ? <p className="mt-1 text-xs text-muted-foreground">Nada bate com a busca e os filtros atuais. Limpe para ver todos os registros.</p>
          : <p className="mt-1 text-xs text-muted-foreground">Ainda não há registros aqui. Use a ação principal da tela para criar o primeiro.</p>}
      </div>
      {action && (
        <Button onClick={action.onClick} size="sm" className="min-h-11">
          {action.label}
        </Button>
      )}
    </div>
  );
}

interface DataTableErrorProps {
  message?: string;
  onRetry: () => void;
}

export function DataTableError({ message = "Não foi possível carregar os registros.", onRetry }: DataTableErrorProps) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-6 py-12 text-center">
      <AlertTriangle className="h-8 w-8 text-destructive" aria-hidden="true" />
      <p className="max-w-md text-sm text-muted-foreground">{message}</p>
      <Button variant="outline" size="sm" onClick={onRetry}>
        Tentar novamente
      </Button>
    </div>
  );
}
