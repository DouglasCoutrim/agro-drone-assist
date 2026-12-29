import * as React from "react";
import { CheckCircle2, ChevronDown, Circle, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Progress } from "@/components/ui/progress";
import { progressPercent, type WorkStep } from "@/lib/ux-feedback";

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
  children,
  className,
}: {
  title: string;
  description?: string;
  defaultOpen?: boolean;
  badge?: string;
  children: React.ReactNode;
  className?: string;
}) {
  const [open, setOpen] = React.useState(defaultOpen);
  React.useEffect(() => {
    if (defaultOpen) setOpen(true);
  }, [defaultOpen]);
  return (
    <section className={cn("rounded-xl border border-emerald-950/10 bg-background", className)}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex w-full items-center justify-between gap-3 px-3 py-3 text-left"
      >
        <span>
          <span className="flex flex-wrap items-center gap-2 text-sm font-bold text-foreground">
            {title}
            {badge ? <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">{badge}</span> : null}
          </span>
          {description ? <span className="mt-0.5 block text-xs text-muted-foreground">{description}</span> : null}
        </span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden="true" />
      </button>
      {open ? <div className="space-y-4 border-t border-emerald-950/10 p-3">{children}</div> : null}
    </section>
  );
}
