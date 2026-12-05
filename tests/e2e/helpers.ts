import fs from "node:fs";
import path from "node:path";
import { expect, request, type APIRequestContext, type Locator, type Page } from "@playwright/test";

import {
  assertQaWorkspaceSafety,
  createQaProjectId,
  createQaProjectName,
  isQaProjectId,
  isQaProjectName,
} from "../../scripts/qa-project-policy.mjs";

type ProjectTabId = "gantt" | "timeline" | "tasks" | "budget" | "planning";

const PROJECT_PANEL_TEST_IDS: Record<ProjectTabId, string> = {
  gantt: "project-panel-gantt",
  timeline: "project-panel-timeline",
  tasks: "project-panel-tasks",
  budget: "project-panel-budget",
  planning: "project-panel-planning",
};

const buildProjectTabUrl = (page: Page, tabId: ProjectTabId) => {
  const url = new URL(page.url());
  url.searchParams.set("tab", tabId);
  return url.toString();
};

const buildCanonicalProjectUrl = (page: Page) => {
  const url = new URL(page.url());
  url.searchParams.delete("new");
  url.searchParams.delete("name");
  return url.toString();
};

const waitForProjectWorkspaceReady = async (
  page: Page,
  options?: { expectProjectRoute?: boolean },
) => {
  if (options?.expectProjectRoute) {
    await page.waitForURL(/\/p\/[^/]+\/(?:\?.*)?$/, { timeout: 60_000 });
  }
  await page.waitForLoadState("domcontentloaded");
  await page.waitForTimeout(1200);
  await expect(page.getByTestId("project-app-loading")).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByTestId("project-app-ready")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("project-tab-gantt")).toBeVisible({ timeout: 15_000 });
};

const clickByTestIdWithRetry = async (page: Page, testId: string, targetLabel: string) => {
  let lastError: unknown = null;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const locator = page.getByTestId(testId);
    try {
      await waitForProjectWorkspaceReady(page);
      await expect(locator).toBeVisible({ timeout: 15_000 });
      await locator.click({ timeout: 5_000 });
      return;
    } catch (error) {
      lastError = error;
      try {
        await waitForProjectWorkspaceReady(page);
        await page.evaluate((targetTestId) => {
          const element = document.querySelector(`[data-testid="${targetTestId}"]`);
          if (!(element instanceof HTMLElement)) {
            throw new Error(`Element not found for test id ${targetTestId}`);
          }
          element.click();
        }, testId);
        return;
      } catch (fallbackError) {
        lastError = fallbackError;
      }
      if (attempt === 3) break;
      await page.waitForTimeout(250 * attempt);
    }
  }

  const details = lastError instanceof Error ? lastError.message : String(lastError);
  throw new Error(`Не удалось нажать ${targetLabel}: ${details}`);
};

const openProjectTab = async (page: Page, tabId: ProjectTabId) => {
  await waitForProjectWorkspaceReady(page, { expectProjectRoute: true });
  const tabTestId = `project-tab-${tabId}`;
  const tabButton = page.getByTestId(tabTestId);
  const targetPanel = page.getByTestId(PROJECT_PANEL_TEST_IDS[tabId]);
  const isAlreadyActive =
    (await tabButton.getAttribute("aria-pressed").catch(() => null)) === "true" &&
    (await targetPanel.isVisible().catch(() => false));
  if (!isAlreadyActive) {
    await page.goto(buildProjectTabUrl(page, tabId), { waitUntil: "domcontentloaded" });
  }
  await waitForProjectWorkspaceReady(page, { expectProjectRoute: true });
  await expect(tabButton).toHaveAttribute("aria-pressed", "true");
  await expect(targetPanel).toBeVisible({ timeout: 60_000 });
};

export type QaWorkspaceHandle = {
  projectId: string | null;
  projectName: string;
  createdByQa: boolean;
};

const resolveQaBackendOrigin = () => {
  const origin = process.env.QA_BACKEND_ORIGIN?.trim();
  if (!origin) {
    throw new Error("QA_BACKEND_ORIGIN is required for isolated project-state seeding.");
  }
  return origin.replace(/\/+$/g, "");
};

const buildQaStateUrl = (projectId: string) =>
  `${resolveQaBackendOrigin()}/api/state?projectId=${encodeURIComponent(projectId)}`;

const resolveQaCredentials = () => {
  const username = process.env.QA_AUTH_USERNAME?.trim();
  const password = process.env.QA_AUTH_PASSWORD;
  if (!username || !password) {
    throw new Error("QA_AUTH_USERNAME and QA_AUTH_PASSWORD are required for authenticated QA.");
  }
  return { username, password };
};

export const authenticateQaApiContext = async (apiContext: APIRequestContext) => {
  const { username, password } = resolveQaCredentials();
  const response = await apiContext.post(`${resolveQaBackendOrigin()}/api/auth/login`, {
    data: { username, password },
    // The shared HTTP agent can reuse a server-closed idle socket. Retry only ECONNRESET.
    maxRetries: 1,
  });
  if (!response.ok()) {
    throw new Error(`QA API authentication failed with HTTP ${response.status()}.`);
  }
};

const authenticateQaPageContext = async (page: Page) => {
  const { username, password } = resolveQaCredentials();
  const response = await page.request.post(`${resolveQaBackendOrigin()}/api/auth/login`, {
    data: { username, password },
  });
  if (!response.ok()) {
    throw new Error(`QA browser authentication failed with HTTP ${response.status()}.`);
  }
};

