import { Check, Minus } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  PLAN_CATALOG,
  PLAN_COMPARISON_NOTES,
  PLAN_COMPARISON_ROWS,
  PUBLIC_PLAN_SLUGS,
  comparisonCellLabel,
  isNotIncludedCell,
  type PlanComparisonRow,
  type PublicPlanSlug,
} from '@/lib/plan-catalog';

interface PlanComparisonProps {
  className?: string;
  /** Linhas editáveis no painel; padrão = matriz pública do catálogo. */
  rows?: PlanComparisonRow[];
  notes?: string[];
  /** Nomes dos planos editados no painel; padrão = catálogo. */
  planNames?: Partial<Record<PublicPlanSlug, string>>;
}

/** Tabela de comparação dos planos (matriz pública): tabela no desktop, blocos expansíveis no celular. */
export function PlanComparison({ className, rows, notes, planNames }: PlanComparisonProps) {
  const tableRows = rows ?? PLAN_COMPARISON_ROWS;
  const tableNotes = notes ?? PLAN_COMPARISON_NOTES;
  const planName = (slug: PublicPlanSlug) => planNames?.[slug]?.trim() || PLAN_CATALOG[slug].name;
  return (
    <div className={cn('space-y-4', className)}>
      <div className="hidden overflow-x-auto rounded-2xl border border-emerald-950/[0.08] bg-white md:block">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-emerald-950/[0.08] bg-[#f4f9f6]">
              <th scope="col" className="px-5 py-4 text-xs font-semibold uppercase tracking-[0.12em] text-slate-500">
                Recurso
              </th>
              {PUBLIC_PLAN_SLUGS.map((slug) => (
                <th key={slug} scope="col" className="px-5 py-4 text-sm font-bold text-[#06231a]">
                  {planName(slug)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {tableRows.map((row) => (
              <tr key={row.feature} className="border-b border-emerald-950/[0.05] last:border-b-0">
                <th scope="row" className="px-5 py-3 align-top text-sm font-medium text-[#06231a]">
                  {row.feature}
                </th>
                {PUBLIC_PLAN_SLUGS.map((slug) => {
                  const cell = row[slug];
                  const notIncluded = isNotIncludedCell(cell);
                  return (
                    <td key={slug} className="px-5 py-3 align-top">
                      <span
                        className={cn(
                          'flex items-start gap-2 text-sm leading-5',
                          notIncluded ? 'text-slate-400' : 'text-slate-700',
                        )}
                      >
                        {notIncluded ? (
                          <Minus className="mt-0.5 h-4 w-4 shrink-0 text-slate-300" />
                        ) : (
                          <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                        )}
                        {comparisonCellLabel(cell)}
                      </span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="space-y-3 md:hidden">
        {PUBLIC_PLAN_SLUGS.map((slug) => (
          <details key={slug} className="group rounded-2xl border border-emerald-950/[0.08] bg-white px-4 py-3">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold text-[#06231a] [&::-webkit-details-marker]:hidden">
              {planName(slug)}
              <span className="text-xs font-medium text-emerald-700 group-open:hidden">Ver recursos</span>
              <span className="hidden text-xs font-medium text-emerald-700 group-open:inline">Fechar</span>
            </summary>
            <dl className="mt-3 divide-y divide-emerald-950/[0.06]">
              {tableRows.map((row) => {
                const cell = row[slug];
                const notIncluded = isNotIncludedCell(cell);
                return (
                  <div key={row.feature} className="flex items-start justify-between gap-4 py-2.5">
                    <dt className="text-xs font-medium text-slate-600">{row.feature}</dt>
                    <dd
                      className={cn(
                        'max-w-[55%] text-right text-xs leading-5',
                        notIncluded ? 'text-slate-400' : 'font-medium text-[#06231a]',
                      )}
                    >
                      {comparisonCellLabel(cell)}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </details>
        ))}
      </div>

      <ul className="space-y-1.5 text-xs leading-5 text-slate-500">
        {tableNotes.map((note) => (
          <li key={note}>• {note}</li>
        ))}
      </ul>
    </div>
  );
}
