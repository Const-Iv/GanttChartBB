import fs from "node:fs";
import { createHash } from "node:crypto";

import { expect, test, type APIResponse, type Page, type Request } from "@playwright/test";

import { buildSavedStatePerformanceFixture } from "../fixtures/saved-state-performance";
import { openQaWorkspaceRoute, withQaWorkspaceViaApi } from "./helpers";

const percentile95 = (samples: number[]) => {
  const ordered = [...samples].sort((left, right) => left - right);
  return ordered[Math.ceil(ordered.length * 0.95) - 1] ?? Number.POSITIVE_INFINITY;
};

const readPositiveBudget = (name: string, fallbackMs: number) => {
  const rawValue = process.env[name]?.trim();
  if (!rawValue) return fallbackMs;
  const parsedValue = Number(rawValue);
  if (!Number.isFinite(parsedValue) || parsedValue <= 0) {
    throw new Error(`${name} must be a positive number, got "${rawValue}".`);
  }
  return parsedValue;
};

const canonicalizeJson = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(canonicalizeJson);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, nestedValue]) => [key, canonicalizeJson(nestedValue)]),
  );
};

const hashJson = (value: unknown) => createHash("sha256")
  .update(JSON.stringify(canonicalizeJson(value)) ?? "__undefined__")
  .digest("hex");

const normalizeStateForRoundTrip = (value: unknown) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const state = value as Record<string, unknown>;
  const tasksData = Array.isArray(state.tasksData)
    ? state.tasksData.map(task => {
        if (!task || typeof task !== "object" || Array.isArray(task)) return task;
        const persistedTask = { ...task as Record<string, unknown> };
        ["earlyStart", "earlyFinish", "lateStart", "lateFinish", "float", "isCritical"]
          .forEach(field => delete persistedTask[field]);
        return persistedTask;
      })
    : state.tasksData;
  const reportingPeriods = Array.isArray(state.reportingPeriods)
    ? [...state.reportingPeriods].sort((left, right) => {
        const leftId = left && typeof left === "object" && "id" in left ? String(left.id) : "";
        const rightId = right && typeof right === "object" && "id" in right ? String(right.id) : "";
        return leftId.localeCompare(rightId);
      })
    : state.reportingPeriods;
  return { ...state, tasksData, reportingPeriods };
};

const describeStateDifferences = (actual: unknown, expected: unknown) => {
  if (!actual || typeof actual !== "object" || !expected || typeof expected !== "object") {
    return { actualType: typeof actual, expectedType: typeof expected };
  }
  const actualRecord = actual as Record<string, unknown>;
  const expectedRecord = expected as Record<string, unknown>;
  const differingKeys = Array.from(new Set([
    ...Object.keys(actualRecord),
    ...Object.keys(expectedRecord),
  ])).filter(key => hashJson(actualRecord[key]) !== hashJson(expectedRecord[key]));
  const firstArrayDifference = (key: string) => {
    const actualItems = Array.isArray(actualRecord[key]) ? actualRecord[key] : [];
    const expectedItems = Array.isArray(expectedRecord[key]) ? expectedRecord[key] : [];
    const index = Array.from({ length: Math.max(actualItems.length, expectedItems.length) })
      .findIndex((_, itemIndex) => hashJson(actualItems[itemIndex]) !== hashJson(expectedItems[itemIndex]));
    if (index < 0) return null;
    const actualItem = actualItems[index];
    const expectedItem = expectedItems[index];
    if (!actualItem || typeof actualItem !== "object" || !expectedItem || typeof expectedItem !== "object") {
      return { index, actualItem, expectedItem };
    }
    const actualItemRecord = actualItem as Record<string, unknown>;
    const expectedItemRecord = expectedItem as Record<string, unknown>;
    return {
      index,
      id: actualItemRecord.id ?? expectedItemRecord.id ?? null,
      differingFields: Array.from(new Set([
        ...Object.keys(actualItemRecord),
        ...Object.keys(expectedItemRecord),
      ])).filter(field => hashJson(actualItemRecord[field]) !== hashJson(expectedItemRecord[field])),
    };
  };
  return {
    differingKeys,
    firstTaskDifference: firstArrayDifference("tasksData"),
    firstAssignmentDifference: firstArrayDifference("assignments"),
    firstReportingPeriodDifference: firstArrayDifference("reportingPeriods"),
    reportingPeriodCounts: {
      actual: Array.isArray(actualRecord.reportingPeriods) ? actualRecord.reportingPeriods.length : null,
      expected: Array.isArray(expectedRecord.reportingPeriods) ? expectedRecord.reportingPeriods.length : null,
    },
  };
};

