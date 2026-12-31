import { ReactNode, useEffect, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { usePagination } from "@/hooks/usePagination";
import { RecordPagination, RecordPaginationProps } from "@/components/RecordPagination";
import { DataTableEmpty, DataTableError, DataTableShell, DataTableSkeleton } from "@/components/data-table";

export type PremiumTableMobileRole = "summary" | "action" | "detail";

export interface PremiumTableColumn {
  key: string;
  label: string;
  width?: string;
  align?: "left" | "center" | "right";
  /**
   * Papel da coluna no cartão do celular:
   * - `summary`: aparece no resumo (a primeira é o título; as demais,
   *   valor/status à direita);
   * - `action`: botões sempre visíveis, fora do botão de expandir;
   * - `detail`: só aparece ao expandir.
   * Sem marcação, vale a compatibilidade: as duas primeiras colunas são o
   * resumo, a coluna de ações (chave/rótulo "ações"/"actions") vira ação e
   * o resto é detalhe.
   */
  mobileRole?: PremiumTableMobileRole;
}

interface PremiumTableProps {
  columns: PremiumTableColumn[];
  data: any[];
  renderCell: (item: any, columnKey: string) => ReactNode;
  onRowClick?: (item: any) => void;
  loading?: boolean;
  /** Erro de carregamento: estado próprio, diferente de lista vazia. */
  error?: Error | string | null;
  onRetry?: () => void;
  /** Lista vazia por busca/filtro (não por falta de cadastro). */
  filtered?: boolean;
  onClearFilters?: () => void;
  /** Mudou (busca/filtro/aba): volta à primeira página e fecha detalhes. */
  resetKey?: unknown;
  emptyMessage?: string;
  emptyIcon?: ReactNode;
  emptyAction?: { label: string; onClick: () => void };
  rowKey?: (item: any) => string;
  striped?: boolean;
  hoverable?: boolean;
  animateRows?: boolean;
  pagination?: false | RecordPaginationProps;
}

const ACTION_KEYS = new Set(["actions", "action", "acoes", "ação", "ações"]);
const ACTION_LABELS = new Set(["ações", "acoes", "action", "actions"]);

function isActionColumn(column: PremiumTableColumn): boolean {
  if (column.mobileRole) return column.mobileRole === "action";
  return ACTION_KEYS.has(column.key.toLowerCase()) || ACTION_LABELS.has(column.label.trim().toLowerCase());
}

interface MobileColumns {
  summary: PremiumTableColumn[];
  action: PremiumTableColumn[];
  detail: PremiumTableColumn[];
}

function splitMobileColumns(columns: PremiumTableColumn[]): MobileColumns {
  const action = columns.filter(isActionColumn);
  const markedSummary = columns.filter((c) => c.mobileRole === "summary");
  const rest = columns.filter((c) => !action.includes(c) && !markedSummary.includes(c));
  // Sem resumo marcado: compatibilidade com o padrão antigo (2 primeiras
  // colunas que não são ação nem detalhe marcado).
  const summary = markedSummary.length
    ? markedSummary
    : rest.filter((c) => c.mobileRole !== "detail").slice(0, 2);
  const detail = columns.filter((c) => !action.includes(c) && !summary.includes(c));
  return { summary, action, detail };
}

export function PremiumTable({
  columns,
  data,
  renderCell,
  onRowClick,
  loading = false,
  error,
  onRetry,
  filtered,
  onClearFilters,
  resetKey,
  emptyMessage = "Nenhum registro encontrado",
  emptyIcon,
  emptyAction,
  rowKey = (item) => item.id || JSON.stringify(item),
  striped = false,
  hoverable = true,
  animateRows = false,
  pagination,
}: PremiumTableProps) {
  const local = usePagination(data, resetKey);
  const rows = pagination === false || pagination ? data : local.items;
  const controls = pagination === false ? null : pagination || local;
  const isFiltered = filtered ?? emptyMessage.toLowerCase().includes("resultado");
  const showPagination = !loading && !error && data.length > 0 && controls;
  const alignment = (column: PremiumTableColumn) => cn(
    column.align === "center" && "text-center",
    column.align === "right" && "text-right",
  );

  return (
    <DataTableShell className={cn(animateRows && "animate-in")}>
      {loading ? (
        <DataTableSkeleton columns={columns.length} />
      ) : error ? (
        <DataTableError
          message={typeof error === "string" ? error : error.message || "Não foi possível carregar os registros."}
          onRetry={onRetry}
        />
      ) : !data.length ? (
        <DataTableEmpty
          message={emptyMessage}
          icon={emptyIcon}
          action={
            isFiltered && onClearFilters
              ? { label: "Limpar busca e filtros", onClick: onClearFilters }
              : emptyAction
          }
          filtered={isFiltered}
        />
      ) : (
        <>
          <div className="hidden overflow-x-auto md:block">
            <Table data-listing-table="true" className="min-w-[720px]">
              <TableHeader>
                <TableRow className="data-table-header-row">
                  {columns.map((column) => (
                    <TableHead
                      key={column.key}
                      className={cn(
                        "h-12 px-4 text-[11px] font-bold uppercase tracking-wide text-secondary-foreground",
                        column.width,
                        alignment(column),
                      )}
                    >
                      {column.label}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((item, index) => (
                  <TableRow
                    key={rowKey(item)}
                    onClick={() => onRowClick?.(item)}
                    tabIndex={onRowClick ? 0 : undefined}
                    aria-label={onRowClick ? "Abrir registro" : undefined}
                    onKeyDown={onRowClick ? (e) => {
                      // Só a linha em si: Enter/Espaço num botão da célula
                      // continua sendo do botão, sem disparar a linha junto.
                      if (e.target !== e.currentTarget) return;
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onRowClick(item);
                      }
                    } : undefined}
                    className={cn(
                      "border-border/70",
                      hoverable && "hover:bg-emerald-600/[0.04]",
                      onRowClick && "cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary",
                      striped && index % 2 === 0 && "bg-muted/20",
                    )}
                  >
                    {columns.map((column) => (
                      <TableCell
                        key={column.key}
                        className={cn("px-4 py-3 text-sm", column.width, alignment(column))}
                      >
                        {renderCell(item, column.key)}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <div className="divide-y divide-border md:hidden" data-listing-mobile="true">
            {rows.map((item) => (
              <MobileRow
                key={rowKey(item)}
                item={item}
                columns={columns}
                renderCell={renderCell}
                onRowClick={onRowClick}
                resetKey={resetKey}
              />
            ))}
          </div>
        </>
      )}
      {showPagination && <RecordPagination {...controls} />}
    </DataTableShell>
  );
}

interface MobileRowProps {
  columns: PremiumTableColumn[];
  item: any;
  renderCell: (item: any, columnKey: string) => ReactNode;
  onRowClick?: (item: any) => void;
  resetKey?: unknown;
}

function MobileRow({ item, columns, renderCell, onRowClick, resetKey }: MobileRowProps) {
  const [open, setOpen] = useState(false);
  useEffect(() => { setOpen(false); }, [resetKey]);
  const { summary, action, detail } = splitMobileColumns(columns);
  const expandable = detail.length > 0;
  const [titleColumn, ...summaryRest] = summary;

  // Toque no resumo: abre o registro (se houver) ou expande. O controle
  // acessível é o botão ao lado — o resumo em si não é um <button>, para
  // nunca aninhar botão/link que a célula traga.
  const handleSummaryTap = () => {
    if (onRowClick) onRowClick(item);
    else if (expandable) setOpen((current) => !current);
  };

  return (
    <div className="bg-card">
      <div className="flex min-w-0 items-start gap-1 px-4 py-3">
        <div
          onClick={onRowClick || expandable ? handleSummaryTap : undefined}
          className={cn(
            "flex min-h-11 min-w-0 flex-1 items-center gap-3",
            (onRowClick || expandable) && "cursor-pointer",
          )}
        >
          {titleColumn && (
            <div className="min-w-0 flex-1 break-words text-sm font-semibold text-foreground">
              {renderCell(item, titleColumn.key)}
            </div>
          )}
          {summaryRest.length > 0 && (
            <div className="flex shrink-0 flex-col items-end gap-1 text-right text-sm text-muted-foreground">
              {summaryRest.map((column) => (
                <div key={column.key} className="min-w-0 break-words">
                  {renderCell(item, column.key)}
                </div>
              ))}
            </div>
          )}
        </div>
        {onRowClick && (
          <button
            type="button"
            aria-label="Abrir registro"
            onClick={() => onRowClick(item)}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-emerald-600/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:bg-muted/40"
          >
            <ChevronRight className="h-5 w-5" aria-hidden="true" />
          </button>
        )}
        {expandable && (
          <button
            type="button"
            aria-expanded={open}
            aria-label={open ? "Ocultar detalhes" : "Ver detalhes"}
            onClick={() => setOpen((current) => !current)}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-emerald-600/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:bg-muted/40"
          >
            <ChevronDown
              className={cn("h-5 w-5 transition-transform", open && "rotate-180")}
              aria-hidden="true"
            />
          </button>
        )}
      </div>
      {action.length > 0 && (
        // Ações sempre visíveis, fora do expandir, com quebra de linha e
        // alvo mínimo de 44px mesmo quando a célula traz botão pequeno.
        <div className="flex flex-wrap items-center gap-2 px-4 pb-3 [&_button]:min-h-11 [&_button]:min-w-11 [&>div]:flex-wrap [&>div]:justify-start">
          {action.map((column) => (
            <div key={column.key} className="min-w-0">
              {renderCell(item, column.key)}
            </div>
          ))}
        </div>
      )}
      {expandable && open && (
        <div className="space-y-3 border-t border-border/70 bg-muted/20 px-4 py-3">
          {detail.map((column) => (
            <div key={column.key} className="flex min-w-0 items-center justify-between gap-3">
              {column.label && <span className="shrink-0 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{column.label}</span>}
              <div className="min-w-0 break-words text-right text-sm text-foreground">{renderCell(item, column.key)}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
