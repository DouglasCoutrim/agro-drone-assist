import { ReactNode, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { usePagination } from "@/hooks/usePagination";
import { RecordPagination, RecordPaginationProps } from "@/components/RecordPagination";
import { DataTableEmpty, DataTableShell, DataTableSkeleton } from "@/components/data-table";

export interface PremiumTableColumn {
  key: string;
  label: string;
  width?: string;
  align?: "left" | "center" | "right";
}

interface PremiumTableProps {
  columns: PremiumTableColumn[];
  data: any[];
  renderCell: (item: any, columnKey: string) => ReactNode;
  onRowClick?: (item: any) => void;
  loading?: boolean;
  emptyMessage?: string;
  emptyIcon?: ReactNode;
  emptyAction?: { label: string; onClick: () => void };
  rowKey?: (item: any) => string;
  striped?: boolean;
  hoverable?: boolean;
  animateRows?: boolean;
  pagination?: false | RecordPaginationProps;
}

export function PremiumTable({
  columns,
  data,
  renderCell,
  onRowClick,
  loading = false,
  emptyMessage = "Nenhum registro encontrado",
  emptyIcon,
  emptyAction,
  rowKey = (item) => item.id || JSON.stringify(item),
  striped = false,
  hoverable = true,
  animateRows = false,
  pagination,
}: PremiumTableProps) {
  const local = usePagination(data);
  const rows = pagination === false || pagination ? data : local.items;
  const controls = pagination === false ? null : pagination || local;
  const alignment = (column: PremiumTableColumn) => cn(
    column.align === "center" && "text-center",
    column.align === "right" && "text-right",
  );

  return (
    <DataTableShell className={cn(animateRows && "animate-in") }>
      {loading ? (
        <DataTableSkeleton columns={columns.length} />
      ) : !data.length ? (
        <DataTableEmpty
          message={emptyMessage}
          icon={emptyIcon}
          action={emptyAction}
          filtered={Boolean(emptyMessage.toLowerCase().includes("resultado"))}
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
                    className={cn(
                      "border-border/70",
                      hoverable && "hover:bg-emerald-600/[0.04]",
                      onRowClick && "cursor-pointer",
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
              />
            ))}
          </div>
        </>
      )}
      {!loading && controls && <RecordPagination {...controls} />}
    </DataTableShell>
  );
}

interface MobileRowProps {
  columns: PremiumTableColumn[];
  item: any;
  renderCell: (item: any, columnKey: string) => ReactNode;
  onRowClick?: (item: any) => void;
}

function MobileRow({ item, columns, renderCell, onRowClick }: MobileRowProps) {
  const [open, setOpen] = useState(false);
  const summary = columns.slice(0, 2);
  const detail = columns.slice(2);
  const expandable = detail.length > 0;

  return (
    <div className="bg-card">
      <button
        type="button"
        aria-expanded={expandable ? open : undefined}
        onClick={() => (expandable ? setOpen((current) => !current) : onRowClick?.(item))}
        className="flex min-h-[60px] w-full min-w-0 items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-emerald-600/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary active:bg-muted/40"
      >
        <div className="flex min-w-0 flex-1 items-center gap-3 overflow-hidden">
          {summary.map((column, index) => (
            <div
              key={column.key}
              className={cn(
                "min-w-0 text-sm",
                index === 0
                  ? "flex-1 break-words font-semibold text-foreground"
                  : "shrink-0 text-right text-muted-foreground",
              )}
            >
              {renderCell(item, column.key)}
            </div>
          ))}
        </div>
        {expandable && (
          <ChevronDown
            className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")}
            aria-hidden="true"
          />
        )}
      </button>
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
