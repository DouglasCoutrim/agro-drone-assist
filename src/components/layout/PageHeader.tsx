import { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface PageHeaderProps {
  /** Título da tela (h1). */
  title: string;
  /** Nome do módulo, exibido acima do título em maiúsculas (ex.: "Financeiro"). */
  eyebrow?: string;
  /** Linha de apoio em cinza, exibida abaixo do título. */
  subtitle?: ReactNode;
  /** Ações à direita (botões, filtros). */
  actions?: ReactNode;
  className?: string;
  /** Âncora usada pelos tours da Central de Ajuda (data-tour). */
  dataTour?: string;
}

/**
 * Cabeçalho padrão das telas: módulo (opcional), título, subtítulo cinza e, à
 * direita, as ações. Fica direto sobre o fundo da página (sem cartão), no mesmo
 * padrão das listagens — os indicadores e a lista vêm logo abaixo.
 *
 * É a fonte única do título de página: 22px no celular e 28px no desktop, na
 * mesma escala dos h1 globais (ver AGENTS.md). No celular as ações quebram para
 * a linha de baixo em vez de espremer o título.
 */
export function PageHeader({ title, eyebrow, subtitle, actions, className, dataTour }: PageHeaderProps) {
  return (
    <div
      data-tour={dataTour}
      className={cn(
        "flex flex-col items-start justify-between gap-4 border-b border-emerald-950/[0.07] pb-5 sm:flex-row sm:items-end",
        className
      )}
    >
      <div className="min-w-0">
        {eyebrow && (
          <p className="mb-1.5 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-700">
            <span aria-hidden="true" className="h-1 w-6 rounded-full bg-gradient-to-r from-emerald-500 to-lime-400" />
            {eyebrow}
          </p>
        )}
        <h1 className="font-display text-[24px] font-bold leading-tight tracking-[-0.025em] text-foreground md:text-[30px]">{title}</h1>
        {subtitle && <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted-foreground">{subtitle}</p>}
      </div>
      {actions && <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:justify-end">{actions}</div>}
    </div>
  );
}
