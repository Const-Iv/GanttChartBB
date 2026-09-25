import { expect, test } from "@playwright/test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { openQaWorkspaceRoute, withQaWorkspaceViaApi } from "./helpers";
import { createDefaultPeriodPlanningDraft, getPeriodPlanningDraftStorageKey } from "../../src/lib/period-planning/draftStorage";
import type { PeriodPlanningRequest } from "../../src/lib/period-planning/types";
import { deserializeSnapshot } from "../../src/lib/api";
import { buildPeriodWorkLedger } from "../../src/lib/period-planning/workLedger";

// Private project snapshots stay outside Git and enter only a new QA workspace.
test("period recovery: real snapshot calculates, applies and survives reload", async ({ page, request }) => {
  const bundlePath = process.env.QA_PERIOD_RECOVERY_BUNDLE;
  test.skip(!bundlePath, "Requires a locally prepared, revision-bound project copy");
  if (!bundlePath || !process.env.QA_E2E_DB_PATH || !process.env.QA_BACKEND_ORIGIN) throw new Error("Isolated recovery fixture required");
  test.setTimeout(600_000);
  const bundle = JSON.parse(readFileSync(bundlePath, "utf8")) as {
    sourceDigest: string; expectedAfterSnapshot: Record<string, unknown>;
  };
  const originalRequest = JSON.parse(readFileSync(join(dirname(bundlePath), "request.json"), "utf8")) as PeriodPlanningRequest;
  const artifacts = `tmp/period-recovery-browser/${Date.now()}`;
  mkdirSync(artifacts, { recursive: true });
  const errors: string[] = [];
  let reportSaveFailure: (error: Error) => void;
  const saveFailure = new Promise<never>((_resolve, reject) => { reportSaveFailure = reject; });
  void saveFailure.catch(() => undefined);
  const started = Date.now();
  page.on("response", async response => {
    if (response.url().includes("/period-replans/")) {
      const detail = response.status() >= 400 ? await response.text().catch(() => "Unreadable response") : "";
      console.log("Recovery operation", response.request().method(), new URL(response.url()).pathname,
        response.status(), detail.slice(0, 2000));
    }
    if (!response.url().includes("/planning-optimization-runs/") || response.request().method() !== "PUT") return;
    console.log("Recovery checkpoint", response.status(), `${Date.now() - started}ms`);
    if (response.status() >= 400) {
      const message = await response.text().catch(() => "Unreadable response");
      reportSaveFailure(new Error(`Checkpoint HTTP ${response.status()}: ${message.slice(0, 1000)}`));
    }
  });
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
  await withQaWorkspaceViaApi(page, request, async workspace => {
    const url = `${process.env.QA_BACKEND_ORIGIN}/api/state?projectId=${encodeURIComponent(workspace.projectId!)}`;
    const load = async () => (await request.get(url)).json();
    const initial = await load();
    const state = { ...bundle.expectedAfterSnapshot, projectName: initial.state.projectName };
    const seeded = await request.put(url, { data: { state, viewState: initial.viewState } });
    expect(seeded.ok(), await seeded.text()).toBe(true);
    const before = (await load()).state;
    const draft = createDefaultPeriodPlanningDraft({ projectId: workspace.projectId!, previewSession: null,
      input: { kind: originalRequest.kind, selectedPeriodId: originalRequest.range.id,
        activeBlockLimitPerResource: originalRequest.activeBlockLimitPerResource ?? undefined,
        customStartDate: originalRequest.range.startDate, customEndDate: originalRequest.range.endDate,
        budgetRows: originalRequest.budgetRows, budgetTotal: originalRequest.budgetRows.reduce((sum, row) => sum + row.budget, 0),
        budgetSource: "manual", freezeMode: originalRequest.freezeMode, availabilityDrafts: originalRequest.availabilityDrafts,
        draftResourceId: "", draftStartDate: null, draftEndDate: null, draftType: "vacation" },
      ui: { dialogOpen: false, comparisonOpen: false, versionName: "QA полная проверка", approvalReason: "Проверка сохранности",
        selectedGroupId: null, selectedTaskId: null, visibleRowLimits: {}, bodyScrollTop: null, registryScrollTop: null, detailScrollTop: null } });
    // Restore the actual request: an empty budget input would create a new zero-budget constraint.
    await page.addInitScript(({ key, draft }) => {
      const marker = `${key}:qa-seeded`;
      if (!sessionStorage.getItem(marker)) {
        localStorage.setItem(key, JSON.stringify(draft));
        sessionStorage.setItem(marker, "1");
      }
    }, { key: getPeriodPlanningDraftStorageKey(workspace.projectId!)!, draft });
    await openQaWorkspaceRoute(page, workspace, "planning");
    await expect(page.getByTestId("period-planning-panel")).toBeVisible({ timeout: 90_000 });
    await expect(page.getByTestId("period-planning-period-select")).toHaveValue(originalRequest.range.id);
    await expect(page.getByTestId("period-planning-wip-input")).toHaveValue(String(originalRequest.activeBlockLimitPerResource));
    await expect(page.getByTestId("workspace-save-status-label")).toHaveText("Сохранено", { timeout: 60_000 });
    await page.getByTestId("period-planning-preview").click();
    await expect(page.getByRole("dialog", { name: /Расчёт плана/ })).toBeVisible({ timeout: 30_000 });
    const apply = page.getByRole("button", { name: "Применить вариант", exact: true });
    await Promise.race([saveFailure,
      expect(page.getByText("Проверка всех вариантов завершена", { exact: true })).toBeVisible({ timeout: 360_000 })]);
    await expect(apply).toBeEnabled({ timeout: 360_000 });
    await page.screenshot({ path: `${artifacts}/calculated.png`, fullPage: true });
    const runId = new URL(page.url()).searchParams.get("optimizationRunId");
    expect(runId).toBeTruthy();
    const loadRun = async () => (await (await request.get(`${process.env.QA_BACKEND_ORIGIN}/api/planning-optimization-runs/${runId}?projectId=${workspace.projectId}`)).json()).item;
    let saved = await loadRun();
    await expect.poll(async () => {
      if (saved.executionState !== "complete") saved = await loadRun();
      return saved.executionState;
    }, { timeout: 60_000, intervals: [1000, 3000] }).toBe("complete");
    expect(saved.validity).toBe("complete_valid");
    expect(saved.receipt.preparationState).toBe("complete");
    expect(saved.receipt.searchQuality.checkedCandidateCount).toBe(saved.receipt.searchQuality.plannedCandidateCount);
    const states = Object.values(saved.checkpoint.periodExplanations.states) as Array<{ materialization?: { request: PeriodPlanningRequest } }>;
    expect(states.find(state => state.materialization)?.materialization?.request).toEqual(originalRequest);
    await page.reload();
    await expect(apply).toBeEnabled({ timeout: 90_000 });
    await apply.click();
    try {
      await expect(page.getByRole("dialog", { name: /Расчёт плана/ })).toBeHidden({ timeout: 90_000 });
    } catch (error) {
      const observed = await load();
      writeFileSync(`${artifacts}/failed-operation.json`, JSON.stringify({ revision: observed.revision,
        stateUnchanged: JSON.stringify(observed.state) === JSON.stringify(before), errors }, null, 2));
      throw error;
    }
    await page.reload();
    await expect(page.getByTestId("workspace-save-status-label")).toHaveText("Сохранено", { timeout: 90_000 });
    const after = (await load()).state;
    expect(after.assignments).toEqual(before.assignments);
    expect(after.resourcePayments).toEqual(before.resourcePayments);
    expect(after.tasksData.filter((task: { status: string }) => task.status === "done"))
      .toEqual(before.tasksData.filter((task: { status: string }) => task.status === "done"));
    const reread = buildPeriodWorkLedger({ snapshot: deserializeSnapshot(after), request: originalRequest });
    expect(reread.issues).toEqual([]);
    expect(errors).toEqual([]);
    await page.screenshot({ path: `${artifacts}/applied-reload.png`, fullPage: true });
    writeFileSync(`${artifacts}/evidence.json`, JSON.stringify({ url: page.url(), database: process.env.QA_E2E_DB_PATH,
      sourceDigest: bundle.sourceDigest, runId, checked: saved.receipt.searchQuality.checkedCandidateCount,
      selectedByMode: saved.receipt.selectedByMode, currentWip: after.planningPolicy.activeBlockLimitPerResource,
      dataIssuesAfterReload: reread.issues.length,
      assertions: ["complete-valid", "full-search", "reload", "apply", "completed-history-preserved", "actuals-payments-preserved", "no-recurring-data-issues"], errors }, null, 2));
  });
});
