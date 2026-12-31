// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { RecordPagination } from "./RecordPagination";

describe("RecordPagination", () => {
  afterEach(cleanup);

  it("celular: anterior/próxima de 44px e Página X de Y, sem fileira numerada", () => {
    const setPage = vi.fn();
    const { container } = render(
      <RecordPagination total={95} page={3} pageSize={10} setPage={setPage} setPageSize={vi.fn()} />,
    );
    expect(screen.getByText(/Página/)).toHaveTextContent("Página 3 de 10");
    const mobileNav = container.querySelector("div.sm\\:hidden") as HTMLElement;
    expect(mobileNav).not.toBeNull();
    const botoes = mobileNav.querySelectorAll("button");
    expect(botoes).toHaveLength(2);
    botoes.forEach((b) => {
      expect(b.className).toContain("h-11");
      expect(b.className).toContain("w-11");
    });
    // nada de números de página dentro da barra do celular (não estoura 360px)
    expect(mobileNav.textContent).not.toMatch(/^\d+$/);
    fireEvent.click(screen.getAllByRole("button", { name: "Próxima página" })[0]);
    expect(setPage).toHaveBeenCalledWith(4);
    fireEvent.click(screen.getAllByRole("button", { name: "Página anterior" })[0]);
    expect(setPage).toHaveBeenCalledWith(2);
  });

  it("desktop denso preservado: numeradas h-8 e página atual marcada", () => {
    const setPage = vi.fn();
    render(<RecordPagination total={95} page={3} pageSize={10} setPage={setPage} setPageSize={vi.fn()} />);
    const atual = screen.getByRole("button", { name: "Página 3" });
    expect(atual).toHaveAttribute("aria-current", "page");
    expect(atual.className).toContain("h-8");
    expect(atual.className).toContain("w-8");
    expect(screen.getByText("…")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Página 10" }));
    expect(setPage).toHaveBeenCalledWith(10);
  });

  it("primeira página desabilita anterior; última desabilita próxima (celular e desktop)", () => {
    const { rerender } = render(
      <RecordPagination total={20} page={1} pageSize={10} setPage={vi.fn()} setPageSize={vi.fn()} />,
    );
    screen.getAllByRole("button", { name: "Página anterior" }).forEach((b) => expect(b).toBeDisabled());
    rerender(<RecordPagination total={20} page={2} pageSize={10} setPage={vi.fn()} setPageSize={vi.fn()} />);
    screen.getAllByRole("button", { name: "Próxima página" }).forEach((b) => expect(b).toBeDisabled());
  });

  it("seletor de itens por página mantém 44 no celular (min-h-11 da base) e h-8 no desktop", () => {
    render(<RecordPagination total={95} page={1} pageSize={10} setPage={vi.fn()} setPageSize={vi.fn()} />);
    const trigger = screen.getByRole("combobox", { name: "Registros por página" });
    expect(trigger.className).toContain("h-8");
    expect(trigger.className).toContain("min-h-11");
    expect(trigger.className).toContain("sm:min-h-0");
  });
});
