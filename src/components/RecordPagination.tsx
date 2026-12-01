import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { paginationRange } from '@/lib/pagination';
import { cn } from '@/lib/utils';

export interface RecordPaginationProps {
  total: number;
  page: number;
  pageSize: number;
  setPage: (page: number) => void;
  setPageSize: (size: number) => void;
}

/** Páginas a exibir, com reticências quando há muitas (1 … 4 5 6 … 12). */
function pageItems(current: number, count: number): (number | '…')[] {
  if (count <= 7) return Array.from({ length: count }, (_, i) => i + 1);
  const items: (number | '…')[] = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(count - 1, current + 1);
  if (start > 2) items.push('…');
  for (let p = start; p <= end; p++) items.push(p);
  if (end < count - 1) items.push('…');
  items.push(count);
  return items;
}

export function RecordPagination({ total, page, pageSize, setPage, setPageSize }: RecordPaginationProps) {
  const { first, last, pageCount, currentPage } = paginationRange(total, page, pageSize);

  return (
    <div
      className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3 text-xs text-muted-foreground"
      aria-label="Paginação de registros"
    >
      <span>
        Exibindo <span className="font-medium text-foreground">{first}</span>–
        <span className="font-medium text-foreground">{last}</span> de{' '}
        <span className="font-medium text-foreground">{total}</span> registros
      </span>

      <div className="flex flex-wrap items-center gap-3">
        <Select
          value={String(pageSize)}
          onValueChange={(v) => {
            setPageSize(Number(v));
            setPage(1);
          }}
        >
          <SelectTrigger aria-label="Registros por página" className="h-8 w-[120px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {[10, 20, 50].map((size) => (
              <SelectItem key={size} value={String(size)}>
                {size} por página
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            aria-label="Página anterior"
            title="Página anterior"
            disabled={currentPage === 1}
            onClick={() => setPage(currentPage - 1)}
          >
            <ChevronLeft />
          </Button>

          {pageItems(currentPage, pageCount).map((item, index) =>
            item === '…' ? (
              <span key={`gap-${index}`} className="px-1 text-muted-foreground">
                …
              </span>
            ) : (
              <Button
                key={item}
                variant={item === currentPage ? 'default' : 'ghost'}
                size="icon"
                className={cn('h-8 w-8 text-xs tabular-nums', item === currentPage && 'font-semibold')}
                aria-label={`Página ${item}`}
                aria-current={item === currentPage ? 'page' : undefined}
                onClick={() => setPage(item)}
              >
                {item}
              </Button>
            ),
          )}

          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            aria-label="Próxima página"
            title="Próxima página"
            disabled={currentPage === pageCount}
            onClick={() => setPage(currentPage + 1)}
          >
            <ChevronRight />
          </Button>
        </div>
      </div>
    </div>
  );
}
