import { describe, it, expect } from "vitest";
import {
  APP_HOST,
  isAbsoluteUrl,
  isAppHost,
  isPublicSiteHost,
  rootSurfaceFor,
  loginUrlFor,
  appUrlFor,
} from "./host-routing";

describe("host-routing: identificação de domínios", () => {
  it("reconhece app.livreos.net como subdomínio do app", () => {
    expect(isAppHost(APP_HOST)).toBe(true);
    expect(isAppHost("www.livreos.net")).toBe(false);
    expect(isAppHost("livreos.net")).toBe(false);
    expect(isAppHost("localhost")).toBe(false);
  });

  it("reconhece www.livreos.net e o apex como site público", () => {
    expect(isPublicSiteHost("www.livreos.net")).toBe(true);
    expect(isPublicSiteHost("livreos.net")).toBe(true);
    expect(isPublicSiteHost(APP_HOST)).toBe(false);
    expect(isPublicSiteHost("localhost")).toBe(false);
    expect(isPublicSiteHost("preview.lovable.app")).toBe(false);
  });

  it("isAbsoluteUrl diferencia URLs absolutas de rotas internas", () => {
    expect(isAbsoluteUrl("https://app.livreos.net/auth")).toBe(true);
    expect(isAbsoluteUrl("http://localhost:8080/auth")).toBe(true);
    expect(isAbsoluteUrl("/auth")).toBe(false);
  });
});

describe("host-routing: superfície da raiz", () => {
  it("app.livreos.net abre a superfície do app (login/dashboard)", () => {
    expect(rootSurfaceFor("app.livreos.net")).toBe("app");
  });

  it("www, apex e hosts unificados abrem a landing", () => {
    expect(rootSurfaceFor("www.livreos.net")).toBe("landing");
    expect(rootSurfaceFor("livreos.net")).toBe("landing");
    expect(rootSurfaceFor("localhost")).toBe("landing");
    expect(rootSurfaceFor("preview.lovable.app")).toBe("landing");
  });
});

describe("host-routing: login", () => {
  it("no site público aponta para https://app.livreos.net/auth", () => {
    expect(loginUrlFor("www.livreos.net")).toBe("https://app.livreos.net/auth");
    expect(loginUrlFor("livreos.net")).toBe("https://app.livreos.net/auth");
  });

  it("no subdomínio do app e em hosts unificados usa a rota interna /auth", () => {
    expect(loginUrlFor("app.livreos.net")).toBe("/auth");
    expect(loginUrlFor("localhost")).toBe("/auth");
    expect(loginUrlFor("preview.lovable.app")).toBe("/auth");
  });
});

describe("host-routing: URLs do sistema", () => {
  it("no site público aponta para o subdomínio do app", () => {
    expect(appUrlFor("www.livreos.net")).toBe("https://app.livreos.net/");
    expect(appUrlFor("www.livreos.net", "/dashboard")).toBe("https://app.livreos.net/dashboard");
    expect(appUrlFor("www.livreos.net", "dashboard?tab=1")).toBe("https://app.livreos.net/dashboard?tab=1");
    expect(appUrlFor("livreos.net", "/ordens-servico")).toBe("https://app.livreos.net/ordens-servico");
  });

  it("no subdomínio do app e em hosts unificados mantém o caminho relativo", () => {
    expect(appUrlFor("app.livreos.net")).toBe("/");
    expect(appUrlFor("app.livreos.net", "/dashboard")).toBe("/dashboard");
    expect(appUrlFor("localhost", "/dashboard")).toBe("/dashboard");
    expect(appUrlFor("preview.lovable.app", "/ordens-servico")).toBe("/ordens-servico");
  });
});
