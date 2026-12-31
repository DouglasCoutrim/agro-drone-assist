// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, within } from "@testing-library/react";
import { PremiumTable, type PremiumTableColumn } from "./PremiumTable";

type Row = { id: string; nome: string; valor: string; status: string; cidade: string };

const rows: Row[] = [
  { id: "1", nome: "Conta A", valor: "R$ 100", status: "Aberta", cidade: "Cristalina" },
  { id: "2", nome: "Conta B", valor: "R$ 200", status: "Paga", cidade: "Luziânia" },
];

const columns: PremiumTableColumn[] = [
  { key: "nome", label: "Nome", mobileRole: "summary" },
  { key: "valor", label: "Valor", align: "right", mobileRole: "summary" },
  { key: "status", label: "Status", mobileRole: "summary" },
  { key: "cidade", label: "Cidade", mobileRole: "detail" },
  { key: "acoes", label: "Ações", align: "right", mobileRole: "action" },
];

function renderTable(props: Partial<React.ComponentProps<typeof PremiumTable>> = {}) {
  const onAction = vi.fn();
  const utils = render(
    <PremiumTable
      columns={columns}
      data={rows}
      rowKey={(r: Row) => r.id}
      renderCell={(r: Row, key: string) =>
        key === "acoes" ? (
          <button type="button" className="h-7 text-xs" onClick={() => onAction(r.id)}>
            Pagar {r.id}
          </button>
        ) : (
          <span>{r[key as keyof Row]}</span>
        )
      }
      {...props}
    />,
  );
  const mobile = utils.container.querySelector("[data-listing-mobile]") as HTMLElement;
  return { ...utils, mobile, onAction };
}

