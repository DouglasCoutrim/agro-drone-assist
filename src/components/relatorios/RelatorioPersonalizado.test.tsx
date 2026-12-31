// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup, within } from "@testing-library/react";
import { ResultadoRelatorioPrevia, LIMITE_PREVIA_MOBILE } from "./RelatorioPersonalizado";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: vi.fn(), rpc: vi.fn() } }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ roles: ["admin"] }) }));
vi.mock("@/hooks/useOrganization", () => ({ useOrganization: () => ({ organization: null }) }));

function resultadoCom(totalLinhas: number) {
  return {
    fonte: "vendas",
    rotulo: "Vendas",
    colunas: [
      { nome: "cliente", rotulo: "Cliente", tipo: "texto" as const },
      { nome: "valor", rotulo: "Valor", tipo: "moeda" as const },
      { nome: "obs", rotulo: "Observação", tipo: "texto" as const },
    ],
    linhas: Array.from({ length: totalLinhas }, (_, i) => ({
      cliente: `Cliente ${i + 1}`,
      valor: 10 * (i + 1),
      obs: "texto-longo-sem-espacos-que-precisa-quebrar-no-cartao-do-celular",
    })),
    total_linhas: totalLinhas,
    limitado: false,
  };
}

describe("ResultadoRelatorioPrevia", () => {
  afterEach(cleanup);

  it("mobile limita a prévia a 100 cartões com aviso; desktop mantém todas as linhas", () => {
    const { container } = render(<ResultadoRelatorioPrevia resultado={resultadoCom(150)} />);
    const mobile = container.querySelector("[data-relatorio-mobile]") as HTMLElement;

    expect(LIMITE_PREVIA_MOBILE).toBe(100);
    expect(mobile.querySelectorAll("li")).toHaveLength(100);
    expect(within(mobile).getByText("Cliente 1")).toBeInTheDocument();
    expect(within(mobile).queryByText("Cliente 101")).not.toBeInTheDocument();

    const aviso = within(container).getByRole("note");
    expect(aviso).toHaveTextContent(/primeiras 100 de 150 linhas/);
    expect(aviso).toHaveTextContent(/CSV e PDF traz todas as 150 linhas/);
    expect(aviso.className).toContain("md:hidden");

    // Desktop (e a fonte da exportação) continua com as 150 linhas.
    expect(container.querySelectorAll("tbody tr")).toHaveLength(150);
  });

  it("primeira coluna é o título e as demais viram rótulo/valor com quebra de texto longo", () => {
    const { container } = render(<ResultadoRelatorioPrevia resultado={resultadoCom(2)} />);
    const mobile = container.querySelector("[data-relatorio-mobile]") as HTMLElement;
    const m = within(mobile);
    expect(m.getAllByText("Cliente")).toHaveLength(2);
    expect(m.getByText("Cliente 1").className).toContain("[overflow-wrap:anywhere]");
    expect(m.getAllByText("Valor")).toHaveLength(2);
    expect(m.getAllByText(/R\$\s?10,00/)).toHaveLength(1);
    expect(m.getAllByText(/texto-longo-sem-espacos/)[0].className).toContain("[overflow-wrap:anywhere]");
    // Sem passar do limite, nada de aviso.
    expect(within(container).queryByRole("note")).not.toBeInTheDocument();
  });
});
