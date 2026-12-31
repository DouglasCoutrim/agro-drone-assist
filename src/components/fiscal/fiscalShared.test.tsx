// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, within } from "@testing-library/react";
import { ItensSelecaoTable, PreviewModal, type ItemSelecao, type NfePreviewData } from "./fiscalShared";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke: vi.fn() } } }));

const itens: ItemSelecao[] = [
  { id: "a", descricao: "Filtro de óleo", total: 10, devolvido: 4 }, // saldo 6
  { id: "b", descricao: "Correia", total: 2, devolvido: 2 }, // saldo 0
];

function renderSelecao(props: Partial<React.ComponentProps<typeof ItensSelecaoTable>> = {}) {
  const onChange = vi.fn();
  const utils = render(<ItensSelecaoTable itens={itens} qtd={{}} onChange={onChange} {...props} />);
  const mobile = utils.container.querySelector("[data-fiscal-itens-mobile]") as HTMLElement;
  return { ...utils, mobile, onChange };
}

describe("ItensSelecaoTable (mobile)", () => {
  afterEach(cleanup);

  it("cartão mostra descrição, vendido/devolvido/saldo e quantidade com aria-label", () => {
    const { mobile } = renderSelecao();
    const m = within(mobile);
    expect(m.getByText("Filtro de óleo")).toBeInTheDocument();
    expect(m.getAllByText("Vendido")).toHaveLength(2);
    expect(m.getAllByText("Saldo")).toHaveLength(2);
    const qtd = m.getByLabelText("Quantidade de Filtro de óleo");
    expect(qtd).toHaveAttribute("max", "6");
    expect(qtd.className).toContain("h-11");
  });

  it("quantidade é limitada ao saldo (clamp) e nunca negativa", () => {
    const { mobile, onChange } = renderSelecao();
    const qtd = within(mobile).getByLabelText("Quantidade de Filtro de óleo");
    fireEvent.change(qtd, { target: { value: "99" } });
    expect(onChange).toHaveBeenLastCalledWith({ a: 6 });
    fireEvent.change(qtd, { target: { value: "-3" } });
    expect(onChange).toHaveBeenLastCalledWith({ a: 0 });
    fireEvent.change(qtd, { target: { value: "2.5" } });
    expect(onChange).toHaveBeenLastCalledWith({ a: 2.5 });
  });

  it("checkbox marca o saldo inteiro e desmarca para zero", () => {
    const { mobile, onChange, rerender } = renderSelecao();
    fireEvent.click(within(mobile).getByRole("checkbox", { name: "Selecionar Filtro de óleo" }));
    expect(onChange).toHaveBeenLastCalledWith({ a: 6 });

    rerender(<ItensSelecaoTable itens={itens} qtd={{ a: 6 }} onChange={onChange} />);
    fireEvent.click(within(mobile).getByRole("checkbox", { name: "Selecionar Filtro de óleo" }));
    expect(onChange).toHaveBeenLastCalledWith({ a: 0 });
  });

  it("item sem saldo e tabela desabilitada travam checkbox e quantidade", () => {
    const { mobile } = renderSelecao();
    const m = within(mobile);
    expect(m.getByRole("checkbox", { name: "Selecionar Correia" })).toBeDisabled();
    expect(m.getByLabelText("Quantidade de Correia")).toBeDisabled();
    cleanup();

    const travado = renderSelecao({ disabled: true });
    const mt = within(travado.mobile);
    expect(mt.getByRole("checkbox", { name: "Selecionar Filtro de óleo" })).toBeDisabled();
    expect(mt.getByLabelText("Quantidade de Filtro de óleo")).toBeDisabled();
  });
});

const preview: NfePreviewData = {
  natureza_operacao: "Venda",
  data_emissao: "2026-12-31",
  serie: 1,
  cnpj_emitente: "00.000.000/0001-00",
  nome_emitente: "Empresa",
  inscricao_estadual_emitente: "123",
  logradouro_emitente: "Rua A",
  numero_emitente: "1",
  bairro_emitente: "Centro",
  municipio_emitente: "Cristalina",
  uf_emitente: "GO",
  cep_emitente: "73850-000",
  regime_tributario_emitente: 1,
  nome_destinatario: "Cliente",
  indicador_inscricao_estadual_destinatario: 9,
  logradouro_destinatario: "Rua B",
  numero_destinatario: "2",
  bairro_destinatario: "Centro",
  municipio_destinatario: "Cristalina",
  uf_destinatario: "GO",
  cep_destinatario: "73850-000",
  modalidade_frete: 9,
  items: [
    {
      numero_item: 1, codigo_produto: "P1", descricao: "Produto um", codigo_ncm: "12345678",
      codigo_barras_comercial: "", codigo_barras_tributavel: "", cfop: "5102",
      unidade_comercial: "UN", unidade_tributavel: "UN",
      quantidade_comercial: 2, quantidade_tributavel: 2,
      valor_unitario_comercial: 50, valor_unitario_tributavel: 50,
      valor_bruto: 100, valor_desconto: 10,
      icms_origem: 0, icms_situacao_tributaria: "102", pis_situacao_tributaria: "49", cofins_situacao_tributaria: "49",
    },
    {
      numero_item: 2, codigo_produto: "P2", descricao: "Produto dois", codigo_ncm: "87654321",
      codigo_barras_comercial: "", codigo_barras_tributavel: "", cfop: "5102",
      unidade_comercial: "UN", unidade_tributavel: "UN",
      quantidade_comercial: 1, quantidade_tributavel: 1,
      valor_unitario_comercial: 30, valor_unitario_tributavel: 30,
      valor_bruto: 30,
      icms_origem: 0, icms_situacao_tributaria: "102", pis_situacao_tributaria: "49", cofins_situacao_tributaria: "49",
    },
  ],
};

describe("PreviewModal NF-e (mobile)", () => {
  afterEach(cleanup);

  it("cartões de item e totais no mobile; tabela desktop preservada", () => {
    const { container } = render(<PreviewModal isOpen onClose={vi.fn()} data={preview} loading={false} />);
    const mobile = container.querySelector("[data-nfe-preview-mobile]") as HTMLElement;
    const m = within(mobile);
    expect(m.getByText(/Produto um/)).toBeInTheDocument();
    expect(m.getByText(/Produto dois/)).toBeInTheDocument();
    // bruto 130, desconto 10, líquido 120
    const totais = m.getByLabelText("Totais da nota");
    expect(totais).toHaveTextContent(/130,00/);
    expect(totais).toHaveTextContent(/10,00/);
    expect(totais).toHaveTextContent(/120,00/);
    expect(container.querySelector("table")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Fechar pré-visualização" })).toBeInTheDocument();
  });
});