describe("PremiumTable (mobile)", () => {
  afterEach(cleanup);

  it("resumo mostra título + valor/status marcados; detalhe não repete resumo nem ação", () => {
    const { mobile } = renderTable();
    const resumo = within(mobile);
    expect(resumo.getByText("Conta A")).toBeInTheDocument();
    expect(resumo.getByText("R$ 100")).toBeInTheDocument();
    expect(resumo.getByText("Aberta")).toBeInTheDocument();
    // detalhe fechado: cidade fora da tela
    expect(resumo.queryByText("Cristalina")).not.toBeInTheDocument();

    fireEvent.click(resumo.getAllByRole("button", { name: "Ver detalhes" })[0]);
    expect(resumo.getByText("Cristalina")).toBeInTheDocument();
    // sem repetição: título/valor/status/ação aparecem uma vez no cartão
    expect(resumo.getAllByText("Conta A")).toHaveLength(1);
    expect(resumo.getAllByText("R$ 100")).toHaveLength(1);
    expect(resumo.getAllByRole("button", { name: "Pagar 1" })).toHaveLength(1);
  });

  it("ações sempre visíveis, fora do botão expandir, com wrap e alvo mínimo de 44", () => {
    const { mobile, onAction } = renderTable();
    const pagar = within(mobile).getByRole("button", { name: "Pagar 1" });
    // visível sem expandir e não aninhado em outro botão
    expect(pagar.closest("button")).toBe(pagar);
    const faixa = pagar.closest("div.flex-wrap") as HTMLElement;
    expect(faixa).not.toBeNull();
    expect(faixa.className).toContain("[&_button]:min-h-11");
    expect(faixa.className).toContain("[&_button]:min-w-11");
    fireEvent.click(pagar);
    expect(onAction).toHaveBeenCalledWith("1");
    // clicar na ação não expandiu o detalhe
    expect(within(mobile).queryByText("Cristalina")).not.toBeInTheDocument();
  });

  it("compatibilidade sem mobileRole: 2 primeiras no resumo, ações detectadas, resto no detalhe", () => {
    const semRole = columns.map(({ mobileRole, ...c }) => c);
    const { mobile } = renderTable({ columns: semRole });
    const m = within(mobile);
    expect(m.getByText("Conta A")).toBeInTheDocument();
    expect(m.getByText("R$ 100")).toBeInTheDocument();
    // ação detectada pela chave: visível sem expandir
    expect(m.getByRole("button", { name: "Pagar 1" })).toBeInTheDocument();
    // status e cidade são detalhe
    expect(m.queryByText("Aberta")).not.toBeInTheDocument();
    fireEvent.click(m.getAllByRole("button", { name: "Ver detalhes" })[0]);
    expect(m.getByText("Aberta")).toBeInTheDocument();
    expect(m.getByText("Cristalina")).toBeInTheDocument();
  });

  it("onRowClick acessível por botão próprio, sem botão aninhado", () => {
    const onRowClick = vi.fn();
    const { mobile } = renderTable({ onRowClick });
    const abrir = within(mobile).getAllByRole("button", { name: "Abrir registro" });
    expect(abrir).toHaveLength(2);
    expect(abrir[0].className).toContain("h-11");
    expect(abrir[0].className).toContain("w-11");
    // o resumo não é um botão (nada aninhado dentro dele)
    expect(within(mobile).getByText("Conta A").closest("button")).toBeNull();
    fireEvent.click(abrir[0]);
    expect(onRowClick).toHaveBeenCalledWith(rows[0]);
    // expandir continua separado de abrir
    fireEvent.click(within(mobile).getAllByRole("button", { name: "Ver detalhes" })[0]);
    expect(onRowClick).toHaveBeenCalledTimes(1);
  });

  it("erro é diferente de vazio, com retry e sem paginação", () => {
    const onRetry = vi.fn();
    renderTable({ data: [], error: new Error("Falha de rede"), onRetry });
    expect(screen.getByRole("alert")).toHaveTextContent("Falha de rede");
    expect(screen.queryByText(/nenhum registro/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Paginação de registros")).not.toBeInTheDocument();
    const retry = screen.getByRole("button", { name: "Tentar novamente" });
    expect(retry.className).toContain("min-h-11");
    fireEvent.click(retry);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("vazio filtrado oferece limpar filtros e não mostra paginação", () => {
    const onClearFilters = vi.fn();
    renderTable({ data: [], filtered: true, onClearFilters, emptyMessage: "Nenhuma conta encontrada" });
    expect(screen.getByText(/limpe para ver todos/i)).toBeInTheDocument();
    expect(screen.queryByLabelText("Paginação de registros")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Limpar busca e filtros" }));
    expect(onClearFilters).toHaveBeenCalledTimes(1);
  });

  it("loading não mostra paginação", () => {
    renderTable({ loading: true });
    expect(screen.getByRole("status", { name: /carregando/i })).toBeInTheDocument();
    expect(screen.queryByLabelText("Paginação de registros")).not.toBeInTheDocument();
  });

  it("resetKey volta à primeira página e fecha o detalhe aberto", () => {
    const many: Row[] = Array.from({ length: 25 }, (_, i) => ({
      id: String(i + 1), nome: `Conta ${i + 1}`, valor: "R$ 1", status: "Aberta", cidade: "Cristalina",
    }));
    const props = {
      columns,
      data: many,
      rowKey: (r: Row) => r.id,
      renderCell: (r: Row, key: string) => <span>{key === "acoes" ? "—" : r[key as keyof Row]}</span>,
    };
    const { rerender, container } = render(<PremiumTable {...props} resetKey="a" />);
    fireEvent.click(screen.getByRole("button", { name: "Página 2" }));
    const mobile = () => container.querySelector("[data-listing-mobile]") as HTMLElement;
    expect(within(mobile()).getByText("Conta 11")).toBeInTheDocument();
    fireEvent.click(within(mobile()).getAllByRole("button", { name: "Ver detalhes" })[0]);
    expect(within(mobile()).getAllByText("Cristalina").length).toBeGreaterThan(0);

    rerender(<PremiumTable {...props} resetKey="b" />);
    expect(within(mobile()).getByText("Conta 1")).toBeInTheDocument();
    expect(within(mobile()).queryByText("Conta 11")).not.toBeInTheDocument();
    expect(within(mobile()).queryByText("Cristalina")).not.toBeInTheDocument();
  });
});
