// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { MemoryRouter, Routes, Route, Link } from "react-router-dom";
import { ErrorBoundary, RouteErrorBoundary } from "./ErrorBoundary";
import { setErrorReporter } from "@/lib/error-monitoring";

function TelaQueQuebra(): never {
  throw new Error("SelectItem com valor vazio para maria@exemplo.com");
}

describe("ErrorBoundary", () => {
  beforeEach(() => {
    setErrorReporter(null);
    // React e o boundary registram o erro no console; silencia no teste.
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    cleanup();
    setErrorReporter(null);
    vi.restoreAllMocks();
  });

  it("renderiza os filhos normalmente quando não há erro", () => {
    render(
      <ErrorBoundary route="/clientes">
        <p>Lista de clientes</p>
      </ErrorBoundary>,
    );
    expect(screen.getByText("Lista de clientes")).toBeInTheDocument();
    expect(screen.queryByTestId("error-boundary-fallback")).not.toBeInTheDocument();
  });

  it("erro de renderização mostra tela amigável em português, nunca tela branca", () => {
    render(
      <ErrorBoundary route="/clientes">
        <TelaQueQuebra />
      </ErrorBoundary>,
    );
    expect(screen.getByTestId("error-boundary-fallback")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /algo deu errado nesta tela/i })).toBeInTheDocument();
    expect(screen.getByText(/não conseguiu abrir/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /tentar de novo/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /voltar/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /recarregar/i })).toBeInTheDocument();
  });

  it("registra o erro no console com a rota, sem dado pessoal", () => {
    render(
      <ErrorBoundary route="/clientes?search=Maria">
        <TelaQueQuebra />
      </ErrorBoundary>,
    );
    const registro = (console.error as ReturnType<typeof vi.fn>).mock.calls.find(
      (call) => call[0] === "[LivreOS] Erro de renderização",
    );
    expect(registro).toBeDefined();
    expect(registro![1].route).toBe("/clientes");
    expect(registro![1].message).not.toContain("maria@exemplo.com");
    expect(Object.keys(registro![1]).sort()).toEqual(["message", "route", "stackSummary"]);
  });

  it("chama o repórter de monitoramento quando ele está ligado", () => {
    const reporter = vi.fn();
    setErrorReporter(reporter);
    render(
      <ErrorBoundary route="/estoque">
        <TelaQueQuebra />
      </ErrorBoundary>,
    );
    expect(reporter).toHaveBeenCalledTimes(1);
    expect(reporter.mock.calls[0][0].route).toBe("/estoque");
  });

  it("'Tentar de novo' re-renderiza os filhos (erro passageiro se recupera)", () => {
    let deveQuebrar = true;
    function TelaInstavel() {
      if (deveQuebrar) throw new Error("falha passageira");
      return <p>Recuperou</p>;
    }
    render(
      <ErrorBoundary route="/clientes">
        <TelaInstavel />
      </ErrorBoundary>,
    );
    expect(screen.getByTestId("error-boundary-fallback")).toBeInTheDocument();
    deveQuebrar = false;
    fireEvent.click(screen.getByRole("button", { name: /tentar de novo/i }));
    expect(screen.getByText("Recuperou")).toBeInTheDocument();
    expect(screen.queryByTestId("error-boundary-fallback")).not.toBeInTheDocument();
  });

  it("botões Voltar e Recarregar chamam as ações injetadas", () => {
    const onBack = vi.fn();
    const onReload = vi.fn();
    render(
      <ErrorBoundary route="/clientes" onBack={onBack} onReload={onReload}>
        <TelaQueQuebra />
      </ErrorBoundary>,
    );
    fireEvent.click(screen.getByRole("button", { name: /voltar/i }));
    expect(onBack).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: /recarregar/i }));
    expect(onReload).toHaveBeenCalledTimes(1);
  });

  it("trocar o resetKey (troca de rota) limpa o erro; mesmo resetKey mantém", () => {
    const { rerender } = render(
      <ErrorBoundary route="/clientes" resetKey="/clientes">
        <TelaQueQuebra />
      </ErrorBoundary>,
    );
    expect(screen.getByTestId("error-boundary-fallback")).toBeInTheDocument();

    // Mesma rota: continua na tela de erro mesmo com filho saudável.
    rerender(
      <ErrorBoundary route="/clientes" resetKey="/clientes">
        <p>Clientes de novo</p>
      </ErrorBoundary>,
    );
    expect(screen.getByTestId("error-boundary-fallback")).toBeInTheDocument();

    // Rota nova: reseta e mostra a tela nova.
    rerender(
      <ErrorBoundary route="/dashboard" resetKey="/dashboard">
        <p>Painel</p>
      </ErrorBoundary>,
    );
    expect(screen.getByText("Painel")).toBeInTheDocument();
    expect(screen.queryByTestId("error-boundary-fallback")).not.toBeInTheDocument();
  });

  it("RouteErrorBoundary cobre as rotas e reseta ao navegar para outra rota", () => {
    render(
      <MemoryRouter initialEntries={["/clientes"]}>
        <Link to="/dashboard">Ir para o painel</Link>
        <RouteErrorBoundary>
          <Routes>
            <Route path="/clientes" element={<TelaQueQuebra />} />
            <Route path="/dashboard" element={<p>Painel inicial</p>} />
          </Routes>
        </RouteErrorBoundary>
      </MemoryRouter>,
    );
    expect(screen.getByTestId("error-boundary-fallback")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /voltar/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("link", { name: /ir para o painel/i }));
    expect(screen.getByText("Painel inicial")).toBeInTheDocument();
    expect(screen.queryByTestId("error-boundary-fallback")).not.toBeInTheDocument();
  });
});
