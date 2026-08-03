import { expect, test } from "@playwright/test";

import { expandFirstTaskSegments, openGanttTab, openTasksTab, withQaWorkspace } from "./helpers";

test("Nightly: segment drag/drop + dependency controls", async ({ page }) => {
  await withQaWorkspace(page, async () => {
    await openTasksTab(page);
    const hasSegments = await expandFirstTaskSegments(page);
    if (!hasSegments) {
      test.skip(true, "No segment-enabled tasks are available in current nightly seed.");
    }
    await openGanttTab(page);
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
});

test("Nightly: save/load snapshot flow", async ({ page }) => {
  await withQaWorkspace(page, async () => {
    await page.getByRole("button", { name: "Сохранить" }).first().click();
    const saveDialog = page.getByText("Сохранить состояние");
    await expect(saveDialog).toBeVisible();
    await page.getByPlaceholder("Например: Итоги спринта").fill(`Nightly ${Date.now()}`);
    await page.locator("div:has-text('Сохранить состояние') button:has-text('Сохранить')").first().click();
    await page.getByRole("button", { name: "Закрыть" }).first().click();

    await page.getByRole("button", { name: "Загрузить" }).first().click();
    const loadDialog = page.getByText("Загрузить состояние");
    await expect(loadDialog).toBeVisible();
    const loadButtons = page.locator("div:has-text('Загрузить состояние') button:has-text('Загрузить')");
    await expect(loadButtons.first()).toBeVisible();
    await loadButtons.first().click();

    const continueButton = page.getByRole("button", { name: "Продолжить" });
    if (await continueButton.isVisible().catch(() => false)) {
      await continueButton.click();
    }
    await expect(page.getByRole("button", { name: "Гант" })).toBeVisible();
  });
});

test("Nightly: scenario metrics availability", async ({ page }) => {
  await withQaWorkspace(page, async () => {
    await page.getByRole("button", { name: "Сценарии" }).first().click();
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
});
