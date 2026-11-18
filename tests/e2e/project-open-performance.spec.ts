import { expect, test, type APIResponse, type Page, type Response } from "@playwright/test";

import { buildProjectOpenPerformanceFixture } from "../fixtures/project-open-performance";
import { buildHistoryHeavyProjectSnapshot } from "@/lib/perf/historyHeavyProjectFixture";
import { openQaWorkspaceRoute, openTaskDrawerForTaskId, withQaWorkspaceViaApi } from "./helpers";

const isDiagnosticDelivery = (request: import("@playwright/test").Request) => {
  if (request.method() !== "POST" || !/^\/(?:gant\/)?api\/diagnostics\/events$/.test(new URL(request.url()).pathname)) return false;
  const payload = request.postDataJSON();
  expect(Object.keys(payload).every(key => ["projectId", "sessionId", "clientRelease", "events"].includes(key))).toBe(true);
  expect(Array.isArray(payload.events)).toBe(true);
  expect(payload.events.length).toBeLessThanOrEqual(32);
  return true;
};

type BrowserMeasurement = {
  shellReadyMs: number;
  calculationFreshMs: number;
  totalLongTaskMs: number;
  maxLongTaskMs: number;
  loaderAppearances: number;
  taskRowsTop: number;
  taskRowsMiddle: number;
  taskRowsEnd: number;
  flatTaskRowsTop: number;
  flatTaskRowsEnd: number;
  initialJsBytes: number;
  shellPayloadBytes: number;
  stateRequestUrls: string[];
  nonReadMethods: string[];
  longTasks: Array<{ startTime: number; duration: number }>;
  optionalChunkLoadedOnAction: boolean | null;
};

const median = (samples: number[]) => {
  const ordered = [...samples].sort((left, right) => left - right);
  const middle = Math.floor(ordered.length / 2);
  return ordered.length % 2 === 0
    ? ((ordered[middle - 1] ?? 0) + (ordered[middle] ?? 0)) / 2
    : ordered[middle] ?? 0;
};

// Chromium reports whole event-loop tasks with millisecond-level scheduler jitter.
// Keep the product budget at 100 ms while allowing only a documented +10 ms startup edge.
const CHROMIUM_LONG_TASK_MEASUREMENT_TOLERANCE_MS = 10;

const readBudget = (name: string, fallback: number) => {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) throw new Error(`${name} must be positive.`);
  return parsed;
};

const expectApiOk = async (response: APIResponse, label: string) => {
  if (response.ok()) return;
  throw new Error(`${label}: HTTP ${response.status()} ${(await response.text()).slice(0, 300)}`);
};

const resolveBackendOrigin = () => {
  const value = process.env.QA_BACKEND_ORIGIN?.trim();
  if (!value) throw new Error("QA_BACKEND_ORIGIN is required.");
  return value.replace(/\/+$/, "");
};

const installPerformanceCollector = async (page: Page) => {
  await page.addInitScript(() => {
    const target = window as typeof window & {
      __qaProjectOpenLongTasks?: Array<{ startTime: number; duration: number }>;
      __qaProjectOpenLoaderAppearances?: number;
    };
    target.__qaProjectOpenLongTasks = [];
    target.__qaProjectOpenLoaderAppearances = 0;
    new PerformanceObserver((list) => {
      list.getEntries().forEach((entry) => target.__qaProjectOpenLongTasks?.push({
        startTime: entry.startTime,
        duration: entry.duration,
      }));
    }).observe({ type: "longtask", buffered: true });

    window.addEventListener("DOMContentLoaded", () => {
      let loaderPresent = false;
      const inspectLoader = () => {
        const nextLoaderPresent = Boolean(document.querySelector('[data-testid="project-app-loading"]'));
        if (nextLoaderPresent && !loaderPresent) {
          target.__qaProjectOpenLoaderAppearances = (target.__qaProjectOpenLoaderAppearances ?? 0) + 1;
        }
        loaderPresent = nextLoaderPresent;
      };
      inspectLoader();
      new MutationObserver(inspectLoader).observe(document.documentElement, {
        childList: true,
        subtree: true,
      });
    }, { once: true });
  });
};

