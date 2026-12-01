import { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface DataTableShellProps {
  children: ReactNode;
  className?: string;
}

export function DataTableShell({ children, className }: DataTableShellProps) {
  return (
    <section className={cn("overflow-hidden rounded-xl border border-border bg-card text-card-foreground shadow-sm", className)}>
      {children}
    </section>
  );
}

interface DataTableToolbarProps {
  title?: string;
  count?: number;
  description?: string;
  children?: ReactNode;
  actions?: ReactNode;
  className?: string;
}

export function DataTableToolbar({ title, count, description, children, actions, className }: DataTableToolbarProps) {
  return (
    <div className={cn("border-b border-border/80 px-4 py-4 sm:px-5", className)}>
      {(title || actions || description) && (
        <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            {title && (
              <h2 className="text-base font-semibold tracking-tight text-foreground sm:text-lg">
                {title}
                {typeof count === "number" && <span className="ml-2 text-xs font-normal text-muted-foreground sm:text-sm">{count} registros</span>}
              </h2>
            )}
            {description && <p className="mt-1 text-xs text-muted-foreground">{description}</p>}
          </div>
          {actions && <div className="shrink-0">{actions}</div>}
        </div>
      )}
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}
