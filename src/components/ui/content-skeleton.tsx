import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/**
 * Esqueletos no formato do conteúdo final (tela esqueleto): enquanto carrega,
 * a pessoa já enxerga a estrutura que vai aparecer — nunca tela em branco,
 * spinner mudo ou zero enganoso.
 */

interface SkeletonProps {
  className?: string;
  label?: string;
  /** Dentro de outro esqueleto: não anuncia de novo para leitor de tela. */
  decorative?: boolean;
}

/** Lista de cartões (mobile) ou linhas empilhadas. */
export function ListSkeleton({ rows = 5, className, label = "Carregando lista", decorative = false }: SkeletonProps & { rows?: number }) {
  return (
    <div className={cn("space-y-3", className)} {...(decorative ? { "aria-hidden": true } : { role: "status", "aria-label": label, "aria-busy": true })}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 rounded-[var(--radius-card)] border border-border bg-card p-4">
          <Skeleton className="h-10 w-10 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-4 w-2/5" />
            <Skeleton className="h-3 w-3/5" />
          </div>
          <Skeleton className="h-6 w-16 shrink-0 rounded-full" />
        </div>
      ))}
    </div>
  );
}

/** Grade de cartões de indicador/conteúdo. */
export function CardGridSkeleton({ cards = 4, className, label = "Carregando cartões", decorative = false }: SkeletonProps & { cards?: number }) {
  return (
    <div className={cn("grid grid-cols-2 gap-3 lg:grid-cols-4", className)} {...(decorative ? { "aria-hidden": true } : { role: "status", "aria-label": label, "aria-busy": true })}>
      {Array.from({ length: cards }, (_, i) => (
        <div key={i} className="space-y-3 rounded-[var(--radius-card)] border border-border bg-card p-4">
          <Skeleton className="h-3 w-1/2" />
          <Skeleton className="h-7 w-2/3" />
          <Skeleton className="h-3 w-1/3" />
        </div>
      ))}
    </div>
  );
}

/** Formulário: rótulo + campo, na ordem em que os campos reais aparecem. */
export function FormSkeleton({ fields = 4, className, label = "Carregando formulário", decorative = false }: SkeletonProps & { fields?: number }) {
  return (
    <div className={cn("space-y-4", className)} {...(decorative ? { "aria-hidden": true } : { role: "status", "aria-label": label, "aria-busy": true })}>
      {Array.from({ length: fields }, (_, i) => (
        <div key={i} className="space-y-2">
          <Skeleton className="h-3.5 w-28" />
          <Skeleton className="h-10 w-full rounded-md" />
        </div>
      ))}
      <Skeleton className="h-10 w-36 rounded-md" />
    </div>
  );
}

/** Página inteira: faixa de cabeçalho + indicadores + lista. */
export function PageSkeleton({ className, label = "Carregando página" }: SkeletonProps) {
  return (
    <div className={cn("space-y-5", className)} role="status" aria-label={label} aria-busy="true">
      <div className="space-y-2 rounded-[var(--radius-feature)] border border-border bg-card px-5 py-5">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-7 w-56 max-w-full" />
        <Skeleton className="h-3.5 w-80 max-w-full" />
      </div>
      <CardGridSkeleton decorative />
      <ListSkeleton rows={4} decorative />
    </div>
  );
}
