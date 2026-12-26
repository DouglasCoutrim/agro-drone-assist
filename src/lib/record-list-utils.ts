import type { RecordColumn, RecordFilterDef, SortDirection } from "@/lib/record-list.types";

/**
 * Aplica busca textual e filtros estruturados sobre uma lista de itens.
 * T deve ter um índice por string para acesso aos campos de filtro.
 */
export function applyFilters<T extends Record<string, unknown>>(
  items: T[],
  search: string,
  filters: Record<string, string | number | boolean | null>,
  filterDefs: RecordFilterDef[]
): T[] {
  const term = search.toLowerCase().trim();
  const activeFilters = Object.entries(filters).filter(
    ([, v]) => v !== null && v !== undefined && v !== ""
  );

  return items.filter((item) => {
    // Busca textual: corresponde em qualquer campo de texto dos filtros definidos
    if (term) {
      const match = filterDefs.some((def) => {
        const value = item[def.key];
        if (value == null) return false;
        return String(value).toLowerCase().includes(term);
      });
      if (!match) return false;
    }

    // Filtros estruturados
    for (const [key, value] of activeFilters) {
      const itemValue = item[key];
      if (itemValue == null) return false;
      if (String(itemValue).toLowerCase() !== String(value).toLowerCase()) return false;
    }

    return true;
  });
}

/**
 * Ordena itens por um campo e direção.
 */
export function applySort<T extends Record<string, unknown>>(
  items: T[],
  sort: string,
  sortDir: SortDirection
): T[] {
  if (!sort) return items;
  return [...items].sort((a, b) => {
    const av = a[sort];
    const bv = b[sort];
    if (av == null && bv == null) return 0;
    if (av == null) return 1;
    if (bv == null) return -1;
    const comparison = String(av).localeCompare(String(bv), undefined, {
      sensitivity: "base",
      numeric: true,
    });
    return sortDir === "asc" ? comparison : -comparison;
  });
}

/**
 * Fatia itens para a página atual.
 */
export function paginate<T>(items: T[], page: number, pageSize: number) {
  const size = Math.max(1, pageSize);
  const pageCount = Math.max(1, Math.ceil(items.length / size));
  const currentPage = Math.max(1, Math.min(page, pageCount));
  const offset = (currentPage - 1) * size;
  return {
    items: items.slice(offset, offset + size),
    page: currentPage,
    pageCount,
    total: items.length,
    first: items.length ? offset + 1 : 0,
    last: Math.min(items.length, offset + size),
  };
}

/**
 * Calcula o estado de seleção (todos selecionados, indeterminado).
 */
export function computeSelectionState<T>(
  items: T[],
  selectedIds: Set<string>,
  getRowId: (item: T) => string
) {
  if (items.length === 0) return { allSelected: false, indeterminate: false, selectedCount: 0 };
  const selectedCount = items.filter((item) => selectedIds.has(getRowId(item))).length;
  return {
    allSelected: selectedCount === items.length,
    indeterminate: selectedCount > 0 && selectedCount < items.length,
    selectedCount,
  };
}
