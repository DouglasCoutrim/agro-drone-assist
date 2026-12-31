import { ReactNode } from "react";
import { AlertTriangle, SearchX } from "lucide-react";
import { Button } from "@/components/ui/button";

interface DataTableSkeletonProps {
  columns?: number;
  rows?: number;
}

export function DataTableSkeleton({ columns = 5, rows = 5 }: DataTableSkeletonProps) {
  return (
    <div role="status" aria-label="Carregando registros">
      {/* Celular: resumo enxuto (título + apoio + valor), sem fingir a
          tabela larga de muitas colunas apertadas. */}
      <div className="divide-y divide-border/70 md:hidden" aria-hidden="true">
        {Array.from({ length: Math.min(rows, 4) }, (_, row) => (
          <div key={row} className="flex items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1 space-y-2">
              <div className="h-3.5 w-3/5 animate-pulse rounded bg-muted" />
              <div className="h-3 w-2/5 animate-pulse rounded bg-muted/70" />
            </div>
            <div className="h-3.5 w-16 shrink-0 animate-pulse rounded bg-muted" />
          </div>
        ))}
      </div>
      <div className="hidden md:block" aria-hidden="true">
        <div
          className="grid gap-4 border-b-2 border-border bg-muted px-4 py-3"
          style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
        >
          {Array.from({ length: columns }, (_, index) => (
            <div key={index} className="h-3 animate-pulse rounded bg-muted-foreground/20" />
          ))}
        </div>
        <div>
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
        {icon || <SearchX className="h-8 w-8" />}
      </div>
      <div>
        <p className="font-medium text-foreground">{message}</p>
        {filtered
          ? <p className="mt-1 text-xs text-muted-foreground">Nada bate com a busca e os filtros atuais. Limpe para ver todos os registros.</p>
          : <p className="mt-1 text-xs text-muted-foreground">Ainda não há registros aqui. Use a ação principal da tela para criar o primeiro.</p>}
      </div>
      {action && (
        <Button onClick={action.onClick} size="sm" className="min-h-11 sm:min-h-11">
          {action.label}
        </Button>
      )}
    </div>
  );
}

interface DataTableErrorProps {
  message?: string;
  onRetry?: () => void;
}

export function DataTableError({ message = "Não foi possível carregar os registros.", onRetry }: DataTableErrorProps) {
  return (
    <div role="alert" className="flex flex-col items-center justify-center gap-3 px-6 py-12 text-center">
      <AlertTriangle className="h-8 w-8 text-destructive" aria-hidden="true" />
      <p className="max-w-md text-sm text-muted-foreground">{message}</p>
      {onRetry && (
        <Button variant="outline" size="sm" className="min-h-11 sm:min-h-11" onClick={onRetry}>
          Tentar novamente
        </Button>
      )}
    </div>
  );
}
