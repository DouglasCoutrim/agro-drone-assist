import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Search, ChevronUp, ChevronDown, MoreHorizontal, Plus, X, AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { useConfirm } from "@/hooks/useConfirm";
import {
  DataTableEmpty,
  DataTableError,
  DataTableShell,
  DataTableSkeleton,
  DataTableToolbar,
} from "@/components/data-table";
import { RecordPagination } from "@/components/RecordPagination";
import { ActionIconButton, ActionIconGroup } from "@/components/ui/action-icon-button";
import { ACTION_ICONS, ACTION_ICON_CLASS } from "@/lib/action-icons";
import type { RecordColumn, RecordFilterDef, RecordRowAction, RecordBulkAction, RecordListProps, SortDirection } from "@/lib/record-list.types";

function ChevronIcon({ dir, className }: { dir: SortDirection; className?: string }) {
  const Icon = dir === "asc" ? ChevronUp : ChevronDown;
  return <Icon className={cn("h-4 w-4", className)} />;
}

/** Ícone da ação pelo mapa único; `kind` manda, `icon` é legado. */
function actionIcon<T>(action: RecordRowAction<T> | RecordBulkAction<T>) {
  return action.kind ? ACTION_ICONS[action.kind].icon : action.icon;
}
function actionTone<T>(action: RecordRowAction<T> | RecordBulkAction<T>) {
  return action.kind ? ACTION_ICONS[action.kind].toneClass : undefined;
}