const resolveBackendOrigin = () => {
  const origin = process.env.QA_BACKEND_ORIGIN?.trim();
  if (!origin) throw new Error("QA_BACKEND_ORIGIN is required for saved-state performance smoke.");
  return origin.replace(/\/+$/g, "");
};

const expectApiResponseOk = async (response: APIResponse, label: string) => {
  if (response.ok()) return;
  const errorBody = await response.text().catch(() => "");
  throw new Error(`${label} failed with HTTP ${response.status()}: ${errorBody.slice(0, 300)}`);
};

const observeDialogLongTasks = async (page: Page) => {
  await page.evaluate(() => {
    const target = window as typeof window & {
      __qaSavedStateLongTasks?: Array<{ startTime: number; duration: number }>;
      __qaSavedStateLongTaskObserver?: PerformanceObserver;
    };
    target.__qaSavedStateLongTasks = [];
    const observer = new PerformanceObserver(list => {
      list.getEntries().forEach(entry => target.__qaSavedStateLongTasks?.push({
        startTime: entry.startTime,
        duration: entry.duration,
      }));
    });
    observer.observe({ type: "longtask", buffered: true });
    target.__qaSavedStateLongTaskObserver = observer;
  });
};

const stopDialogLongTaskObservation = async (page: Page) => page.evaluate(() => {
  const target = window as typeof window & {
    __qaSavedStateLongTasks?: Array<{ startTime: number; duration: number }>;
    __qaSavedStateLongTaskObserver?: PerformanceObserver;
  };
  target.__qaSavedStateLongTaskObserver?.disconnect();
  return target.__qaSavedStateLongTasks ?? [];
});

