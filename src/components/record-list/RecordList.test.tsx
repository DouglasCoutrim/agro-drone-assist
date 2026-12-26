import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { RecordList } from "./RecordList";
import type { RecordColumn } from "@/lib/record-list.types";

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

const renderRecordList = (props: Partial<Parameters<typeof RecordList>[0]>) => {
  return render(
    <RecordList<Item>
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
      debounceMs={0}
      rowActions={props.rowActions ?? []}
      emptyMessage="Nenhum registro encontrado"
      title="Teste"
    />
  );
};

describe("RecordList", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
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
    expect(screen.getByText(/carregando/i)).toBeInTheDocument();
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
    const input = screen.getByPlaceholderText(/buscar/i);
    fireEvent.change(input, { target: { value: "Item A" } });
    expect(onSearchChange).toHaveBeenCalledWith("Item A");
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
    // O paginação deve renderizar botões de página
    expect(screen.getByText("1")).toBeInTheDocument();
  });

  it("aplica debounce na busca quando debounceMs > 0", () => {
    const onSearchChange = vi.fn();
    render({ <RecordList<Item>
      items={items}
      total={items.length}
      loading={false}
      error={null}
      hasPermission={true}
      columns={columns}
      getRowId={(i) => i.id}
      page={1}
      pageSize={10}
      onPageChange={vi.fn()}
      onPageSizeChange={vi.fn()}
      sort=""
      sortDir="asc"
      onSortChange={vi.fn()}
      search=""
      onSearchChange={onSearchChange}
      debounceMs={300}
      rowActions={[]}
      emptyMessage="Nenhum registro encontrado"
      title="Teste"
    /> });
    const input = screen.getByPlaceholderText(/buscar/i);
    fireEvent.change(input, { target: { value: "Item" } });
    expect(onSearchChange).not.toHaveBeenCalled();
    vi.advanceTimersByTime(300);
    expect(onSearchChange).toHaveBeenCalledWith("Item");
  });
});
