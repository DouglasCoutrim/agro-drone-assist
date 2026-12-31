import * as React from "react";
import { AlertCircle, CheckCircle2, ChevronDown, Circle, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Progress } from "@/components/ui/progress";
import {
  countFieldErrors,
  focusFirstError,
  formBlockStates,
  progressPercent,
  type FieldErrors,
  type FormBlock,
  type WorkStep,
} from "@/lib/ux-feedback";

export function FieldError({ id, error }: { id?: string; error?: string }) {
  if (!error) return null;
  return (
    <p id={id} role="alert" className="text-xs font-medium text-destructive">
      {error}
    </p>
  );
}

export function fieldErrorProps(error: string | undefined, errorId: string) {
  return {
    "aria-invalid": error ? true : undefined,
    "aria-describedby": error ? errorId : undefined,
    className: error ? "border-destructive focus-visible:ring-destructive/40" : undefined,
  } as const;
}

/**
 * Resumo de erros no topo do formulário: diz quantos campos faltam e leva
 * ao primeiro com um toque. O detalhe continua junto de cada campo.
 */
export function FormErrorSummary<T extends string>({
  errors,
  idByField,
  order,
  className,
}: {
  errors: FieldErrors<T>;
  idByField: Partial<Record<T, string>>;
  order?: readonly T[];
  className?: string;
}) {
  const count = countFieldErrors(errors);
  if (count === 0) return null;
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-wrap items-center justify-between gap-2 rounded-xl border border-destructive/40 bg-destructive/5 p-3",
        className,
      )}
    >
      <p className="flex items-center gap-2 text-sm font-medium text-destructive">
        <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
        {count === 1 ? "Falta corrigir 1 campo destacado." : `Faltam corrigir ${count} campos destacados.`}
      </p>
      <button
        type="button"
        onClick={() => focusFirstError(errors, idByField, order)}
        className="min-h-11 rounded-md px-3 text-sm font-semibold text-destructive underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive/50"
      >
        Ir ao primeiro erro
      </button>
    </div>
  );
}

/**
 * Progresso por blocos de formulário longo: mostra o que já está pronto,
 * onde a pessoa está e qual bloco tem erro, sem virar wizard forçado.
 */
export function FormBlockProgress<T extends string>({
  title = "Progresso do formulário",
  blocks,
  errors,
  touched,
  className,
}: {
  title?: string;
  blocks: readonly FormBlock<T>[];
  errors: FieldErrors<T>;
  touched?: Partial<Record<T, boolean>>;
  className?: string;
}) {
  const progress = formBlockStates(blocks, errors, touched);
  return (
    <div className={cn("rounded-xl border border-emerald-950/10 bg-emerald-50/70 p-3", className)}>
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-bold text-foreground">{title}</p>
        <span className="text-xs font-semibold tabular-nums text-muted-foreground">
          {progress.done} de {progress.total} blocos · {progress.percent}%
        </span>
      </div>
      <Progress
        value={progress.percent}
        className="mt-2 h-2"
        aria-label={`${title}: ${progress.percent}%`}
      />
      <ol className="mt-3 flex flex-wrap gap-x-4 gap-y-2">
        {progress.blocks.map((block) => (
          <li key={block.label} className="flex items-center gap-1.5 text-sm">
            {block.state === "done" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            ) : block.state === "error" ? (
              <AlertCircle className="h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
            ) : (
              <Circle
                className={cn(
                  "h-4 w-4 shrink-0",
                  block.state === "current" ? "text-primary" : "text-muted-foreground/50",
                )}
                aria-hidden="true"
              />
            )}
            <span
              className={cn(
                block.state === "error" && "font-semibold text-destructive",
                block.state === "current" && "font-semibold text-foreground",
                block.state === "pending" && "text-muted-foreground",
                block.state === "done" && "font-medium text-foreground",
              )}
            >
              {block.label}
              {block.state === "error" ? ` (${block.errorCount})` : ""}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function WorkProgress({
  title,
  steps,
  done,
  total,
  className,
}: {
  title: string;
  steps: WorkStep[];
  done?: number;
  total?: number;
  className?: string;
}) {
  const hasCount = typeof done === "number" && typeof total === "number" && total > 0;
  const percent = hasCount ? progressPercent(done, total) : undefined;
  return (
    <div className={cn("rounded-xl border border-emerald-950/10 bg-emerald-50/70 p-3", className)} role="status" aria-live="polite">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-bold text-foreground">{title}</p>
        {hasCount ? <span className="text-xs font-semibold tabular-nums text-muted-foreground">{done} de {total} · {percent}%</span> : null}
      </div>
      {hasCount ? <Progress value={percent} className="mt-2 h-2" aria-label={`${title}: ${percent}%`} /> : null}
      <ol className="mt-3 space-y-2">
        {steps.map((step) => (
          <li key={step.label} className="flex items-start gap-2 text-sm">
            {step.state === "done" ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            ) : step.state === "current" ? (
              <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-primary" aria-hidden="true" />
            ) : (
              <Circle className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground/50" aria-hidden="true" />
            )}
            <span className={step.state === "pending" ? "text-muted-foreground" : "font-medium text-foreground"}>
              {step.label}
              {step.detail ? <span className="block text-xs font-normal text-muted-foreground">{step.detail}</span> : null}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function ProgressiveSection({
  title,
  description,
  defaultOpen = false,
  badge,
  errorCount = 0,
  children,
  className,
}: {
  title: string;
  description?: string;
  defaultOpen?: boolean;
  badge?: string;
  /** Erro dentro da seção abre a seção sozinho: erro escondido não se corrige. */
  errorCount?: number;
  children: React.ReactNode;
  className?: string;
}) {
  const [open, setOpen] = React.useState(defaultOpen);
  React.useEffect(() => {
    if (defaultOpen || errorCount > 0) setOpen(true);
  }, [defaultOpen, errorCount]);
  return (
    <section className={cn("rounded-xl border border-emerald-950/10 bg-background", className)}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex min-h-11 w-full items-center justify-between gap-3 px-3 py-3 text-left"
      >
        <span>
          <span className="flex flex-wrap items-center gap-2 text-sm font-bold text-foreground">
            {title}
            {errorCount > 0 ? (
              <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-[11px] font-semibold text-destructive">
                {errorCount === 1 ? "1 campo para corrigir" : `${errorCount} campos para corrigir`}
              </span>
            ) : badge ? (
              <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">{badge}</span>
            ) : null}
          </span>
          {description ? <span className="mt-0.5 block text-xs text-muted-foreground">{description}</span> : null}
        </span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden="true" />
      </button>
      {open ? <div className="space-y-4 border-t border-emerald-950/10 p-3">{children}</div> : null}
    </section>
  );
}
