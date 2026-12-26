import { test, expect } from "@playwright/test";

/**
 * Roteamento por domínio: www.livreos.net (landing) x app.livreos.net (login/sistema).
 *
 * Os testes de subdomínio mapeiam www.livreos.net e app.livreos.net para 127.0.0.1
 * no Chromium; o dev server roda em http://localhost:8080 com allowedHosts liberado.
 */
const HOST_RESOLVER_ARGS =
  "--host-resolver-rules=MAP www.livreos.net 127.0.0.1, MAP app.livreos.net 127.0.0.1";

const APP_PLACEHOLDER_HTML = "<html><body><h1>app livreos</h1></body></html>";

test.describe("Host unificado (localhost/preview)", () => {
  test("raiz / renderiza a landing", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("landing-page")).toBeVisible();
  });

  test("/landing continua funcionando", async ({ page }) => {
    await page.goto("/landing");
    await expect(page.getByTestId("landing-page")).toBeVisible();
  });

  test("/auth mostra a tela de login", async ({ page }) => {
    await page.goto("/auth");
    await expect(page.getByTestId("login-screen")).toBeVisible();
  });

  test("/login redireciona para /auth", async ({ page }) => {
    await page.goto("/login");
    await expect(page).toHaveURL(/\/auth$/);
    await expect(page.getByTestId("login-screen")).toBeVisible();
  });

  test("/app mostra o login quando não há sessão", async ({ page }) => {
    await page.goto("/app");
    await expect(page.getByTestId("login-screen")).toBeVisible();
  });

  test("usuário não autenticado não acessa /dashboard", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/auth$/);
    await expect(page.getByTestId("login-screen")).toBeVisible();
  });

  test("carregamento direto de rota interna sem sessão vai para o login", async ({ page }) => {
    await page.goto("/ordens-servico");
    await expect(page).toHaveURL(/\/auth$/);
    await expect(page.getByTestId("login-screen")).toBeVisible();
  });

  test("rotas públicas de cadastro, recuperação de senha e checkout carregam", async ({ page }) => {
    await page.goto("/cadastro-empresa");
    await expect(page.getByRole("heading", { name: /Cadastre sua empresa/ })).toBeVisible();

    await page.goto("/reset-password");
    await expect(page.getByText("Informe seu email para receber o link de recuperação")).toBeVisible();

    await page.goto("/checkout/token-teste");
    await expect(page.getByText("Pagamento seguro da assinatura")).toBeVisible();
  });
});

test.describe("Site público em www.livreos.net", () => {
  test.use({
    baseURL: "http://www.livreos.net:8080",
    launchOptions: { args: [HOST_RESOLVER_ARGS] },
  });

  test("raiz / abre a landing page", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("landing-page")).toBeVisible();
  });

  test("/landing continua funcionando", async ({ page }) => {
    await page.goto("/landing");
    await expect(page.getByTestId("landing-page")).toBeVisible();
  });

  test("botões de login apontam para https://app.livreos.net/auth", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("landing-login-link")).toHaveAttribute("href", "https://app.livreos.net/auth");
    await expect(page.getByTestId("landing-hero-login")).toHaveAttribute("href", "https://app.livreos.net/auth");
    await expect(page.getByTestId("landing-footer-login")).toHaveAttribute("href", "https://app.livreos.net/auth");
  });

  test("botões de cadastro apontam para o fluxo público existente", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("landing-signup-link")).toHaveAttribute("href", "/cadastro-empresa");
    await expect(page.getByTestId("landing-hero-signup")).toHaveAttribute("href", "/cadastro-empresa");
    await expect(page.getByTestId("landing-footer-signup")).toHaveAttribute("href", "/cadastro-empresa");
  });

  test("landing não consulta tabelas de tenant", async ({ page }) => {
    const restRequests: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("/rest/v1/")) restRequests.push(request.url());
    });

    await page.goto("/");
    await expect(page.getByTestId("landing-page")).toBeVisible();
    await page.waitForTimeout(800);

    const tenantRequests = restRequests.filter((url) => !url.includes("/rest/v1/subscription_plans"));
    expect(tenantRequests).toEqual([]);
  });

  test("/login redireciona para o login no subdomínio do app", async ({ page }) => {
    await page.route("https://app.livreos.net/**", (route) =>
      route.fulfill({ status: 200, contentType: "text/html", body: APP_PLACEHOLDER_HTML }),
    );
    await page.goto("/login");
    await expect(page).toHaveURL("https://app.livreos.net/auth");
  });

  test("/app redireciona para o sistema no subdomínio do app", async ({ page }) => {
    await page.route("https://app.livreos.net/**", (route) =>
      route.fulfill({ status: 200, contentType: "text/html", body: APP_PLACEHOLDER_HTML }),
    );
    await page.goto("/app");
    await expect(page).toHaveURL("https://app.livreos.net/");
  });

  test("rota autenticada no domínio público redireciona para o app", async ({ page }) => {
    await page.route("https://app.livreos.net/**", (route) =>
      route.fulfill({ status: 200, contentType: "text/html", body: APP_PLACEHOLDER_HTML }),
    );
    await page.goto("/dashboard");
    await expect(page).toHaveURL("https://app.livreos.net/dashboard");
  });

  test("rotas públicas de cadastro, recuperação de senha e checkout continuam acessíveis", async ({ page }) => {
    await page.goto("/cadastro-empresa");
    await expect(page.getByRole("heading", { name: /Cadastre sua empresa/ })).toBeVisible();

    await page.goto("/reset-password");
    await expect(page.getByText("Informe seu email para receber o link de recuperação")).toBeVisible();

    await page.goto("/checkout/token-teste");
    await expect(page.getByText("Pagamento seguro da assinatura")).toBeVisible();
  });
});

