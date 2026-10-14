import { test, expect } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { seedTimelineHelicopterQaState, withQaWorkspaceViaApi } from "./helpers";
import { createDefaultPeriodPlanningDraft, getPeriodPlanningDraftStorageKey } from "../../src/lib/period-planning/draftStorage";
import { deserializeSnapshot } from "../../src/lib/api";
import { buildPeriodWorkLedger } from "../../src/lib/period-planning/workLedger";

for (const width of [1280, 390]) {
  test(`started task keeps its actual start while replanning remaining work at ${width}px`, async ({ page, request }) => {
    test.setTimeout(240_000);
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
    await page.setViewportSize({ width, height: 900 });
    await withQaWorkspaceViaApi(page, request, async workspace => {
      await seedTimelineHelicopterQaState(request, workspace);
      const url = `${process.env.QA_BACKEND_ORIGIN}/api/state?projectId=${workspace.projectId}`;
      const load = async () => (await request.get(url)).json();
      const initial = await load();
      const state = { ...initial.state, projectStartDate: "2026-10-07T12:00:00.000Z",
        tasksData: initial.state.tasksData.map((task: { id: string }) => ({ ...task,
          startDate: "2026-09-07T12:00:00.000Z", ...(task.id === "qa-task-1" ? {
            status: "in-progress", actualStart: "2026-09-08T12:00:00.000Z", remainingHours: 4,
            workPlan: { source: "manual" }, constraintType: "MSO", constraintDate: "2026-09-07T12:00:00.000Z",
            constraintMetadata: { version: 1, kind: "external", origin: "owner", reason: "Start commitment" },
          } : {}) })),
        assignments: initial.state.assignments.map((row: object) => ({ ...row, actualHours: 4, actualDaily: { "2026-09-08": 4 } })),
      };
      expect((await request.put(url, { data: { state, viewState: initial.viewState } })).ok()).toBe(true);
      const before = (await load()).state;
      const draft = createDefaultPeriodPlanningDraft({ projectId: workspace.projectId!, previewSession: null,
        input: { kind: "custom", selectedPeriodId: "custom", customStartDate: "2026-10-07", customEndDate: "2026-10-13",
          activeBlockLimitPerResource: 1, budgetRows: [], budgetTotal: 20000, budgetSource: "manual",
          freezeMode: "status", availabilityDrafts: [], draftResourceId: "", draftStartDate: null, draftEndDate: null, draftType: "vacation" },
        ui: { dialogOpen: false, comparisonOpen: false, versionName: "QA", approvalReason: "QA", selectedGroupId: null,
          selectedTaskId: null, visibleRowLimits: {}, bodyScrollTop: null, registryScrollTop: null, detailScrollTop: null } });
      await page.addInitScript(({ key, draft }) => {
        if (!sessionStorage.getItem(key + ":seeded")) {
          localStorage.setItem(key, JSON.stringify(draft)); sessionStorage.setItem(key + ":seeded", "1");
        }
      }, { key: getPeriodPlanningDraftStorageKey(workspace.projectId!)!, draft });
      await page.goto(`/gant/p/${workspace.projectId}/?tab=planning`);
      await expect(page.getByTestId("period-planning-panel")).toBeVisible({ timeout: 60_000 });
      await expect(page.getByTestId("workspace-save-status-label")).toHaveText("Сохранено", { timeout: 60_000 });
      const hydrated = (await load()).state;
      expect(hydrated.tasksData.find((task: { id: string }) => task.id === "qa-task-1").constraintDate).toEqual(before.tasksData.find((task: { id: string }) => task.id === "qa-task-1").constraintDate);
      const ledger = buildPeriodWorkLedger({ snapshot: deserializeSnapshot(hydrated), request: {
        kind: "custom", range: { kind: "custom", id: "qa", label: "QA", startDate: "2026-10-07", endDate: "2026-10-13" },
        freezeMode: "status", freezeBoundary: "2026-10-07", budgetRows: [], availabilityDrafts: [],
      } });
      expect(ledger.issues.map(issue => issue.code)).toContain("historical_start_constraint_violation");
      await page.getByTestId("period-planning-preview").click();
      await expect(page.getByText("Проверка всех вариантов завершена", { exact: true })).toBeVisible({ timeout: 150_000 });
      const issues = page.getByRole("region", { name: "Вопросы к данным", exact: true });
      await expect(issues).toContainText("Вопросы для расчёта: 0");
      await expect(issues).toContainText("это историческое нарушение не запрещает планировать остаток");
      const apply = page.getByRole("button", { name: "Применить вариант", exact: true });
      await expect(apply).toBeEnabled({ timeout: 30_000 });
      const overflow = await page.evaluate(() => ({ width: innerWidth, scroll: document.documentElement.scrollWidth }));
      expect(overflow.scroll).toBeLessThanOrEqual(overflow.width);
      const artifacts = `tmp/period-start-events/browser-${width}`;
      mkdirSync(artifacts, { recursive: true });
      await page.screenshot({ path: `${artifacts}/calculated.png`, fullPage: true });
      await apply.focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("dialog", { name: /Расчёт плана/ })).toBeHidden({ timeout: 60_000 });
      await page.reload();
      await expect(page.getByTestId("workspace-save-status-label")).toHaveText("Сохранено", { timeout: 60_000 });
      const after = (await load()).state;
      const oldTask = before.tasksData.find((task: { id: string }) => task.id === "qa-task-1");
      const newTask = after.tasksData.find((task: { id: string }) => task.id === "qa-task-1");
      for (const key of ["actualStart", "status", "remainingHours", "work", "constraintType", "constraintDate", "constraintMetadata"]) {
        expect(newTask[key]).toEqual(oldTask[key]);
      }
      expect(newTask.startDate.slice(0, 10)).toBe("2026-10-07");
      expect(after.assignments).toEqual(before.assignments);
      expect(errors).toEqual([]);
      writeFileSync(`${artifacts}/evidence.json`, JSON.stringify({ url: page.url(), width, overflow, errors,
        historicalWarning: true, appliedAndReloaded: true, actualsAndConstraintsPreserved: true }, null, 2));
    });
  });
}
