import { expect, type Page } from "@playwright/test";

export async function acceptCorrections(page: Page) {
  const tab = page.getByRole("button", { name: /^Нужно решение · [1-9]/ });
  if (!(await tab.isVisible())) return;
  await tab.click();
  const review = page.getByRole("region", { name: "Проверка отчёта" });
  const reductions = review.getByLabel("Снятие часов");
  for (const select of await reductions.all()) await select.selectOption("accept");
  const zeros = review.getByRole("checkbox", { name: /^Подтверждаю нулевую ставку/ });
  for (const input of await zeros.all()) await input.check();
  await page.getByRole("button", { name: /^Нужно решение ·/ }).click();
}
export async function applyReview(page: Page) {
  const apply = page.getByRole("button", { name: "Применить импорт", exact: true });
  const error = page.getByTestId("project-import-mutation-error");
  await expect(
    apply.or(error).or(page.getByText("Повтор проверен. Часы и начисления не изменились.", { exact: true })),
  ).toBeVisible({ timeout: 30000 });
  if (await error.isVisible()) throw new Error(await error.innerText());
  if (await apply.isVisible()) {
    await expect(page.getByTestId("hours-import-result")).toContainText("Было → станет");
    await apply.click();
  }
}