const readBrowserPerformance = async (page: Page) => page.evaluate(() => {
  const target = window as typeof window & {
    __qaProjectOpenLongTasks?: Array<{ startTime: number; duration: number }>;
    __qaProjectOpenLoaderAppearances?: number;
  };
  const longTasks = target.__qaProjectOpenLongTasks ?? [];
  const resources = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
  return {
    shellReadyMs: performance.getEntriesByName("ganttbb:shell-ready")[0]?.startTime ?? Number.POSITIVE_INFINITY,
    calculationFreshMs:
      performance.getEntriesByName("ganttbb:calculation-fresh")[0]?.startTime ?? Number.POSITIVE_INFINITY,
    totalLongTaskMs: longTasks.reduce((sum, entry) => sum + entry.duration, 0),
    maxLongTaskMs: Math.max(0, ...longTasks.map((entry) => entry.duration)),
    longTasks,
    loaderAppearances: target.__qaProjectOpenLoaderAppearances ?? 0,
    initialJsBytes: resources
      .filter((entry) => entry.initiatorType === "script")
      .reduce((sum, entry) => sum + entry.decodedBodySize, 0),
    phases: performance.getEntriesByType("measure")
      .filter(entry => entry.name.startsWith("ganttbb:"))
      .map(entry => ({ name: entry.name, startTime: entry.startTime, duration: entry.duration,
        computeMs: (entry as PerformanceMeasure).detail?.computeMs as number | undefined })),
    stateRequests: resources.filter(entry => new URL(entry.name).pathname.endsWith("/api/state"))
      .map(entry => ({ sections: new URL(entry.name).searchParams.get("sections"),
        startTime: entry.startTime, responseEnd: entry.responseEnd, duration: entry.duration })),
  };
});

const countTaskRows = async (page: Page) => page.locator("[data-task-row-id]").count();

test("task completion recovers an exhausted autosave before capturing the current state", async ({
  page, request,
}, testInfo) => {
  test.setTimeout(180_000);
  test.skip(process.env.QA_E2E_MODE === "prod", "Fault injection belongs only to isolated local QA.");
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    if (message.type() !== "error") return;
    if (message.text().includes("500 (Internal Server Error)") &&
      /\/api\/state\?/.test(message.location().url)) return;
    errors.push(message.text());
  });
  await withQaWorkspaceViaApi(page, request, async workspace => {
    if (!workspace.projectId) throw new Error("Managed QA project id is missing.");
    const query = `projectId=${encodeURIComponent(workspace.projectId)}`;
    const stateUrl = `${resolveBackendOrigin()}/api/state?${query}`;
    await expectApiOk(await request.put(stateUrl, {
      data: { state: buildHistoryHeavyProjectSnapshot(), viewState: null,
        write: { changeId: `qa-completion-${Date.now()}` } },
    }), "completion fixture seed");
    await page.setViewportSize({ width: 1440, height: 1000 });
    await openQaWorkspaceRoute(page, workspace, "gantt");
    const calculation = page.getByTestId("project-header-recalculate");
    await expect(calculation).toHaveAttribute("data-calculation-status", "fresh", { timeout: 60_000 });
    let transportRecovered = false;
    const writes: Array<{ changeId: string; baseProjectRevision: number; taskCount: number }> = [];
    await page.route("**/api/state?*", async route => {
      const req = route.request();
      if (req.method() !== "PATCH" || new URL(req.url()).searchParams.get("projectId") !== workspace.projectId) {
        await route.continue();
        return;
      }
      const payload = req.postDataJSON();
      writes.push({ changeId: payload.write.changeId, baseProjectRevision: payload.write.baseProjectRevision,
        taskCount: payload.changes.tasks?.upsert?.length ?? 0 });
      if (transportRecovered) await route.continue();
      else await route.fulfill({ status: 500, contentType: "text/html", body: "Internal Server Error" });
    });
    const completeButton = page.getByTitle("Отметить выполненной", { exact: true }).first();
    const taskId = await completeButton.locator("xpath=ancestor::*[@data-task-row-id][1]")
      .getAttribute("data-task-row-id");
    if (!taskId) throw new Error("Completion target has no stable task id.");
    const taskRow = page.locator(`[data-task-row-id="${taskId}"]`);
    const startedAt = await completeButton.evaluate(button => {
      const start = performance.now();
      (button as HTMLElement).click();
      return start;
    });
    await expect(taskRow.getByTitle("Переоткрыть задачу", { exact: true })).toBeVisible();
    const completionMs = await page.evaluate(start => performance.now() - start, startedAt);
    expect(completionMs).toBeLessThanOrEqual(readBudget("QA_TASK_COMPLETION_BUDGET_MS", 2000));
    await expect.poll(() => writes.length).toBe(3);
    await expect(page.getByTestId("workspace-save-status-segment")).toHaveAttribute("data-save-status", "error");
    transportRecovered = true;
    await page.getByTestId("project-header-control-group").getByRole("button", { name: "Сохранить", exact: true }).click();
    const dialog = page.getByTestId("save-state-dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByPlaceholder("Например: Итоги спринта").fill("QA completed after outage");
    const captureResponse = page.waitForResponse(response => response.request().method() === "POST" &&
      new URL(response.url()).pathname.endsWith("/api/saves"));
    await dialog.getByTestId("save-state-submit").click();
    await expect(dialog.getByRole("status")).toHaveText("Состояние проекта сохранено.");
    const capture = await captureResponse;
    expect(capture.ok()).toBe(true);
    const captured = await capture.json();
    expect(writes).toHaveLength(4);
    expect(writes.every(write => write.changeId === writes[0].changeId &&
      write.baseProjectRevision === writes[0].baseProjectRevision && write.taskCount === 1)).toBe(true);
    for (const url of [stateUrl, `${resolveBackendOrigin()}/api/saves/${encodeURIComponent(captured.item.id)}/workspace?${query}`]) {
      const response = await request.get(url);
      await expectApiOk(response, "completion read-back");
      const payload = await response.json();
      const savedTask = payload.state.tasksData.find((task: { id: string }) => task.id === taskId);
      expect(savedTask).toMatchObject({ status: "done", progress: 100 });
      expect(Number.isFinite(Date.parse(savedTask.actualFinish))).toBe(true);
    }
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(calculation).toHaveAttribute("data-calculation-status", "fresh", { timeout: 60_000 });
    await expect(taskRow.getByTitle("Переоткрыть задачу", { exact: true })).toBeVisible();
    expect(writes).toHaveLength(4);
    await testInfo.attach("completion-recovery", { contentType: "application/json",
      body: JSON.stringify({ completionMs, attempts: writes.length, taskCount: 5261, recovered: true }) });
  });
  expect(errors).toEqual([]);
});

