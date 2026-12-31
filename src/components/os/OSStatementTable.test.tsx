// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, within } from "@testing-library/react";
import { OSStatementTable } from "./OSStatementTable";
import type { OSStatementItem } from "@/hooks/useTechnicianFinancials";

vi.mock("./OSSummaryDialog", () => ({
  OSSummaryDialog: ({ osId }: { osId: string | null }) =>
    osId ? <div data-testid="os-dialog">OS aberta: {osId}</div> : null,
}));

const base: OSStatementItem = {
  os_id: "os-1",
  os_numero: "101",
  data_conclusao: "2026-12-20",
  valor_os: 1000,
  commission_base: 1000,
  imposto: 100,
  custo: 50,
  taxa_sem_nota: 0,
  loja: 0,
  comissao: 200,
  commission_rate: 0.2,
  commission_tax_rate: 0,
  nfe_emitida: true,
  status_os: "concluida",
  congelado_em: null,
  pago_em: null,
  sem_rateio: false,
  fatura_id: null,
  fatura_numero: null,
  fatura_status: null,
  cliente_pagou: true,
  situacao: "A_RECEBER",
};

const itens: OSStatementItem[] = [
  base,
  { ...base, os_id: "os-2", os_numero: "102", comissao: 300, valor_os: 1500 },
  // Não elegível: cliente ainda não pagou.
  { ...base, os_id: "os-3", os_numero: "103", comissao: 999, situacao: "AGUARDANDO_CLIENTE", cliente_pagou: false },
];

function renderExtrato(onGenerateInvoice = vi.fn()) {
  const utils = render(<OSStatementTable data={itens} onGenerateInvoice={onGenerateInvoice} />);
  const cards = utils.container.querySelector("[data-statement-cards]") as HTMLElement;
  const barra = utils.container.querySelector("[data-statement-mobile]") as HTMLElement;
  return { ...utils, cards, barra, onGenerateInvoice };
}

describe("OSStatementTable (mobile)", () => {
  afterEach(cleanup);

  it("cartões mostram OS, situação, valores e total; tabela desktop preservada", () => {
    const { cards, container } = renderExtrato();
    const mobile = within(cards);
    expect(mobile.getByRole("button", { name: "Abrir OS 101" })).toBeInTheDocument();
    expect(mobile.getAllByText("A receber")).toHaveLength(2);
    expect(mobile.getByText("Aguardando cliente")).toBeInTheDocument();
    expect(mobile.getAllByText("Sua comissão")).toHaveLength(4); // 3 cartões + total
    // total do extrato (200 + 300 + 999)
    expect(mobile.getByLabelText("Total do extrato")).toHaveTextContent(/1\.499/);
    // desktop continua no DOM, escondido só no mobile via CSS
    expect(container.querySelector("table")).not.toBeNull();
    expect(cards.className).toContain("md:hidden");
  });

  it("seleção individual respeita elegibilidade e atualiza o rodapé compartilhado", () => {
    const { cards, onGenerateInvoice } = renderExtrato();
    const mobile = within(cards);
    expect(mobile.getByRole("checkbox", { name: "Selecionar OS 103" })).toBeDisabled();

    fireEvent.click(mobile.getByRole("checkbox", { name: "Selecionar OS 101" }));
    expect(screen.getByText(/\(1 OS\)/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Gerar fatura de saque/ }));
    expect(onGenerateInvoice).toHaveBeenCalledWith(["os-1"]);
  });

  it("selecionar todas pega só as elegíveis e desmarcar limpa", () => {
    const { barra, onGenerateInvoice } = renderExtrato();
    const todas = within(barra).getByRole("checkbox", { name: "Selecionar todas as OS a receber" });

    fireEvent.click(todas);
    expect(screen.getByText(/\(2 OS\)/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Gerar fatura de saque/ }));
    expect(onGenerateInvoice).toHaveBeenCalledWith(["os-1", "os-2"]);

    fireEvent.click(todas);
    expect(screen.getByText(/\(0 OS\)/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Gerar fatura de saque/ })).toBeDisabled();
  });

  it("abrir OS pelo cartão chama o diálogo de resumo", () => {
    const { cards } = renderExtrato();
    fireEvent.click(within(cards).getByRole("button", { name: "Abrir OS 102" }));
    expect(screen.getByTestId("os-dialog")).toHaveTextContent("os-2");
  });
});
