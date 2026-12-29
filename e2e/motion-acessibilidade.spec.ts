import { test, expect } from "@playwright/test";

/**
 * Motion acessível: com prefers-reduced-motion, a tela de login abre normal
 * e nenhuma animação longa segura o usuário (duração praticamente zero).
 */
test("login abre com movimento reduzido e sem animação longa", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/auth");
  await expect(page.getByTestId("login-screen")).toBeVisible();

  const durations = await page.evaluate(() => {
    const el = document.querySelector("[data-testid='login-screen']");
    if (!el) return [];
    return getComputedStyle(el).animationDuration.split(",").map((d) => parseFloat(d));
  });
  for (const duration of durations) {
    expect(duration).toBeLessThan(0.05);
  }
});
