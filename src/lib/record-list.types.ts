import type { ReactNode } from "react";
import type { ActionKind } from "@/lib/action-icons";

export type SortDirection = "asc" | "desc";

/**
 * Definição de uma coluna da tabela padrão.
 * T é o tipo do item da linha.
 */
export interface RecordColumn<T> {
  key: string;
  label: string;
  width?: string;
  align?: "left" | "center" | "right";
  sortable?: boolean;
  render: (item: T) => ReactNode;
  hideable?: boolean;
  hiddenByDefault?: boolean;
}

/**
 * Definição de um filtro estruturado.
 * sensitive: quando true, o valor não é serializado na URL (dado sensível).
 */
export interface RecordFilterDef {
  key: string;
  label: string;
  type: "text" | "select" | "date" | "boolean" | "number";
  options?: { value: string; label: string }[];
  sensitive?: boolean;
}

/**
 * Ação executada em uma linha individual.
 */
export interface RecordRowAction<T> {
  label: string;
  /** Ação do mapa único de ícones; quando presente, manda no ícone e na cor. */
  kind?: ActionKind;
  icon?: React.ComponentType<{ className?: string }>;
  variant?: "default" | "ghost" | "outline" | "destructive";
  disabled?: (item: T) => boolean;
  onClick: (item: T) => void;
  requiresConfirmation?: boolean;
  confirmationTitle?: string | ((item: T) => string);
  confirmationDescription?: (item: T) => string;
}

/**
 * Ação executada sobre a seleção em massa.
 */
export interface RecordBulkAction<T> {
  label: string;
  kind?: ActionKind;
  icon?: React.ComponentType<{ className?: string }>;
  variant?: "default" | "destructive";
  disabled?: (selected: T[]) => boolean;
  onClick: (items: T[]) => void;
  requiresConfirmation?: boolean;
}

/**
 * Props do componente padrão de listagem.
 * O componente é agnóstico de negócio: regras de validação, exclusão e
 * persistência ficam a cargo da página consumidora.
 */
export interface RecordListProps<T> {
  // Dados da página atual
  items: T[];
  total: number;
  loading: boolean;
  error: Error | null;
  hasPermission: boolean;

  // Colunas
  columns: RecordColumn<T>[];

  // Identificador estável de cada linha
  getRowId: (item: T) => string;

  /**
   * Nome legível da linha para leitor de tela (ex.: nome do cliente).
   * Usado no rótulo da caixa de seleção; sem ele, cai para o id.
   */
  getRowLabel?: (item: T) => string;

  // Paginação (server-side)
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;

  // Ordenação
  sort?: string;
  sortDir?: SortDirection;
  onSortChange: (sort: string, dir: SortDirection) => void;

  // Busca textual
  search: string;
  onSearchChange: (value: string) => void;
  /** Texto do campo de busca da lista (ex.: "Filtrar por cliente..."). */
  searchPlaceholder?: string;
  /** Esconde a busca da lista quando a tela já tem uma busca única acima. */
  hideSearch?: boolean;

  // Filtros estruturados (opcionais: listagens sem filtros podem omitir)
  filters?: Record<string, string | number | boolean | null>;
  onFilterChange?: (filters: Record<string, string | number | boolean | null>) => void;
  onClearFilters?: () => void;
  filterDefs?: RecordFilterDef[];

  // Ações por linha
  rowActions?: RecordRowAction<T>[];

  /**
   * Cartão acionável exibido no celular no lugar da tabela larga.
   * A primeira ação de `rowActions` vira o botão principal do cartão e as
   * demais ficam em "Mais ações", com as mesmas confirmações da tabela.
   */
  mobileCard?: (item: T) => ReactNode;

  /** Ação principal fixa e alcançável no celular, acima da barra inferior. */
  mobilePrimaryAction?: { label: string; onClick: () => void };

  // Seleção em massa
  bulkActions?: RecordBulkAction<T>[];
  selectedIds?: Set<string>;
  onSelectionChange?: (ids: Set<string>) => void;
  selectAllEnabled?: boolean;

  // Personalização do estado vazio
  emptyMessage?: string;
  emptyAction?: { label: string; onClick: () => void };
  emptyIcon?: ReactNode;

  // Cabeçalho
  title?: string;
  subtitle?: string;
  toolbarActions?: ReactNode;

  // Painel de filtros customizado (renderizado acima da busca)
  filterPanel?: ReactNode;

  // Debounce em ms para a busca (padrão: 0 = sem debounce)
  debounceMs?: number;

  // Callbacks
  onErrorRetry?: () => void;
  toastOnError?: boolean;
}
