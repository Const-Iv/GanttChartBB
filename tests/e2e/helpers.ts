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

export type QaWorkspaceHandle = {
  projectId: string | null;
  projectName: string;
  createdByQa: boolean;
};

const extractProjectIdFromUrl = (urlString: string): string | null => {
  const match = urlString.match(/\/p\/([^/]+)\//);
  if (!match || !match[1]) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
};

export const openProjectWorkspace = async (page: Page): Promise<QaWorkspaceHandle> => {
  await page.goto("/gant/", { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { name: "Проекты" })).toBeVisible();
  const projectName = `QA project ${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const createButton = await firstVisible(page.getByRole("button", { name: "Новый проект" }));
  if (!createButton) {
    throw new Error("Не удалось найти кнопку «Новый проект» на экране проектов.");
  }
  await createButton.click();
  await page.getByPlaceholder("Введите название").fill(projectName);
  await page.getByRole("button", { name: "Создать" }).click();

  await expect(page.getByRole("button", { name: "Гант", exact: true })).toBeVisible({ timeout: 20_000 });
  return {
    projectId: extractProjectIdFromUrl(page.url()),
    projectName,
    createdByQa: true,
  };
};

const resolveCleanupOrigins = (): string[] => {
  const candidates = new Set<string>();
  const rawOrigins = [
    process.env.QA_BACKEND_ORIGIN ?? "",
    process.env.QA_BASE_URL ?? "",
    "http://localhost:4000",
    "http://127.0.0.1:4000",
  ];

  rawOrigins
    .join(",")
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0)
    .forEach((entry) => {
      try {
        const withScheme = /^https?:\/\//i.test(entry) ? entry : `https://${entry}`;
        candidates.add(new URL(withScheme).origin);
      } catch {
        // ignore invalid candidates from env and continue with defaults
      }
    });

  return [...candidates];
};

const resolveCleanupUrls = (projectId: string): string[] => {
  const encodedProjectId = encodeURIComponent(projectId);
  const urls = new Set<string>();
  resolveCleanupOrigins().forEach((origin) => {
    urls.add(`${origin}/api/projects/${encodedProjectId}`);
    urls.add(`${origin}/gant/api/projects/${encodedProjectId}`);
  });
  return [...urls];
};

export const cleanupQaWorkspace = async (page: Page, workspace: QaWorkspaceHandle): Promise<void> => {
  if (!workspace.createdByQa || !workspace.projectId) {
    return;
  }

  const cleanupUrls = resolveCleanupUrls(workspace.projectId);
  const errors: string[] = [];

  for (const url of cleanupUrls) {
    try {
      const response = await page.request.delete(url);
      if (response.ok() || response.status() === 404) {
        return;
      }
      errors.push(`${url} -> HTTP ${response.status()}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      errors.push(`${url} -> ${message}`);
    }
  }

  throw new Error(
    `Не удалось удалить временный QA-проект "${workspace.projectId}" после теста: ${errors.join("; ")}`
  );
};

export const withQaWorkspace = async <T>(
  page: Page,
  run: (workspace: QaWorkspaceHandle) => Promise<T>,
): Promise<T> => {
  const workspace = await openProjectWorkspace(page);
  let runError: unknown = null;
  let result: T | null = null;

  try {
    result = await run(workspace);
  } catch (error) {
    runError = error;
  }

  let cleanupError: unknown = null;
  try {
    await cleanupQaWorkspace(page, workspace);
  } catch (error) {
    cleanupError = error;
  }

  if (cleanupError) {
    const cleanupMessage = cleanupError instanceof Error ? cleanupError.message : String(cleanupError);
    if (runError) {
      const runMessage = runError instanceof Error ? runError.message : String(runError);
      throw new Error(`Тест упал: ${runMessage}. Дополнительно cleanup упал: ${cleanupMessage}`);
    }
    throw cleanupError;
  }

  if (runError) {
    throw runError;
  }

  return result as T;
};

export const openTasksTab = async (page: Page) => {
  await page.getByRole("button", { name: "Задачи" }).first().click();
  await expect(page.getByRole("heading", { name: "Задачи" })).toBeVisible();
};

export const openGanttTab = async (page: Page) => {
  await page.getByRole("button", { name: "Гант", exact: true }).first().click();
  await expect(page.getByRole("button", { name: "Старт", exact: true })).toBeVisible({ timeout: 60_000 });
};

export const openTimelineTab = async (page: Page) => {
  await page.getByRole("button", { name: "Таймлайн", exact: true }).first().click();
  await expect(page.getByText(/Плоский таймлайн/)).toBeVisible({ timeout: 60_000 });
};

const ensureTasksForSegmentSmoke = async (page: Page) => {
  const rows = getTaskRowsWithSegments(page);
  if ((await rows.count()) > 0) return;

  await page.getByRole("button", { name: "Гант", exact: true }).first().click();
  await expect(page.getByRole("button", { name: "Старт", exact: true })).toBeVisible({ timeout: 30_000 });

  const groupColorInputs = page.locator('input[title="Изменить цвет группы"]');
  if ((await groupColorInputs.count()) === 0) {
    const addGroupButton = page.getByRole("button", { name: /Добавить группу/i }).first();
    await expect(addGroupButton).toBeVisible({ timeout: 10_000 });
    await addGroupButton.click();
    await expect(groupColorInputs.first()).toBeVisible({ timeout: 10_000 });
  }

  await page.evaluate(() => {
    const selectors = [
      'button[title="Добавить задачу (Alt — эпик)"]',
      'button[title="Вставить (Alt — эпик)"]',
    ];
    for (const selector of selectors) {
      const button = document.querySelector(selector);
      if (button instanceof HTMLButtonElement) {
        button.click();
        return;
      }
    }
  });

  await openTasksTab(page);
  await expect
    .poll(async () => getTaskRowsWithSegments(page).count(), { timeout: 15_000 })
    .toBeGreaterThan(0);
};

export const expandFirstTaskSegments = async (page: Page) => {
  try {
    await ensureTasksForSegmentSmoke(page);
  } catch {
    return false;
  }
  const rows = getTaskRowsWithSegments(page);
  const count = await rows.count();
  for (let index = 0; index < count; index += 1) {
    const row = rows.nth(index);
    const toggle = await firstVisible(row.getByRole("button", { name: SEGMENT_TOGGLE_LABEL }));
    if (!toggle) continue;
    const label = await toggle.innerText();
    if (extractSegmentsCount(label) <= 0) continue;
    await ensureTaskSegmentsExpandedForRow(row);
    return true;
  }
  return false;
};

export const getFirstTaskWithExpandedSegments = async (page: Page) => {
  await ensureTasksForSegmentSmoke(page);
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
