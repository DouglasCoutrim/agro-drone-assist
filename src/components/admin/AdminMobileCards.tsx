import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface AdminMobileField {
  label: string;
  value: ReactNode;
}

interface AdminMobileCardProps {
  title: ReactNode;
  subtitle?: ReactNode;
  badge?: ReactNode;
  fields: AdminMobileField[];
  actions?: ReactNode;
  onClick?: () => void;
  ariaLabel?: string;
}

/**
 * Resumo de uma linha de tabela larga no celular.
 * A tabela continua no desktop; no mobile, título, situação e campos
 * principais ficam legíveis sem rolagem lateral.
 */
export function AdminMobileCard({
  title,
  subtitle,
  badge,
  fields,
  actions,
  onClick,
  ariaLabel,
}: AdminMobileCardProps) {
  const content = (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="break-words text-sm font-semibold text-foreground">{title}</div>
          {subtitle ? (
            <div className="mt-0.5 break-words text-xs text-muted-foreground">{subtitle}</div>
          ) : null}
        </div>
        {badge ? <div className="flex shrink-0 flex-wrap justify-end gap-1">{badge}</div> : null}
      </div>

      {fields.length > 0 ? (
        <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2">
          {fields.map((field) => (
            <div key={field.label} className="min-w-0">
              <dt className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                {field.label}
              </dt>
              <dd className="break-words text-sm text-foreground">{field.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </>
  );

  return (
    <li className="rounded-xl border border-border bg-card p-3 shadow-sm">
      {onClick ? (
        <button
          type="button"
          onClick={onClick}
          aria-label={ariaLabel}
          className="block min-h-11 w-full rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          {content}
        </button>
      ) : (
        content
      )}
      {actions ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3">
          {actions}
        </div>
      ) : null}
    </li>
  );
}

export function AdminMobileList({
  label,
  emptyMessage,
  isEmpty,
  children,
  className,
}: {
  label: string;
  emptyMessage: string;
  isEmpty: boolean;
  children: ReactNode;
  className?: string;
}) {
  if (isEmpty) {
    return (
      <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground md:hidden">
        {emptyMessage}
      </p>
    );
  }

  return (
    <ul aria-label={label} className={cn('space-y-3 md:hidden', className)}>
      {children}
    </ul>
  );
}
