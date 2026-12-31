// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { Button } from "./button";
import { Tabs, TabsList, TabsTrigger } from "./tabs";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "./select";
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem,
} from "./dropdown-menu";
import { Pagination, PaginationContent, PaginationItem, PaginationPrevious, PaginationNext, PaginationEllipsis } from "./pagination";

/**
 * Alvo de toque mínimo de 44px no celular, desktop denso preservado:
 * a base carrega `min-h-11` (+ `min-w-11` no ícone) e libera no `sm:`
 * com `sm:min-h-0`/`sm:min-w-0` (ou o tamanho denso anterior).
 * Quem precisa de 44px também no desktop força `sm:min-h-11`.
 */
describe("toque base (44px no celular, desktop denso)", () => {
  afterEach(cleanup);

  it("Button sm: 44 no celular, 40 (h-10) no desktop", () => {
    render(<Button size="sm">Salvar</Button>);
    const b = screen.getByRole("button", { name: "Salvar" });
    expect(b.className).toContain("h-10");
    expect(b.className).toContain("min-h-11");
    expect(b.className).toContain("sm:min-h-0");
  });

  it("Button sm com sm:min-h-11 da tela preserva 44 também no desktop", () => {
    render(<Button size="sm" className="min-h-11 sm:min-h-11">Salvar</Button>);
    const b = screen.getByRole("button", { name: "Salvar" });
    expect(b.className).toContain("sm:min-h-11");
    expect(b.className).not.toContain("sm:min-h-0");
  });

  it("Button icon pequeno (h-8 w-8) ganha 44 no celular e volta a 32 no desktop", () => {
    render(<Button size="icon" className="h-8 w-8" aria-label="Anterior" />);
    const b = screen.getByRole("button", { name: "Anterior" });
    expect(b.className).toContain("h-8");
    expect(b.className).toContain("min-h-11");
    expect(b.className).toContain("min-w-11");
    expect(b.className).toContain("sm:min-h-0");
    expect(b.className).toContain("sm:min-w-0");
  });

  it("TabsTrigger: 44 no celular, min-h-9 denso no desktop", () => {
    render(
      <Tabs defaultValue="a">
        <TabsList>
          <TabsTrigger value="a">Aba A</TabsTrigger>
          <TabsTrigger value="b">Aba B</TabsTrigger>
        </TabsList>
      </Tabs>,
    );
    const aba = screen.getByRole("tab", { name: "Aba A" });
    expect(aba.className).toContain("min-h-11");
    expect(aba.className).toContain("sm:min-h-9");
  });

  it("SelectTrigger pequeno (h-8) segura 44 no celular; SelectItem idem", () => {
    const arvore = (open: boolean) => (
      <Select defaultValue="10" open={open}>
        <SelectTrigger aria-label="Por página" className="h-8 w-[120px]">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="10">10 por página</SelectItem>
        </SelectContent>
      </Select>
    );
    const { rerender } = render(arvore(false));
    const trigger = screen.getByRole("combobox", { name: "Por página" });
    expect(trigger.className).toContain("min-h-11");
    expect(trigger.className).toContain("sm:min-h-0");
    rerender(arvore(true));
    const item = screen.getByRole("option", { name: "10 por página" });
    expect(item.className).toContain("min-h-11");
    expect(item.className).toContain("sm:min-h-0");
  });

  it("DropdownMenuItem: 44 no celular, denso no desktop", () => {
    render(
      <DropdownMenu open>
        <DropdownMenuTrigger>Mais ações</DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem>Editar</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>,
    );
    const item = screen.getByRole("menuitem", { name: "Editar" });
    expect(item.className).toContain("min-h-11");
    expect(item.className).toContain("sm:min-h-0");
  });

  it("Pagination ui traduzida e com alvo de 44 no celular", () => {
    render(
      <Pagination>
        <PaginationContent>
          <PaginationItem><PaginationPrevious href="#" /></PaginationItem>
          <PaginationItem><PaginationEllipsis /></PaginationItem>
          <PaginationItem><PaginationNext href="#" /></PaginationItem>
        </PaginationContent>
      </Pagination>,
    );
    expect(screen.getByRole("navigation", { name: "Paginação" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Página anterior" })).toHaveTextContent("Anterior");
    expect(screen.getByRole("link", { name: "Próxima página" })).toHaveTextContent("Próxima");
    expect(screen.getByText("Mais páginas")).toBeInTheDocument();
  });
});
