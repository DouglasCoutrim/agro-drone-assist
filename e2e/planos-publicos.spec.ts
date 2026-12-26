import { test, expect } from "@playwright/test";

test.describe("Planos e recursos públicos (matriz 2027)", () => {
  test("landing mostra os três planos com frase, preço, limites e itens não incluídos", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("landing-page")).toBeVisible();

    const pricing = page.locator("#planos");
    await expect(pricing.getByRole("heading", { name: "Essencial", exact: true })).toBeVisible();
    await expect(pricing.getByRole("heading", { name: "Profissional", exact: true })).toBeVisible();
    await expect(pricing.getByRole("heading", { name: "Escala", exact: true })).toBeVisible();
    await expect(pricing.getByText("Para começar a organizar a empresa.")).toBeVisible();
    await expect(pricing.getByText("Para empresas com equipe, vendas e controle financeiro.")).toBeVisible();
    await expect(pricing.getByText("Para empresas com equipe maior e uma operação mais intensa.")).toBeVisible();
    await expect(pricing.getByText(/Não inclui:/).first()).toBeVisible();
    await expect(pricing.getByText(/Contratado separadamente:/).first()).toBeVisible();
    await expect(pricing.getByTestId("landing-plan-cta-prata")).toHaveAttribute(
      "href",
      "/cadastro-empresa?plan=prata",
    );
    await expect(pricing.getByRole("link", { name: "Ver todos os recursos" }).first()).toHaveAttribute(
      "href",
      "#comparar",
    );
  });

  test("comparação explica 'Não incluído neste plano' e o módulo de notas fiscais", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Compare os planos recurso por recurso" })).toBeVisible();

    const comparison = page.locator("#comparar");
    await expect(comparison.getByRole("columnheader", { name: "Essencial" })).toBeVisible();
    await expect(comparison.getByRole("columnheader", { name: "Profissional" })).toBeVisible();
    await expect(comparison.getByRole("columnheader", { name: "Escala" })).toBeVisible();
    await expect(comparison.getByText("Não incluído neste plano").first()).toBeVisible();

    await expect(
      page
        .locator("#notas-fiscais")
        .getByText("Até 100 notas fiscais emitidas ou recebidas por mês, para 1 empresa."),
    ).toBeVisible();
  });

  test("glossário explica os recursos sem termos técnicos", async ({ page }) => {
    await page.goto("/");
    const glossary = page.locator("#recursos");
    await expect(glossary.getByRole("heading", { name: "O que cada recurso significa" })).toBeVisible();
    await expect(glossary.getByRole("heading", { name: "Ordens de Serviço", exact: true })).toBeVisible();
    await expect(glossary.getByRole("heading", { name: "Notas fiscais", exact: true })).toBeVisible();
    await expect(
      glossary.getByText("Cadastre pessoas e empresas, telefone, e-mail, endereço e histórico de relacionamento."),
    ).toBeVisible();
  });

  test("cadastro abre com o plano escolhido e mostra o resumo", async ({ page }) => {
    await page.goto("/cadastro-empresa?plan=prata");
    const summary = page.getByTestId("signup-plan-summary");
    await expect(summary).toBeVisible();
    await expect(summary).toContainText("Você escolheu o plano Profissional.");
    await expect(summary).toContainText("Valor: R$ 149,90 por mês.");
    await expect(summary).toContainText("Inclui: 5 pessoas da equipe e até 100 Ordens de Serviço por mês.");
    await expect(summary).toContainText("Teste inicial: 7 dias sem cartão.");
  });

  test("landing não anuncia recursos ainda não validados", async ({ page }) => {
    await page.goto("/");
    const pricingText = (await page.locator("#planos").innerText()).toLowerCase();
    expect(pricingText).not.toContain("os ilimitadas");
    expect(pricingText).not.toContain("api rest");
    expect(pricingText).not.toContain("white label");
    expect(pricingText).not.toContain("white-label");
  });
});