test("Saved states: production-shape open, Save, Load, Download and import stay responsive", async ({
  page,
  request,
}) => {
  test.setTimeout(480_000);
  const catalogBudgetMs = readPositiveBudget("QA_SAVED_STATE_CATALOG_BUDGET_MS", 100);
  const saveBudgetMs = readPositiveBudget("QA_SAVED_STATE_SAVE_BUDGET_MS", 1_500);
  const loadBudgetMs = readPositiveBudget("QA_SAVED_STATE_LOAD_BUDGET_MS", 1_000);
  const downloadBudgetMs = readPositiveBudget("QA_SAVED_STATE_DOWNLOAD_BUDGET_MS", 500);
  await withQaWorkspaceViaApi(page, request, async workspace => {
    if (!workspace.projectId) throw new Error("QA workspace projectId is missing.");
    const fixture = buildSavedStatePerformanceFixture();
    const backendOrigin = resolveBackendOrigin();
    const projectQuery = `projectId=${encodeURIComponent(workspace.projectId)}`;

    const catalogSeedSnapshot = {
      ...fixture.snapshot,
      tasksData: [],
      assignments: [],
      weeklyReportHistory: [],
    };
    const catalogSeedResponse = await request.put(`${backendOrigin}/api/state?${projectQuery}`, {
      data: {
        state: catalogSeedSnapshot,
        viewState: null,
        write: { changeId: `qa-catalog-seed-${Date.now()}` },
      },
    });
    await expectApiResponseOk(catalogSeedResponse, "saved-state catalog workspace seed");
    const catalogSeedAcknowledgment = await catalogSeedResponse.json() as {
      projectRevision?: number;
    };
    if (!Number.isInteger(catalogSeedAcknowledgment.projectRevision)) {
      throw new Error("Saved-state catalog workspace seed did not return a project revision.");
    }
    for (const [index, savedState] of fixture.savedStates.entries()) {
      const savedStateResponse = await request.post(`${backendOrigin}/api/saves?${projectQuery}`, {
        data: {
          name: savedState.name,
          captureId: `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
          expectedProjectRevision: catalogSeedAcknowledgment.projectRevision,
        },
      });
      await expectApiResponseOk(savedStateResponse, `saved-state catalog seed ${savedState.id}`);
    }

    const stateResponse = await request.put(`${backendOrigin}/api/state?${projectQuery}`, {
      data: {
        state: fixture.snapshot,
        viewState: null,
        write: { changeId: `qa-seed-${Date.now()}` },
      },
    });
    await expectApiResponseOk(stateResponse, "production-shape state seed");
    const scenarioResponse = await request.post(`${backendOrigin}/api/scenarios?${projectQuery}`, {
      data: {
        name: "QA Synthetic Scenario",
        lines: [{ id: "qa-scenario-line", taskTypeId: "qa-task-type", units: 2, dependencies: [] }],
        startDate: "2026-01-05T00:00:00.000Z",
        catalog: null,
        calculatedSchedule: { tasks: [{ id: "qa-scenario-task" }] },
        planningConstraint: { mode: "deadline", targetDeadline: "2026-02-01" },
      },
    });
    await expectApiResponseOk(scenarioResponse, "scenario seed");
    for (let index = 0; index < 2; index += 1) {
      const baselineResponse = await request.post(`${backendOrigin}/api/plans?${projectQuery}`, {
        data: {
          name: `QA Synthetic Baseline ${index + 1}`,
          state: fixture.snapshot,
          metadata: {
            schemaVersion: 1,
            reportingMode: "project",
            reason: "synthetic-performance-fixture",
          },
        },
      });
      await expectApiResponseOk(baselineResponse, `baseline seed ${index + 1}`);
    }
    const periodPlanResponse = await request.post(
      `${backendOrigin}/api/period-plans/snapshot?${projectQuery}`,
      {
        data: {
          kind: "cycle",
          rangeId: "qa-performance-cycle",
          label: "QA Performance Cycle",
          startDate: "2026-01-05",
          endDate: "2026-02-01",
          snapshot: fixture.snapshot,
          source: "manual_snapshot",
          versionKind: "manual",
          manifest: { source: "saved-state-performance" },
        },
      },
    );
    await expectApiResponseOk(periodPlanResponse, "period-plan seed");
    const pmDraftResponse = await request.post(`${backendOrigin}/api/pm-plans/draft?${projectQuery}`, {
      data: {
        scopeKind: "project",
        scopeKey: "project",
        name: "QA Saved-State PM Plan",
        reason: "saved-state-performance",
      },
    });
    await expectApiResponseOk(pmDraftResponse, "PM plan seed");
    const pmDraft = await pmDraftResponse.json() as { item?: { id?: string } };
    if (!pmDraft.item?.id) throw new Error("PM plan seed did not return an id.");
    const pmApproveResponse = await request.post(
      `${backendOrigin}/api/pm-plans/${encodeURIComponent(pmDraft.item.id)}/approve?${projectQuery}`,
      { data: { reason: "saved-state-performance approval" } },
    );
    await expectApiResponseOk(pmApproveResponse, "PM plan approval seed");
    const pmCorrectResponse = await request.post(
      `${backendOrigin}/api/pm-plans/${encodeURIComponent(pmDraft.item.id)}/correct?${projectQuery}`,
      { data: { reason: "saved-state-performance correct plan" } },
    );
    await expectApiResponseOk(pmCorrectResponse, "PM plan correct assignment seed");

    const consoleErrors: string[] = [];
    const runtimeErrors: string[] = [];
    page.on("console", message => {
      if (message.type() === "error") consoleErrors.push(message.text());
    });
    page.on("pageerror", error => runtimeErrors.push(error.message));

    await page.setViewportSize({ width: 1440, height: 1000 });
    await openQaWorkspaceRoute(page, workspace, "gantt");
    const headerControls = page.getByTestId("project-header-control-group");
    const openSaveButton = headerControls.getByRole("button", { name: "Сохранить", exact: true });
    const openLoadButton = headerControls.getByRole("button", { name: "Загрузить", exact: true });
    await expect(openSaveButton).toBeVisible();
    await expect(openLoadButton).toBeVisible();
    await expect(page.getByTestId("project-header-recalculate")).toHaveAttribute(
      "data-calculation-status",
      "fresh",
      { timeout: 60_000 },
    );

    await observeDialogLongTasks(page);
    const shellDurationsMs: number[] = [];
    const catalogDurationsMs: number[] = [];
    const shellWindows: Array<{ startedAt: number; visibleAt: number }> = [];
    for (let sample = 0; sample < 5; sample += 1) {
      const catalogResponsePromise = page.waitForResponse(response => {
        const url = new URL(response.url());
        return response.request().method() === "GET" && url.pathname.endsWith("/api/saves");
      });
      const shellWindow = await openSaveButton.evaluate(button => new Promise<{
        startedAt: number;
        visibleAt: number;
      }>((resolve, reject) => {
        if (!(button instanceof HTMLElement)) {
          reject(new Error("Save trigger is not an HTML element."));
          return;
        }
        const observer = new MutationObserver(() => {
          if (!document.querySelector('[data-testid="save-state-dialog"]')) return;
          const visibleAt = performance.now();
          observer.disconnect();
          resolve({ startedAt, visibleAt });
        });
        observer.observe(document.body, { childList: true, subtree: true });
        const startedAt = performance.now();
        button.click();
      }));
      const saveDialog = page.getByTestId("save-state-dialog");
      await expect(saveDialog).toBeVisible();
      const catalogResponse = await catalogResponsePromise;
      await catalogResponse.finished();
      if (sample === 0) {
        await expect(saveDialog.getByTestId("saved-state-row")).toHaveCount(fixture.counts.saves);
      }
      const catalogTiming = catalogResponse.request().timing();
      shellWindows.push(shellWindow);
      shellDurationsMs.push(shellWindow.visibleAt - shellWindow.startedAt);
      catalogDurationsMs.push(catalogTiming.responseEnd);
      await saveDialog.getByRole("button", { name: "Закрыть", exact: true }).click();
      await expect(saveDialog).toBeHidden();
    }
    const dialogLongTasks = await stopDialogLongTaskObservation(page);
    const openingLongTasks = dialogLongTasks.filter(entry => shellWindows.some(window => (
      entry.startTime <= window.visibleAt && entry.startTime + entry.duration >= window.startedAt
    )));
    console.info(
      `[saved-state-browser-perf] shellMs=${shellDurationsMs.map(value => value.toFixed(1)).join(",")} catalogMs=${catalogDurationsMs.map(value => value.toFixed(1)).join(",")} openingLongTaskMs=${openingLongTasks.map(value => value.duration.toFixed(1)).join(",")}`,
    );
    expect(percentile95(shellDurationsMs), `shell samples: ${shellDurationsMs.join(", ")}`).toBeLessThanOrEqual(250);
    expect(percentile95(catalogDurationsMs), `catalog samples: ${catalogDurationsMs.join(", ")}`).toBeLessThanOrEqual(catalogBudgetMs);
    expect(
      Math.max(0, ...openingLongTasks.map(entry => entry.duration)),
      `opening long tasks: ${openingLongTasks.map(entry => entry.duration).join(", ")}`,
    ).toBeLessThanOrEqual(200);
    await page.getByTestId("project-tab-timeline").click();
    await expect(page.getByTestId("project-panel-timeline")).toBeVisible({ timeout: 60_000 });
    await page.waitForTimeout(1_000);
    console.info("[saved-state-browser-perf] stage=dialog-budgets-pass");

    const savedStateWriteRequests: Array<{ path: string; bodyBytes: number }> = [];
    const onRequest = (browserRequest: Request) => {
      if (browserRequest.method() === "GET") return;
      const url = new URL(browserRequest.url());
      if (url.pathname.includes("/api/saves") || url.pathname.endsWith("/api/state")) {
        savedStateWriteRequests.push({
          path: `${browserRequest.method()} ${url.pathname}`,
          bodyBytes: browserRequest.postDataBuffer()?.byteLength ?? 0,
        });
      }
    };
    const snapshotMarkers: string[] = [];
    const saveDurationsMs: number[] = [];
    page.on("request", onRequest);
    for (let sample = 0; sample < 5; sample += 1) {
      await openSaveButton.click();
      const saveDialog = page.getByTestId("save-state-dialog");
      await expect(saveDialog).toBeVisible();
      const snapshotMarker = `QA perf ${Date.now()} ${sample + 1}`;
      snapshotMarkers.push(snapshotMarker);
      await saveDialog.getByPlaceholder("Например: Итоги спринта").fill(snapshotMarker);
      const saveSubmit = saveDialog.getByTestId("save-state-submit");
      await expect(saveSubmit).toBeEnabled();
      const saveStartedAt = await saveSubmit.evaluate(button => {
        if (!(button instanceof HTMLElement)) throw new Error("Save submit is not an HTML element.");
        const clickStartedAt = performance.now();
        button.click();
        return clickStartedAt;
      });
      await expect(saveDialog.getByRole("status")).toHaveText("Состояние проекта сохранено.", {
        timeout: 30_000,
      });
      const saveFinishedAt = await page.evaluate(() => performance.now());
      saveDurationsMs.push(saveFinishedAt - saveStartedAt);
      await saveDialog.getByRole("button", { name: "Закрыть", exact: true }).evaluate(button => {
        if (!(button instanceof HTMLElement)) throw new Error("Save dialog close is not an HTML element.");
        button.click();
      });
      await expect(saveDialog).toBeHidden();
    }
    page.off("request", onRequest);
    console.info("[saved-state-browser-perf] stage=save-response-visible");
    expect(percentile95(saveDurationsMs), `save samples: ${saveDurationsMs.join(", ")}`).toBeLessThanOrEqual(saveBudgetMs);
    const namedCaptureRequests = savedStateWriteRequests.filter(
      observedRequest => observedRequest.path === "POST /api/saves",
    );
    expect(namedCaptureRequests).toHaveLength(5);
    expect(namedCaptureRequests.every(observedRequest => observedRequest.bodyBytes < 8 * 1024)).toBe(true);
    expect(savedStateWriteRequests.filter(observedRequest => (
      observedRequest.path === "POST /api/saves/capture" ||
      observedRequest.path === "PUT /api/state"
    ))).toEqual([]);
    const snapshotMarker = snapshotMarkers.at(-1);
    if (!snapshotMarker) throw new Error("Saved-state marker was not created.");
    console.info(`[saved-state-browser-perf] stage=save-pass p95Ms=${percentile95(saveDurationsMs).toFixed(1)} samplesMs=${saveDurationsMs.map(value => value.toFixed(1)).join(",")}`);

    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("project-app-ready")).toBeVisible({ timeout: 60_000 });
    const reloadedHeaderControls = page.getByTestId("project-header-control-group");
    await expect(page.getByTestId("project-header-recalculate")).toHaveAttribute(
      "data-calculation-status",
      "fresh",
      { timeout: 60_000 },
    );
    const reloadedLoadButton = reloadedHeaderControls.getByRole("button", { name: "Загрузить", exact: true });
    const pendingLoadDialog = page.getByTestId("pending-load-dialog");
    const loadDurationsMs: number[] = [];
    for (let sample = 0; sample < 5; sample += 1) {
      await reloadedLoadButton.click();
      const loadDialog = page.getByTestId("load-state-dialog");
      await expect(loadDialog).toBeVisible();
      const savedStateRow = loadDialog.getByTestId("saved-state-row").filter({ hasText: snapshotMarker });
      await expect(savedStateRow).toHaveCount(1);
      const workspaceResponsePromise = page.waitForResponse(response => {
        const url = new URL(response.url());
        return response.request().method() === "GET" && url.pathname.endsWith("/workspace");
      });
      const loadStartedAt = await page.evaluate(() => performance.now());
      await savedStateRow.getByRole("button", { name: "Загрузить", exact: true }).click();
      const workspaceResponse = await workspaceResponsePromise;
      await workspaceResponse.finished();
      await expect(pendingLoadDialog).toBeVisible({ timeout: 30_000 });
      const loadVisibleAt = await page.evaluate(() => performance.now());
      loadDurationsMs.push(loadVisibleAt - loadStartedAt);
      if (sample < 4) {
        await pendingLoadDialog.getByRole("button", { name: "Отмена", exact: true }).click();
        await expect(pendingLoadDialog).toBeHidden();
      }
    }
    expect(percentile95(loadDurationsMs), `load samples: ${loadDurationsMs.join(", ")}`).toBeLessThanOrEqual(loadBudgetMs);
    console.info(`[saved-state-browser-perf] stage=load-handoff-pass p95Ms=${percentile95(loadDurationsMs).toFixed(1)} samplesMs=${loadDurationsMs.map(value => value.toFixed(1)).join(",")}`);
    await pendingLoadDialog.getByRole("button", { name: "Продолжить", exact: true }).click();
    await expect(pendingLoadDialog).toBeHidden({ timeout: 60_000 });
    await expect(page.getByTestId("project-app-ready")).toBeVisible({ timeout: 60_000 });

    const postLoadHeaderControls = page.getByTestId("project-header-control-group");
    await postLoadHeaderControls.getByRole("button", { name: "Сохранить", exact: true }).click();
    const downloadDialog = page.getByTestId("save-state-dialog");
    await expect(downloadDialog).toBeVisible();
    const downloadRow = downloadDialog.getByTestId("saved-state-row").filter({ hasText: snapshotMarker });
    await expect(downloadRow).toHaveCount(1);
    const downloadDurationsMs: number[] = [];
    let downloadedPath: string | null = null;
    let downloadedFilename = "";
    for (let sample = 0; sample < 5; sample += 1) {
      const downloadPromise = page.waitForEvent("download");
      const downloadStartedAt = await downloadRow
        .getByRole("button", { name: "Скачать", exact: true })
        .evaluate(button => {
          if (!(button instanceof HTMLElement)) throw new Error("Download action is not an HTML element.");
          const clickStartedAt = performance.now();
          button.click();
          return clickStartedAt;
        });
      const download = await downloadPromise;
      const downloadStartedAtObserved = await page.evaluate(() => performance.now());
      downloadDurationsMs.push(downloadStartedAtObserved - downloadStartedAt);
      downloadedPath = await download.path();
      downloadedFilename = download.suggestedFilename();
    }
    expect(percentile95(downloadDurationsMs), `download samples: ${downloadDurationsMs.join(", ")}`).toBeLessThanOrEqual(downloadBudgetMs);
    if (!downloadedPath) throw new Error("Playwright did not expose the downloaded saved-state path.");
    const downloadedWorkspace = JSON.parse(fs.readFileSync(downloadedPath, "utf8")) as {
      version?: number;
      state?: { tasksData?: unknown[]; assignments?: unknown[] };
      viewState?: unknown;
      scenarios?: Array<{ id?: string }>;
      planBaselines?: Array<{ id?: string }>;
      periodPlanVersions?: Array<{ id?: string }>;
      pmPlanVersions?: Array<{ id?: string }>;
      pmPlanCorrectAssignments?: unknown[];
      taskCompletionEvents?: unknown[];
    };
    expect(downloadedFilename).toMatch(/\.json$/i);
    expect(downloadedWorkspace.version).toBe(3);
    expect(downloadedWorkspace.state?.tasksData).toHaveLength(2_500);
    expect(downloadedWorkspace.state?.assignments).toHaveLength(2_400);
    expect(downloadedWorkspace.scenarios).toHaveLength(1);
    expect(downloadedWorkspace.planBaselines).toHaveLength(3);
    expect(downloadedWorkspace.periodPlanVersions).toHaveLength(1);
    expect(downloadedWorkspace.pmPlanVersions).toHaveLength(1);
    expect(downloadedWorkspace.pmPlanCorrectAssignments).toHaveLength(1);
    expect(downloadedWorkspace.taskCompletionEvents?.length).toBeGreaterThan(0);

    const assertServerMatchesDownloadedWorkspace = async (label: string) => {
      const [state, scenarios, plans, periodPlans, pmPlans] = await Promise.all([
        request.get(`${backendOrigin}/api/state?${projectQuery}`),
        request.get(`${backendOrigin}/api/scenarios?${projectQuery}`),
        request.get(`${backendOrigin}/api/plans?${projectQuery}`),
        request.get(`${backendOrigin}/api/period-plans?${projectQuery}`),
        request.get(`${backendOrigin}/api/pm-plans?scopeKind=project&scopeKey=project&${projectQuery}`),
      ]);
      await Promise.all([
        expectApiResponseOk(state, `${label} state read-back`),
        expectApiResponseOk(scenarios, `${label} scenarios read-back`),
        expectApiResponseOk(plans, `${label} plans read-back`),
        expectApiResponseOk(periodPlans, `${label} period plans read-back`),
        expectApiResponseOk(pmPlans, `${label} PM plans read-back`),
      ]);
      const [stateBody, scenariosBody, plansBody, periodPlansBody, pmPlansBody] = await Promise.all([
        state.json() as Promise<{ state?: unknown }>,
        scenarios.json() as Promise<{ items?: Array<{ id?: string }> }>,
        plans.json() as Promise<{ items?: Array<{ id?: string }> }>,
        periodPlans.json() as Promise<{ items?: Array<{ id?: string }> }>,
        pmPlans.json() as Promise<{ items?: Array<{ id?: string }> }>,
      ]);
      const actualStateHash = hashJson(normalizeStateForRoundTrip(stateBody.state));
      const expectedStateHash = hashJson(normalizeStateForRoundTrip(downloadedWorkspace.state));
      if (actualStateHash !== expectedStateHash) {
        console.info(
          `[saved-state-browser-perf] ${label} stateDiff=${JSON.stringify(describeStateDifferences(stateBody.state, downloadedWorkspace.state))}`,
        );
      }
      expect(actualStateHash, `${label} persisted state hash`).toBe(expectedStateHash);
      expect(scenariosBody.items?.map(item => item.id), `${label} scenario ids`).toEqual(
        downloadedWorkspace.scenarios?.map(item => item.id),
      );
      expect(plansBody.items?.map(item => item.id), `${label} baseline ids`).toEqual(
        downloadedWorkspace.planBaselines?.map(item => item.id),
      );
      expect(periodPlansBody.items?.map(item => item.id), `${label} period-plan ids`).toEqual(
        downloadedWorkspace.periodPlanVersions?.map(item => item.id),
      );
      expect(pmPlansBody.items?.map(item => item.id), `${label} PM-plan ids`).toEqual(
        downloadedWorkspace.pmPlanVersions?.map(item => item.id),
      );
    };
    await assertServerMatchesDownloadedWorkspace("saved-state restore");
    console.info(`[saved-state-browser-perf] stage=download-pass p95Ms=${percentile95(downloadDurationsMs).toFixed(1)} samplesMs=${downloadDurationsMs.map(value => value.toFixed(1)).join(",")}`);
    await downloadDialog.getByRole("button", { name: "Закрыть", exact: true }).click();

    await postLoadHeaderControls.getByRole("button", { name: "Загрузить", exact: true }).click();
    const importDialog = page.getByTestId("load-state-dialog");
    await importDialog.locator('input[type="file"][accept=".json,application/json"]').setInputFiles(downloadedPath);
    await expect(pendingLoadDialog).toBeVisible({ timeout: 30_000 });
    await pendingLoadDialog.getByRole("button", { name: "Продолжить", exact: true }).click();
    await expect(pendingLoadDialog).toBeHidden({ timeout: 60_000 });
    await assertServerMatchesDownloadedWorkspace("file import");
    console.info("[saved-state-browser-perf] stage=import-pass");

    await page.setViewportSize({ width: 390, height: 844 });
    const narrowHeaderControls = page.getByTestId("project-header-control-group");
    await narrowHeaderControls.getByRole("button", { name: "Сохранить", exact: true }).click();
    const narrowSaveDialog = page.getByTestId("save-state-dialog");
    await expect(narrowSaveDialog).toBeVisible();
    await expect(narrowSaveDialog.getByPlaceholder("Например: Итоги спринта")).toBeFocused();
    const narrowMarker = `QA narrow ${Date.now()}`;
    await narrowSaveDialog.getByPlaceholder("Например: Итоги спринта").fill(narrowMarker);
    await narrowSaveDialog.getByTestId("save-state-submit").click();
    await expect(narrowSaveDialog.getByRole("status")).toHaveText("Состояние проекта сохранено.", {
      timeout: 30_000,
    });
    const narrowOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(narrowOverflow).toBeLessThanOrEqual(0);
    await narrowSaveDialog.getByRole("button", { name: "Закрыть", exact: true }).click();
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("project-app-ready")).toBeVisible({ timeout: 60_000 });
    const reloadedNarrowHeaderControls = page.getByTestId("project-header-control-group");
    await reloadedNarrowHeaderControls.getByRole("button", { name: "Загрузить", exact: true }).click();
    const narrowLoadDialog = page.getByTestId("load-state-dialog");
    await expect(narrowLoadDialog).toBeVisible();
    const narrowRow = narrowLoadDialog.getByTestId("saved-state-row").filter({ hasText: narrowMarker });
    await expect(narrowRow).toHaveCount(1);
    await narrowRow.getByRole("button", { name: "Загрузить", exact: true }).click();
    await expect(pendingLoadDialog).toBeVisible({ timeout: 30_000 });
    await pendingLoadDialog.getByRole("button", { name: "Продолжить", exact: true }).click();
    await expect(pendingLoadDialog).toBeHidden({ timeout: 60_000 });
    const narrowPostLoadHeader = page.getByTestId("project-header-control-group");
    await narrowPostLoadHeader.getByRole("button", { name: "Сохранить", exact: true }).click();
    const narrowDownloadDialog = page.getByTestId("save-state-dialog");
    const narrowDownloadRow = narrowDownloadDialog.getByTestId("saved-state-row").filter({ hasText: narrowMarker });
    const narrowDownloadPromise = page.waitForEvent("download");
    await narrowDownloadRow.getByRole("button", { name: "Скачать", exact: true }).click();
    const narrowDownload = await narrowDownloadPromise;
    const narrowDownloadPath = await narrowDownload.path();
    if (!narrowDownloadPath) throw new Error("Narrow download path is missing.");
    await narrowDownloadDialog.getByRole("button", { name: "Закрыть", exact: true }).click();
    await narrowPostLoadHeader.getByRole("button", { name: "Загрузить", exact: true }).click();
    const narrowImportDialog = page.getByTestId("load-state-dialog");
    await narrowImportDialog.locator('input[type="file"][accept=".json,application/json"]').setInputFiles(narrowDownloadPath);
    await expect(pendingLoadDialog).toBeVisible({ timeout: 30_000 });
    await pendingLoadDialog.getByRole("button", { name: "Продолжить", exact: true }).click();
    await expect(pendingLoadDialog).toBeHidden({ timeout: 60_000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    console.info("[saved-state-browser-perf] stage=narrow-pass");

    expect(consoleErrors).toEqual([]);
    expect(runtimeErrors).toEqual([]);
  });
});
