import { describe, it, expect } from "vitest";
import { toggleHrefs } from "./permissionTree";
import { canAccessHref, matchNavHref, sectionsForRoles } from "@/components/layout/navConfig";

describe("permissões em árvore", () => {
  it("módulo marcado com um subitem desmarcado bloqueia só esse subitem", () => {
    const estoque = ["/estoque", "/meu-estoque", "/estoque/importar-xml", "/compras", "/demonstracoes"];
    let blocked = toggleHrefs([], estoque, true);
    blocked = toggleHrefs(blocked, ["/compras"], false);
    expect(blocked).toEqual(["/compras"]);
    const items = sectionsForRoles(["tecnico"], blocked).find((s) => s.title === "Estoque")?.items.map((i) => i.href);
    expect(items).toContain("/estoque");
    expect(items).not.toContain("/compras");
  });
  it("desmarcar o módulo bloqueia todos os itens e esconde o módulo", () => {
    const blocked = toggleHrefs([], ["/estoque", "/meu-estoque", "/estoque/importar-xml", "/compras", "/demonstracoes"], false);
    expect(sectionsForRoles(["tecnico"], blocked).some((s) => s.title === "Estoque")).toBe(false);
  });
  it("administrador sempre tem acesso", () => {
    expect(canAccessHref("/compras", ["admin"], ["/compras"])).toBe(true);
  });
  it("permite Vendas, Financeiro e Cobranças marcados para um técnico", () => {
    for (const href of ["/vendas", "/financeiro", "/cobrancas"]) {
      expect(canAccessHref(href, ["tecnico"], toggleHrefs([href], [href], true))).toBe(true);
      expect(canAccessHref(href, ["tecnico"], toggleHrefs([], [href], false))).toBe(false);
    }
  });
  it("tecnico não vê itens de administrador e consulta vê só os itens de todos", () => {
    const tecnico = sectionsForRoles(["tecnico"]).flatMap((s) => s.items.map((i) => i.href));
    expect(tecnico).not.toContain("/patrimonio");
    expect(tecnico).not.toContain("/equipe");
    expect(tecnico).not.toContain("/empresa");
    expect(tecnico).toContain("/meu-estoque");
    expect(tecnico).toContain("/technician/dashboard");

    const consulta = sectionsForRoles(["consulta"]).flatMap((s) => s.items.map((i) => i.href));
    expect(consulta).toContain("/dashboard");
    expect(consulta).toContain("/ordens-servico");
    expect(consulta).toContain("/estoque");
    expect(consulta).not.toContain("/pdv");
    expect(consulta).not.toContain("/compras");
    expect(consulta).not.toContain("/meu-estoque");
  });
  it("tela que saiu do menu continua fora do menu mas sujeita a bloqueio", () => {
    expect(matchNavHref("/technician/financeiro")).toBe("/technician/financeiro");
    expect(canAccessHref("/technician/financeiro", ["tecnico"], ["/technician/financeiro"])).toBe(false);
    expect(sectionsForRoles(["tecnico"]).flatMap((s) => s.items.map((i) => i.href))).not.toContain("/technician/financeiro");
  });
  it("consulta não acessa Financeiro, Vendas, PDV nem Cobranças nem pela URL", () => {
    for (const href of ["/financeiro", "/vendas", "/pdv", "/cobrancas", "/contas-pagar", "/fiscal/notas", "/equipe", "/empresa", "/configuracoes"]) {
      expect(canAccessHref(href, ["consulta"], [])).toBe(false);
    }
    const consulta = sectionsForRoles(["consulta"]).flatMap((s) => s.items.map((i) => i.href));
    expect(consulta).not.toContain("/financeiro");
    expect(consulta).not.toContain("/cobrancas");
  });
  it("técnico acessa o financeiro liberado e perde o que a árvore bloqueia", () => {
    expect(canAccessHref("/financeiro", ["tecnico"], [])).toBe(true);
    expect(canAccessHref("/financeiro", ["tecnico"], ["/financeiro"])).toBe(false);
    expect(canAccessHref("/equipe", ["tecnico"], [])).toBe(false);
  });
  it("Copiloto só aparece no menu quando habilitado na empresa", () => {
    const semFlag = sectionsForRoles(["admin"]).flatMap((s) => s.items.map((i) => i.href));
    expect(semFlag).not.toContain("/copiloto");
    const desabilitado = sectionsForRoles(["admin"], [], { copilot: false }).flatMap((s) => s.items.map((i) => i.href));
    expect(desabilitado).not.toContain("/copiloto");
    const habilitado = sectionsForRoles(["admin"], [], { copilot: true }).flatMap((s) => s.items.map((i) => i.href));
    expect(habilitado).toContain("/copiloto");
  });
});
