import { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { ds } from "@/lib/design-tokens";

interface PageHeaderProps {
  title: string;
  eyebrow?: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
  className?: string;
  dataTour?: string;
  icon?: ReactNode;
}

/**
 * Cabeçalho único de página, em faixa própria (fundo, borda e sombra) para
 * nunca ser confundido com o conteúdo: módulo, título, descrição curta e a
 * ação principal à direita. No celular as ações quebram para baixo.
 */
export function PageHeader({ title, eyebrow, subtitle, actions, className, dataTour, icon }: PageHeaderProps) {
  return (
    <header
      data-tour={dataTour}
      className={cn(ds.pageHeaderBand, "flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center", className)}
    >
      <div className="flex min-w-0 items-start gap-3">
        {icon && (
          <span aria-hidden="true" className="mt-0.5 hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600/10 text-emerald-700 sm:flex">
            {icon}
          </span>
        )}
        <div className="min-w-0">
          {eyebrow && (
            <p className={cn(ds.eyebrow, "mb-1 flex items-center gap-2")}>
              <span aria-hidden="true" className="h-1 w-6 rounded-full bg-gradient-to-r from-emerald-500 to-lime-400" />
              {eyebrow}
            </p>
          )}
          <h1 className={ds.pageTitle}>{title}</h1>
          {subtitle && <p className={cn(ds.pageSubtitle, "mt-1 max-w-2xl")}>{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:justify-end">{actions}</div>}
    </header>
  );
}
