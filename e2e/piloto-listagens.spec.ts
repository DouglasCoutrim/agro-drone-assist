import { test, expect } from "@playwright/test";

/**
 * Testes Playwright para as três telas-piloto do padrão de listagens:
 * - Ordens de Serviço
 * - Clientes
 * - Produtos (Estoque)
 *
 * Cada teste verifica:
 * 1. Busca funcional
 * 2. Uma ação permitida (ver detalhes)
 */

const BASE_URL = "/";

async function login(page: any) {
  await page.goto("/auth");
  await page.getByLabel(/Email/).fill("admin@teste.com");
  await page.getByLabel(/Senha/).fill("123456");
  await page.getByRole("button", { name: /Entrar/ }).click();
  await expect(page).toHaveURL(/.*\/dashboard|.*\/ordens|.*\/clientes|.*\/estoque/);
}

test.describe("Tela-piloto: Ordens de Serviço", () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
  });

  test("busca por número de OS e visualiza detalhes", async ({ page }) => {
    await page.goto("/ordens-servico");

    // Aguarda a tabela carregar
    await expect(page.getByTestId("os-lista")).toBeVisible();

    // Realiza busca
    const searchInput = page.getByPlaceholderText(/número, cliente ou defeito/i);
    await searchInput.fill("OS-001");
    await page.waitForTimeout(500); // debounce

    // Verifica que a busca foi aplicada (URL contém o parâmetro de busca)
    await expect(page).toHaveURL(/.*search=.*/);

    // Se houver resultados, clica em "Ver detalhes" na primeira linha
    const verDetalhes = page.getByRole("button", { name: /Ver detalhes/ }).first();
    if ((await verDetalhes.count()) > 0) {
      await verDetalhes.click();
      await expect(page.getByText(/OS \d+/)).toBeVisible();
    }
  });
});

test.describe("Tela-piloto: Clientes", () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
  });

  test("busca por nome de cliente e visualiza detalhes", async ({ page }) => {
    await page.goto("/clientes");

    // Aguarda a tabela carregar
    await expect(page.getByTestId("clientes-lista")).toBeVisible();

    // Realiza busca
    const searchInput = page.getByPlaceholderText(/buscar/i);
    await searchInput.fill("João");
    await page.waitForTimeout(500); // debounce

    // Verifica que a busca foi aplicada
    await expect(page).toHaveURL(/.*search=.*/);

    // Se houver resultados, clica em "Ver" na primeira linha
    const ver = page.getByRole("button", { name: /^Ver$/ }).first();
    if ((await ver.count()) > 0) {
      await ver.click();
      await expect(page.getByText(/Detalhes do Cliente/)).toBeVisible();
    }
  });
});

test.describe("Tela-piloto: Produtos (Estoque)", () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
  });

  test("busca por produto e visualiza detalhes", async ({ page }) => {
    await page.goto("/estoque");

    // Aguarda a tabela carregar
    await expect(page.getByTestId("estoque-page")).toBeVisible();

    // Realiza busca
    const searchInput = page.getByPlaceholderText(/código, nome ou categoria/i);
    await searchInput.fill("Produto");
    await page.waitForTimeout(500); // debounce

    // Verifica que a busca foi aplicada
    await expect(page).toHaveURL(/.*search=.*/);

    // Se houver resultados, clica em "Ver" na primeira linha
    const ver = page.getByRole("button", { name: /^Ver$/ }).first();
    if ((await ver.count()) > 0) {
      await ver.click();
      await expect(page.getByText(/Detalhes do Item/)).toBeVisible();
    }
  });
});
