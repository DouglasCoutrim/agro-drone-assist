import { describe, it, expect } from "vitest";
import { toggleHrefs } from "./permissionTree";
import { canAccessHref, matchNavHref, sectionsForRoles } from "@/components/layout/navConfig";

describe("permissões em árvore", () => {
  it("módulo marcado com um subitem desmarcado bloqueia só esse subitem", () => {
    const estoque = ["/estoque", "/meu-estoque", "/compras", "/fornecedores", "/transportadoras", "/demonstracoes"];
    let blocked = toggleHrefs([], estoque, true);
    blocked = toggleHrefs(blocked, ["/compras"], false);
    expect(blocked).toEqual(["/compras"]);
    const items = sectionsForRoles(["tecnico"], blocked).find((s) => s.title === "Estoque")?.items.map((i) => i.href);
    expect(items).toContain("/estoque");
    expect(items).not.toContain("/compras");
  });
  it("desmarcar o módulo bloqueia todos os itens e esconde o módulo", () => {
    const blocked = toggleHrefs([], ["/estoque", "/meu-estoque", "/compras", "/fornecedores", "/transportadoras", "/demonstracoes"], false);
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

import {
  activeHrefForPathname,
  taskGroups,
  taskSectionsForRoles,
  openSectionTitles,
  isMobileTabActive,
  mobileTabsForRoles,
  quickActionsForRoles,
  sectionTitleForPathname,
  toggleManualSection,
} from "@/components/layout/navConfig";

describe("menu: acordeão, item ativo e atalhos", () => {
  it("item ativo é o href mais longo que contém a rota", () => {
    const secoes = sectionsForRoles(["admin"]);
    expect(activeHrefForPathname(secoes, "/estoque/importar-xml")).toBe("/estoque/importar-xml");
    expect(activeHrefForPathname(secoes, "/estoque")).toBe("/estoque");
    expect(activeHrefForPathname(secoes, "/ordens-servico/123")).toBe("/ordens-servico");
    expect(activeHrefForPathname(secoes, "/assinatura")).toBe("/assinatura");
    expect(activeHrefForPathname(secoes, "/rota-fora-do-menu")).toBeNull();
    expect(sectionTitleForPathname(secoes, "/configuracoes")).toBe("Configurações");
  });

  it("acordeão: grupo da rota sempre aberto e no máximo um manual", () => {
    const secoes = sectionsForRoles(["admin"]);
    expect(openSectionTitles(secoes, "/clientes", null)).toEqual(["Oficina"]);
    expect(openSectionTitles(secoes, "/clientes", "Financeiro")).toEqual(["Oficina", "Financeiro"]);
    expect(openSectionTitles(secoes, "/clientes", "GrupoInexistente")).toEqual(["Oficina"]);
    // Abrir outro grupo fecha o manual anterior; clicar no manual fecha; o da rota não fecha.
    expect(toggleManualSection("Financeiro", "Estoque", "Oficina")).toBe("Estoque");
    expect(toggleManualSection("Financeiro", "Financeiro", "Oficina")).toBeNull();
    expect(toggleManualSection("Financeiro", "Oficina", "Oficina")).toBe("Financeiro");
  });

  it("atalhos respeitam papel e telas bloqueadas", () => {
    expect(quickActionsForRoles(["admin"]).map((a) => a.title)).toEqual(["Nova OS", "Nova venda", "Clientes", "Financeiro"]);
    expect(quickActionsForRoles(["consulta"]).map((a) => a.title)).toEqual(["Nova OS", "Clientes"]);
    expect(quickActionsForRoles(["tecnico"], ["/financeiro"]).map((a) => a.title)).toEqual(["Nova OS", "Nova venda", "Clientes"]);
  });

  it("barra inferior respeita papel, bloqueio e rota ativa", () => {
    expect(mobileTabsForRoles(["admin"]).map((a) => a.title)).toEqual(["Início", "OS", "Vender", "Clientes"]);
    expect(mobileTabsForRoles(["consulta"]).map((a) => a.title)).toEqual(["Início", "OS", "Clientes"]);
    expect(mobileTabsForRoles(["tecnico"], ["/clientes"]).map((a) => a.title)).toEqual(["Início", "OS", "Vender"]);
    expect(isMobileTabActive("/ordens-servico", "/ordens-servico/123")).toBe(true);
    expect(isMobileTabActive("/pdv", "/vendas")).toBe(true);
    expect(isMobileTabActive("/clientes", "/financeiro")).toBe(false);
  });

  it("menu por assunto: notas fiscais e financeiro num lugar só, sem tela sumindo", () => {
    const secoes = sectionsForRoles(["admin"], [], { copilot: true });
    expect(secoes.map((s) => s.title)).toEqual(["Início", "Oficina", "Vendas", "Notas Fiscais", "Estoque", "Financeiro", "Configurações", "Ajuda"]);
    const notas = secoes.find((s) => s.title === "Notas Fiscais")!.items.map((i) => i.href);
    expect(notas).toEqual(["/fiscal/notas", "/fiscal/nfe/venda", "/fiscal/nfse", "/estoque/importar-xml", "/fiscal/nfe/devolucao-venda", "/fiscal/nfe/devolucao-compra"]);
    const fin = secoes.find((s) => s.title === "Financeiro")!.items.map((i) => i.href);
    expect(fin).toContain("/contas-receber");
    expect(fin).toContain("/cobrancas");
    const todos = secoes.flatMap((s) => s.items.map((i) => i.href));
    expect(new Set(todos).size).toBe(todos.length);
    expect(todos).toHaveLength(39);
  });

  it("Assinatura aparece no menu só para admin", () => {
    expect(sectionsForRoles(["admin"]).flatMap((s) => s.items.map((i) => i.href))).toContain("/assinatura");
    expect(sectionsForRoles(["tecnico"]).flatMap((s) => s.items.map((i) => i.href))).not.toContain("/assinatura");
    expect(canAccessHref("/assinatura", ["tecnico"], [])).toBe(false);
  });
});

describe("menu híbrido: celular por tarefa (Modelo B)", () => {
  it("quatro tarefas cobrem os 39 itens exatamente uma vez", () => {
    expect(taskGroups.map((g) => g.title)).toEqual(["Atender", "Vender", "Controlar", "Configurar"]);
    const hrefs = taskGroups.flatMap((g) => g.hrefs);
    expect(hrefs).toHaveLength(39);
    expect(new Set(hrefs).size).toBe(39);
    const menu = sectionsForRoles(["admin"], [], { copilot: true }).flatMap((s) => s.items.map((i) => i.href));
    expect([...hrefs].sort()).toEqual([...menu].sort());
  });

  it("tarefa respeita papel, tela bloqueada, Copiloto e plano", () => {
    const consulta = taskSectionsForRoles(["consulta"]).flatMap((s) => s.items.map((i) => i.href));
    expect(consulta).toContain("/ordens-servico");
    expect(consulta).not.toContain("/pdv");
    expect(consulta).not.toContain("/financeiro");
    expect(consulta).not.toContain("/equipe");

    const tecnicoBloqueado = taskSectionsForRoles(["tecnico"], ["/clientes", "/financeiro"])
      .flatMap((s) => s.items.map((i) => i.href));
    expect(tecnicoBloqueado).not.toContain("/clientes");
    expect(tecnicoBloqueado).not.toContain("/financeiro");

    const semCopiloto = taskSectionsForRoles(["admin"]).flatMap((s) => s.items.map((i) => i.href));
    expect(semCopiloto).not.toContain("/copiloto");
    const comCopiloto = taskSectionsForRoles(["admin"], [], { copilot: true })
      .flatMap((s) => s.items.map((i) => i.href));
    expect(comCopiloto).toContain("/copiloto");

    const semFiscal = taskSectionsForRoles(["admin"], [], { planFeatures: [] })
      .flatMap((s) => s.items.map((i) => i.href));
    expect(semFiscal).not.toContain("/fiscal/nfe/venda");
    expect(semFiscal).toContain("/fiscal/notas");
  });

  it("grupo sem item visível some da gaveta", () => {
    const grupos = taskSectionsForRoles(["consulta"]).map((g) => g.title);
    expect(grupos).toContain("Atender");
    expect(grupos).not.toContain("Vender");
  });
});
