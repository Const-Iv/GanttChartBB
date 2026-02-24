import { expect, test } from "@playwright/test";

import { openProjectWorkspace } from "./helpers";

const formatDateInput = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

test("Nightly: segment drag/drop + dependency controls", async ({ page }) => {
  await openProjectWorkspace(page);

  await expect(page.getByRole("button", { name: "Старт", exact: true })).toBeVisible({ timeout: 60_000 });
  const draggableBars = page.locator("[data-gantt-bar='true'].cursor-grab:visible");
  const firstBar =
    (await draggableBars.count()) > 0
      ? draggableBars.first()
      : page.locator("[data-gantt-bar='true']:visible").first();
  await expect(firstBar).toBeVisible({ timeout: 60_000 });
  const before = await firstBar.boundingBox();
  if (!before) {
    throw new Error("Не удалось определить позицию первой полосы Ганта.");
  }

  await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
  await page.mouse.down();
  await page.mouse.move(before.x + before.width / 2 + 42, before.y + before.height / 2, {
    steps: 10,
  });
  await page.mouse.up();
  await expect(page.getByText("Редактирование сегмента")).toBeHidden();

  const dependencyButton = page.getByRole("button", { name: /Dep:\s*\d+/ }).first();
  if (await dependencyButton.isVisible().catch(() => false)) {
    await dependencyButton.click();
    const dependencyPanel = page.getByText("Зависимости (Тип + Lag)");
    await expect(dependencyPanel).toBeVisible();

    const firstCheckbox = page.locator("input[type='checkbox']").nth(0);
    if (await firstCheckbox.isVisible().catch(() => false)) {
      if (!(await firstCheckbox.isChecked())) {
        await firstCheckbox.click();
      }
    }

    const lagInput = page.locator("input[type='number']").first();
    if (await lagInput.isVisible().catch(() => false)) {
      await lagInput.fill("1");
      await lagInput.press("Tab");
    }
  }
});

test("Nightly: inline start-date edit and jump-to-date button", async ({ page }) => {
  await openProjectWorkspace(page);

  await expect(page.getByRole("button", { name: "Старт", exact: true })).toBeVisible({ timeout: 60_000 });
  const startDateInput = page.getByTestId("gantt-task-start-date-input").first();
  await expect(startDateInput).toBeVisible({ timeout: 60_000 });
  const taskId = await startDateInput.getAttribute("data-task-id");
  if (!taskId) {
    throw new Error("Не удалось получить data-task-id для поля даты старта.");
  }

  const scrollContainer = page.getByTestId("gantt-scroll-container");
  await expect(scrollContainer).toBeVisible();
  const scrollBefore = await scrollContainer.evaluate((element) => element.scrollLeft);

  const currentValue = await startDateInput.inputValue();
  const currentDate = new Date(`${currentValue}T00:00:00`);
  if (!currentValue || Number.isNaN(currentDate.getTime())) {
    throw new Error(`Некорректная дата старта: "${currentValue}"`);
  }
  currentDate.setDate(currentDate.getDate() + 14);
  await startDateInput.fill(formatDateInput(currentDate));
  await startDateInput.press("Tab");

  const scrollAfterDateChange = await scrollContainer.evaluate((element) => element.scrollLeft);
  expect(Math.abs(scrollAfterDateChange - scrollBefore)).toBeLessThanOrEqual(1);

  const jumpButton = page.locator(
    `[data-testid='gantt-task-jump-button'][data-task-id='${taskId}']`
  ).first();
  await expect(jumpButton).toBeVisible();
  await jumpButton.click();

  await expect
    .poll(async () => scrollContainer.evaluate((element) => element.scrollLeft))
    .toBeGreaterThan(scrollAfterDateChange + 1);
});

test("Nightly: save/load snapshot flow", async ({ page }) => {
  await openProjectWorkspace(page);

  await page.getByRole("button", { name: "Save" }).first().click();
  const saveDialog = page.getByText("Сохранить состояние");
  await expect(saveDialog).toBeVisible();
  await page.getByPlaceholder("Например: Итоги спринта").fill(`Nightly ${Date.now()}`);
  await page.locator("div:has-text('Сохранить состояние') button:has-text('Save')").first().click();
  await page.getByRole("button", { name: "Закрыть" }).first().click();

  await page.getByRole("button", { name: "Load" }).first().click();
  const loadDialog = page.getByText("Загрузить состояние");
  await expect(loadDialog).toBeVisible();
  const loadButtons = page.locator("div:has-text('Загрузить состояние') button:has-text('Load')");
  await expect(loadButtons.first()).toBeVisible();
  await loadButtons.first().click();

  await expect(page.getByText("Подтвердить загрузку")).toBeVisible();
  await page.getByRole("button", { name: "Продолжить" }).click();
  await expect(page.getByRole("button", { name: "Гант", exact: true })).toBeVisible();
});

test("Nightly: scenario metrics availability", async ({ page }) => {
  await openProjectWorkspace(page);

  await page.getByRole("button", { name: "Scenarios" }).first().click();
  await expect(page.getByRole("heading", { name: "Сценарии оценки" })).toBeVisible();
  const scenarioNameInput = page.getByPlaceholder("Введите название сценария");
  if (!(await scenarioNameInput.isVisible().catch(() => false))) {
    await page.getByRole("button", { name: "Новый сценарий" }).click();
    await expect(scenarioNameInput).toBeVisible();
  }

  const calculateButton = page.getByRole("button", { name: "Сделать расчёт" }).first();
  if (await calculateButton.isVisible().catch(() => false)) {
    await calculateButton.click();
  }

  await expect(page.getByText("Календ. дни:")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Бюджет:")).toBeVisible({ timeout: 30_000 });
});
