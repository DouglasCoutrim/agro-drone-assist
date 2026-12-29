import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  buildErrorReport,
  isErrorMonitoringEnabled,
  redactSensitiveText,
  reportError,
  sanitizeRoute,
  setErrorReporter,
  summarizeStack,
} from "./error-monitoring";

describe("error-monitoring (ponto de integração, desligado por padrão)", () => {
  beforeEach(() => {
    setErrorReporter(null);
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    setErrorReporter(null);
    vi.restoreAllMocks();
  });

  it("vem desligado: sem repórter, só registra no console e não faz rede", () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    expect(isErrorMonitoringEnabled()).toBe(false);

    const report = reportError(new Error("Falha ao abrir a tela"), "/clientes");

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledWith(
      "[LivreOS] Erro de renderização",
      expect.objectContaining({ route: "/clientes", message: "Falha ao abrir a tela" }),
    );
    expect(report.route).toBe("/clientes");
    vi.unstubAllGlobals();
  });

  it("payload tem só rota, mensagem e stack resumida", () => {
    const error = new Error("boom");
    const report = buildErrorReport(error, "/ordens-servico");
    expect(Object.keys(report).sort()).toEqual(["message", "route", "stackSummary"]);
    expect(report.stackSummary).toContain("boom");
  });

  it("quando um repórter é registrado, ele recebe o mesmo payload mínimo", () => {
    const reporter = vi.fn();
    setErrorReporter(reporter);
    expect(isErrorMonitoringEnabled()).toBe(true);

    reportError(new Error("boom"), "/estoque");

    expect(reporter).toHaveBeenCalledTimes(1);
    const payload = reporter.mock.calls[0][0];
    expect(payload.route).toBe("/estoque");
    expect(payload.message).toBe("boom");
    expect(Object.keys(payload).sort()).toEqual(["message", "route", "stackSummary"]);
  });

  it("repórter que lança não derruba o registro do erro", () => {
    setErrorReporter(() => {
      throw new Error("serviço fora do ar");
    });
    expect(() => reportError(new Error("boom"), "/clientes")).not.toThrow();
    expect(console.error).toHaveBeenCalled();
  });

  it("desligar com null volta ao comportamento só-console", () => {
    const reporter = vi.fn();
    setErrorReporter(reporter);
    setErrorReporter(null);
    expect(isErrorMonitoringEnabled()).toBe(false);
    reportError(new Error("boom"), "/clientes");
    expect(reporter).not.toHaveBeenCalled();
  });
});

describe("sanitizeRoute", () => {
  it("mantém rotas comuns do app", () => {
    expect(sanitizeRoute("/clientes")).toBe("/clientes");
    expect(sanitizeRoute("/mensalidade-em-atraso")).toBe("/mensalidade-em-atraso");
    expect(sanitizeRoute("/fiscal/nfe/venda")).toBe("/fiscal/nfe/venda");
  });

  it("remove query string e hash (busca/token não vão no relatório)", () => {
    expect(sanitizeRoute("/clientes?search=Maria")).toBe("/clientes");
    expect(sanitizeRoute("/dashboard#secao")).toBe("/dashboard");
    expect(sanitizeRoute("https://app.livreos.net/clientes?search=Maria")).toBe("/clientes");
  });

  it("mascara id numérico, uuid e token de checkout", () => {
    expect(sanitizeRoute("/wiki/42")).toBe("/wiki/[mascarado]");
    expect(sanitizeRoute("/checkout/9f1c2a3b-4d5e-4f60-8a7b-1c2d3e4f5a6b")).toBe(
      "/checkout/[mascarado]",
    );
    expect(sanitizeRoute("/checkout-publico/a1b2c3d4e5f6a7b8c9d0e1f2")).toBe(
      "/checkout-publico/[mascarado]",
    );
  });

  it("rota vazia ou ausente vira raiz", () => {
    expect(sanitizeRoute("")).toBe("/");
    expect(sanitizeRoute(undefined)).toBe("/");
    expect(sanitizeRoute(null)).toBe("/");
  });
});

describe("redactSensitiveText / mensagem e stack sem dado pessoal", () => {
  it("remove e-mail, CPF, CNPJ e telefone da mensagem", () => {
    const report = buildErrorReport(
      new Error("Cliente maria@exemplo.com CPF 123.456.789-09 CNPJ 12.345.678/0001-90 tel (61) 99999-1234"),
      "/clientes",
    );
    expect(report.message).not.toContain("maria@exemplo.com");
    expect(report.message).not.toContain("123.456.789-09");
    expect(report.message).not.toContain("12.345.678/0001-90");
    expect(report.message).not.toContain("99999-1234");
  });

  it("remove token de autorização e query string de URL", () => {
    const cleaned = redactSensitiveText(
      "GET https://api.exemplo.com/dados?token=abc123 falhou com Bearer xyz789",
    );
    expect(cleaned).not.toContain("abc123");
    expect(cleaned).not.toContain("xyz789");
    expect(cleaned).toContain("https://api.exemplo.com/dados");
  });

  it("trunca mensagem muito longa e usa texto padrão sem mensagem", () => {
    const long = buildErrorReport(new Error("x".repeat(1000)), "/clientes");
    expect(long.message.length).toBeLessThanOrEqual(301);
    expect(buildErrorReport(new Error(""), "/clientes").message).toBe("Erro desconhecido");
    expect(buildErrorReport("falha solta", "/clientes").message).toBe("falha solta");
  });

  it("resume a stack nas primeiras linhas, limpas e truncadas", () => {
    const stack = [
      "Error: boom maria@exemplo.com",
      ...Array.from({ length: 20 }, (_, i) => `    at fn${i} (https://app.livreos.net/assets/index.js?token=abc:${i}:1)`),
    ].join("\n");
    const summary = summarizeStack(stack);
    expect(summary).toBeDefined();
    expect(summary!.split("\n")).toHaveLength(6);
    expect(summary).not.toContain("maria@exemplo.com");
    expect(summary).not.toContain("token=abc");
    expect(summarizeStack(undefined)).toBeUndefined();
    expect(summarizeStack("")).toBeUndefined();
  });
});
