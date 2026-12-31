// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import { CommissionImpactTable, type ImpactoComissaoRow } from "./CommissionImpactTable";

const rows: ImpactoComissaoRow[] = [
  {
    os_id: "os-1", numero: "101", tecnico_id: "t1", tecnico: "Maria Técnica",
    data: "2026-12-20", valor_os: 1000, comissao_antiga: 150, comissao_nova: 200,
    diferenca: 50, paga: false, fatura_numero: null, fatura_status: null,
  },
  {
    os_id: "os-2", numero: "102", tecnico_id: "t2", tecnico: "João",
    data: "2026-12-21", valor_os: 800, comissao_antiga: 160, comissao_nova: 120,
    diferenca: -40, paga: true, fatura_numero: "55", fatura_status: "paga",
  },
];

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: vi.fn(async () => ({ data: rows, error: null })) },
}));

describe("CommissionImpactTable (mobile)", () => {
  afterEach(cleanup);

  it("cartões com técnico/OS como título, situação e valores; tabela desktop preservada", async () => {
    const { container } = render(
      <CommissionImpactTable period={{ start: new Date(2026, 11, 1), end: new Date(2026, 11, 31), preset: "mes" }} />,
    );
    const mobile = await screen.findByLabelText("Conferência da comissão em cartões");
    const m = within(mobile);
    expect(m.getByText("Maria Técnica")).toBeInTheDocument();
    expect(m.getByText("OS #101")).toBeInTheDocument();
    expect(m.getByText("Em aberto")).toBeInTheDocument();
    expect(m.getByText("Paga")).toBeInTheDocument();
    expect(m.getAllByText("Comissão antiga")).toHaveLength(2);
    expect(m.getAllByText("Diferença")).toHaveLength(2);
    expect(m.getAllByText(/50,00/).length).toBeGreaterThan(0);
    expect(container.querySelector("table")).not.toBeNull();
    expect(mobile.className).toContain("md:hidden");
  });
});
