import { describe, expect, it } from "vitest";
import {
  copilotBusyLabel,
  copilotContextLabel,
  copilotSuggestions,
  fieldPresentation,
  formatCopilotValue,
  humanizeFieldLabel,
  presentationEntries,
  sanitizeCopilotText,
} from "./copilot-presentation";

describe("linguagem do Copiloto", () => {
  it("remove nome interno de ação, crase e jargão do texto do print", () => {
    const texto = sanitizeCopilotText(
      "Minha atuação é via ações de backend: posso **Listar as contas a receber** (ação `consultar_contas_receber`) ou gerar relatório (ação `gerar_relatorio` com fonte `financeiro`).",
    );
    expect(texto).not.toContain("backend");
    expect(texto).not.toContain("consultar_contas_receber");
    expect(texto).not.toContain("gerar_relatorio");
    expect(texto).not.toContain("`");
    expect(texto).toContain("Listar as contas a receber");
    expect(texto).toContain("financeiro");
  });

  it("traduz erro cru em inglês e remove UUID", () => {
    expect(sanitizeCopilotText("Edge Function returned a non-2xx status code")).toContain("Não consegui concluir");
    const erroInterno = sanitizeCopilotText("duration_ms is not defined");
    expect(erroInterno).toContain("Não consegui concluir agora");
    expect(erroInterno).not.toContain("duration");
    expect(
      sanitizeCopilotText("Cliente 123e4567-e89b-12d3-a456-426614174000 atualizado"),
    ).not.toContain("123e4567");
  });

  it("JSON cru vira lista legível sem IDs internos", () => {
    const texto = sanitizeCopilotText(
      JSON.stringify({ id: "abc", cliente_nome: "João Silva", valor_total: 150.5, status_pagamento: "pago" }),
    );
    expect(texto).toContain("Cliente");
    expect(texto).toContain("João Silva");
    expect(texto).toContain("R$");
    expect(texto).not.toContain("{");
    expect(texto).not.toContain("cliente_nome");
  });
});

describe("cartões de prévia e resultado", () => {
  it("humaniza campos e valores", () => {
    expect(humanizeFieldLabel("cliente_id")).toBe("Cliente");
    expect(humanizeFieldLabel("valor_total")).toBe("Valor total");
    expect(formatCopilotValue(99.9, "valor")).toContain("R$");
    expect(formatCopilotValue("2026-12-30", "data_vencimento")).toBe("30/12/2026");
    expect(formatCopilotValue(true, "recorrente")).toBe("Sim");
  });

  it("resultado estruturado não expõe JSON nem IDs", () => {
    const entries = presentationEntries({
      id: "123e4567-e89b-12d3-a456-426614174000",
      organization_id: "org",
      nome: "Maria",
      telefone: "(11) 99999-9999",
      valor_total: 200,
    });
    expect(entries.map((entry) => entry.label)).toEqual(["Nome", "Telefone", "Valor total"]);
    expect(entries.map((entry) => entry.value).join(" ")).not.toContain("123e4567");
  });

  it("desembrulha objeto de registro sem mostrar a chave interna", () => {
    const entries = presentationEntries({ registro: { nome: "OS 123", status: "em_reparo" } });
    expect(entries).toEqual([
      { label: "Nome", value: "OS 123" },
      { label: "Status", value: "Em reparo" },
    ]);
  });
});

describe("contexto, chips e estados", () => {
  it("cabeçalho mostra área e registro sem ID", () => {
    expect(copilotContextLabel("/configuracoes")).toBe("em Configurações");
    expect(copilotContextLabel("/ordens-servico", "ordem_servico")).toBe(
      "em Ordens de Serviço · OS aberta",
    );
    expect(copilotContextLabel("/clientes", "cliente")).toBe("em Clientes · cliente aberto");
  });

  it("chips mudam conforme a tela e oferecem arquivo onde ele existe", () => {
    expect(copilotSuggestions("/relatorios")).toContain("Relatório financeiro em PDF");
    expect(copilotSuggestions("/clientes")).toContain("Cadastrar cliente");
    expect(copilotSuggestions("/dashboard").join(" ")).not.toContain("PDF");
  });

  it("estado de espera diz o passo atual", () => {
    expect(copilotBusyLabel("chat")).toContain("Entendendo");
    expect(copilotBusyLabel("executing", "Criar cliente")).toContain("Criar cliente");
  });

  it("campo de ID vira rótulo de pessoa, sem mudar o dado pedido", () => {
    const field = fieldPresentation("cliente_id", { type: "string", required: true, label: "ID do cliente" });
    expect(field.label).toBe("Cliente");
    expect(field.placeholder).toContain("Código do cliente");
    expect(fieldPresentation("data_vencimento", { type: "string" }).type).toBe("date");
    expect(fieldPresentation("recorrente", { type: "boolean" }).type).toBe("select");
  });
});
