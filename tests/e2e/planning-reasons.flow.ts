import { expect, test } from "@playwright/test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { withQaWorkspaceViaApi, openQaWorkspaceRoute } from "./helpers";
import { createDefaultPeriodPlanningDraft, getPeriodPlanningDraftStorageKey } from "../../src/lib/period-planning/draftStorage";
import type { PeriodPlanningRequest } from "../../src/lib/period-planning/types";
import { calculatePeriodPlanScenarioSchedule } from "../../src/lib/period-planning/calculatePeriodPlanScenarioSchedule";
import { deserializeSnapshot } from "../../src/lib/api";
import { writePeriodPause } from "../../src/lib/planning-optimization/periodPause";
import proofTransport from "../../backend/src/lib/planningProofTransport";
import { gzipSync } from "node:zlib";
import { capturePeriodConcreteEvidence } from "../../src/lib/period-planning/concreteExplanation";
import type { PeriodExplanationCache } from "../../src/lib/period-planning/candidateExplanations";

for (const evidenceMode of ["legacy", "captured"] as const) {
test(`period reasons: ${evidenceMode} capacity and dated cost in a real isolated project`, async ({ page, request }) => {
  const file = process.env.QA_PERIOD_REASONS_BUNDLE;
  test.skip(!file, "Requires a local diagnostic snapshot");
  if (!file || !process.env.QA_E2E_DB_PATH || !process.env.QA_BACKEND_ORIGIN) throw new Error("Isolated fixture required");
  test.setTimeout(600_000);
  const fixture = JSON.parse(readFileSync(file, "utf8"));
  const cache = fixture.run.checkpoint.periodExplanations;
  const explanation = cache.explanations[cache.candidates["period-bottleneck-wip-10"]];
  const planningRequest = { ...cache.states[explanation.candidateKey].materialization.request,
    activeBlockLimitPerResource: cache.states[explanation.publishedKey].materialization.request.activeBlockLimitPerResource,
  } as PeriodPlanningRequest;
  const artifacts = `tmp/planning-reasons-followup-20260922/browser-${evidenceMode}-${Date.now()}`;
  mkdirSync(artifacts, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
  await withQaWorkspaceViaApi(page, request, async workspace => {
    const url = `${process.env.QA_BACKEND_ORIGIN}/api/state?projectId=${workspace.projectId}`;
    const initial = await (await request.get(url)).json();
    const response = await request.put(url, { data: { state: { ...fixture.bundle.state, projectName: initial.state.projectName }, viewState: initial.viewState } });
    expect(response.ok(), await response.text()).toBe(true);
    const seeded = await (await request.get(url)).json();
    const before = seeded.state;
    // Rebind an actual saved search to the isolated QA project's identity. Recompute
    // its header from the real source; keep all evaluated schedules and controls intact.
    const fresh = calculatePeriodPlanScenarioSchedule({ snapshot: deserializeSnapshot(before), request: planningRequest,
      projectId: workspace.projectId!, projectRevision: seeded.revision.projectRevision, inspectCheckpointOnly: true }).optimizationReceipt!;
    expect(fresh.checkpoint.candidateSpaceFingerprint).toBe(fixture.run.checkpoint.candidateSpaceFingerprint);
    const checkpoint = structuredClone(fixture.run.checkpoint);
    checkpoint.projectId = workspace.projectId;
    checkpoint.projectRevision = seeded.revision.projectRevision;
    checkpoint.runId = fresh.runId;
    checkpoint.inputFingerprint = fresh.inputFingerprint;
    checkpoint.periodExplanations.inputFingerprint = fresh.inputFingerprint;
    for (const explanation of Object.values(checkpoint.periodExplanations.explanations) as Array<{ inputFingerprint: string }>) {
      explanation.inputFingerprint = fresh.inputFingerprint;
    }
    const savedProof = checkpoint.periodExplanations as PeriodExplanationCache;
    for (const explanation of Object.values(savedProof.explanations)) {
      if (evidenceMode === "captured") explanation.concreteEvidence = capturePeriodConcreteEvidence(deserializeSnapshot(before), savedProof, explanation);
      else delete explanation.concreteEvidence;
    }
    const runUrl = `${process.env.QA_BACKEND_ORIGIN}/api/planning-optimization-runs/${fresh.runId}`;
    const payload = proofTransport.encodePlanningPayload({
      writerId: "qa-reasons", expectedCheckpointRevision: 0, writerLeaseSeconds: 1,
      inputFingerprint: checkpoint.inputFingerprint, projectRevision: checkpoint.projectRevision,
      methodologyVersion: checkpoint.methodologyVersion, registryVersion: checkpoint.registryVersion,
      policyVersion: checkpoint.policyVersion, executionState: checkpoint.executionState,
      validity: checkpoint.validity, completeness: checkpoint.completeness, checkpoint, receipt: null,
    });
    const stored = await request.put(`${runUrl}/checkpoint?projectId=${workspace.projectId}`, {
      headers: { "Content-Type": "application/json", "Content-Encoding": "gzip" }, data: gzipSync(JSON.stringify(payload)),
    });
    expect(stored.ok(), await stored.text()).toBe(true);
    await request.post(`${runUrl}/release?projectId=${workspace.projectId}`, { data: { writerId: "qa-reasons" } });
    const pauseEntries: Record<string, string> = {};
    writePeriodPause({ getItem: key => pauseEntries[key] ?? null, setItem: (key, value) => { pauseEntries[key] = value; },
      removeItem: key => { delete pauseEntries[key]; } }, workspace.projectId!, fresh.runId, true);
    const draft = createDefaultPeriodPlanningDraft({ projectId: workspace.projectId!, previewSession: null,
      input: { kind: planningRequest.kind, selectedPeriodId: planningRequest.range.id, activeBlockLimitPerResource: planningRequest.activeBlockLimitPerResource ?? undefined,
        customStartDate: planningRequest.range.startDate, customEndDate: planningRequest.range.endDate, budgetRows: planningRequest.budgetRows,
        budgetTotal: planningRequest.budgetRows.reduce((sum, row) => sum + row.budget, 0), budgetSource: "manual", freezeMode: planningRequest.freezeMode,
        availabilityDrafts: planningRequest.availabilityDrafts, draftResourceId: "", draftStartDate: null, draftEndDate: null, draftType: "vacation" },
      ui: { dialogOpen: false, comparisonOpen: false, versionName: "QA причины", approvalReason: "", selectedGroupId: null,
        selectedTaskId: null, visibleRowLimits: {}, bodyScrollTop: null, registryScrollTop: null, detailScrollTop: null } });
    await page.addInitScript(({ key, draft, pauseEntries }) => {
      if (!sessionStorage.getItem(`${key}:qa-reasons`)) {
        localStorage.setItem(key, JSON.stringify(draft)); sessionStorage.setItem(`${key}:qa-reasons`, "1");
        for (const [key, value] of Object.entries(pauseEntries)) localStorage.setItem(key, value);
      }
    }, { key: getPeriodPlanningDraftStorageKey(workspace.projectId!)!, draft, pauseEntries });
    await openQaWorkspaceRoute(page, workspace, "planning");
    await expect(page.getByTestId("workspace-save-status-label")).toHaveText("Сохранено", { timeout: 60_000 });
    const dialog = page.getByTestId("planning-optimization-workspace");
    await page.goto(`/gant/p/${workspace.projectId}/?tab=planning&planningOptimization=period&optimizationRunId=${fresh.runId}&optimizationCandidateId=period-bottleneck-wip-10`);
    await expect(dialog.getByTestId("planning-progress-state")).toHaveText("Поиск остановлен. Результаты сохранены", { timeout: 90_000 });
    const details = dialog.locator('[aria-controls="planning-card-details-period-bottleneck-wip-10"]');
    await details.click({ timeout: 90_000 });
    const content = dialog.locator("#planning-card-details-period-bottleneck-wip-10");
    if (evidenceMode === "captured") {
      await expect(content).toContainText("Илья Чернышев");
      await expect(content).toContainText("170.6 ч по 215 работам");
      await expect(content).toContainText("78.8 ч");
      await expect(content).toContainText("16 рабочих дней");
    } else {
      await expect(content).toContainText("В старом расчёте подробные доказательства причин не сохранены");
      await expect(content).toContainText("Не расшифровано: +24 дн.");
    }
    await expect(content).toContainText("Админ MBA");
    await expect(content).toContainText("Никита Киселёв");
    await expect(content).toContainText("Объём остатка не увеличен");
    await expect(content).not.toContainText("Последовательные изменения складываются");
    await expect(content).not.toContainText("Сумма сверена");
    await content.getByRole("heading", { name: "Стоимость · 0,50 $" }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${artifacts}/desktop-cost.png`, fullPage: true });
    await content.getByRole("heading", { name: "Почему изменился результат" }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${artifacts}/desktop.png`, fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(content).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (evidenceMode === "captured") {
      await content.getByText("Какие работы занимают это время", { exact: false }).click();
      await expect(content).toContainText("7.1.13 Монтаж");
      await expect(content).not.toContainText("e-16");
    }
    await page.screenshot({ path: `${artifacts}/narrow.png`, fullPage: true });
    if (evidenceMode === "captured") await content.getByText("Какие работы занимают это время", { exact: false }).click();
    const budget = content.getByText("+7 дн. — лимит", { exact: false }).locator("..");
    await budget.getByText("Работы в этом сравнении", { exact: false }).click();
    await expect(budget).toContainText("Было:");
    await expect(budget).toContainText("Стало:");
    await expect(budget).toContainText("не складываются в дни проекта");
    await budget.getByText("Работы в этом сравнении", { exact: false }).click();
    await content.getByRole("heading", { name: "Стоимость · 0,50 $" }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${artifacts}/narrow-cost.png`, fullPage: true });
    await content.getByRole("heading", { name: "Почему изменился результат" }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${artifacts}/narrow-reasons.png`, fullPage: true });
    expect((await (await request.get(url)).json()).state).toEqual(before);
    expect(errors).toEqual([]);
    writeFileSync(`${artifacts}/evidence.json`, JSON.stringify({ url: page.url(), errors, projectUnchanged: true,
      visibleText: await content.innerText(), narrowWidth: 390, noOverflow: true }, null, 2));
  });
});
}
