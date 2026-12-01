import { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface PageHeaderProps {
  /** Título da tela (h1). */
  title: string;
  /** Linha de apoio em cinza, exibida abaixo do título. */
  subtitle?: ReactNode;
  /** Ações à direita (botões, filtros). */
  actions?: ReactNode;
  className?: string;
  /** Âncora usada pelos tours da Central de Ajuda (data-tour). */
  dataTour?: string;
}

/**
 * Cabeçalho padrão das telas: título em destaque + subtítulo cinza e, à direita,
 * as ações da tela. Fica direto sobre o fundo da página (sem cartão), no mesmo
 * padrão das listagens — os indicadores e a lista vêm logo abaixo.
 */
export function PageHeader({ title, subtitle, actions, className, dataTour }: PageHeaderProps) {
  return (
    <div data-tour={dataTour} className={cn("flex flex-wrap items-start justify-between gap-3", className)}>
      <div className="min-w-0">
        <h1 className="font-display text-2xl font-bold tracking-tight text-foreground">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
