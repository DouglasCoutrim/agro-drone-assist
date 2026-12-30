// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { RecordList } from "./RecordList";
import { ConfirmProvider } from "@/hooks/useConfirm";
import type { RecordColumn, RecordListProps } from "@/lib/record-list.types";

type Item = { id: string; nome: string; status: string; valor: number };

const columns: RecordColumn<Item>[] = [
  { key: "nome", label: "Nome", sortable: true, render: (i) => <span>{i.nome}</span> },
  { key: "status", label: "Status", render: (i) => <span>{i.status}</span> },
  { key: "valor", label: "Valor", align: "right", render: (i) => <span>{i.valor.toString()}</span> },
];

const items: Item[] = [
  { id: "1", nome: "Item A", status: "ativo", valor: 100 },
  { id: "2", nome: "Item B", status: "inativo", valor: 200 },
  { id: "3", nome: "Item C", status: "ativo", valor: 300 },
];

const RecordListItem = RecordList<Item>;

const renderRecordList = (props: Partial<RecordListProps<Item>>) => {
  return render(
    <ConfirmProvider>
    <RecordListItem
      items={props.items ?? items}
      total={props.total ?? items.length}
      loading={props.loading ?? false}
      error={props.error ?? null}
      hasPermission={props.hasPermission ?? true}
      columns={props.columns ?? columns}
      getRowId={(i) => i.id}
      page={props.page ?? 1}
      pageSize={props.pageSize ?? 10}
      onPageChange={props.onPageChange ?? vi.fn()}
      onPageSizeChange={props.onPageSizeChange ?? vi.fn()}
      sort={props.sort ?? ""}
      sortDir={props.sortDir ?? "asc"}
      onSortChange={props.onSortChange ?? vi.fn()}
      search={props.search ?? ""}
      onSearchChange={props.onSearchChange ?? vi.fn()}
      debounceMs={props.debounceMs ?? 0}
      rowActions={props.rowActions ?? []}
      filters={props.filters}
      onFilterChange={props.onFilterChange}
      onClearFilters={props.onClearFilters}
      filterDefs={props.filterDefs}
      mobileCard={props.mobileCard}
      bulkActions={props.bulkActions}
      selectedIds={props.selectedIds}
      onSelectionChange={props.onSelectionChange}
      mobilePrimaryAction={props.mobilePrimaryAction}
      emptyMessage="Nenhum registro encontrado"
      searchPlaceholder={props.searchPlaceholder}
      hideSearch={props.hideSearch}
      title={"title" in props ? props.title : "Teste"}
    />
    </ConfirmProvider>
  );
};