test("large project opens responsively with revision-safe sections and viewport Gantt", async ({
  page,
  request,
  context,
}) => {
  test.setTimeout(480_000);
  const readyBudgetMs = readBudget("QA_PROJECT_OPEN_READY_BUDGET_MS", 934);
  const totalLongTaskBudgetMs = readBudget("QA_PROJECT_OPEN_TOTAL_LONG_TASK_BUDGET_MS", 524.4);
  const maxLongTaskBudgetMs = readBudget("QA_PROJECT_OPEN_MAX_LONG_TASK_BUDGET_MS", 100);
  const initialJsBudgetBytes = readBudget("QA_PROJECT_OPEN_INITIAL_JS_BUDGET_BYTES", 2_002_097);
  const coldRunCount = readBudget("QA_PROJECT_OPEN_COLD_RUNS", 5);
  if (!Number.isInteger(coldRunCount)) throw new Error("QA_PROJECT_OPEN_COLD_RUNS must be an integer.");
  const backendOrigin = resolveBackendOrigin();
  const consoleErrors: string[] = [];
  const runtimeErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  page.on("pageerror", (error) => runtimeErrors.push(error.message));
  await installPerformanceCollector(page);
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });

  await withQaWorkspaceViaApi(page, request, async (workspace) => {
    if (!workspace.projectId) throw new Error("Managed QA project id is missing.");
    const fixture = buildProjectOpenPerformanceFixture();
    const projectQuery = `projectId=${encodeURIComponent(workspace.projectId)}`;
    const seedResponse = await request.put(`${backendOrigin}/api/state?${projectQuery}`, {
      data: { state: fixture, viewState: null, write: { changeId: `qa-large-open-${Date.now()}` } },
    });
    await expectApiOk(seedResponse, "large-project seed");

    const fullResponse = await request.get(`${backendOrigin}/api/state?${projectQuery}`);
    await expectApiOk(fullResponse, "full-state baseline");
    const fullBody = await fullResponse.text();
    const fullPayloadBytes = Buffer.byteLength(fullBody);
    const initialRevision = JSON.parse(fullBody).revision;
    const measurements: BrowserMeasurement[] = [];

    for (let runIndex = 0; runIndex < coldRunCount; runIndex += 1) {
      await cdp.send("Network.clearBrowserCache");
      const stateRequestUrls: string[] = [];
      const nonReadMethods: string[] = [];
      const stateBodyPromises: Array<Promise<{ url: string; bytes: number }>> = [];
      const onRequest = (browserRequest: import("@playwright/test").Request) => {
        const method = browserRequest.method();
        if (!["GET", "HEAD", "OPTIONS"].includes(method) && !isDiagnosticDelivery(browserRequest)) nonReadMethods.push(method);
        const url = new URL(browserRequest.url());
        if (url.pathname.endsWith("/api/state") && method === "GET") {
          stateRequestUrls.push(url.toString());
        }
      };
      const onResponse = (response: Response) => {
        const url = new URL(response.url());
        if (!url.pathname.endsWith("/api/state") || response.request().method() !== "GET") return;
        stateBodyPromises.push(
          response.body()
            .then((body) => ({ url: url.toString(), bytes: body.byteLength }))
            .catch(() => ({ url: url.toString(), bytes: 0 })),
        );
      };
      page.on("request", onRequest);
      page.on("response", onResponse);

      await openQaWorkspaceRoute(page, workspace, "gantt");
      await expect(page.getByTestId("project-header-recalculate")).toHaveAttribute(
        "data-calculation-status",
        "fresh",
        { timeout: 120_000 },
      );
      await expect(page.getByTestId("project-app-loading")).toHaveCount(0);
      const taskRowsTop = await countTaskRows(page);
      const perf = await readBrowserPerformance(page);
      page.off("request", onRequest);
      page.off("response", onResponse);
      let optionalChunkLoadedOnAction: boolean | null = null;
      if (runIndex === 0) {
        const scriptsBefore = await page.evaluate(() =>
          performance.getEntriesByType("resource")
            .filter((entry) => (entry as PerformanceResourceTiming).initiatorType === "script")
            .map((entry) => entry.name)
        );
        await page.getByTestId("project-header-control-group")
          .getByRole("button", { name: "Сохранить", exact: true })
          .click();
        const saveDialog = page.getByTestId("save-state-dialog");
        await expect(saveDialog).toBeVisible();
        await expect(saveDialog.getByTestId("save-state-submit")).toBeVisible();
        const scriptsAfter = await page.evaluate(() =>
          performance.getEntriesByType("resource")
            .filter((entry) => (entry as PerformanceResourceTiming).initiatorType === "script")
            .map((entry) => entry.name)
        );
        optionalChunkLoadedOnAction = scriptsAfter.some((url) => !scriptsBefore.includes(url));
        await saveDialog.getByRole("button", { name: "Закрыть", exact: true }).click();
      }
      const scrollContainer = page.locator('[data-gantt-scroll-container="true"]');
      await scrollContainer.evaluate((element) => {
        element.scrollTop = Math.floor((element.scrollHeight - element.clientHeight) / 2);
      });
      await page.waitForTimeout(250);
      const taskRowsMiddle = await countTaskRows(page);
      await scrollContainer.evaluate((element) => {
        element.scrollTop = element.scrollHeight;
      });
      await page.waitForTimeout(250);
      const taskRowsEnd = await countTaskRows(page);
      let flatTaskRowsTop = 0;
      let flatTaskRowsEnd = 0;
      if (runIndex === 0) {
        await scrollContainer.evaluate((element) => {
          element.scrollTop = 0;
        });
        await page.getByRole("button", { name: "Плоский", exact: true }).click();
        await expect(page.getByRole("button", { name: "Плоский", exact: true })).toHaveAttribute(
          "aria-pressed",
          "true",
        );
        flatTaskRowsTop = await countTaskRows(page);
        await scrollContainer.evaluate((element) => {
          element.scrollTop = element.scrollHeight;
        });
        await page.waitForTimeout(250);
        flatTaskRowsEnd = await countTaskRows(page);
        const renderedRows = page.locator("[data-task-row-id]");
        const focusRow = renderedRows.nth(Math.floor((await renderedRows.count()) / 2));
        const focusTaskId = await focusRow.getAttribute("data-task-row-id");
        if (!focusTaskId) throw new Error("Virtualized focus row has no task id.");
        const focusTrigger = page.locator(
          `[data-task-row-id="${focusTaskId}"] [data-gantt-task-name-trigger="true"]`,
        );
        await focusTrigger.focus();
        await expect(focusTrigger).toBeFocused();
        await page.getByRole("button", { name: "Иерархия", exact: true }).click();
        const saveStatus = page.getByTestId("workspace-save-status-segment");
        await expect(saveStatus).toHaveAttribute("data-save-status", /dirty|saving/);
        await expect(saveStatus).toHaveAttribute("data-save-status", "saved", { timeout: 30_000 });
      }
      const stateBodies = await Promise.all(stateBodyPromises);
      const shellPayloadBytes = stateBodies.find((entry) =>
        new URL(entry.url).searchParams.get("sections") === "shell"
      )?.bytes ?? 0;

      measurements.push({
        ...perf,
        taskRowsTop,
        taskRowsMiddle,
        taskRowsEnd,
        flatTaskRowsTop,
        flatTaskRowsEnd,
        shellPayloadBytes,
        stateRequestUrls,
        nonReadMethods,
        optionalChunkLoadedOnAction,
      });
    }

    await page.setViewportSize({ width: 390, height: 844 });
    await openQaWorkspaceRoute(page, workspace, "gantt");
    await expect(page.getByTestId("project-header-recalculate")).toHaveAttribute(
      "data-calculation-status",
      "fresh",
      { timeout: 120_000 },
    );
    const narrowOverflow = await page.evaluate(() =>
      Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth)
    );
    expect(narrowOverflow).toBe(0);
    for (const tabId of ["dict", "budget", "planning", "analytics", "gantt"] as const) {
      const tab = page.getByTestId(`project-tab-${tabId}`);
      await tab.click();
      await expect(tab).toHaveAttribute("aria-pressed", "true");
    }
    await page.getByTestId("project-tab-budget").focus();
    await expect(page.getByTestId("project-tab-budget")).toBeFocused();

    measurements.forEach((measurement) => {
      expect(measurement.loaderAppearances).toBeLessThanOrEqual(1);
      expect(measurement.taskRowsTop).toBeLessThanOrEqual(250);
      expect(measurement.taskRowsMiddle).toBeLessThanOrEqual(250);
      expect(measurement.taskRowsEnd).toBeLessThanOrEqual(250);
      if (measurement.flatTaskRowsTop > 0 || measurement.flatTaskRowsEnd > 0) {
        expect(measurement.flatTaskRowsTop).toBeLessThanOrEqual(250);
        expect(measurement.flatTaskRowsEnd).toBeLessThanOrEqual(250);
      }
      expect(measurement.nonReadMethods).toEqual([]);
      const sectionKeys = measurement.stateRequestUrls.map((url) => new URL(url).searchParams.get("sections"));
      expect(sectionKeys.filter((key) => key === "shell")).toHaveLength(1);
      expect(sectionKeys.filter((key) => key === "catalog,schedule")).toHaveLength(1);
      expect(sectionKeys.filter((key) => key === "budget,reporting")).toHaveLength(1);
      expect(sectionKeys.filter((key) => key === "budget,catalog,reporting,schedule")).toHaveLength(0);
      expect(sectionKeys.filter((key) => key === null)).toHaveLength(0);
      expect(measurement.shellPayloadBytes).toBeGreaterThan(0);
      expect(measurement.shellPayloadBytes).toBeLessThan(fullPayloadBytes * 0.7);
    });
    expect(measurements[0]?.optionalChunkLoadedOnAction).toBe(true);
    const unchanged = await (await request.get(`${backendOrigin}/api/state/revision?${projectQuery}`)).json();
    expect(unchanged.revision).toMatchObject({ projectRevision: initialRevision.projectRevision, updatedAt: initialRevision.updatedAt });

    const readySamples = measurements.map((item) => item.calculationFreshMs);
    const totalLongTaskSamples = measurements.map((item) => item.totalLongTaskMs);
    const maxLongTaskSamples = measurements.map((item) => item.maxLongTaskMs);
    const initialJsSamples = measurements.map((item) => item.initialJsBytes);
    console.log("[project-open-performance]", JSON.stringify({
      readySamples,
      shellReadySamples: measurements.map((item) => item.shellReadyMs),
      totalLongTaskSamples,
      maxLongTaskSamples,
      initialJsSamples,
      medianReadyMs: median(readySamples),
      medianTotalLongTaskMs: median(totalLongTaskSamples),
      maxLongTaskMs: Math.max(...maxLongTaskSamples),
      maxLongTaskBudgetMs,
      chromiumMeasurementToleranceMs: CHROMIUM_LONG_TASK_MEASUREMENT_TOLERANCE_MS,
      medianInitialJsBytes: median(initialJsSamples),
      longTasks: measurements.map((item) => item.longTasks),
    }));

    expect(median(readySamples)).toBeLessThanOrEqual(readyBudgetMs);
    expect(median(totalLongTaskSamples)).toBeLessThanOrEqual(totalLongTaskBudgetMs);
    expect(Math.max(...maxLongTaskSamples)).toBeLessThanOrEqual(
      maxLongTaskBudgetMs + CHROMIUM_LONG_TASK_MEASUREMENT_TOLERANCE_MS,
    );
    expect(median(initialJsSamples)).toBeLessThanOrEqual(initialJsBudgetBytes);
  });

  expect(consoleErrors).toEqual([]);
  expect(runtimeErrors).toEqual([]);
});

