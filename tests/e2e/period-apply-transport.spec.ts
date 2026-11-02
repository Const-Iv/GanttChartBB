import { test, expect } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { withQaWorkspaceViaApi } from "./helpers";
import { createCedarProject, createCedarRequest, DEMO_AS_OF } from "../fixtures/period-planning-demo/cedar.mjs";
import { createDefaultPeriodPlanningDraft, getPeriodPlanningDraftStorageKey } from "../../src/lib/period-planning/draftStorage";
import type { PeriodPlanningRequest } from "../../src/lib/period-planning/types";
import type { ProjectSnapshot } from "../../src/lib/types";

for (const width of [1280, 390]) test(`large period apply, HTML 413 and rollback at ${width}px`, async ({ page, request }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", e => { if (e.type() === "error") errors.push(e.text()); });
  await page.setViewportSize({ width, height: 900 });
  await withQaWorkspaceViaApi(page, request, async workspace => {
    const state = createCedarProject(DEMO_AS_OF) as unknown as ProjectSnapshot;
    const input = createCedarRequest(state, "cut") as PeriodPlanningRequest;
    const url = `${process.env.QA_BACKEND_ORIGIN}/api/state?projectId=${workspace.projectId}`;
    const initial = await (await request.get(url)).json();
    expect((await request.put(url, { data: { state, viewState: initial.viewState } })).ok()).toBe(true);
    const before = (await (await request.get(url)).json()).state;
    const draft = createDefaultPeriodPlanningDraft({ projectId: workspace.projectId!, previewSession: null,
      input: { kind: "cycle", selectedPeriodId: input.range.id, customStartDate: input.range.startDate, customEndDate: input.range.endDate,
        activeBlockLimitPerResource: 3, budgetRows: input.budgetRows, budgetTotal: input.budgetRows.reduce((sum, row) => sum + row.budget, 0),
        budgetSource: "manual", freezeMode: "boundary", availabilityDrafts: [], draftResourceId: "", draftStartDate: null, draftEndDate: null, draftType: "vacation" },
      ui: { dialogOpen: false, comparisonOpen: false, versionName: "Cedar QA", approvalReason: "Учебная проверка",
        selectedGroupId: null, selectedTaskId: null, visibleRowLimits: {}, bodyScrollTop: null, registryScrollTop: null, detailScrollTop: null } });
    await page.addInitScript(({ key, draft }) => {
      if (!sessionStorage.getItem(key + ":seeded")) { localStorage.setItem(key, JSON.stringify(draft)); sessionStorage.setItem(key + ":seeded", "1"); }
    }, { key: getPeriodPlanningDraftStorageKey(workspace.projectId!)!, draft });
    await page.goto(`/gant/p/${workspace.projectId}/?tab=planning`);
    await expect(page.getByTestId("period-planning-panel")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId("workspace-save-status-label")).toHaveText("Сохранено", { timeout: 60_000 });
    await expect(page.getByRole("button", { name: /Дедлайн: 04\.02\.2027/ })).toBeVisible();
    await expect(page.getByTestId(`period-planning-budget-row-${input.budgetRows[0].id}`)).toHaveValue(String(input.budgetRows[0].budget));
    const artifacts = `tmp/period-apply-413/browser-${width}`;
    mkdirSync(artifacts, { recursive: true });
    await page.screenshot({ path: `${artifacts}/constraints.png`, fullPage: true });
    await page.getByTestId("period-planning-preview").click();
    const apply = page.getByRole("button", { name: "Применить вариант", exact: true });
    await expect(page.getByText("Проверка всех вариантов завершена", { exact: true })).toBeVisible({ timeout: 150_000 });
    await expect(apply).toBeEnabled({ timeout: 150_000 });
    for (const mode of ["По сроку", "По стоимости", "Баланс"]) {
      await page.getByRole("button", { name: mode, exact: true }).click();
      await expect(apply).toBeEnabled();
    }
    await page.screenshot({ path: `${artifacts}/calculated.png`, fullPage: true });
    const text = await page.getByRole("dialog", { name: /Расчёт плана/ }).innerText();
    const overflow = await page.evaluate(() => ({ viewport: innerWidth, scroll: document.documentElement.scrollWidth }));
    expect(overflow.scroll).toBeLessThanOrEqual(overflow.viewport);
    const runId = new URL(page.url()).searchParams.get("optimizationRunId");
    const applyPattern = "**/api/period-replans/apply?*";
    let attempts = 0;
    let sentBody: Buffer | null = null;
    await page.route(applyPattern, async route => {
      attempts++;
      const sent = route.request();
      expect(sent.headers()["content-encoding"]).toBe("gzip");
      sentBody = sent.postDataBuffer();
      expect(sentBody).not.toBeNull();
      const decoded = gunzipSync(sentBody!);
      expect(decoded.byteLength).toBeGreaterThan(512 * 1024);
      expect(sentBody!.byteLength).toBeLessThan(decoded.byteLength);
      await route.fulfill({ status: 413, contentType: "text/html", body: "<html>413 Request Entity Too Large</html>" });
    });
    await apply.click();
    const error = page.getByText(`Запрос применения превышает допустимый размер и отклонён сервером (HTTP 413). Повторное применение не устранит ошибку. Передайте администратору ID расчёта: ${runId}.`, { exact: true });
    await expect(error).toBeVisible({ timeout: 60_000 });
    expect(attempts).toBe(1);
    const historyUrl = `${process.env.QA_BACKEND_ORIGIN}/api/period-replans?projectId=${workspace.projectId}`;
    expect((await (await request.get(historyUrl)).json()).items).toHaveLength(0);
    expect((await (await request.get(url)).json()).state.assignments).toEqual(before.assignments);
    const errorOverflow = await page.evaluate(() => ({ viewport: innerWidth, scroll: document.documentElement.scrollWidth }));
    expect(errorOverflow.scroll).toBeLessThanOrEqual(errorOverflow.viewport);
    await page.screenshot({ path: `${artifacts}/html-413.png`, fullPage: true });
    // Lift only the simulated QA gate; production is never contacted.
    await page.unroute(applyPattern);
    let successfulBody: Buffer | null = null;
    page.on("request", sent => {
      if (sent.method() === "POST" && sent.url().includes("/period-replans/apply?")) successfulBody = sent.postDataBuffer();
    });
    await apply.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog", { name: /Расчёт плана/ })).toBeHidden({ timeout: 60_000 });
    await page.reload();
    await expect(page.getByTestId("workspace-save-status-label")).toHaveText("Сохранено", { timeout: 60_000 });
    const after = (await (await request.get(url)).json()).state;
    const history = (await (await request.get(historyUrl)).json()).items;
    expect(history).toHaveLength(1);
    expect(successfulBody).not.toBeNull();
    const replay = await request.post(`${process.env.QA_BACKEND_ORIGIN}/api/period-replans/apply?projectId=${workspace.projectId}`, {
      headers: { "content-type": "application/json", "content-encoding": "gzip" }, data: successfulBody!,
    });
    expect(replay.status(), await replay.text()).toBe(201);
    expect((await (await request.get(historyUrl)).json()).items).toHaveLength(1);
    expect(after.assignments).toEqual(before.assignments);
    expect(after.tasksData.filter((t: { isParent: boolean }) => !t.isParent)).toHaveLength(52);
    expect(after.tasksData).not.toEqual(before.tasksData);
    await page.getByRole("button", { name: "История", exact: true }).click();
    const rollback = page.getByTestId(/^period-rollback-/).first();
    await expect(rollback).toBeEnabled({ timeout: 30_000 });
    await page.screenshot({ path: `${artifacts}/saved-history.png`, fullPage: true });
    await rollback.click();
    const rollbackDialog = page.getByTestId("period-rollback-dialog");
    await expect(rollbackDialog).toBeVisible();
    await expect(rollbackDialog.getByRole("button", { name: "Отменить применение", exact: true })).toBeEnabled();
    await rollbackDialog.getByRole("button", { name: "Отменить применение", exact: true }).click();
    await expect(rollbackDialog).toBeHidden({ timeout: 30_000 });
    await page.reload();
    await expect(page.getByTestId("workspace-save-status-label")).toHaveText("Сохранено", { timeout: 60_000 });
    const restored = (await (await request.get(url)).json()).state;
    expect(restored.assignments).toEqual(before.assignments);
    expect(restored.tasksData.map((t: { id: string; plannedDailyHours: object }) => [t.id, t.plannedDailyHours]))
      .toEqual(before.tasksData.map((t: { id: string; plannedDailyHours: object }) => [t.id, t.plannedDailyHours]));
    const unexpectedErrors = errors.filter(message => !/Failed to load resource:.*413/.test(message));
    expect(unexpectedErrors).toEqual([]);
    const finalHistory = (await (await request.get(historyUrl)).json()).items;
    expect(finalHistory).toHaveLength(1);
    expect(finalHistory[0].status).toBe("rolled_back");
    writeFileSync(`${artifacts}/evidence.json`, JSON.stringify({ width, url: page.url(), database: process.env.QA_E2E_DB_PATH,
      runId, text, overflow, blockedAttempts: attempts, successfulBodyBytes: successfulBody!.byteLength,
      rawBodyBytes: gunzipSync(successfulBody!).byteLength, errors: unexpectedErrors,
      html413Visible: true, appliedAndReloaded: true, idempotencyVerified: true, factsPreserved: true, rollbackVerified: true }, null, 2));
  });
});
