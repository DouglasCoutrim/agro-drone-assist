// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { ItemEstoqueMobileCard, type ItemEstoqueCardData } from "./ItemEstoqueMobileCard";

// Item do print de 2026-12-29: código longo e descrição longa apertavam a
// tabela no celular e cortavam a categoria.
const item: ItemEstoqueCardData = {
  codigo: "YC.JG.QX003012",
  descricao: "Alça da Trava do Braço Drone Dji Agras T50 T25 YC.JG.QX003012",
  categoria: "Peças Bateria DJI",
  quantidade: 2,
  estoque_minimo: 5,
  custo_unitario: 40,
  preco_venda: 89.9,
  localizacao: "Prateleira A1",
  fornecedor: null,
  finalidade: "revenda",
};

describe("ItemEstoqueMobileCard", () => {
  afterEach(cleanup);

  it("mostra descrição, código, categoria, estoque e preço sem tabela", () => {
    const { container } = render(<ItemEstoqueMobileCard item={item} mostrarPrecoVenda />);
    expect(screen.getByRole("heading", { name: /Alça da Trava/ })).toBeInTheDocument();
    expect(screen.getByText("YC.JG.QX003012")).toBeInTheDocument();
    expect(screen.getByText(/Peças Bateria DJI/)).toBeInTheDocument();
    expect(screen.getByText(/2 un\./)).toBeInTheDocument();
    expect(screen.getByText(/mín: 5/)).toBeInTheDocument();
    expect(screen.getByText(/89,90/)).toBeInTheDocument();
    expect(screen.getByText("Baixo")).toBeInTheDocument();
    expect(container.querySelector("table")).not.toBeInTheDocument();
  });

  it("inventário mostra finalidade e custo, sem preço de venda", () => {
    render(
      <ItemEstoqueMobileCard
        item={{ ...item, finalidade: "ferramenta", quantidade: 10 }}
        mostrarPrecoVenda={false}
        finalidadeRotulo="Ferramenta da loja"
      />,
    );
    expect(screen.getByText("Ferramenta da loja")).toBeInTheDocument();
    expect(screen.getByText("Custo unitário")).toBeInTheDocument();
    expect(screen.queryByText(/89,90/)).not.toBeInTheDocument();
    expect(screen.getByText("Ok")).toBeInTheDocument();
  });
});
