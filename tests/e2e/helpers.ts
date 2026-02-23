import { expect, type Locator, type Page } from "@playwright/test";

const firstVisible = async (locator: Locator) => {
  const count = await locator.count();
  for (let index = 0; index < count; index += 1) {
    const candidate = locator.nth(index);
    if (await candidate.isVisible()) {
      return candidate;
    }
  }
  return null;
};

export const openProjectWorkspace = async (page: Page) => {
  await page.goto("/gant/", { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { name: "Проекты" })).toBeVisible();

  const openButton = await firstVisible(page.getByRole("button", { name: /Открыть/i }));
  if (openButton) {
    await openButton.click();
  } else {
    const createButton = page.getByRole("button", { name: "Новый проект" });
    await expect(createButton).toBeVisible();
    await createButton.click();
    await page.getByPlaceholder("Введите название").fill(`QA project ${Date.now()}`);
    await page.getByRole("button", { name: "Создать" }).click();
  }

  await expect(page.getByRole("button", { name: "Гант" })).toBeVisible({ timeout: 20_000 });
};

export const openTasksTab = async (page: Page) => {
  await page.getByRole("button", { name: "Задачи" }).first().click();
  await expect(page.getByRole("heading", { name: "Задачи" })).toBeVisible();
};

export const expandFirstTaskSegments = async (page: Page) => {
  const expandedToggle = page.getByRole("button", { name: /Скрыть \(\d+\)/ }).first();
  if (await expandedToggle.isVisible().catch(() => false)) {
    await expect(page.getByText("Сегмент 1")).toBeVisible();
    return;
  }

  const segmentToggle = page.getByRole("button", { name: /Сегменты \(\d+\)/ }).first();
  await expect(segmentToggle).toBeVisible({ timeout: 30_000 });
  await segmentToggle.click();
  await expect(page.getByText("Сегмент 1")).toBeVisible();
};
