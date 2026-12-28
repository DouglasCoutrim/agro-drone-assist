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
      "/cadastro-empresa?plan=prata&ciclo=mensal",
    );
    await expect(pricing.getByRole("link", { name: "Ver todos os recursos" }).first()).toHaveAttribute(
      "href",
      "#comparar",
    );
  });

  test("Escala mostra 50 pessoas da equipe e a oferta de notas fiscais tem valor", async ({ page }) => {
    await page.goto("/");
    const pricing = page.locator("#planos");
    await expect(pricing.getByText("50 pessoas da equipe").first()).toBeVisible();
    await expect(pricing.getByText("Ter 50 pessoas da equipe com acesso")).toBeVisible();

    const comparison = page.locator("#comparar");
    const peopleRow = comparison.getByRole("row", { name: /Pessoas da equipe com acesso/ });
    await expect(peopleRow).toContainText("50");

    await expect(page.getByTestId("notas-fiscais-price")).toHaveText("R$ 79,90/mês por CNPJ");
  });

  test("ciclo mensal, semestral e anual atualiza o valor dos planos", async ({ page }) => {
    await page.goto("/");
    const prataPrice = page.getByTestId("landing-plan-price-prata");

    await expect(prataPrice).toContainText("R$ 99,90");
    await expect(prataPrice).toContainText("/mês");

    await page.getByTestId("landing-cycle-semestral").click();
    await expect(prataPrice).toContainText("R$ 539,46");
    await expect(prataPrice).toContainText("a cada 6 meses");
    await expect(page.getByTestId("landing-plan-equivalent-prata")).toContainText("R$ 89,91/mês");
    await expect(page.getByTestId("landing-plan-cta-prata")).toHaveAttribute(
      "href",
      "/cadastro-empresa?plan=prata&ciclo=semestral",
    );

    await page.getByTestId("landing-cycle-anual").click();
    await expect(prataPrice).toContainText("R$ 959,04");
    await expect(prataPrice).toContainText("por ano");
    await expect(page.getByTestId("landing-plan-equivalent-prata")).toContainText("R$ 79,92/mês");
    await expect(page.getByTestId("landing-plan-cta-prata")).toHaveAttribute(
      "href",
      "/cadastro-empresa?plan=prata&ciclo=anual",
    );
  });

  test("marcar notas fiscais em um plano atualiza o valor e o link do cadastro", async ({ page }) => {
    await page.goto("/");
    const prataPrice = page.getByTestId("landing-plan-price-prata");

    await page.getByTestId("landing-addon-prata").check();
    await expect(prataPrice).toContainText("R$ 179,80");
    await expect(page.getByTestId("landing-plan-cta-prata")).toHaveAttribute(
      "href",
      "/cadastro-empresa?plan=prata&ciclo=mensal&notas_fiscais=1",
    );

    await page.getByTestId("landing-cycle-anual").click();
    await expect(prataPrice).toContainText("R$ 1.917,84");
    await expect(page.getByTestId("landing-plan-equivalent-prata")).toContainText("R$ 159,82/mês");
    await expect(page.getByTestId("landing-plan-cta-prata")).toHaveAttribute(
      "href",
      "/cadastro-empresa?plan=prata&ciclo=anual&notas_fiscais=1",
    );

    await page.getByTestId("landing-addon-prata").uncheck();
    await expect(prataPrice).toContainText("R$ 959,04");
    await expect(page.getByTestId("landing-plan-cta-prata")).toHaveAttribute(
      "href",
      "/cadastro-empresa?plan=prata&ciclo=anual",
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

    const tabs = glossary.getByRole("tab");
    await expect(tabs).toHaveText(["Cadastros e estoque", "Vendas", "Atendimento", "Financeiro", "Gestão"]);
    await expect(
      glossary.getByText("Cadastre pessoas e empresas, telefone, e-mail, endereço e histórico de relacionamento."),
    ).toBeVisible();

    await glossary.getByRole("tab", { name: "Atendimento" }).click();
    await expect(glossary.getByRole("heading", { name: "Ordens de Serviço", exact: true })).toBeVisible();

    await glossary.getByRole("tab", { name: "Gestão" }).click();
    await expect(glossary.getByRole("heading", { name: "Notas fiscais", exact: true })).toBeVisible();
  });

  test("cadastro abre com o plano escolhido e mostra o resumo", async ({ page }) => {
    await page.goto("/cadastro-empresa?plan=prata");
    const summary = page.getByTestId("signup-plan-summary");
    await expect(summary).toBeVisible();
    await expect(summary).toContainText("Você escolheu o plano Profissional.");
    await expect(summary).toContainText("Valor: R$ 99,90 por mês.");
    await expect(summary).toContainText("Inclui: 5 pessoas da equipe e até 100 Ordens de Serviço por mês.");
    await expect(summary).toContainText("Teste inicial: 7 dias sem cartão.");
  });

  test("cadastro reflete ciclo e módulo de notas fiscais vindos da landing", async ({ page }) => {
    await page.goto("/cadastro-empresa?plan=prata&ciclo=semestral&notas_fiscais=1");
    const summary = page.getByTestId("signup-plan-summary");
    await expect(summary).toBeVisible();
    await expect(summary).toContainText("Você escolheu o plano Profissional.");
    await expect(summary).toContainText(
      "Valor: R$ 539,46 a cada 6 meses (equivale a R$ 89,91 por mês).",
    );
    await expect(summary).toContainText("Ciclo: Semestral (10% de desconto no plano).");
    await expect(summary).toContainText("Módulo de notas fiscais: + R$ 79,90 por mês");
    await expect(summary).toContainText(
      "Total com módulo: R$ 1.018,86 a cada 6 meses (equivale a R$ 169,81 por mês).",
    );
  });

  test("cadastro atualiza o valor ao trocar o ciclo e marcar notas fiscais", async ({ page }) => {
    await page.goto("/cadastro-empresa?plan=ouro");
    const summary = page.getByTestId("signup-plan-summary");
    await expect(summary).toContainText("Valor: R$ 199,90 por mês.");

    await page.getByTestId("signup-cycle-anual").click();
    await expect(summary).toContainText("Valor: R$ 1.919,04 por ano (equivale a R$ 159,92 por mês).");

    await page.getByTestId("signup-addon-notas").check();
    await expect(summary).toContainText("Total com módulo: R$ 2.877,84 por ano (equivale a R$ 239,82 por mês).");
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
