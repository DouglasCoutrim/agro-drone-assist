// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, within } from "@testing-library/react";
import { Trash2 } from "lucide-react";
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
      onErrorRetry={props.onErrorRetry}
      getRowLabel={props.getRowLabel}
      selectAllEnabled={props.selectAllEnabled}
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
    renderRecordList({ items: [], total: 0, error: new Error("Falha ao carregar") });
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
    const header = screen.getByRole("button", { name: "Ordenar por Nome" });
    expect(header.tagName).toBe("BUTTON");
    fireEvent.click(header);
    expect(onSortChange).toHaveBeenCalledWith("nome", "asc");
  });

  it("inverte a ordenação ao clicar novamente no mesmo cabeçalho", () => {
    const onSortChange = vi.fn();
    renderRecordList({ sort: "nome", sortDir: "asc", onSortChange });
    fireEvent.click(screen.getByRole("button", { name: "Ordenar por Nome" }));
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

  it("toolbar e busca preservadas em loading e em erro", () => {
    const { unmount } = renderRecordList({ loading: true, search: "Item A" });
    expect(screen.getByPlaceholderText(/filtrar/i)).toHaveValue("Item A");
    expect(screen.getByRole("status", { name: /carregando/i })).toBeInTheDocument();
    unmount();
    renderRecordList({ items: [], total: 0, error: new Error("x"), search: "Item B", onErrorRetry: vi.fn() });
    expect(screen.getByPlaceholderText(/filtrar/i)).toHaveValue("Item B");
    expect(screen.getByRole("alert")).toHaveTextContent(/não foi possível carregar/i);
  });

  it("retry que falha continua mostrando o erro (sem esconder o estado)", () => {
    const onErrorRetry = vi.fn();
    renderRecordList({ items: [], total: 0, error: new Error("x"), onErrorRetry });
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(onErrorRetry).toHaveBeenCalledTimes(1);
    // a carga continua em erro: o estado não some nem vira lista vazia
    expect(screen.getByRole("alert")).toHaveTextContent(/não foi possível carregar/i);
    expect(screen.queryByText("Nenhum registro encontrado")).not.toBeInTheDocument();
  });

  it("erro com itens mostra faixa com retry sem apagar a lista", () => {
    const onErrorRetry = vi.fn();
    renderRecordList({ error: new Error("x"), onErrorRetry });
    expect(screen.getByRole("alert")).toHaveTextContent(/não foi possível atualizar/i);
    expect(screen.getByText("Item A")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(onErrorRetry).toHaveBeenCalledTimes(1);
  });

  it("busca com alvo de 44, fonte base no celular e botão limpar de 44", () => {
    const onSearchChange = vi.fn();
    renderRecordList({ search: "Item", onSearchChange });
    const input = screen.getByPlaceholderText(/filtrar/i);
    expect(input.className).toContain("min-h-11");
    expect(input.className).toContain("text-base");
    const limpar = screen.getByRole("button", { name: "Limpar busca" });
    expect(limpar.className).toContain("h-11");
    expect(limpar.className).toContain("w-11");
    fireEvent.click(limpar);
    expect(onSearchChange).toHaveBeenCalledWith("");
    expect(input).toHaveValue("");
  });

  it("ordenação no celular por select abaixo de md", () => {
    const onSortChange = vi.fn();
    renderRecordList({ onSortChange });
    const select = screen.getByLabelText("Ordenar lista");
    expect(select.closest("label")?.className).toContain("md:hidden");
    expect(select.className).toContain("min-h-11");
    fireEvent.change(select, { target: { value: "nome:desc" } });
    expect(onSortChange).toHaveBeenCalledWith("nome", "desc");
  });

  it("cartão mobile: principal + até 2 ícones + Mais ações", () => {
    renderRecordList({
      mobileCard: (item) => <div><strong>{item.nome}</strong></div>,
      rowActions: [
        { label: "Ver", kind: "ver", onClick: vi.fn() },
        { label: "Editar", kind: "editar", onClick: vi.fn() },
        { label: "Imprimir", kind: "imprimir", onClick: vi.fn() },
        { label: "Duplicar", kind: "duplicar", onClick: vi.fn() },
        { label: "Excluir", kind: "excluir", variant: "destructive", onClick: vi.fn() },
      ],
    });
    const cartao = within(screen.getByLabelText("Lista em cartões")).getAllByRole("listitem")[0];
    expect(within(cartao).getByRole("button", { name: "Ver" })).toHaveTextContent("Ver");
    expect(within(cartao).getByRole("button", { name: "Editar" })).toBeInTheDocument();
    expect(within(cartao).getByRole("button", { name: "Imprimir" })).toBeInTheDocument();
    // o resto não vira ícone apertado: vai para o menu
    expect(within(cartao).queryByRole("button", { name: "Duplicar" })).not.toBeInTheDocument();
    expect(within(cartao).queryByRole("button", { name: "Excluir" })).not.toBeInTheDocument();
    const mais = within(cartao).getByRole("button", { name: "Mais ações" });
    expect(mais.className).toContain("h-11");
    expect(mais.className).toContain("w-11");
  });

  it("seleção da página no celular e rótulo legível da linha (getRowLabel)", () => {
    const onSelectionChange = vi.fn();
    renderRecordList({
      mobileCard: (item) => <div><strong>{item.nome}</strong></div>,
      bulkActions: [{ label: "Exportar", onClick: vi.fn() }],
      selectedIds: new Set<string>(),
      onSelectionChange,
      getRowLabel: (item) => item.nome,
    });
    expect(screen.getAllByRole("checkbox", { name: "Selecionar Item A" }).length).toBeGreaterThan(0);
    const pagina = screen.getByRole("checkbox", { name: "Selecionar página" });
    expect(pagina.closest("label")?.className).toContain("min-h-11");
    fireEvent.click(pagina);
    expect(onSelectionChange).toHaveBeenCalledWith(new Set(["1", "2", "3"]));
  });

  it("checkbox do desktop tem área de toque de 44", () => {
    renderRecordList({
      bulkActions: [{ label: "Exportar", onClick: vi.fn() }],
      selectedIds: new Set<string>(),
      onSelectionChange: vi.fn(),
      getRowLabel: (item) => item.nome,
    });
    const todos = screen.getByRole("checkbox", { name: "Selecionar todos" });
    expect(todos.closest("label")?.className).toContain("h-11");
    expect(todos.closest("label")?.className).toContain("w-11");
    const linha = screen.getByRole("checkbox", { name: "Selecionar Item A" });
    expect(linha.closest("label")?.className).toContain("h-11");
    expect(linha.closest("label")?.className).toContain("w-11");
  });

  it("ações em massa com botões de 44 e quebra de linha", () => {
    renderRecordList({
      bulkActions: [
        { label: "Exportar selecionados", onClick: vi.fn() },
        { label: "Excluir selecionados", variant: "destructive", onClick: vi.fn() },
      ],
      selectedIds: new Set(["1"]),
      onSelectionChange: vi.fn(),
    });
    const exportar = screen.getByRole("button", { name: /exportar selecionados/i });
    expect(exportar.className).toContain("min-h-11");
    expect(exportar.className).toContain("sm:min-h-11");
    expect(exportar.closest("div.flex-wrap")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Limpar seleção" }).className).toContain("min-h-11");
  });

  it("ação legada destrutiva (sem kind) é vermelha no celular e no desktop", () => {
    renderRecordList({
      mobileCard: (item) => <div><strong>{item.nome}</strong></div>,
      rowActions: [
        { label: "Ver", kind: "ver", onClick: vi.fn() },
        { label: "Apagar", icon: Trash2, variant: "destructive", onClick: vi.fn() },
      ],
    });
    const botoes = screen.getAllByRole("button", { name: "Apagar" });
    // cartão mobile + linha do desktop
    expect(botoes.length).toBeGreaterThanOrEqual(2);
    botoes.forEach((b) => expect(b.className).toContain("text-destructive"));
  });
});
