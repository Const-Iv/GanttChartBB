import { test, expect } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { withQaWorkspaceViaApi } from "./helpers";
import { createCedarProject, createCedarRequest, DEMO_AS_OF } from "../fixtures/period-planning-demo/cedar.mjs";
import { createDefaultPeriodPlanningDraft, getPeriodPlanningDraftStorageKey } from "../../src/lib/period-planning/draftStorage";
import type { PeriodPlanningRequest } from "../../src/lib/period-planning/types";
import type { ProjectSnapshot } from "../../src/lib/types";

for (const width of [1280, 390]) test(`Cedar calculation, saved facts and rollback at ${width}px`, async ({ page, request }) => {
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
    const artifacts = `tmp/period-planning-demo/browser-${width}`;
    mkdirSync(artifacts, { recursive: true });
    await page.screenshot({ path: `${artifacts}/constraints.png`, fullPage: true });
    await page.getByTestId("period-planning-preview").click();
    const apply = page.getByRole("button", { name: "Применить вариант", exact: true });
    await expect(apply).toBeEnabled({ timeout: 150_000 });
    for (const mode of ["По сроку", "По стоимости", "Баланс"]) {
      await page.getByRole("button", { name: mode, exact: true }).click();
      await expect(apply).toBeEnabled();
    }
    await page.screenshot({ path: `${artifacts}/calculated.png`, fullPage: true });
    const text = await page.getByRole("dialog", { name: /Расчёт плана/ }).innerText();
    const overflow = await page.evaluate(() => ({ viewport: innerWidth, scroll: document.documentElement.scrollWidth }));
    expect(overflow.scroll).toBeLessThanOrEqual(overflow.viewport);
    await apply.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog", { name: /Расчёт плана/ })).toBeHidden({ timeout: 60_000 });
    await page.reload();
    await expect(page.getByTestId("workspace-save-status-label")).toHaveText("Сохранено", { timeout: 60_000 });
    const after = (await (await request.get(url)).json()).state;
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
    const baseline = createCedarRequest(state) as PeriodPlanningRequest;
    for (const row of baseline.budgetRows) await page.getByTestId(`period-planning-budget-row-${row.id}`).fill(String(row.budget));
    await page.getByTestId("period-planning-manual-approve").click();
    await expect(page.getByTestId("manual-pm-plan-ready")).toBeVisible();
    await page.getByTestId("manual-pm-plan-approve").click();
    await expect(page.getByTestId("manual-pm-plan-receipt")).toBeVisible({ timeout: 30_000 });
    for (const kind of ["week", "cycle", "quarter", "custom"]) {
      await page.getByTestId(`period-kind-${kind}`).click();
      if (kind === "custom") await expect(page.getByTestId("period-planning-custom-start")).toBeVisible();
      else await expect(page.getByTestId("period-planning-period-select")).toBeEnabled();
    }
    await page.getByTestId("period-kind-cycle").click();
    for (const start of ["2026-10-14", "2026-11-11", "2026-12-09", "2027-01-06"]) {
      await page.getByTestId("period-planning-period-select").selectOption(`reporting-cycle-${start}`);
      await expect(page.getByTestId("period-planning-period-select")).toHaveValue(`reporting-cycle-${start}`);
    }
    expect(errors).toEqual([]);
    writeFileSync(`${artifacts}/evidence.json`, JSON.stringify({ width, url: page.url(), overflow, errors, text,
      appliedAndReloaded: true, factsPreserved: true, rollbackAndReloadVerified: true, manualPlanSaved: true,
      periodKindsAndYearBoundary: true }, null, 2));
  });
});
