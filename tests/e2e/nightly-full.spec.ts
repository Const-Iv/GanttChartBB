import { expect, test } from "@playwright/test";

import {
  expandFirstTaskSegments,
  openGanttTab,
  openTasksTab,
  withQaWorkspace,
} from "./helpers";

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
    const snapshotMarker = `Nightly ${Date.now()}`;
    const headerControls = page.getByTestId("project-header-control-group");
    const openSaveButton = headerControls.getByRole("button", {
      name: "Сохранить",
      exact: true,
    });
    await expect(openSaveButton).toHaveCount(1);
    await openSaveButton.click();

    const saveDialog = page.getByTestId("save-state-dialog");
    await expect(saveDialog).toBeVisible();
    await saveDialog.getByPlaceholder("Например: Итоги спринта").fill(snapshotMarker);
    await saveDialog.getByTestId("save-state-submit").click();
    await expect(saveDialog.getByRole("status")).toHaveText("Состояние проекта сохранено.");
    await saveDialog.getByRole("button", { name: "Закрыть", exact: true }).click();

    await page.getByTestId("project-tab-timeline").click();
    await expect(page.getByTestId("project-tab-timeline")).toHaveAttribute("aria-pressed", "true");

    const openLoadButton = headerControls.getByRole("button", {
      name: "Загрузить",
      exact: true,
    });
    await expect(openLoadButton).toHaveCount(1);
    await openLoadButton.click();

    const loadDialog = page.getByTestId("load-state-dialog");
    await expect(loadDialog).toBeVisible();
    const savedStateRow = loadDialog.getByTestId("saved-state-row").filter({
      hasText: snapshotMarker,
    });
    await expect(savedStateRow).toHaveCount(1);
    const loadSnapshotButton = savedStateRow.getByRole("button", {
      name: "Загрузить",
      exact: true,
    });
    await expect(loadSnapshotButton).toHaveCount(1);
    await loadSnapshotButton.click();
    await expect(loadDialog).toBeHidden();

    const pendingLoadDialog = page.getByTestId("pending-load-dialog");
    const pendingLoadDialogCount = await pendingLoadDialog.count();
    expect(pendingLoadDialogCount).toBeLessThanOrEqual(1);
    if (pendingLoadDialogCount === 1) {
      await expect(pendingLoadDialog).toBeVisible();
      const continueButton = pendingLoadDialog.getByRole("button", {
        name: "Продолжить",
        exact: true,
      });
      await expect(continueButton).toHaveCount(1);
      await continueButton.click();
      await expect(pendingLoadDialog).toBeHidden();
    }
    await expect(page.getByTestId("project-tab-gantt")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("project-panel-gantt")).toBeVisible();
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