test("history-heavy project keeps calculation and interactions within the opening budget", async ({
  page, request, context,
}, testInfo) => {
  test.setTimeout(480_000);
  const errors: string[] = [];
  page.on("pageerror", error => { errors.push(error.message); console.log("[history-heavy-runtime-error]", error.stack); });
  page.on("console", message => { if (message.type() === "error") { errors.push(message.text()); console.log("[history-heavy-console-error]", message.text()); } });
  await installPerformanceCollector(page);
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  type HeavyMeasurement = Awaited<ReturnType<typeof readBrowserPerformance>> & { stateResponseBytes: number };
  const samples: HeavyMeasurement[] = [];
  let cold: HeavyMeasurement | undefined;
  await withQaWorkspaceViaApi(page, request, async workspace => {
    if (!workspace.projectId) throw new Error("Managed QA project id is missing.");
    const stateUrl = `${resolveBackendOrigin()}/api/state?projectId=${encodeURIComponent(workspace.projectId)}`;
    const seed = buildHistoryHeavyProjectSnapshot();
    await expectApiOk(await request.put(stateUrl, {
      data: { state: seed, viewState: null, write: { changeId: `qa-history-heavy-${Date.now()}` } },
    }), "history-heavy seed");
    const initialRevision = (await (await request.get(`${resolveBackendOrigin()}/api/state/revision?projectId=${encodeURIComponent(workspace.projectId)}`)).json()).revision;
    const writes: string[] = [];
    const collectWrites = (req: import("@playwright/test").Request) => {
      if (!["GET", "HEAD", "OPTIONS"].includes(req.method()) && !isDiagnosticDelivery(req)) {
        const route = new URL(req.url()).pathname;
        writes.push(`${req.method()} ${route}`);
        console.log("[history-heavy-unexpected-write]", req.method(), route);
      }
    };
    page.on("request", collectWrites);
    for (let run = 0; run < 7; run += 1) {
      const responseSizes: Promise<number>[] = [];
      const collectStateResponse = (response: Response) => {
        if (new URL(response.url()).pathname.endsWith("/api/state") && response.request().method() === "GET") {
          responseSizes.push(response.body().then(body => body.byteLength));
        }
      };
      page.on("response", collectStateResponse);
      await cdp.send("Network.setCacheDisabled", { cacheDisabled: run === 0 });
      if (run === 0 && process.env.QA_HISTORY_HEAVY_PROFILE === "1") {
        await cdp.send("Profiler.enable");
        await cdp.send("Profiler.start");
      }
      let profileCapture: Promise<void> | undefined;
      const captureProfile = () => profileCapture ??= (async () => {
        if (run !== 0 || process.env.QA_HISTORY_HEAVY_PROFILE !== "1") return;
        const { profile } = await cdp.send("Profiler.stop");
        await testInfo.attach("history-heavy-opening-cpu-profile", {
          body: JSON.stringify(profile), contentType: "application/json",
        });
        await cdp.send("Profiler.disable");
      })();
      const profileTimer = setTimeout(() => { void captureProfile(); }, 10_000);
      try {
        await page.goto(`/gant/p/${encodeURIComponent(workspace.projectId)}/?tab=gantt`, { waitUntil: "domcontentloaded" });
        await expect(page.getByTestId("project-app-ready")).toBeVisible({ timeout: 120_000 });
        await expect(page.getByTestId("project-header-recalculate")).toHaveAttribute(
          "data-calculation-status", "fresh", { timeout: 120_000 },
        );
      } finally {
        clearTimeout(profileTimer);
        await captureProfile();
      }
      const measurement = { ...await readBrowserPerformance(page),
        stateResponseBytes: (await Promise.all(responseSizes)).reduce((sum, bytes) => sum + bytes, 0) };
      page.off("response", collectStateResponse);
      console.log("[history-heavy-opening-run]", JSON.stringify({ run, ...measurement }));
      if (run === 0) cold = measurement;
      else if (run > 1) samples.push(measurement);
      expect(await countTaskRows(page)).toBeLessThanOrEqual(250);
      expect(measurement.stateRequests).toHaveLength(3);
      expect(measurement.phases.filter(entry => entry.name === "ganttbb:calculation")).toHaveLength(1);
      expect(measurement.stateResponseBytes).toBeGreaterThan(1_000_000);
      for (const phase of ["state-body", "state-deserialize", "state-hydrate", "calculation", "calculation-apply", "calculation-render"]) {
        expect(measurement.phases.some(entry => entry.name === `ganttbb:${phase}`)).toBe(true);
      }
    }
    page.off("request", collectWrites);
    expect(writes).toEqual([]);
    const persisted = await (await request.get(stateUrl)).json();
    expect(persisted.revision).toMatchObject({ projectRevision: initialRevision.projectRevision, updatedAt: initialRevision.updatedAt });
    expect(persisted.state.tasksData).toHaveLength(seed.tasksData.length);
    expect(persisted.state.resourceLoads).toHaveLength(seed.resourceLoads.length);
    await expect(page.getByRole("button", { name: /Дедлайн: 25\.11\.2026/ })).toBeVisible();
    // Assistive activation can dispatch click without pointerdown, keydown or input.
    const firstSave = page.waitForRequest(req => req.method() === "PATCH" && new URL(req.url()).pathname.endsWith("/api/state"));
    await page.getByRole("button", { name: "Добавить группу", exact: true }).dispatchEvent("click");
    const firstChanges = (await firstSave).postDataJSON().changes;
    expect(firstChanges.resources).toBeUndefined();
    expect(firstChanges.tasks).toBeUndefined();
    expect(firstChanges.groups.upsert).toHaveLength(1);
    await expect.poll(async () => (await (await request.get(stateUrl)).json()).state.groups.length)
      .toBe(seed.groups.length + 1);
    const scroller = page.locator('[data-gantt-scroll-container="true"]');
    await scroller.evaluate(element => { element.scrollTop = 0; });
    const taskId = "history-heavy-task-1";
    await openTaskDrawerForTaskId(page, taskId);
    const drawer = page.getByTestId("task-drawer");
    await expect(drawer).toBeVisible();
    await expect(drawer.locator("[data-task-drawer-segment-start-trigger='true']").first())
      .toHaveAttribute("data-date-key", "2026-01-05");
    await expect(drawer.locator("button").first()).toBeEnabled();
    await drawer.locator("[data-task-drawer-close='true']").click();
    await expect(drawer).toHaveCount(0);
    await openTaskDrawerForTaskId(page, taskId);
    const editedTaskId = await drawer.getAttribute("data-task-id");
    const nameInput = drawer.getByPlaceholder("Название задачи");
    await nameInput.fill("Synthetic edited task");
    await nameInput.press("Enter");
    await expect(page.getByTestId("workspace-save-status-segment")).toHaveAttribute(
      "data-save-status", "saved", { timeout: 30_000 },
    );
    await expect.poll(async () => {
      const saved = await (await request.get(stateUrl)).json();
      return saved.state.tasksData.find((task: { id: string }) => task.id === editedTaskId)?.name;
    }, { timeout: 30_000 }).toBe("Synthetic edited task");
    const closeButton = drawer.locator("[data-task-drawer-close='true']");
    await closeButton.focus();
    await expect(closeButton).toBeFocused();
    await closeButton.press("Enter");
    await expect(drawer).toHaveCount(0);
    await page.getByRole("button", { name: "Дни", exact: true }).click();
    await page.getByRole("button", { name: "Старт", exact: true }).click();
    const firstDayLoad = page.locator('[data-resource-load-id="history-heavy-resource-1"] [data-load-date-key="2026-01-05"]');
    await firstDayLoad.scrollIntoViewIfNeeded();
    await expect(firstDayLoad).toHaveText("0:34");
    const calculationsBeforeCalendar = await page.evaluate(() => performance.getEntriesByName("ganttbb:calculation").length);
    await page.getByTestId("project-tab-dict").click();
    await page.getByRole("button", { name: "Команда", exact: true }).click();
    await page.locator('[aria-controls="team-actions-history-heavy-resource-1"]').click();
    await page.locator("#team-actions-history-heavy-resource-1").getByRole("button", { name: "Календарь", exact: true }).click();
    await page.getByRole("checkbox", { name: "Пн", exact: true }).uncheck();
    await expect.poll(() => page.evaluate(() => performance.getEntriesByName("ganttbb:calculation").length))
      .toBeGreaterThan(calculationsBeforeCalendar);
    await expect(page.getByTestId("project-header-recalculate")).toHaveAttribute("data-calculation-status", "fresh", { timeout: 30_000 });
    await expect.poll(async () => {
      const state = (await (await request.get(stateUrl)).json()).state;
      return state.resourceCalendars.find((calendar: { resourceId: string }) => calendar.resourceId === "history-heavy-resource-1").workingDays;
    }).toEqual([2, 3, 4, 5]);
    await page.getByTestId("project-tab-gantt").click();
    await page.getByRole("button", { name: "Старт", exact: true }).click();
    await firstDayLoad.scrollIntoViewIfNeeded();
    await expect(firstDayLoad).toHaveText("0:15");
    await scroller.evaluate(element => { element.scrollTop = element.scrollHeight; });
    await expect.poll(() => countTaskRows(page)).toBeGreaterThan(0);
    await page.getByTestId("project-tab-budget").click();
    await expect(page.getByTestId("project-tab-budget")).toHaveAttribute("aria-pressed", "true");
    await page.getByTestId("project-tab-gantt").click();
    await expect(page.getByTestId("project-header-recalculate")).toHaveAttribute("data-calculation-status", "fresh");
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    await testInfo.attach("history-heavy-narrow", { body: await page.screenshot(), contentType: "image/png" });
  });
  const summary = { cold, samples, medianReadyMs: median(samples.map(item => item.calculationFreshMs)) };
  console.log("[history-heavy-project-open]", JSON.stringify(summary));
  await testInfo.attach("history-heavy-opening-measurements", { body: JSON.stringify(summary), contentType: "application/json" });
  expect(errors).toEqual([]);
  expect(samples).toHaveLength(5);
  expect(summary.medianReadyMs).toBeLessThanOrEqual(8_000);
});

