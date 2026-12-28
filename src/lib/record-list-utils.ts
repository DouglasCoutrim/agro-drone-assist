import type { RecordFilterDef, SortDirection } from "@/lib/record-list.types";

/** Normaliza texto para busca: minúsculas e sem acentos ("JOAO" encontra "João"). */
function normalizeText(value: unknown): string {
  return String(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function fieldValue(item: object, key: string): unknown {
  return (item as Record<string, unknown>)[key];
}

/**
 * Aplica busca textual e filtros estruturados sobre uma lista de itens.
 * A busca textual procura nos campos dos filtros definidos; sem definições,
 * procura em todos os campos do item.
 */
export function applyFilters<T extends object>(
  items: T[],
  search: string,
  filters: Record<string, string | number | boolean | null>,
  filterDefs: RecordFilterDef[]
): T[] {
  const term = normalizeText(search);
  const activeFilters = Object.entries(filters).filter(
    ([, v]) => v !== null && v !== undefined && v !== ""
  );

  return items.filter((item) => {
    // Busca textual
    if (term) {
      const values =
        filterDefs.length > 0
          ? filterDefs.map((def) => fieldValue(item, def.key))
          : Object.values(item);
      const match = values.some(
        (value) => value != null && normalizeText(value).includes(term)
      );
      if (!match) return false;
    }

    // Filtros estruturados
    for (const [key, value] of activeFilters) {
      const itemValue = fieldValue(item, key);
      if (itemValue == null) return false;
      if (normalizeText(itemValue) !== normalizeText(value)) return false;
    }

    return true;
  });
}

/**
 * Ordena itens por um campo e direção.
 */
export function applySort<T extends object>(
  items: T[],
  sort: string,
  sortDir: SortDirection
): T[] {
  if (!sort) return items;
  return [...items].sort((a, b) => {
    const av = fieldValue(a, sort);
    const bv = fieldValue(b, sort);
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
