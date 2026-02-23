import { expect, test } from "@playwright/test";

import { expandFirstTaskSegments, openProjectWorkspace, openTasksTab } from "./helpers";

const toNumber = (value: string) => Number.parseFloat(value.replace(",", "."));

test("PR smoke: tasks segments, popup edit, sync check", async ({ page }) => {
  await openProjectWorkspace(page);

  await openTasksTab(page);
  await expandFirstTaskSegments(page);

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

  await page.getByRole("button", { name: "Гант" }).first().click();
  await expect(page.getByRole("button", { name: "Старт", exact: true })).toBeVisible({ timeout: 60_000 });
  const ganttBar = page.locator("[data-gantt-bar='true']:visible").first();
  await expect(ganttBar).toBeVisible({ timeout: 60_000 });
  await ganttBar.click();

  await expect(page.getByText("Редактирование сегмента")).toBeVisible();
  await page.getByPlaceholder("например, 8").fill("7.5");
  await page.getByPlaceholder("например, 2").fill("1.5");
  await page.getByRole("button", { name: "Сохранить" }).click();
  await expect(page.getByText("Редактирование сегмента")).toBeHidden();

  await openTasksTab(page);
  await expandFirstTaskSegments(page);

  const firstLoadInput = page.locator("input[title='Ручные часы сегмента']").first();
  const firstUnitInput = page.locator("input[title='Ручные единицы сегмента']").first();
  await expect(firstLoadInput).toBeVisible();
  await expect(firstUnitInput).toBeVisible();

  await expect.poll(async () => toNumber(await firstLoadInput.inputValue())).toBeCloseTo(7.5, 1);
  await expect.poll(async () => toNumber(await firstUnitInput.inputValue())).toBeCloseTo(1.5, 1);
});