test.describe("Sistema em app.livreos.net", () => {
  test.use({
    baseURL: "http://app.livreos.net:8080",
    launchOptions: { args: [HOST_RESOLVER_ARGS] },
  });

  test("raiz / abre o login quando não há sessão", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("login-screen")).toBeVisible();
  });

  test("/auth abre o login", async ({ page }) => {
    await page.goto("/auth");
    await expect(page.getByTestId("login-screen")).toBeVisible();
  });

  test("/login redireciona para /auth", async ({ page }) => {
    await page.goto("/login");
    await expect(page).toHaveURL(/\/auth$/);
    await expect(page.getByTestId("login-screen")).toBeVisible();
  });

  test("usuário não autenticado não acessa o dashboard", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/auth$/);
    await expect(page.getByTestId("login-screen")).toBeVisible();
  });

  test("login inválido exibe erro e permanece no login", async ({ page }) => {
    await page.goto("/auth");
    await page.getByLabel(/Email/).fill("usuario.invalido@example.com");
    await page.getByLabel(/Senha/).fill("senha-incorreta-123");
    await page.getByTestId("login-submit").click();

    await expect(
      page.getByText(/Email ou senha incorretos|Erro ao fazer login/).first(),
    ).toBeVisible({ timeout: 20000 });
    await expect(page).toHaveURL(/\/auth$/);
  });

  test("recuperação de senha continua funcionando", async ({ page }) => {
    await page.goto("/reset-password");
    await expect(page.getByText("Informe seu email para receber o link de recuperação")).toBeVisible();
    await expect(page.getByLabel(/Email/)).toBeVisible();
  });
});

const E2E_EMAIL = process.env.E2E_USER_EMAIL;
const E2E_PASSWORD = process.env.E2E_USER_PASSWORD;

test.describe("Fluxo autenticado em app.livreos.net", () => {
  test.use({
    baseURL: "http://app.livreos.net:8080",
    launchOptions: { args: [HOST_RESOLVER_ARGS] },
  });

  test.skip(
    !E2E_EMAIL || !E2E_PASSWORD,
    "Defina E2E_USER_EMAIL e E2E_USER_PASSWORD para rodar os testes autenticados.",
  );

  test("login válido abre o dashboard, rota interna direta carrega e logout volta ao login", async ({ page }) => {
    await page.goto("/auth");
    await page.getByLabel(/Email/).fill(E2E_EMAIL!);
    await page.getByLabel(/Senha/).fill(E2E_PASSWORD!);
    await page.getByTestId("login-submit").click();

    await expect(page).toHaveURL(/\/(dashboard|admin\/dashboard)/, { timeout: 30000 });

    // Carregamento direto de uma rota interna autenticada.
    await page.goto("/ordens-servico");
    await expect(page).not.toHaveURL(/\/auth$/);

    // Logout pelo menu da conta.
    await page.getByRole("button", { name: "Menu da conta" }).click();
    await page.getByText("Sair", { exact: true }).click();
    await expect(page).toHaveURL(/\/auth$/);
    await expect(page.getByTestId("login-screen")).toBeVisible();
  });
});

test.describe("Landing no celular", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("botões de login e cadastro ficam visíveis em tela de celular", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("landing-page")).toBeVisible();
    await expect(page.getByTestId("landing-hero-login")).toBeVisible();
    await expect(page.getByTestId("landing-hero-signup")).toBeVisible();
    await expect(page.getByTestId("landing-footer-login")).toBeVisible();
    await expect(page.getByTestId("landing-footer-signup")).toBeVisible();
  });
});
