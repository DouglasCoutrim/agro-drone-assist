// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Button } from "@/components/ui/button";
import { PageSkeleton } from "./PageSkeleton";

afterEach(cleanup);

describe("botão que responde", () => {
  it("loading trava clique repetido e anuncia processamento", () => {
    const onClick = vi.fn();
    render(<Button loading onClick={onClick}>Salvar</Button>);
    const button = screen.getByRole("button", { name: /salvar/i });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });
  it("sem loading clica normalmente", () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Salvar</Button>);
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe("esqueleto da página", () => {
  it("mostra estado de carregamento acessível no formato do conteúdo", () => {
    render(<PageSkeleton />);
    expect(screen.getByRole("status", { name: "Carregando página" })).toBeInTheDocument();
  });
});
