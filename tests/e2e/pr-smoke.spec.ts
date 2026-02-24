import { expect, test, type Locator } from "@playwright/test";

import {
  expandFirstTaskSegments,
  getSegmentMetricInputsForTaskName,
  openProjectWorkspace,
  openTasksTab,
} from "./helpers";

const normalizeDecimal = (value: string) => value.trim().replace(/\s+/g, "");

const readInputValues = (locator: Locator) =>
  locator.evaluateAll((elements) =>
    elements.map((element) => {
      if (element instanceof HTMLInputElement) {
        return element.value;
      }
      return "";
    }),
  );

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

  await page.getByRole("button", { name: "Гант", exact: true }).first().click();
  await expect(page.getByRole("button", { name: "Старт", exact: true })).toBeVisible({ timeout: 60_000 });
  const ganttBar = page.locator("[data-gantt-bar='true']:visible").first();
  await expect(ganttBar).toBeVisible({ timeout: 60_000 });
  const ganttTaskName = (await ganttBar.locator("span").first().innerText()).trim();
  await ganttBar.click();

  await expect(page.getByText("Редактирование сегмента")).toBeVisible();
  await page.getByPlaceholder("например, 8").fill("7.5");
  await page.getByPlaceholder("например, 2").fill("1.5");
  await page.getByRole("button", { name: "Сохранить" }).click();
  await expect(page.getByText("Редактирование сегмента")).toBeHidden();

  await openTasksTab(page);
  const { loadInputs, unitInputs } = await getSegmentMetricInputsForTaskName(page, ganttTaskName);

  await expect
    .poll(async () => (await readInputValues(loadInputs)).map(normalizeDecimal))
    .toContain("7,5");
  await expect
    .poll(async () => (await readInputValues(unitInputs)).map(normalizeDecimal))
    .toContain("1,5");
});