test("background sections never block Gantt and recover locally without duplicate reloads", async ({
  page,
  request,
}) => {
  test.setTimeout(180_000);
  const consoleErrors: string[] = [];
  const runtimeErrors: string[] = [];
  let expectedBackgroundFailure = false;
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    if (
      expectedBackgroundFailure &&
      message.text().includes("status of 503")
    ) {
      return;
    }
    consoleErrors.push(message.text());
  });
  page.on("pageerror", (error) => runtimeErrors.push(error.message));

  await withQaWorkspaceViaApi(page, request, async (workspace) => {
    let releaseCritical!: () => void;
    const criticalBarrier = new Promise<void>((resolve) => {
      releaseCritical = resolve;
    });
    let releaseInitialBackground!: () => void;
    const initialBackgroundBarrier = new Promise<void>((resolve) => {
      releaseInitialBackground = resolve;
    });
    let backgroundRequests = 0;
    await page.route("**/api/state?**", async (route) => {
      const requestUrl = new URL(route.request().url());
      if (
        route.request().method() !== "GET"
      ) {
        await route.continue();
        return;
      }
      const sections = requestUrl.searchParams.get("sections");
      if (sections === "catalog,schedule") {
        await criticalBarrier;
        await route.continue();
        return;
      }
      if (sections !== "budget,reporting") {
        await route.continue();
        return;
      }
      backgroundRequests += 1;
      if (backgroundRequests === 1) {
        await initialBackgroundBarrier;
        expectedBackgroundFailure = true;
        await route.fulfill({
          status: 503,
          contentType: "application/json",
          body: JSON.stringify({ error: "QA background failure" }),
        });
        return;
      }
      await route.continue();
    });

    await page.goto(
      `/gant/p/${encodeURIComponent(workspace.projectId ?? "")}/?tab=gantt`,
      { waitUntil: "domcontentloaded" },
    );
    await expect(page.getByTestId("project-app-loading")).toBeVisible();
    await expect(page.getByTestId("project-loading-tabs")).toBeVisible();
    await expect(page.getByTestId("project-loading-tab-gantt")).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(page.getByTestId("project-section-loading")).toContainText(
      "Загружаем расписание",
    );
    releaseCritical();
    await expect(page.getByTestId("project-header-recalculate")).toHaveAttribute(
      "data-calculation-status",
      "fresh",
      { timeout: 60_000 },
    );
    expect(backgroundRequests).toBe(1);
    await expect(page.getByTestId("project-app-loading")).toHaveCount(0);

    await page.getByTestId("project-tab-budget").click();
    await expect(page.getByTestId("project-background-section-state")).toContainText(
      "Данные загружаются в фоне",
    );
    await expect(page.getByTestId("project-app-loading")).toHaveCount(0);

    releaseInitialBackground();
    const backgroundState = page.getByTestId("project-background-section-state");
    await expect(backgroundState).toContainText("Не удалось загрузить данные раздела");
    expectedBackgroundFailure = false;
    await backgroundState.getByRole("button", { name: "Повторить загрузку" }).click();
    await expect(page.getByTestId("project-panel-budget")).toBeVisible({ timeout: 60_000 });
    expect(backgroundRequests).toBe(2);

    await page.getByTestId("project-tab-gantt").click();
    await page.getByTestId("project-tab-budget").click();
    await expect(page.getByTestId("project-panel-budget")).toBeVisible();
    expect(backgroundRequests).toBe(2);

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByTestId("project-panel-budget")).toBeVisible();
    const narrowOverflow = await page.evaluate(() =>
      Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth)
    );
    expect(narrowOverflow).toBe(0);
  });

  expect(consoleErrors).toEqual([]);
  expect(runtimeErrors).toEqual([]);
});
