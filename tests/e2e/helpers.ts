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

export const openGanttTab = async (page: Page) => {
  await page.getByRole("button", { name: "Гант" }).first().click();
  await expect(page.getByRole("button", { name: "Старт", exact: true })).toBeVisible({ timeout: 60_000 });
};

export const expandFirstTaskSegments = async (page: Page) => {
  const expandedToggle = page.getByRole("button", { name: /Скрыть \(\d+\)/ }).first();
  const expandedVisible = await expandedToggle
    .waitFor({ state: "visible", timeout: 1_500 })
    .then(() => true)
    .catch(() => false);
  if (expandedVisible) {
    try {
      await expect(page.getByText("Сегмент 1")).toBeVisible({ timeout: 20_000 });
    } catch {
      return false;
    }
    return true;
  }

  const segmentToggle = page.getByRole("button", { name: /Сегменты \(\d+\)/ }).first();
  const segmentVisible = await segmentToggle
    .waitFor({ state: "visible", timeout: 1_500 })
    .then(() => true)
    .catch(() => false);
  if (!segmentVisible) {
    return false;
  }
  await segmentToggle.click();
  try {
    await expect(page.getByText("Сегмент 1")).toBeVisible({ timeout: 20_000 });
  } catch {
    return false;
  }
  return true;
};