describe("RecordList", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("renderiza lista com sucesso", () => {
    renderRecordList({});
    expect(screen.getByText("Item A")).toBeInTheDocument();
    expect(screen.getByText("Item B")).toBeInTheDocument();
    expect(screen.getByText("Item C")).toBeInTheDocument();
  });

  it("exibe estado de loading", () => {
    renderRecordList({ loading: true });
    expect(screen.getByRole("status", { name: /carregando/i })).toBeInTheDocument();
  });

  it("exibe estado vazio quando não há itens", () => {
    renderRecordList({ items: [], total: 0 });
    expect(screen.getByText("Nenhum registro encontrado")).toBeInTheDocument();
  });

  it("exibe estado de erro", () => {
    renderRecordList({ error: new Error("Falha ao carregar") });
    expect(screen.getByText(/não foi possível carregar/i)).toBeInTheDocument();
  });

  it("chama onSearchChange ao digitar na busca", () => {
    const onSearchChange = vi.fn();
    renderRecordList({ onSearchChange });
    const input = screen.getByPlaceholderText(/filtrar/i);
    fireEvent.change(input, { target: { value: "Item A" } });
    expect(onSearchChange).toHaveBeenCalledWith("Item A");
  });

  it("usa o placeholder de busca da tela quando informado", () => {
    renderRecordList({ searchPlaceholder: "Filtrar por cliente..." });
    expect(screen.getByPlaceholderText("Filtrar por cliente...")).toBeInTheDocument();
  });

  it("esconde a busca da lista quando a tela já tem busca única (hideSearch)", () => {
    renderRecordList({ hideSearch: true });
    expect(screen.queryByPlaceholderText(/filtrar/i)).not.toBeInTheDocument();
    expect(screen.getByText("Item A")).toBeInTheDocument();
  });

  it("sem título repetido, mostra só a contagem quieta", () => {
    renderRecordList({ title: undefined });
    expect(screen.queryByRole("heading", { name: /teste/i })).not.toBeInTheDocument();
    expect(screen.getByText("3 registros")).toBeInTheDocument();
  });

  it("chama onSortChange ao clicar no cabeçalho ordenável", () => {
    const onSortChange = vi.fn();
    renderRecordList({ onSortChange });
    const header = screen.getByText("Nome");
    fireEvent.click(header.closest("th")!);
    expect(onSortChange).toHaveBeenCalledWith("nome", "asc");
  });

  it("inverte a ordenação ao clicar novamente no mesmo cabeçalho", () => {
    const onSortChange = vi.fn();
    renderRecordList({ sort: "nome", sortDir: "asc", onSortChange });
    const header = screen.getByText("Nome");
    fireEvent.click(header.closest("th")!);
    expect(onSortChange).toHaveBeenCalledWith("nome", "desc");
  });

  it("chama onPageChange ao mudar de página", () => {
    const onPageChange = vi.fn();
    renderRecordList({ onPageChange, pageSize: 1 });
    fireEvent.click(screen.getByRole("button", { name: "Página 2" }));
    expect(onPageChange).toHaveBeenCalledWith(2);
  });

  it("renderiza cartão mobile com ação principal e ação fixa", () => {
    const onView = vi.fn();
    const onCreate = vi.fn();
    renderRecordList({
      mobileCard: (item) => <div><strong>{item.nome}</strong><span>{item.status}</span></div>,
      rowActions: [{ label: "Ver detalhes", onClick: onView }],
      mobilePrimaryAction: { label: "Novo item", onClick: onCreate },
    });
    expect(screen.getByLabelText("Lista em cartões")).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "Ver detalhes" })[0]);
    expect(onView).toHaveBeenCalledWith(items[0]);
    fireEvent.click(screen.getByRole("button", { name: "Novo item" }));
    expect(onCreate).toHaveBeenCalledTimes(1);
  });

  it("com cartão mobile, a tabela larga fica só no desktop e a seleção funciona no cartão", () => {
    // Regressão 2026-12-29: Produtos e Peças no celular cortava a categoria
    // e apertava código/descrição na tabela larga com rolagem escondida.
    const onSelectionChange = vi.fn();
    const { container } = renderRecordList({
      mobileCard: (item) => <div><strong>{item.nome}</strong><span>{item.status}</span></div>,
      bulkActions: [{ label: "Exportar selecionados", onClick: vi.fn() }],
      selectedIds: new Set<string>(),
      onSelectionChange,
      rowActions: [
        { label: "Ver", kind: "ver", onClick: vi.fn() },
        { label: "Editar", kind: "editar", onClick: vi.fn() },
      ],
    });
    const cartoes = screen.getByLabelText("Lista em cartões");
    expect(cartoes).toHaveClass("md:hidden");
    const tabela = container.querySelector("table");
    expect(tabela?.closest("div.overflow-x-auto")).toHaveClass("hidden", "md:block");
    fireEvent.click(screen.getAllByRole("checkbox", { name: "Selecionar 1" })[0]);
    expect(onSelectionChange).toHaveBeenCalledWith(new Set(["1"]));
  });

  it("aplica debounce na busca quando debounceMs > 0", () => {
    const onSearchChange = vi.fn();
    renderRecordList({ onSearchChange, debounceMs: 300 });
    const input = screen.getByPlaceholderText(/filtrar/i);
    fireEvent.change(input, { target: { value: "Item" } });
    expect(onSearchChange).not.toHaveBeenCalled();
    vi.advanceTimersByTime(300);
    expect(onSearchChange).toHaveBeenCalledWith("Item");
  });

  it("mostra conjunto de ícones de ação visível na linha, sem menu escondido", () => {
    const onView = vi.fn(); const onEdit = vi.fn(); const onDelete = vi.fn();
    renderRecordList({
      rowActions: [
        { label: "Ver", kind: "ver", onClick: onView },
        { label: "Editar", kind: "editar", onClick: onEdit },
        { label: "Excluir", kind: "excluir", variant: "destructive", onClick: onDelete },
      ],
    });
    for (const nome of ["Ver", "Editar", "Excluir"]) {
      const botoes = screen.getAllByRole("button", { name: nome });
      expect(botoes.length).toBeGreaterThan(0);
      expect(botoes[0]).toHaveAttribute("title", nome);
    }
    fireEvent.click(screen.getAllByRole("button", { name: "Editar" })[0]);
    expect(onEdit).toHaveBeenCalledWith(items[0]);
  });

  it("renderiza filtro booleano e de seleção sem tela branca (SelectItem sem valor vazio)", () => {
    // Regressão 2026-12-29: "Todos" com value="" fazia o Radix lançar erro
    // na renderização e a tela de Clientes/Estoque abria branca no celular.
    renderRecordList({
      filters: {},
      onFilterChange: vi.fn(),
      onClearFilters: vi.fn(),
      filterDefs: [
        { key: "com_documento", label: "Com CPF/CNPJ", type: "boolean" },
        { key: "status", label: "Status", type: "select", options: [{ value: "ativo", label: "Ativo" }] },
      ],
    });
    expect(screen.getByText("Item A")).toBeInTheDocument();
    expect(screen.getByText("Com CPF/CNPJ")).toBeInTheDocument();
  });
});