const authenticateQaPageIfNeeded = async (page: Page) => {
  const loginScreen = page.getByTestId("auth-login-screen");
  const authenticatedControl = page.getByTestId("auth-logout");
  const projectsHeading = page.getByRole("heading", { name: "Проекты", exact: true });
  const projectApp = page.getByTestId("project-app-ready");
  await expect.poll(async () => {
    const visibility = await Promise.all([
      loginScreen.isVisible().catch(() => false),
      authenticatedControl.isVisible().catch(() => false),
      projectsHeading.isVisible().catch(() => false),
      projectApp.isVisible().catch(() => false),
    ]);
    return visibility.some(Boolean);
  }, { timeout: 15_000 }).toBe(true);

  if (!(await loginScreen.isVisible().catch(() => false))) return;
  const { username, password } = resolveQaCredentials();
  await page.getByLabel("Логин").fill(username);
  await page.getByLabel("Пароль").fill(password);
  await page.getByRole("button", { name: "Войти" }).click();
  await expect(loginScreen).toHaveCount(0, { timeout: 15_000 });
  await expect(authenticatedControl).toBeVisible({ timeout: 15_000 });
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

const isProdQaRun = () => process.env.QA_E2E_MODE === "prod";

const registerCreatedQaWorkspace = (workspace: QaWorkspaceHandle) => {
  const registryPath = process.env.QA_CREATED_PROJECTS_FILE?.trim();
  if (!registryPath || !workspace.createdByQa || !workspace.projectId) {
    return;
  }
  fs.mkdirSync(path.dirname(registryPath), { recursive: true });
  fs.appendFileSync(registryPath, `${workspace.projectId}\n`, "utf8");
};

const assertManagedProdQaWorkspace = (workspace: QaWorkspaceHandle) => {
  if (!isProdQaRun()) {
    return;
  }
  if (!workspace.createdByQa || !workspace.projectId) {
    throw new Error("Prod QA smoke must use a dedicated managed QA workspace with a known projectId.");
  }
  if (!isQaProjectId(workspace.projectId)) {
    throw new Error(`Prod QA workspace must use a managed QA project id, got "${workspace.projectId}".`);
  }
  if (!isQaProjectName(workspace.projectName)) {
    throw new Error(`Prod QA workspace must use a managed QA project name, got "${workspace.projectName}".`);
  }
};

export const openProjectWorkspace = async (page: Page): Promise<QaWorkspaceHandle> => {
  assertQaWorkspaceSafety({
    baseUrl: process.env.QA_BASE_URL,
    qaDbPath: process.env.QA_E2E_DB_PATH ?? null,
  });
  await page.goto("/gant/", { waitUntil: "domcontentloaded" });
  await authenticateQaPageIfNeeded(page);
  await expect(page.getByRole("heading", { name: "Проекты", exact: true })).toBeVisible();
  const projectName = createQaProjectName();
  const createButton = page.getByRole("button", { name: "Новый проект", exact: true });
  await expect(createButton).toHaveCount(1);
  await createButton.click();
  const newProjectDialog = page.getByTestId("new-project-dialog");
  await expect(newProjectDialog).toBeVisible();
  await newProjectDialog.getByPlaceholder("Введите название").fill(projectName);
  const createProjectButton = newProjectDialog.getByRole("button", { name: "Создать", exact: true });
  await expect(createProjectButton).toHaveCount(1);
  await createProjectButton.click();

  await waitForProjectWorkspaceReady(page);
  await expect(page.getByTestId("project-tab-gantt")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("project-panel-gantt")).toBeVisible({ timeout: 20_000 });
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

const resolveProjectApiCollectionUrls = (): string[] => {
  const urls = new Set<string>();
  resolveCleanupOrigins().forEach((origin) => {
    urls.add(`${origin}/api/projects`);
    urls.add(`${origin}/gant/api/projects`);
  });
  return [...urls];
};

export const cleanupQaWorkspace = async (page: Page, workspace: QaWorkspaceHandle): Promise<void> => {
  if (!workspace.createdByQa || !workspace.projectId) {
    return;
  }

  const cleanupUrls = resolveCleanupUrls(workspace.projectId);
  const errors: string[] = [];
  const apiContext = await request.newContext({
    ignoreHTTPSErrors: true,
  });

  try {
    await authenticateQaApiContext(apiContext);
    for (const url of cleanupUrls) {
      try {
        const response = await apiContext.delete(url);
        if (response.ok() || response.status() === 404) {
          return;
        }
        errors.push(`${url} -> HTTP ${response.status()}`);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        errors.push(`${url} -> ${message}`);
      }
    }
  } finally {
    await apiContext.dispose();
  }

  throw new Error(
    `Не удалось удалить временный QA-проект "${workspace.projectId}" после теста: ${errors.join("; ")}`
  );
};

export const withQaWorkspace = async <T>(
  page: Page,
  run: (workspace: QaWorkspaceHandle) => Promise<T>,
): Promise<T> => {
  if (isProdQaRun()) {
    throw new Error("Prod QA smoke must create the workspace via API and must not mutate UI-created or existing projects.");
  }
  await authenticateQaPageContext(page);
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

export const createQaWorkspaceViaApi = async (
  apiContext: APIRequestContext,
): Promise<QaWorkspaceHandle> => {
  assertQaWorkspaceSafety({
    baseUrl: process.env.QA_BASE_URL,
    qaDbPath: process.env.QA_E2E_DB_PATH ?? null,
  });
  await authenticateQaApiContext(apiContext);

  const projectId = createQaProjectId();
  const projectName = createQaProjectName();
  const payload = {
    id: projectId,
    name: projectName,
    startDate: new Date().toISOString(),
  };
  const errors: string[] = [];

  for (const projectApiUrl of resolveProjectApiCollectionUrls()) {
    const response = await apiContext.post(projectApiUrl, {
      data: payload,
    });
    if (response.ok()) {
      return {
        projectId,
        projectName,
        createdByQa: true,
      };
    }

    const responseBody = await response
      .text()
      .then((text) => text.slice(0, 200))
      .catch(() => "");
    errors.push(`${projectApiUrl} -> HTTP ${response.status()} ${responseBody}`.trim());
  }

  throw new Error(`Не удалось создать QA-проект через API: ${errors.join("; ")}`);
};

export const withQaWorkspaceViaApi = async <T>(
  page: Page,
  apiContext: APIRequestContext,
  run: (workspace: QaWorkspaceHandle) => Promise<T>,
): Promise<T> => {
  const workspace = await createQaWorkspaceViaApi(apiContext);
  assertManagedProdQaWorkspace(workspace);
  registerCreatedQaWorkspace(workspace);
  await authenticateQaPageContext(page);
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
  await openGanttTab(page);
};

export const openGanttTab = async (page: Page) => {
  await openProjectTab(page, "gantt");
  await expect(page.getByRole("button", { name: "Старт", exact: true })).toBeVisible({ timeout: 60_000 });
};

export const openTimelineTab = async (page: Page) => {
  await openProjectTab(page, "timeline");
  await expect(page.getByTestId("project-panel-timeline")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("timeline-toolbar-primary-row")).toBeVisible({ timeout: 60_000 });
};

export const openBudgetTab = async (page: Page) => {
  await openProjectTab(page, "budget");
  await expect(page.getByRole("heading", { name: "Бюджет", exact: true })).toBeVisible();
};

export const uploadCsvToHiddenInput = async (
  page: Page,
  testId: string,
  fileName: string,
  csvText: string,
) => {
  await page.getByTestId(testId).setInputFiles({
    name: fileName,
    mimeType: "text/csv",
    buffer: Buffer.from(csvText, "utf-8"),
  });
};

export const switchProjectTabForQa = async (
  page: Page,
  workspace: QaWorkspaceHandle,
  activeTab: ProjectTabId,
) => {
  if (!workspace.projectId) {
    throw new Error("Невозможно переключить вкладку без projectId.");
  }
  await openProjectTab(page, activeTab);
};

export const openCanonicalProjectWorkspace = async (page: Page) => {
  await page.goto(buildCanonicalProjectUrl(page), { waitUntil: "domcontentloaded" });
  await waitForProjectWorkspaceReady(page, { expectProjectRoute: true });
};

export const openQaWorkspaceRoute = async (
  page: Page,
  workspace: QaWorkspaceHandle,
  tabId: ProjectTabId = "gantt",
) => {
  if (!workspace.projectId) {
    throw new Error("Невозможно открыть QA-проект без projectId.");
  }
  const targetUrl = `/gant/p/${encodeURIComponent(workspace.projectId)}/?tab=${tabId}`;
  await page.goto(targetUrl, { waitUntil: "domcontentloaded" });
  await authenticateQaPageIfNeeded(page);
  await waitForProjectWorkspaceReady(page, { expectProjectRoute: true });
};

export const clickGanttAddGroup = async (page: Page) => {
  await openGanttTab(page);
  await clickByTestIdWithRetry(page, "gantt-add-group", "кнопку «Добавить группу»");
  await waitForProjectWorkspaceReady(page);
  await expect(page.locator('input[title="Изменить цвет группы"]').first()).toBeVisible({ timeout: 30_000 });
};

export const seedTimelineHelicopterQaState = async (
  apiContext: APIRequestContext,
  workspace: QaWorkspaceHandle,
) => {
  if (!workspace.projectId) {
    throw new Error("Невозможно подготовить QA state без projectId.");
  }

  const stateUrl = buildQaStateUrl(workspace.projectId);
  const loadResponse = await apiContext.get(stateUrl);
  expect(loadResponse.ok()).toBe(true);
  const payload = (await loadResponse.json()) as {
    state?: Record<string, unknown>;
    viewState?: Record<string, unknown> | null;
  };

  if (!payload.state || typeof payload.state !== "object") {
    throw new Error("Не удалось загрузить state QA-проекта для seed.");
  }

  const state = payload.state as Record<string, unknown>;
  const projectStartDate =
    typeof state.projectStartDate === "string" && state.projectStartDate.length > 0
      ? state.projectStartDate
      : "2026-04-01";

  const seededState = {
    ...state,
    groups: [
      {
        id: "qa-group-1",
        name: "QA Group 1",
        color: "#FFD200",
        isCollapsed: false,
        order: 0,
      },
    ],
    resources: [
      {
        id: "qa-resource-1",
        firstName: "QA",
        lastName: "Resource",
        nickname: "",
        telegramTag: "",
        roleId: null,
        color: "#FFD200",
        maxUnits: 40,
        hourlyRate: 1000,
        isActive: true,
      },
    ],
    resourceLoads: [
      {
        id: "qa-load-1",
        resourceId: "qa-resource-1",
        effectiveDate: projectStartDate,
        maxUnits: 40,
      },
    ],
    resourceCalendars: [
      {
        resourceId: "qa-resource-1",
        workingDays: [1, 2, 3, 4, 5],
        workingHoursPerDay: 8,
        exceptions: [],
      },
    ],
    tasksData: [
      {
        id: "qa-epic-1",
        name: "QA Epic 1",
        startDate: projectStartDate,
        duration: 3,
        dependencies: [],
        status: "todo",
        groupId: "qa-group-1",
        parentId: null,
        isParent: true,
        isMilestone: false,
        isCollapsed: false,
        level: 0,
        order: 0,
        progress: 40,
      },
      {
        id: "qa-task-1",
        name: "QA Task 1",
        startDate: projectStartDate,
        duration: 2,
        dependencies: [],
        status: "todo",
        groupId: "qa-group-1",
        parentId: "qa-epic-1",
        isParent: false,
        isMilestone: false,
        isCollapsed: false,
        level: 1,
        order: 1,
        work: 8,
        progress: 25,
      },
    ],
    assignments: [
      {
        taskId: "qa-task-1",
        resourceId: "qa-resource-1",
        units: 100,
        actualHours: 0,
      },
    ],
  };

  const saveResponse = await apiContext.put(stateUrl, {
    data: {
      state: seededState,
      viewState: payload.viewState ?? null,
    },
  });
  expect(saveResponse.ok()).toBe(true);
};

export const seedDrawerActionsQaState = async (
  apiContext: APIRequestContext,
  workspace: QaWorkspaceHandle,
) => {
  if (!workspace.projectId) {
    throw new Error("Невозможно подготовить QA state без projectId.");
  }

  const stateUrl = buildQaStateUrl(workspace.projectId);
  const loadResponse = await apiContext.get(stateUrl);
  expect(loadResponse.ok()).toBe(true);
  const payload = (await loadResponse.json()) as {
    state?: Record<string, unknown>;
    viewState?: Record<string, unknown> | null;
  };

  if (!payload.state || typeof payload.state !== "object") {
    throw new Error("Не удалось загрузить state QA-проекта для seed.");
  }

  const state = payload.state as Record<string, unknown>;
  const projectStartDate =
    typeof state.projectStartDate === "string" && state.projectStartDate.length > 0
      ? state.projectStartDate
      : "2026-04-01";

  const seededState = {
    ...state,
    groups: [
      {
        id: "qa-group-drawer",
        name: "QA Drawer Group",
        color: "#FFD200",
        isCollapsed: false,
        order: 0,
      },
    ],
    tasksData: [
      {
        id: "qa-drawer-root-leaf",
        name: "QA Root Leaf",
        startDate: projectStartDate,
        duration: 2,
        dependencies: [],
        status: "todo",
        groupId: "qa-group-drawer",
        parentId: null,
        isParent: false,
        isMilestone: false,
        isCollapsed: false,
        level: 0,
        order: 0,
        progress: 0,
      },
    ],
  };

  const saveResponse = await apiContext.put(stateUrl, {
    data: {
      state: seededState,
      viewState: payload.viewState ?? null,
    },
  });
  expect(saveResponse.ok()).toBe(true);
};

export const seedDrawerRegressionQaState = async (
  apiContext: APIRequestContext,
  workspace: QaWorkspaceHandle,
) => {
  if (!workspace.projectId) {
    throw new Error("Невозможно подготовить QA state без projectId.");
  }

  const stateUrl = buildQaStateUrl(workspace.projectId);
  const loadResponse = await apiContext.get(stateUrl);
  expect(loadResponse.ok()).toBe(true);
  const payload = (await loadResponse.json()) as {
    state?: Record<string, unknown>;
    viewState?: Record<string, unknown> | null;
  };

  if (!payload.state || typeof payload.state !== "object") {
    throw new Error("Не удалось загрузить state QA-проекта для seed.");
  }

  const state = payload.state as Record<string, unknown>;
  const projectStartDate =
    typeof state.projectStartDate === "string" && state.projectStartDate.length > 0
      ? state.projectStartDate
      : "2026-04-01";

  const seededState = {
    ...state,
    groups: [
      {
        id: "qa-group-regression",
        name: "QA Regression Group",
        color: "#FFD200",
        isCollapsed: false,
        order: 0,
      },
    ],
    tasksData: [
      {
        id: "qa-regression-root-leaf",
        name: "QA Regression Root Leaf",
        startDate: projectStartDate,
        duration: 2,
        dependencies: [],
        status: "todo",
        groupId: "qa-group-regression",
        parentId: null,
        isParent: false,
        isMilestone: false,
        isCollapsed: false,
        level: 0,
        order: 0,
        progress: 0,
        segments: [
          {
            id: "segment-qa-regression-root-leaf-1",
            startDate: projectStartDate,
            duration: 2,
            status: "todo",
          },
        ],
      },
      {
        id: "qa-regression-root-epic",
        name: "QA Regression Root Epic",
        startDate: projectStartDate,
        duration: 3,
        dependencies: [],
        status: "in-progress",
        groupId: "qa-group-regression",
        parentId: null,
        isParent: true,
        isMilestone: false,
        isCollapsed: false,
        level: 0,
        order: 1,
        progress: 40,
        segments: [
          {
            id: "segment-qa-regression-root-epic-1",
            startDate: projectStartDate,
            duration: 3,
            status: "in-progress",
          },
        ],
      },
      {
        id: "qa-regression-child",
        name: "QA Regression Child",
        startDate: projectStartDate,
        duration: 1,
        dependencies: [],
        status: "todo",
        groupId: "qa-group-regression",
        parentId: "qa-regression-root-epic",
        isParent: false,
        isMilestone: false,
        isCollapsed: false,
        level: 1,
        order: 0,
        progress: 0,
        segments: [
          {
            id: "segment-qa-regression-child-1",
            startDate: projectStartDate,
            duration: 1,
            status: "todo",
          },
        ],
      },
    ],
  };

  const saveResponse = await apiContext.put(stateUrl, {
    data: {
      state: seededState,
      viewState: payload.viewState ?? null,
    },
  });
  expect(saveResponse.ok()).toBe(true);
};

export const seedTaskBulkDuplicateQaState = async (
  apiContext: APIRequestContext,
  workspace: QaWorkspaceHandle,
) => {
  if (!workspace.projectId) {
    throw new Error("Невозможно подготовить QA state без projectId.");
  }

  const stateUrl = buildQaStateUrl(workspace.projectId);
  const loadResponse = await apiContext.get(stateUrl);
  expect(loadResponse.ok()).toBe(true);
  const payload = (await loadResponse.json()) as {
    state?: Record<string, unknown>;
    viewState?: Record<string, unknown> | null;
  };

  if (!payload.state || typeof payload.state !== "object") {
    throw new Error("Не удалось загрузить state QA-проекта для seed.");
  }

  const state = payload.state as Record<string, unknown>;
  const projectStartDate =
    typeof state.projectStartDate === "string" && state.projectStartDate.length > 0
      ? state.projectStartDate
      : "2026-04-01";

  const seededState = {
    ...state,
    groups: [
      {
        id: "qa-group-duplicate",
        name: "QA Duplicate Group",
        color: "#FFD200",
        isCollapsed: false,
        order: 0,
      },
    ],
    resources: [
      {
        id: "qa-resource-source",
        firstName: "Анна",
        lastName: "Исходная",
        nickname: "",
        telegramTag: "",
        roleId: null,
        color: "#FFD200",
        maxUnits: 40,
        hourlyRate: 1000,
        isActive: true,
      },
      {
        id: "qa-resource-copy-1",
        firstName: "Борис",
        lastName: "Копия",
        nickname: "",
        telegramTag: "",
        roleId: null,
        color: "#F59E0B",
        maxUnits: 40,
        hourlyRate: 1000,
        isActive: true,
      },
      {
        id: "qa-resource-copy-2",
        firstName: "Вера",
        lastName: "Копия",
        nickname: "",
        telegramTag: "",
        roleId: null,
        color: "#10B981",
        maxUnits: 40,
        hourlyRate: 1000,
        isActive: true,
      },
      {
        id: "qa-resource-inactive",
        firstName: "Игорь",
        lastName: "Инактив",
        nickname: "",
        telegramTag: "",
        roleId: null,
        color: "#9CA3AF",
        maxUnits: 40,
        hourlyRate: 1000,
        isActive: false,
      },
    ],
    resourceLoads: [
      {
        id: "qa-load-source",
        resourceId: "qa-resource-source",
        effectiveDate: projectStartDate,
        maxUnits: 40,
      },
      {
        id: "qa-load-copy-1",
        resourceId: "qa-resource-copy-1",
        effectiveDate: projectStartDate,
        maxUnits: 40,
      },
      {
        id: "qa-load-copy-2",
        resourceId: "qa-resource-copy-2",
        effectiveDate: projectStartDate,
        maxUnits: 40,
      },
      {
        id: "qa-load-inactive",
        resourceId: "qa-resource-inactive",
        effectiveDate: projectStartDate,
        maxUnits: 40,
      },
    ],
    resourceCalendars: [
      {
        resourceId: "qa-resource-source",
        workingDays: [1, 2, 3, 4, 5],
        workingHoursPerDay: 8,
        exceptions: [],
      },
      {
        resourceId: "qa-resource-copy-1",
        workingDays: [1, 2, 3, 4, 5],
        workingHoursPerDay: 8,
        exceptions: [],
      },
      {
        resourceId: "qa-resource-copy-2",
        workingDays: [1, 2, 3, 4, 5],
        workingHoursPerDay: 8,
        exceptions: [],
      },
      {
        resourceId: "qa-resource-inactive",
        workingDays: [1, 2, 3, 4, 5],
        workingHoursPerDay: 8,
        exceptions: [],
      },
    ],
    epicTemplates: [
      {
        id: "qa-epic-template",
        name: "QA Template 2026",
        tasks: [
          { id: "qa-template-task-1", title: "QA Template Task 16:9", taskTypeId: null },
          { id: "qa-template-task-2", title: "QA Template Review 2", taskTypeId: null },
        ],
      },
    ],
    tasksData: [
      {
        id: "qa-duplicate-leaf",
        name: "QA Duplicate Leaf",
        startDate: projectStartDate,
        duration: 2,
        dependencies: [],
        status: "todo",
        groupId: "qa-group-duplicate",
        parentId: null,
        isParent: false,
        isMilestone: false,
        isCollapsed: false,
        level: 0,
        order: 0,
        taskTypeId: null,
        work: 8,
        assignedResources: ["qa-resource-source"],
        progress: 0,
      },
      {
        id: "qa-duplicate-epic",
        name: "4.1.4 QA Duplicate Epic 2026",
        startDate: projectStartDate,
        duration: 3,
        dependencies: [],
        status: "todo",
        groupId: "qa-group-duplicate",
        parentId: null,
        isParent: true,
        isMilestone: false,
        isCollapsed: false,
        level: 0,
        order: 1,
        progress: 0,
      },
      {
        id: "qa-duplicate-epic-child-inactive",
        name: "4.1.4 QA Child 16:9 2026",
        startDate: projectStartDate,
        duration: 2,
        dependencies: [],
        status: "done",
        groupId: "qa-group-duplicate",
        parentId: "qa-duplicate-epic",
        isParent: false,
        isMilestone: false,
        isCollapsed: false,
        level: 1,
        order: 0,
        taskTypeId: null,
        work: 8,
        assignedResources: ["qa-resource-inactive"],
        progress: 50,
        actualStart: projectStartDate,
      },
      {
        id: "qa-duplicate-epic-child-active",
        name: "4.1.4 QA Review 2",
        startDate: projectStartDate,
        duration: 1,
        dependencies: [
          { predecessorId: "qa-duplicate-epic-child-inactive", type: "FS", lag: 0 },
          { predecessorId: "qa-duplicate-leaf", type: "SS", lag: 1 },
        ],
        status: "in-progress",
        groupId: "qa-group-duplicate",
        parentId: "qa-duplicate-epic",
        isParent: false,
        isMilestone: false,
        isCollapsed: false,
        level: 1,
        order: 1,
        taskTypeId: null,
        assignedResources: ["qa-resource-source", "qa-resource-copy-2"],
        progress: 25,
      },
    ],
    assignments: [
      {
        taskId: "qa-duplicate-leaf",
        resourceId: "qa-resource-source",
        units: 80,
        actualHours: 0,
      },
      {
        taskId: "qa-duplicate-epic-child-inactive",
        resourceId: "qa-resource-inactive",
        units: 70,
        actualHours: 4,
        actualDaily: { [projectStartDate]: 4 },
      },
      {
        taskId: "qa-duplicate-epic-child-active",
        resourceId: "qa-resource-source",
        units: 80,
        actualHours: 2,
      },
      {
        taskId: "qa-duplicate-epic-child-active",
        resourceId: "qa-resource-copy-2",
        units: 60,
        actualHours: 1,
      },
    ],
  };

  const saveResponse = await apiContext.put(stateUrl, {
    data: {
      state: seededState,
      viewState: payload.viewState ?? null,
    },
  });
  expect(saveResponse.ok()).toBe(true);
};

export const seedEpicAssigneeReplacementQaState = async (
  apiContext: APIRequestContext,
  workspace: QaWorkspaceHandle,
) => {
  await seedTaskBulkDuplicateQaState(apiContext, workspace);
  if (!workspace.projectId) throw new Error("Невозможно подготовить QA state без projectId.");

  const stateUrl = buildQaStateUrl(workspace.projectId);
  const loadResponse = await apiContext.get(stateUrl);
  expect(loadResponse.ok()).toBe(true);
  const payload = (await loadResponse.json()) as {
    state?: Record<string, unknown>;
    viewState?: Record<string, unknown> | null;
  };
  if (!payload.state || typeof payload.state !== "object") {
    throw new Error("Не удалось загрузить state QA-проекта для replacement seed.");
  }

  const state = payload.state as Record<string, unknown>;
  const projectStartDate = typeof state.projectStartDate === "string" ? state.projectStartDate : "2026-04-01";
  const tasksData = Array.isArray(state.tasksData) ? state.tasksData : [];
  const assignments = Array.isArray(state.assignments) ? state.assignments : [];
  const replacementTasks = [
    {
      id: "qa-replace-safe",
      name: "QA Replace Safe",
      startDate: projectStartDate,
      duration: 1,
      dependencies: [],
      status: "todo",
      groupId: "qa-group-duplicate",
      parentId: "qa-duplicate-epic",
      isParent: false,
      isMilestone: false,
      isCollapsed: false,
      level: 1,
      order: 2,
      taskTypeId: null,
      assignedResources: ["qa-resource-source"],
      progress: 0,
    },
    {
      id: "qa-replace-done",
      name: "QA Replace Done",
      startDate: projectStartDate,
      duration: 1,
      dependencies: [],
      status: "done",
      groupId: "qa-group-duplicate",
      parentId: "qa-duplicate-epic",
      isParent: false,
      isMilestone: false,
      isCollapsed: false,
      level: 1,
      order: 3,
      taskTypeId: null,
      assignedResources: ["qa-resource-source"],
      progress: 100,
    },
    {
      id: "qa-replace-conflict",
      name: "QA Replace Conflict",
      startDate: projectStartDate,
      duration: 1,
      dependencies: [],
      status: "in-progress",
      groupId: "qa-group-duplicate",
      parentId: "qa-duplicate-epic",
      isParent: false,
      isMilestone: false,
      isCollapsed: false,
      level: 1,
      order: 4,
      taskTypeId: null,
      assignedResources: ["qa-resource-source", "qa-resource-copy-1"],
      progress: 20,
    },
  ];
  const replacementAssignments = [
    { taskId: "qa-replace-safe", resourceId: "qa-resource-source", units: 75, actualHours: 0 },
    { taskId: "qa-replace-done", resourceId: "qa-resource-source", units: 55, actualHours: 0 },
    { taskId: "qa-replace-conflict", resourceId: "qa-resource-source", units: 65, actualHours: 0 },
    { taskId: "qa-replace-conflict", resourceId: "qa-resource-copy-1", units: 35, actualHours: 0 },
  ];

  const saveResponse = await apiContext.put(stateUrl, {
    data: {
      state: {
        ...state,
        tasksData: [...tasksData, ...replacementTasks],
        assignments: [...assignments, ...replacementAssignments],
      },
      viewState: payload.viewState ?? null,
    },
  });
  expect(saveResponse.ok()).toBe(true);
};

export const seedScenarioOptimizerQaState = async (
  apiContext: APIRequestContext,
  workspace: QaWorkspaceHandle,
) => {
  if (!workspace.projectId) {
    throw new Error("Невозможно подготовить QA state без projectId.");
  }

  const stateUrl = buildQaStateUrl(workspace.projectId);
  const loadResponse = await apiContext.get(stateUrl);
  expect(loadResponse.ok()).toBe(true);
  const payload = (await loadResponse.json()) as {
    state?: Record<string, unknown>;
    viewState?: Record<string, unknown> | null;
  };

  if (!payload.state || typeof payload.state !== "object") {
    throw new Error("Не удалось загрузить state QA-проекта для scenario optimizer seed.");
  }

  const state = payload.state as Record<string, unknown>;
  const projectStartDate =
    typeof state.projectStartDate === "string" && state.projectStartDate.length > 0
      ? state.projectStartDate
      : "2026-04-01";
  const roleId = "qa-role-design";
  const taskTypeId = "qa-task-type-design";
  const workNormId = "qa-work-norm-design";
  const expensiveResourceId = "qa-resource-expensive";
  const cheapResourceId = "qa-resource-cheap";

  const seededState = {
    ...state,
    projectStartDate,
    roles: [
      {
        id: roleId,
        name: "QA Дизайн",
        color: "#F59E0B",
      },
    ],
    taskTypes: [
      {
        id: taskTypeId,
        name: "QA дизайн-задача",
        preferredRoleIds: [roleId],
        defaultUnits: 1,
      },
    ],
    workNorms: [
      {
        id: workNormId,
        taskTypeId,
        unitCount: 1,
        minutesPerUnit: 60,
      },
    ],
    resources: [
      {
        id: expensiveResourceId,
        firstName: "Exp",
        lastName: "Designer",
        nickname: "",
        telegramTag: "",
        roleId,
        color: "#EF4444",
        maxUnits: 40,
        hourlyRate: 120,
        isActive: true,
      },
      {
        id: cheapResourceId,
        firstName: "Cheap",
        lastName: "Designer",
        nickname: "",
        telegramTag: "",
        roleId,
        color: "#10B981",
        maxUnits: 40,
        hourlyRate: 40,
        isActive: true,
      },
    ],
    resourceRates: [
      {
        id: "qa-rate-expensive",
        resourceId: expensiveResourceId,
        effectiveDate: projectStartDate,
        hourlyRate: 120,
      },
      {
        id: "qa-rate-cheap",
        resourceId: cheapResourceId,
        effectiveDate: projectStartDate,
        hourlyRate: 40,
      },
    ],
    resourceLoads: [
      {
        id: "qa-load-expensive",
        resourceId: expensiveResourceId,
        effectiveDate: projectStartDate,
        maxUnits: 40,
      },
      {
        id: "qa-load-cheap",
        resourceId: cheapResourceId,
        effectiveDate: projectStartDate,
        maxUnits: 40,
      },
    ],
    resourceCalendars: [
      {
        resourceId: expensiveResourceId,
        workingDays: [1, 2, 3, 4, 5],
        workingHoursPerDay: 8,
        exceptions: [],
      },
      {
        resourceId: cheapResourceId,
        workingDays: [1, 2, 3, 4, 5],
        workingHoursPerDay: 8,
        exceptions: [],
      },
    ],
    serviceExpenses: [],
  };

  const saveResponse = await apiContext.put(stateUrl, {
    data: {
      state: seededState,
      viewState: {
        ...(payload.viewState ?? {}),
        activeTab: "scenarios",
      },
    },
  });
  expect(saveResponse.ok()).toBe(true);

  const scenarioResponse = await apiContext.post(
    `${resolveQaBackendOrigin()}/api/scenarios?projectId=${encodeURIComponent(workspace.projectId)}`,
    {
      data: {
        name: "QA Optimizer Source",
        startDate: projectStartDate,
        catalog: null,
        calculatedSchedule: null,
        planningConstraint: {
          mode: "none",
          cycleBudget: null,
          targetDeadline: null,
          cycleSource: "project_reporting_periods",
          includeServices: true,
          activeBlockLimitPerResource: 2,
          interchangeableRoleIds: [],
        },
        lines: [
          {
            id: "qa-scenario-line-1",
            taskTypeId,
            units: 80,
            assignments: [{ resourceId: expensiveResourceId }],
            dependencies: [],
            title: "QA дорогая строка 1",
          },
          {
            id: "qa-scenario-line-2",
            taskTypeId,
            units: 80,
            assignments: [{ resourceId: expensiveResourceId }],
            dependencies: [],
            title: "QA дорогая строка 2",
          },
        ],
      },
    }
  );
  expect(scenarioResponse.ok()).toBe(true);
  const scenarioPayload = (await scenarioResponse.json()) as { scenario?: { id?: string } };
  const scenarioId = scenarioPayload.scenario?.id;
  if (!scenarioId) {
    throw new Error("Scenario optimizer seed не вернул scenario id.");
  }
  return {
    scenarioId,
    expensiveResourceId,
    cheapResourceId,
  };
};

export const seedDrawerMoveQaState = async (
  apiContext: APIRequestContext,
  workspace: QaWorkspaceHandle,
  startDay?: string,
) => {
  if (!workspace.projectId) {
    throw new Error("Невозможно подготовить QA state без projectId.");
  }

  const stateUrl = buildQaStateUrl(workspace.projectId);
  const loadResponse = await apiContext.get(stateUrl);
  expect(loadResponse.ok()).toBe(true);
  const payload = (await loadResponse.json()) as {
    state?: Record<string, unknown>;
    viewState?: Record<string, unknown> | null;
  };

  if (!payload.state || typeof payload.state !== "object") {
    throw new Error("Не удалось загрузить state QA-проекта для seed.");
  }

  const state = payload.state as Record<string, unknown>;
  const projectStartDate =
    startDay ?? (typeof state.projectStartDate === "string" && state.projectStartDate.length > 0
      ? state.projectStartDate
      : "2026-04-01");

  const seededState = {
    ...state,
    projectStartDate,
    groups: [
      {
        id: "qa-group-source",
        name: "QA Source Group",
        color: "#FFD200",
        isCollapsed: false,
        order: 0,
      },
      {
        id: "qa-group-target",
        name: "QA Target Group",
        color: "#E5E7EB",
        isCollapsed: false,
        order: 1,
      },
    ],
    tasksData: [
      {
        id: "qa-source-epic",
        name: "QA Source Epic",
        startDate: projectStartDate,
        duration: 2,
        dependencies: [],
        status: "todo",
        groupId: "qa-group-source",
        parentId: null,
        isParent: true,
        isMilestone: false,
        isCollapsed: false,
        level: 0,
        order: 0,
        progress: 0,
      },
      {
        id: "qa-target-epic",
        name: "QA Target Epic",
        startDate: projectStartDate,
        duration: 2,
        dependencies: [],
        status: "todo",
        groupId: "qa-group-target",
        parentId: null,
        isParent: true,
        isMilestone: false,
        isCollapsed: false,
        level: 0,
        order: 0,
        progress: 0,
      },
      {
        id: "qa-moving-leaf",
        name: "QA Moving Leaf",
        startDate: projectStartDate,
        duration: 1,
        dependencies: [],
        status: "todo",
        groupId: "qa-group-source",
        parentId: "qa-source-epic",
        isParent: false,
        isMilestone: false,
        isCollapsed: false,
        level: 1,
        order: 0,
        progress: 0,
        segments: [
          {
            id: "segment-qa-moving-leaf-1",
            startDate: projectStartDate,
            duration: 1,
            status: "todo",
          },
        ],
      },
    ],
  };

  const saveResponse = await apiContext.put(stateUrl, {
    data: {
      state: seededState,
      viewState: payload.viewState ?? null,
    },
  });
  expect(saveResponse.ok()).toBe(true);
};

const openTaskDrawerForRow = async (page: Page, row: Locator) => {
  const taskId = await row.getAttribute("data-task-row-id");
  if (!taskId) {
    throw new Error("Не удалось определить taskId для строки Ганта.");
  }
  const drawer = page.getByTestId("task-drawer");
  const isAlreadyOpen =
    (await drawer.isVisible().catch(() => false)) &&
    (await drawer.getAttribute("data-task-id").catch(() => null)) === taskId;
  if (isAlreadyOpen) {
    return taskId;
  }
  await row.hover({ force: true });
  const settingsButton = row.locator("[data-task-settings-button='true']").first();
  await expect(settingsButton).toBeVisible({ timeout: 30_000 });
  await settingsButton.evaluate(el => el.scrollIntoView({block: "center", inline: "nearest", behavior: "instant"}));
  await settingsButton.click();
  await expect(drawer).toBeVisible({ timeout: 30_000 });
  await expect(drawer).toHaveAttribute("data-task-id", taskId);
  return taskId;
};

export const openTaskDrawerForTaskId = async (page: Page, taskId: string) => {
  await openGanttTab(page);
  const row = page.locator(`[data-task-row-id='${taskId}']`).first();
  await expect(row).toBeVisible({ timeout: 30_000 });
  await openTaskDrawerForRow(page, row);
};

export const closeTaskDrawer = async (page: Page) => {
  const drawer = page.getByTestId("task-drawer");
  const isVisible = await drawer.isVisible().catch(() => false);
  if (!isVisible) {
    return;
  }
  await drawer.locator("[data-task-drawer-close='true']").click();
  await expect(drawer).toBeHidden({ timeout: 30_000 });
};

const ensureTasksForSegmentSmoke = async (page: Page) => {
  await openGanttTab(page);

  const rows = page.locator("[data-task-row-id]");
  const count = await rows.count();
  if (count === 0) {
    throw new Error("No gantt task rows are available in current smoke seed.");
  }

  for (let index = 0; index < count; index += 1) {
    const row = rows.nth(index);
    await openTaskDrawerForRow(page, row);
    const segmentRows = page.getByTestId("task-drawer").locator("[data-task-drawer-segment-row='true']");
    if ((await segmentRows.count()) > 0) {
      await expect(segmentRows.first()).toBeVisible({ timeout: 15_000 });
      return;
    }
  }

  throw new Error("No segment-enabled tasks are available in current smoke seed.");
};

export const expandFirstTaskSegments = async (page: Page) => {
  try {
    await ensureTasksForSegmentSmoke(page);
  } catch {
    return false;
  }
  return true;
};

export const getFirstTaskWithExpandedSegments = async (page: Page) => {
  await ensureTasksForSegmentSmoke(page);
  const drawer = page.getByTestId("task-drawer");
  const taskId = await drawer.getAttribute("data-task-id");
  if (!taskId) {
    throw new Error("Не найден taskId в drawer задачи.");
  }
  const taskName = (await drawer.locator("div.border-b input[type='text']").first().inputValue()).trim();
  return { taskId, taskName };
};

export const getSegmentStartDateTrigger = (drawer: Locator, index = 0) =>
  drawer.locator("[data-task-drawer-segment-start-trigger='true']").nth(index);

export const getSegmentStartDateKey = async (trigger: Locator) => {
  const dateKey = await trigger.getAttribute("data-date-key");
  if (!dateKey) {
    throw new Error("Не найден data-date-key у trigger даты сегмента.");
  }
  return dateKey;
};

export const selectInlineCalendarDate = async (
  page: Page,
  trigger: Locator,
  targetDateKey: string
) => {
  await expect(trigger).toBeVisible();
  await trigger.click();

  const popover = page.locator("[data-calendar-popover='true']").last();
  await expect(popover).toBeVisible({ timeout: 15_000 });

  const targetMonthKey = targetDateKey.slice(0, 7);
  for (let attempt = 0; attempt < 24; attempt += 1) {
    const currentMonthKey = await popover.getAttribute("data-calendar-month-key");
    if (currentMonthKey === targetMonthKey) {
      break;
    }
    if (!currentMonthKey) {
      throw new Error("Не найден data-calendar-month-key у popover календаря.");
    }
    const direction = currentMonthKey < targetMonthKey ? "next" : "prev";
    await popover.locator(`[data-calendar-nav='${direction}']`).click();
  }

  const dayButton = popover.locator(`[data-calendar-day-key='${targetDateKey}']`);
  await expect(dayButton).toBeVisible({ timeout: 15_000 });
  await dayButton.click();
  await expect.poll(async () => trigger.getAttribute("data-date-key")).toBe(targetDateKey);
};

export const getSegmentTimingInputsForTask = async (page: Page, taskId: string) => {
  await openTaskDrawerForTaskId(page, taskId);
  const drawer = page.getByTestId("task-drawer");
  const startTrigger = getSegmentStartDateTrigger(drawer);
  const durationInput = drawer.locator("input[title='Длительность сегмента']").first();
  await expect(startTrigger).toBeVisible();
  await expect(durationInput).toBeVisible();
  return { startTrigger, durationInput };
};
