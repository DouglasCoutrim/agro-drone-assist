// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogSection, DialogTitle } from "./dialog";
import { Label } from "./label";

afterEach(cleanup);

describe("pop-up padronizado", () => {
  it("cabeçalho, seção, rodapé e fechar em português", () => {
    render(
      <Dialog open>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Novo cliente</DialogTitle>
            <DialogDescription>Dados do cliente</DialogDescription>
          </DialogHeader>
          <DialogSection title="Contato">
            <Label required htmlFor="nome">Nome</Label>
            <input id="nome" />
          </DialogSection>
          <DialogFooter>
            <button>Cancelar</button>
            <button>Criar cliente</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>,
    );
    expect(screen.getByRole("heading", { name: "Novo cliente" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Contato" })).toBeInTheDocument();
    expect(screen.getByText("Fechar")).toBeInTheDocument();
    expect(screen.getByText("(obrigatório)")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Criar cliente" })).toBeInTheDocument();
  });
});
