// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CardGridSkeleton, FormSkeleton, ListSkeleton, PageSkeleton } from "./content-skeleton";

describe("tela esqueleto", () => {
  it("lista anuncia carregamento com estrutura, sem zero enganoso", () => {
    render(<ListSkeleton rows={3} />);
    const status = screen.getByRole("status", { name: "Carregando lista" });
    expect(status).toHaveAttribute("aria-busy", "true");
    expect(status.textContent).not.toContain("0");
  });

  it("página, cartões e formulário têm esqueleto próprio", () => {
    render(<><PageSkeleton /><CardGridSkeleton /><FormSkeleton /></>);
    expect(screen.getByRole("status", { name: "Carregando página" })).toBeInTheDocument();
    expect(screen.getByRole("status", { name: "Carregando cartões" })).toBeInTheDocument();
    expect(screen.getByRole("status", { name: "Carregando formulário" })).toBeInTheDocument();
  });
});
