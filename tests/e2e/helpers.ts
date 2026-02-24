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

const SEGMENT_TOGGLE_LABEL = /(?:Сегменты|Скрыть) \(\d+\)/;

const getTaskRowsWithSegments = (page: Page) =>
  page.locator(
    "xpath=//tbody/tr[.//button[contains(normalize-space(.), 'Сегменты (') or contains(normalize-space(.), 'Скрыть (')]]"
  );

const getTaskNameInput = (row: Locator) => row.locator("td").first().locator("input[type='text']").first();

const getTaskSegmentsDetailsRow = (row: Locator) => row.locator("xpath=following-sibling::tr[1]");

const getTaskId = async (row: Locator) => {
  const taskId = await row.getAttribute("data-task-id");
  if (!taskId) {
    return null;
  }
  return taskId;
};

const extractSegmentsCount = (toggleLabel: string) => {
  const match = toggleLabel.match(/\((\d+)\)/);
  if (!match) return 0;
  return Number.parseInt(match[1], 10) || 0;
};

const ensureTaskSegmentsExpandedForRow = async (row: Locator) => {
  const hideToggle = row.getByRole("button", { name: /Скрыть \(\d+\)/ }).first();
  if (await hideToggle.isVisible().catch(() => false)) {
    await expect(getTaskSegmentsDetailsRow(row).getByText("Сегмент 1")).toBeVisible();
    return;
  }

  const showToggle = row.getByRole("button", { name: /Сегменты \(\d+\)/ }).first();
  await expect(showToggle).toBeVisible({ timeout: 30_000 });
  await showToggle.click();
  await expect(getTaskSegmentsDetailsRow(row).getByText("Сегмент 1")).toBeVisible();
};

const findTaskRowById = async (page: Page, taskId: string) => {
  const row = page.locator(`tbody tr[data-task-id='${taskId}']`).first();
  await expect(row).toBeVisible({ timeout: 30_000 });
  return row;
};

const isTaskNameMatch = (actualName: string, expectedName: string) => {
  const actual = actualName.trim().toLowerCase();
  const expected = expectedName.trim().toLowerCase();
  if (!actual || !expected) return false;
  return actual === expected || actual.includes(expected) || expected.includes(actual);
};

const findTaskRowByName = async (page: Page, taskName: string) => {
  const rows = getTaskRowsWithSegments(page);
  const count = await rows.count();
  for (let index = 0; index < count; index += 1) {
    const row = rows.nth(index);
    const nameInput = getTaskNameInput(row);
    if (!(await nameInput.isVisible().catch(() => false))) continue;
    const value = await nameInput.inputValue();
    if (isTaskNameMatch(value, taskName)) {
      return row;
    }
  }
  throw new Error(`Не найдена строка задачи для имени "${taskName}"`);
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

  await expect(page.getByRole("button", { name: "Гант", exact: true })).toBeVisible({ timeout: 20_000 });
};

export const openTasksTab = async (page: Page) => {
  await page.getByRole("button", { name: "Задачи" }).first().click();
  await expect(page.getByRole("heading", { name: "Задачи" })).toBeVisible();
};

export const expandFirstTaskSegments = async (page: Page) => {
  const rows = getTaskRowsWithSegments(page);
  const count = await rows.count();
  for (let index = 0; index < count; index += 1) {
    const row = rows.nth(index);
    const toggle = await firstVisible(row.getByRole("button", { name: SEGMENT_TOGGLE_LABEL }));
    if (!toggle) continue;
    const label = await toggle.innerText();
    if (extractSegmentsCount(label) <= 0) continue;
    await ensureTaskSegmentsExpandedForRow(row);
    return;
  }
  throw new Error("Не найдена задача с сегментами для раскрытия");
};

export const getFirstTaskWithExpandedSegments = async (page: Page) => {
  const rows = getTaskRowsWithSegments(page);
  const count = await rows.count();
  for (let index = 0; index < count; index += 1) {
    const row = rows.nth(index);
    const toggle = await firstVisible(row.getByRole("button", { name: SEGMENT_TOGGLE_LABEL }));
    if (!toggle) continue;
    const label = await toggle.innerText();
    if (extractSegmentsCount(label) <= 0) continue;
    await ensureTaskSegmentsExpandedForRow(row);
    const taskId = await getTaskId(row);
    if (!taskId) continue;
    const taskName = await getTaskNameInput(row).inputValue();
    return { taskId, taskName: taskName.trim() };
  }
  throw new Error("Не найдена задача с сегментами");
};

export const getSegmentMetricInputsForTask = async (page: Page, taskId: string) => {
  const row = await findTaskRowById(page, taskId);
  await ensureTaskSegmentsExpandedForRow(row);
  const detailsRow = getTaskSegmentsDetailsRow(row);
  const loadInput = detailsRow.locator("input[title='Ручные часы сегмента']").first();
  const unitInput = detailsRow.locator("input[title='Ручные единицы сегмента']").first();
  await expect(loadInput).toBeVisible();
  await expect(unitInput).toBeVisible();
  return { loadInput, unitInput };
};

export const getSegmentMetricInputsForTaskName = async (page: Page, taskName: string) => {
  const row = await findTaskRowByName(page, taskName);
  await ensureTaskSegmentsExpandedForRow(row);
  const detailsRow = getTaskSegmentsDetailsRow(row);
  const loadInputs = detailsRow.locator("input[title='Ручные часы сегмента']");
  const unitInputs = detailsRow.locator("input[title='Ручные единицы сегмента']");
  await expect(loadInputs.first()).toBeVisible();
  await expect(unitInputs.first()).toBeVisible();
  return { loadInputs, unitInputs };
};
