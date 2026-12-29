// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { FieldError, ProgressiveSection, WorkProgress } from "./ux-feedback";
import { buildWorkSteps } from "@/lib/ux-feedback";

afterEach(cleanup);

describe("princípios de UX", () => {
  it("validação na hora mostra o erro junto ao campo", () => {
    render(<FieldError id="telefone-erro" error="Telefone incompleto: faltam 2 número(s)." />);
    expect(screen.getByRole("alert")).toHaveTextContent("faltam 2");
  });

  it("ilusão do trabalho mostra etapas e progresso real", () => {
    render(
      <WorkProgress
        title="Importando CSV"
        steps={buildWorkSteps(["Ler", "Conferir", "Salvar"], 2, "Salvando em lotes")}
        done={250}
        total={500}
      />,
    );
    expect(screen.getByText("250 de 500 · 50%")).toBeInTheDocument();
    expect(screen.getByText("Salvar")).toBeInTheDocument();
  });

  it("mostrar aos poucos recolhe o avançado até pedir", () => {
    render(
      <ProgressiveSection title="Dados fiscais" description="Abra se emite nota.">
        <label>NCM<input /></label>
      </ProgressiveSection>,
    );
    expect(screen.queryByLabelText("NCM")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Dados fiscais/ }));
    expect(screen.getByLabelText("NCM")).toBeInTheDocument();
  });
});
