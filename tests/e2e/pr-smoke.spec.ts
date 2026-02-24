import { expect, test } from "@playwright/test";

import { expandFirstTaskSegments, openGanttTab, openTasksTab, withQaWorkspace } from "./helpers";

const toNumber = (value: string) => Number.parseFloat(value.replace(",", "."));

test("PR smoke: tasks segments, popup edit, sync check", async ({ page }) => {
  await withQaWorkspace(page, async () => {
    await openTasksTab(page);
    const hasSegments = await expandFirstTaskSegments(page);
    if (!hasSegments) {
      test.skip(true, "No segment-enabled tasks are available in current smoke seed.");
    }

    const progressInput = page
      .locator("tbody tr input[type='number'][min='0'][max='100']")
      .first();
    await expect(progressInput).toBeVisible();
    const progressBefore = await progressInput.inputValue();

    const segmentStatusToggle = page.locator("[role='checkbox'][aria-checked]").first();
    await expect(segmentStatusToggle).toBeVisible();
    const statusBefore = await segmentStatusToggle.getAttribute("aria-checked");
    await segmentStatusToggle.click();
    await expect
      .poll(async () => segmentStatusToggle.getAttribute("aria-checked"))
      .not.toBe(statusBefore);
    await expect.poll(async () => progressInput.inputValue()).not.toBe(progressBefore);

    await openGanttTab(page);
    const ganttBar = page.locator("[data-gantt-bar='true']:visible").first();
    await expect(ganttBar).toBeVisible({ timeout: 60_000 });
    await ganttBar.click();

    await expect(page.getByText("Редактирование сегмента")).toBeVisible();
    await page.getByPlaceholder("например, 8").fill("7.5");
    await page.getByPlaceholder("например, 2").fill("1.5");
    await page.getByRole("button", { name: "Сохранить" }).click();
    await expect(page.getByText("Редактирование сегмента")).toBeHidden();

    await openTasksTab(page);
    const firstLoadInput = page.locator("input[title='Ручные часы сегмента']").first();
    const firstUnitInput = page.locator("input[title='Ручные единицы сегмента']").first();
    if ((await firstLoadInput.count()) === 0 || (await firstUnitInput.count()) === 0) {
      test.skip(true, "Segment rows are unavailable in current smoke seed after gantt step.");
    }
    await expect(firstLoadInput).toBeVisible();
    await expect(firstUnitInput).toBeVisible();

    await expect.poll(async () => toNumber(await firstLoadInput.inputValue())).toBeCloseTo(7.5, 1);
    await expect.poll(async () => toNumber(await firstUnitInput.inputValue())).toBeCloseTo(1.5, 1);
  });
});

test("PR smoke: gantt sticky insert and left column remain clickable after horizontal scroll", async ({ page }) => {
  await withQaWorkspace(page, async () => {
    await openGanttTab(page);

    let ganttScrollLocator = page.locator("[data-gantt-scroll-container='true']");
    if ((await ganttScrollLocator.count()) === 0) {
      ganttScrollLocator = page.locator("div.order-30.flex-1.overflow-auto");
    }
    const ganttScroll = ganttScrollLocator.first();
    await expect(ganttScroll).toBeVisible();

    await ganttScroll.evaluate((node: HTMLElement) => {
      node.scrollLeft = 1600;
    });

    await expect
      .poll(() =>
        ganttScroll.evaluate((node: HTMLElement) => {
          const maxScrollLeft = Math.max(node.scrollWidth - node.clientWidth, 1);
          return node.scrollLeft / maxScrollLeft;
        })
      )
      .toBeGreaterThan(0.6);

    const insertLines = page.locator("[data-gantt-insert-line='true']");
    if ((await insertLines.count()) === 0) {
      await page.getByRole("button", { name: "Добавить группу" }).first().click();
      try {
        await expect.poll(() => insertLines.count(), { timeout: 5_000 }).toBeGreaterThan(0);
      } catch {
        test.skip(true, "No gantt insert lines are available in current smoke seed.");
      }
    }

    const insertLine = insertLines.first();
    await insertLine.hover({ force: true });
    const insertButton = page.locator("[data-gantt-insert-plus='true']").first();
    await expect(insertButton).toBeEnabled();

    const scrollLeftBeforeInsert = await ganttScroll.evaluate((node: HTMLElement) => node.scrollLeft);
    await insertButton.click();
    await expect
      .poll(() => ganttScroll.evaluate((node: HTMLElement) => node.scrollLeft))
      .toBeGreaterThan(scrollLeftBeforeInsert - 24);

    let firstTaskNameTrigger = page.locator("[data-gantt-task-name-trigger='true']").first();
    if ((await firstTaskNameTrigger.count()) === 0) {
      await openTasksTab(page);
      await expandFirstTaskSegments(page);
      await openGanttTab(page);
      firstTaskNameTrigger = page.locator("[data-gantt-task-name-trigger='true']").first();
    }
    await expect(firstTaskNameTrigger).toBeVisible();
    await firstTaskNameTrigger.click();
    await expect(page.locator("[data-gantt-task-name-editor='true']").first()).toBeVisible();
  });
});
