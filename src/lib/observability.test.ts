import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  captureEvent,
  installGlobalErrorHandlers,
  isObservabilityEnabled,
  sanitizeProperties,
  setObservabilitySink,
} from "./observability";
import { setErrorReporter } from "./error-monitoring";

describe("observability (preparada, desligada por padrão)", () => {
  beforeEach(() => {
    setObservabilitySink(null);
    setErrorReporter(null);
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    setObservabilitySink(null);
    setErrorReporter(null);
    vi.restoreAllMocks();
  });

  it("vem desligada: captureEvent não faz rede nem chama sink", () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    expect(isObservabilityEnabled()).toBe(false);

    const event = captureEvent("os.criada", { itens: 3 }, "/ordens-servico");

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(event).toEqual({
      name: "os.criada",
      route: "/ordens-servico",
      properties: { itens: 3 },
    });
    vi.unstubAllGlobals();
  });

  it("sanitizeProperties mantém só primitivos e remove dado pessoal", () => {
    const clean = sanitizeProperties({
      ok: true,
      total: 42,
      contato: "cliente@exemplo.com",
      objeto: { nome: "não entra" },
      lista: [1, 2],
      nulo: null,
    });
    expect(clean.ok).toBe(true);
    expect(clean.total).toBe(42);
    expect(clean.contato).not.toContain("cliente@exemplo.com");
    expect(clean).not.toHaveProperty("objeto");
    expect(clean).not.toHaveProperty("lista");
    expect(clean).not.toHaveProperty("nulo");
  });

  it("com sink registrado, recebe evento com rota sanitizada", () => {
    const sink = vi.fn();
    setObservabilitySink(sink);
    expect(isObservabilityEnabled()).toBe(true);

    captureEvent("checkout.erro", { etapa: "pagamento" }, "/checkout/abc123tokenlongo456?x=1");

    expect(sink).toHaveBeenCalledTimes(1);
    const event = sink.mock.calls[0][0];
    expect(event.route).toBe("/checkout/[mascarado]");
    expect(event.properties).toEqual({ etapa: "pagamento" });
  });

  it("falha do sink não quebra o app", () => {
    setObservabilitySink(() => {
      throw new Error("sink caiu");
    });
    expect(() => captureEvent("os.criada")).not.toThrow();
  });

  it("handlers globais reportam erro e rejeição, ignoram ResizeObserver e limpam", () => {
    const reporter = vi.fn();
    setErrorReporter(reporter);
    const target = new EventTarget() as Window;
    const cleanup = installGlobalErrorHandlers(target);

    const errorEvent = new Event("error") as ErrorEvent;
    Object.defineProperty(errorEvent, "message", { value: "boom global" });
    Object.defineProperty(errorEvent, "error", { value: new Error("boom global") });
    target.dispatchEvent(errorEvent);
    const rejection = new Event("unhandledrejection") as PromiseRejectionEvent;
    Object.defineProperty(rejection, "reason", { value: new Error("promise caiu") });
    target.dispatchEvent(rejection);
    const resizeEvent = new Event("error") as ErrorEvent;
    Object.defineProperty(resizeEvent, "message", { value: "ResizeObserver loop limit exceeded" });
    target.dispatchEvent(resizeEvent);

    expect(reporter).toHaveBeenCalledTimes(2);
    expect(reporter.mock.calls[0][0].message).toBe("boom global");
    expect(reporter.mock.calls[1][0].message).toBe("promise caiu");

    cleanup();
    const afterEvent = new Event("error") as ErrorEvent;
    Object.defineProperty(afterEvent, "message", { value: "depois da limpeza" });
    Object.defineProperty(afterEvent, "error", { value: new Error("depois") });
    target.dispatchEvent(afterEvent);
    expect(reporter).toHaveBeenCalledTimes(2);
  });
});