export function RecordList<T>({
  items,
  total,
  loading,
  error,
  hasPermission,
  columns,
  getRowId,
  getRowLabel,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
  sort,
  sortDir,
  onSortChange,
  search,
  onSearchChange,
  searchPlaceholder,
  hideSearch = false,
  filters = {},
  onFilterChange = () => {},
  onClearFilters,
  filterDefs = [],
  rowActions = [],
  bulkActions = [],
  selectedIds,
  onSelectionChange,
  selectAllEnabled = true,
  emptyMessage = "Nenhum registro encontrado",
  emptyAction,
  emptyIcon,
  title,
  subtitle,
  toolbarActions,
  filterPanel,
  mobileCard,
  mobilePrimaryAction,
  debounceMs = 300,
  onErrorRetry,
  toastOnError = true,
}: RecordListProps<T>) {
  const { toast } = useToast();
  const checkboxIdPrefix = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const confirm = useConfirm();
  const [errorToastShown, setErrorToastShown] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Valor exibido no campo de busca. Com debounce, o pai só recebe o texto
  // depois do atraso; sem estado local o input controlado travaria a digitação.
  const [searchInput, setSearchInput] = useState(search);
  const lastSearchPropRef = useRef(search);
  useEffect(() => {
    if (search !== lastSearchPropRef.current) {
      lastSearchPropRef.current = search;
      setSearchInput(search);
    }
  }, [search]);

  const selectedIdsRef = useRef(selectedIds);
  selectedIdsRef.current = selectedIds;

  const allSelected = useMemo(() => {
    if (items.length === 0) return false;
    const ids = selectedIdsRef.current;
    if (!ids) return false;
    return items.every((item) => ids.has(getRowId(item)));
  }, [items, getRowId]);

  const indeterminate = useMemo(() => {
    if (items.length === 0) return false;
    const ids = selectedIdsRef.current;
    if (!ids) return false;
    const selectedCount = items.filter((item) => ids.has(getRowId(item))).length;
    return selectedCount > 0 && selectedCount < items.length;
  }, [items, getRowId]);

  // Toast automático de erro (apenas uma vez por erro)
  useEffect(() => {
    if (error && toastOnError && !errorToastShown) {
      toast({ title: "Erro ao carregar registros", description: error.message, variant: "destructive" });
      setErrorToastShown(true);
    }
    if (!error) {
      setErrorToastShown(false);
    }
  }, [error, toastOnError, errorToastShown, toast]);

  // Limpa o timer de debounce ao desmontar
  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  const handleToggleSelectAll = () => {
    const ids = selectedIdsRef.current;
    if (!ids || !onSelectionChange) return;
    if (allSelected) {
      const next = new Set(ids);
      items.forEach((item) => next.delete(getRowId(item)));
      onSelectionChange(next);
    } else {
      const next = new Set(ids);
      items.forEach((item) => next.add(getRowId(item)));
      onSelectionChange(next);
    }
  };

  const handleToggleRow = (item: T) => {
    const id = getRowId(item);
    const ids = selectedIdsRef.current;
    if (!ids || !onSelectionChange) return;
    const next = new Set(ids);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onSelectionChange(next);
  };

  const handleRowAction = (action: RecordRowAction<T>, item: T, e: React.MouseEvent<HTMLElement>) => {
    e.stopPropagation();
    if (action.disabled?.(item)) return;
    if (action.requiresConfirmation) {
      void confirm({
        title: (typeof action.confirmationTitle === "function" ? action.confirmationTitle(item) : action.confirmationTitle) || "Confirmar ação",
        description: action.confirmationDescription ? action.confirmationDescription(item) : `Deseja executar "${action.label}" neste registro?`,
        confirmText: "Confirmar",
        cancelText: "Cancelar",
        variant: action.variant === "destructive" ? "destructive" : "default",
      }).then((ok) => {
        if (ok) action.onClick(item);
      });
      return;
    }
    action.onClick(item);
  };

  const handleBulkAction = (action: RecordBulkAction<T>) => {
    const ids = selectedIdsRef.current;
    if (!ids) return;
    const selectedItems = items.filter((item) => ids.has(getRowId(item)));
    if (selectedItems.length === 0) return;
    if (action.disabled?.(selectedItems)) return;
    if (action.requiresConfirmation) {
      void confirm({
        title: "Confirmar ação em massa",
        description: `Deseja executar "${action.label}" em ${selectedItems.length} registro(s)?`,
        confirmText: "Confirmar",
        cancelText: "Cancelar",
        variant: action.variant === "destructive" ? "destructive" : "default",
      }).then((ok) => {
        if (ok) action.onClick(selectedItems);
      });
      return;
    }
    action.onClick(selectedItems);
  };

  const handleSort = (columnKey: string) => {
    if (sort === columnKey) {
      onSortChange(columnKey, sortDir === "asc" ? "desc" : "asc");
    } else {
      onSortChange(columnKey, "asc");
    }
  };

  const visibleColumns = useMemo(
    () => columns.filter((c) => !(c.hiddenByDefault && true)),
    [columns]
  );

  const sortableColumns = useMemo(
    () => visibleColumns.filter((c) => c.sortable),
    [visibleColumns]
  );

  const rowLabel = (item: T) => getRowLabel?.(item) ?? getRowId(item);

  if (!hasPermission) {
    return (
      <DataTableShell>
        <DataTableToolbar title={title} description={subtitle} />
        <div className="flex flex-col items-center justify-center gap-3 px-6 py-12 text-center">
          <Badge variant="outline" className="text-muted-foreground">
            Sem permissão
          </Badge>
          <p className="text-sm text-muted-foreground">
            Você não tem permissão para visualizar esta lista.
          </p>
        </div>
      </DataTableShell>
    );
  }

  const ids = selectedIdsRef.current;
  const hasItems = items.length > 0;
  // Erro sem itens vira estado de erro; erro com itens (ex.: recarregar
  // falhou) vira faixa acima da lista, sem apagar o que já estava na tela.
  // Sem estado local escondendo o erro: se tentar de novo e falhar, o
  // erro continua visível até a carga dar certo.
  const showErrorState = Boolean(error) && !hasItems && !loading;

  return (
    <DataTableShell>
      {/* Toolbar (busca/filtros/ações) fica montada em loading e erro:
          o usuário não perde o que digitou nem o contexto da lista. */}
      <DataTableToolbar
        title={title}
        description={subtitle}
        count={total}
        actions={toolbarActions}
      >
        <div className="flex flex-wrap items-center gap-2">
          {filterDefs.length > 0 && (
            <div className="flex w-full flex-wrap gap-2 sm:w-auto">
              {filterDefs.map((def) => {
                const value = filters[def.key];
                const isActive = value !== null && value !== undefined && value !== "";
                if (def.type === "select") {
                  return (
                    <Select
                      key={def.key}
                      value={value === null || value === undefined ? "" : String(value)}
                      onValueChange={(v) => {
                        onFilterChange({ ...filters, [def.key]: v === "__all__" ? null : v });
                      }}
                    >
                      <SelectTrigger className="min-h-11 w-full min-w-[140px] flex-1 sm:w-[150px] sm:flex-none" aria-label={def.label}>
                        <SelectValue placeholder={def.label} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__all__" key="__all__">Todos</SelectItem>
                        {def.options?.map((opt) => (
                          <SelectItem key={opt.value} value={opt.value}>
                            {opt.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  );
                }
                if (def.type === "boolean") {
                  return (
                    <Select
                      key={def.key}
                      value={value === true ? "true" : value === false ? "false" : ""}
                      onValueChange={(v) => {
                        onFilterChange({ ...filters, [def.key]: v === "__all__" ? null : v === "true" });
                      }}
                    >
                      <SelectTrigger className="min-h-11 w-full min-w-[140px] flex-1 sm:w-[150px] sm:flex-none" aria-label={def.label}>
                        <SelectValue placeholder={def.label} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__all__" key="__all__">Todos</SelectItem>
                        <SelectItem value="true" key="__true__">Sim</SelectItem>
                        <SelectItem value="false" key="__false__">Não</SelectItem>
                      </SelectContent>
                    </Select>
                  );
                }
                return (
                  <label key={def.key} className="flex min-w-[140px] flex-1 items-center gap-1.5 text-xs text-muted-foreground sm:flex-none">
                    <span className="sr-only">{def.label}</span>
                    <Input
                      type={def.type === "date" ? "date" : def.type === "number" ? "number" : "text"}
                      aria-label={def.label}
                      placeholder={def.label}
                      value={value === null || value === undefined ? "" : String(value)}
                      onChange={(e) => onFilterChange({ ...filters, [def.key]: e.target.value === "" ? null : def.type === "number" ? Number(e.target.value) : e.target.value })}
                      className="min-h-11 w-full sm:w-[160px]"
                    />
                  </label>
                );
              })}
              <Button
                variant="outline"
                size="sm"
                className="min-h-11 sm:min-h-11"
                onClick={() => { onClearFilters?.(); setSearchInput(""); onSearchChange(""); }}
                disabled={!search && !Object.values(filters).some((v) => v !== null && v !== undefined && v !== "")}
              >
                Limpar filtros
              </Button>
            </div>
          )}
          {filterPanel ? (
            <div className="flex-1 max-w-[400px]">{filterPanel}</div>
          ) : hideSearch ? null : (
            <div className="relative min-w-[200px] flex-1 sm:flex-none">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder={searchPlaceholder ?? "Filtrar nesta lista..."} aria-label={searchPlaceholder ?? "Filtrar nesta lista"}
                value={searchInput}
                onChange={(e) => {
                  const value = e.target.value;
                  setSearchInput(value);
                  if (debounceMs > 0) {
                    if (debounceRef.current) clearTimeout(debounceRef.current);
                    debounceRef.current = setTimeout(() => {
                      onSearchChange(value);
                    }, debounceMs);
                  } else {
                    onSearchChange(value);
                  }
                }}
                className={cn("min-h-11 bg-muted/30 pl-9 pr-3 text-base border-border/50 md:text-sm", searchInput && "pr-11")}
              />
              {searchInput && (
                <button
                  type="button"
                  aria-label="Limpar busca"
                  title="Limpar busca"
                  onClick={() => {
                    if (debounceRef.current) clearTimeout(debounceRef.current);
                    setSearchInput("");
                    onSearchChange("");
                  }}
                  className="absolute right-0 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>
          )}
          {sortableColumns.length > 0 && (
            <label className="w-full md:hidden">
              <span className="sr-only">Ordenar lista</span>
              <select
                aria-label="Ordenar lista"
                value={sortableColumns.some((c) => c.key === sort) ? `${sort}:${sortDir ?? "asc"}` : ""}
                onChange={(e) => {
                  const [key, dir] = e.target.value.split(":");
                  if (key) onSortChange(key, dir === "desc" ? "desc" : "asc");
                }}
                className="min-h-11 w-full rounded-md border border-input bg-background px-3 text-base text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="" disabled>Ordenar por...</option>
                {sortableColumns.map((column) => (
                  <React.Fragment key={column.key}>
                    <option value={`${column.key}:asc`}>{column.label} (crescente)</option>
                    <option value={`${column.key}:desc`}>{column.label} (decrescente)</option>
                  </React.Fragment>
                ))}
              </select>
            </label>
          )}
          {bulkActions.length > 0 && ids && ids.size > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary">
                {ids.size} selecionado(s)
              </Badge>
              <Button size="sm" variant="ghost" className="min-h-11 sm:min-h-11" onClick={() => onSelectionChange?.(new Set())}>
                Limpar seleção
              </Button>
              {bulkActions.map((action) => (
                <Button
                  key={action.label}
                  size="sm"
                  className="min-h-11 sm:min-h-11"
                  variant={action.variant === "destructive" ? "destructive" : "default"}
                  disabled={action.disabled?.(items.filter((i) => ids!.has(getRowId(i))))}
                  onClick={() => handleBulkAction(action)}
                >
                  {(() => { const Icon = actionIcon(action); return Icon ? <Icon className={cn("mr-1.5", ACTION_ICON_CLASS, actionTone(action))} /> : null; })()}
                  {action.label}
                </Button>
              ))}
            </div>
          )}
        </div>
      </DataTableToolbar>

      {error && hasItems && !loading && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-destructive/30 bg-destructive/[0.06] px-4 py-2 text-sm text-foreground"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
          <span className="min-w-0 flex-1">Não foi possível atualizar os registros. Mostrando os últimos carregados.</span>
          {onErrorRetry && (
            <Button type="button" variant="outline" size="sm" className="min-h-11 sm:min-h-11" onClick={onErrorRetry}>
              Tentar novamente
            </Button>
          )}
        </div>
      )}

      {loading ? (
        <DataTableSkeleton columns={Math.max(visibleColumns.length, 1)} />
      ) : showErrorState ? (
        <DataTableError
          message="Não foi possível carregar os registros."
          onRetry={onErrorRetry}
        />
      ) : items.length === 0 ? (
        <DataTableEmpty
          message={emptyMessage}
          icon={emptyIcon}
          action={emptyAction ?? (search || Object.values(filters).some((v) => v !== null && v !== undefined && v !== "")
            ? { label: "Limpar busca e filtros", onClick: () => { onClearFilters?.(); setSearchInput(""); onSearchChange(""); } }
            : undefined)}
          filtered={Boolean(search || Object.values(filters).some((v) => v !== null && v !== undefined && v !== ""))}
        />
      ) : (
        <>
          {selectAllEnabled && bulkActions.length > 0 && onSelectionChange && (
            <div className="border-b border-border/70 px-4 md:hidden">
              <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium">
                <Checkbox
                  checked={indeterminate ? "indeterminate" : allSelected}
                  onCheckedChange={handleToggleSelectAll}
                  aria-label="Selecionar página"
                />
                Selecionar página
              </label>
            </div>
          )}
          {mobileCard && (
            <ul className="space-y-3 p-3 md:hidden" aria-label="Lista em cartões">
              {items.map((item) => {
                const id = getRowId(item);
                const [primaryAction, ...secondaryActions] = rowActions;
                // Celular: principal + até 2 ícones; o resto vai para
                // "Mais ações", sem apertar o cartão nem esconder ação.
                const iconActions = secondaryActions.slice(0, 2);
                const menuActions = secondaryActions.slice(2);
                const PrimaryIcon = primaryAction ? actionIcon(primaryAction) : undefined;
                return (
                  <li key={id} className="rounded-2xl border border-emerald-950/[0.08] bg-white p-4 shadow-[0_1px_2px_rgba(3,20,15,0.04),0_18px_44px_-34px_rgba(3,20,15,0.45)]">
                    {bulkActions.length > 0 && onSelectionChange && (
                      <label className="mb-3 flex min-h-11 items-center gap-3 text-sm font-medium">
                        <Checkbox checked={ids?.has(id) ?? false} onCheckedChange={() => handleToggleRow(item)} aria-label={`Selecionar ${rowLabel(item)}`} />
                        Selecionar
                      </label>
                    )}
                    {mobileCard(item)}
                    {rowActions.length > 0 && (
                      <div className="mt-4 flex items-stretch gap-2 border-t border-border/70 pt-3">
                        {primaryAction && (
                          <Button
                            type="button"
                            variant={primaryAction.variant === "destructive" ? "destructive" : "default"}
                            className={cn("min-h-11 flex-1", primaryAction.variant !== "destructive" && "gradient-primary")}
                            disabled={primaryAction.disabled?.(item)}
                            onClick={(e) => handleRowAction(primaryAction, item, e)}
                          >
                            {PrimaryIcon && <PrimaryIcon className={cn("mr-2", ACTION_ICON_CLASS, primaryAction.variant !== "destructive" && actionTone(primaryAction))} />}
                            {primaryAction.label}
                          </Button>
                        )}
                        {secondaryActions.length > 0 && (
                          <ActionIconGroup className="shrink-0">
                            {iconActions.map((action) => action.kind ? (
                              <ActionIconButton
                                key={action.label}
                                kind={action.kind}
                                label={action.label}
                                disabled={action.disabled?.(item)}
                                onClick={(e) => handleRowAction(action, item, e)}
                              />
                            ) : (
                              <Button
                                key={action.label}
                                type="button"
                                variant="ghost"
                                size="icon"
                                className={cn("h-11 w-11 shrink-0", action.variant === "destructive" && "text-destructive hover:text-destructive")}
                                aria-label={action.label}
                                title={action.label}
                                disabled={action.disabled?.(item)}
                                onClick={(e) => handleRowAction(action, item, e)}
                              >
                                {action.icon && <action.icon className={cn(ACTION_ICON_CLASS, action.variant === "destructive" && "text-destructive")} />}
                              </Button>
                            ))}
                            {menuActions.length > 0 && (
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button type="button" size="icon" variant="ghost" className="h-11 w-11 shrink-0" aria-label="Mais ações" title="Mais ações">
                                    <MoreHorizontal className={ACTION_ICON_CLASS} />
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end">
                                  {menuActions.map((action) => {
                                    const disabled = action.disabled?.(item);
                                    const Icon = actionIcon(action);
                                    return (
                                      <DropdownMenuItem
                                        key={action.label}
                                        disabled={disabled}
                                        className={cn("min-h-11 sm:min-h-11", disabled && "text-muted-foreground", action.variant === "destructive" && "text-destructive focus:text-destructive")}
                                        onClick={(e) => handleRowAction(action, item, e)}
                                      >
                                        {Icon && <Icon className={cn("mr-2", ACTION_ICON_CLASS, actionTone(action), action.variant === "destructive" && "text-destructive")} />}
                                        {action.label}
                                      </DropdownMenuItem>
                                    );
                                  })}
                                </DropdownMenuContent>
                              </DropdownMenu>
                            )}
                          </ActionIconGroup>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          <div className={cn("overflow-x-auto", mobileCard && "hidden md:block")}>
            <Table data-listing-table="true" className="min-w-[760px]">
              <TableHeader>
                <TableRow className="data-table-header-row">
                  {selectAllEnabled && bulkActions.length > 0 && (
                    <TableHead className="w-14 px-2 text-[11px] font-bold uppercase tracking-wide text-secondary-foreground">
                      <label htmlFor={`${checkboxIdPrefix}-todos`} className="flex h-11 w-11 cursor-pointer items-center justify-center">
                        <Checkbox
                          id={`${checkboxIdPrefix}-todos`}
                          checked={indeterminate ? "indeterminate" : allSelected}
                          onCheckedChange={handleToggleSelectAll}
                          aria-label="Selecionar todos"
                        />
                      </label>
                    </TableHead>
                  )}
                  {visibleColumns.map((column) => (
                    <TableHead
                      key={column.key}
                      className={cn(
                        "h-12 px-4 text-[11px] font-bold uppercase tracking-wide text-secondary-foreground",
                        column.width,
                        column.align === "center" && "text-center",
                        column.align === "right" && "text-right",
                      )}
                      aria-sort={column.sortable && sort === column.key ? (sortDir === "asc" ? "ascending" : "descending") : undefined}
                    >
                      {column.sortable ? (
                        <button
                          type="button"
                          onClick={() => handleSort(column.key)}
                          aria-label={`Ordenar por ${column.label}`}
                          className={cn(
                            "-mx-2 inline-flex min-h-11 items-center gap-1 rounded-md px-2 uppercase tracking-wide transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                            column.align === "right" && "flex-row-reverse",
                          )}
                        >
                          {column.label}
                          {sort === column.key && (
                            <ChevronIcon dir={sortDir ?? "asc"} className="h-3 w-3 text-muted-foreground" />
                          )}
                        </button>
                      ) : (
                        column.label
                      )}
                    </TableHead>
                  ))}
                  {rowActions.length > 0 && (
                    <TableHead className="w-20 px-4 text-[11px] font-bold uppercase tracking-wide text-secondary-foreground text-right">
                      Ações
                    </TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((item) => {
                  const id = getRowId(item);
                  const isSelected = ids?.has(id) ?? false;
                  return (
                    <TableRow
                      key={id}
                      className={cn(
                        "border-border/70",
                        isSelected && "bg-primary/[0.05]",
                        "hover:bg-primary/[0.035] transition-colors"
                      )}
                    >
                      {selectAllEnabled && bulkActions.length > 0 && (
                        <TableCell className="w-14 px-2 py-3">
                          <label
                            htmlFor={`${checkboxIdPrefix}-${id.replace(/[^a-zA-Z0-9_-]/g, "-")}`}
                            className="-my-2 flex h-11 w-11 cursor-pointer items-center justify-center"
                          >
                            <Checkbox
                              id={`${checkboxIdPrefix}-${id.replace(/[^a-zA-Z0-9_-]/g, "-")}`}
                              checked={isSelected}
                              onCheckedChange={() => handleToggleRow(item)}
                              aria-label={`Selecionar ${rowLabel(item)}`}
                            />
                          </label>
                        </TableCell>
                      )}
                      {visibleColumns.map((column) => (
                        <TableCell
                          key={column.key}
                          className={cn("px-4 py-3 text-sm", column.width, column.align === "center" && "text-center", column.align === "right" && "text-right")}
                        >
                          {column.render(item)}
                        </TableCell>
                      ))}
                      {rowActions.length > 0 && (
                        <TableCell className="px-4 py-3 text-right">
                          <ActionIconGroup>
                            {rowActions.slice(0, rowActions.length > 5 ? 4 : rowActions.length).map((action) => action.kind ? (
                              <ActionIconButton
                                key={action.label}
                                kind={action.kind}
                                label={action.label}
                                disabled={action.disabled?.(item)}
                                onClick={(e) => handleRowAction(action, item, e)}
                              />
                            ) : (
                              <Button
                                key={action.label}
                                type="button"
                                variant="ghost"
                                size="icon"
                                className={cn("h-11 w-11 shrink-0", action.variant === "destructive" && "text-destructive hover:text-destructive")}
                                aria-label={action.label}
                                title={action.label}
                                disabled={action.disabled?.(item)}
                                onClick={(e) => handleRowAction(action, item, e)}
                              >
                                {action.icon && <action.icon className={cn(ACTION_ICON_CLASS, action.variant === "destructive" && "text-destructive")} />}
                              </Button>
                            ))}
                            {rowActions.length > 5 && (
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button size="icon" variant="ghost" className="h-11 w-11 shrink-0" aria-label="Mais ações" title="Mais ações">
                                    <MoreHorizontal className={ACTION_ICON_CLASS} />
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end">
                                  {rowActions.slice(4).map((action) => {
                                    const disabled = action.disabled?.(item);
                                    const Icon = actionIcon(action);
                                    return (
                                      <DropdownMenuItem
                                        key={action.label}
                                        disabled={disabled}
                                        className={cn("min-h-11 sm:min-h-11", disabled && "text-muted-foreground", action.variant === "destructive" && "text-destructive focus:text-destructive")}
                                        onClick={(e) => handleRowAction(action, item, e)}
                                      >
                                        {Icon && <Icon className={cn("mr-2", ACTION_ICON_CLASS, actionTone(action), action.variant === "destructive" && "text-destructive")} />}
                                        {action.label}
                                      </DropdownMenuItem>
                                    );
                                  })}
                                </DropdownMenuContent>
                              </DropdownMenu>
                            )}
                          </ActionIconGroup>
                        </TableCell>
                      )}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
          <RecordPagination
            total={total}
            page={page}
            pageSize={pageSize}
            setPage={onPageChange}
            setPageSize={onPageSizeChange}
          />
        </>
      )}
      {mobilePrimaryAction && (
        <Button
          type="button"
          onClick={mobilePrimaryAction.onClick}
          className="fixed bottom-[calc(var(--bottom-nav-height)+env(safe-area-inset-bottom)+0.75rem)] left-3 z-[110] min-h-12 rounded-full px-5 shadow-[0_16px_40px_-14px_rgba(16,185,129,0.85)] gradient-primary md:hidden"
        >
          <Plus className="mr-2 h-5 w-5" /> {mobilePrimaryAction.label}
        </Button>
      )}
    </DataTableShell>
  );
}

