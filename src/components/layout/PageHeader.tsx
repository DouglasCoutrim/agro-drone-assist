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
      className={cn("flex flex-wrap items-start justify-between gap-x-4 gap-y-3", className)}
    >
      <div className="min-w-0">
        {eyebrow && (
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-primary">{eyebrow}</p>
        )}
        <h1 className="font-display text-[22px] font-bold tracking-tight text-foreground md:text-[28px]">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
