// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { FieldError, FormBlockProgress, FormErrorSummary, ProgressiveSection, WorkProgress } from "./ux-feedback";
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

  it("resumo de erros leva o foco ao primeiro campo inválido", () => {
    Element.prototype.scrollIntoView = () => {};
    render(
      <>
        <FormErrorSummary
          errors={{ empresa: "Informe a empresa", senha: "Senha curta" }}
          idByField={{ empresa: "empresa", senha: "senha" }}
          order={["empresa", "senha"]}
        />
        <label>Empresa<input id="empresa" /></label>
        <label>Senha<input id="senha" type="password" /></label>
      </>,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Faltam corrigir 2 campos");
    fireEvent.click(screen.getByRole("button", { name: "Ir ao primeiro erro" }));
    expect(screen.getByLabelText("Empresa")).toHaveFocus();
  });

  it("progresso por blocos mostra bloco pronto, com erro e atual", () => {
    render(
      <FormBlockProgress
        blocks={[
          { label: "Empresa", fields: ["empresa"] },
          { label: "Endereço", fields: ["cep"] },
          { label: "Acesso", fields: ["senha"] },
        ]}
        errors={{ cep: "CEP incompleto", senha: "Senha curta" }}
        touched={{ cep: true }}
      />,
    );
    expect(screen.getByText("1 de 3 blocos · 33%")).toBeInTheDocument();
    expect(screen.getByText(/Endereço \(1\)/)).toBeInTheDocument();
    expect(screen.getByText("Acesso")).toBeInTheDocument();
  });

  it("seção progressiva com erro abre sozinha e avisa no título", () => {
    render(
      <ProgressiveSection title="Dados fiscais" errorCount={1}>
        <label>NCM<input /></label>
      </ProgressiveSection>,
    );
    expect(screen.getByLabelText("NCM")).toBeInTheDocument();
    expect(screen.getByText("1 campo para corrigir")).toBeInTheDocument();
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
