import { mkdirSync, writeFileSync } from "node:fs";
import { test, expect } from "@playwright/test";
import { seedTimelineHelicopterQaState, withQaWorkspaceViaApi } from "./helpers";
import { deserializeSnapshot } from "../../src/lib/api";
import type { Task } from "../../src/lib/types";
import { periodWorkCalendar, buildPeriodWorkLedger } from "../../src/lib/period-planning/workLedger";
import sharedLedger from "../../backend/src/lib/periodWorkLedger";

test.use({ actionTimeout: 15_000 });

for (const width of [1280, 390]) {
  test(`planning data clarity: blockers, history, editable remaining and return at ${width}px`, async ({ page, request }) => {
    test.setTimeout(180_000);
    const artifacts = `tmp/planning-data-clarity/browser-${width}`;
    mkdirSync(artifacts, { recursive: true });
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
    await page.setViewportSize({ width, height: 900 });
    await withQaWorkspaceViaApi(page, request, async workspace => {
      await seedTimelineHelicopterQaState(request, workspace);
      const stateUrl = `${process.env.QA_BACKEND_ORIGIN}/api/state?projectId=${encodeURIComponent(workspace.projectId!)}`;
      const seeded = await (await request.get(stateUrl)).json();
      const active = seeded.state.tasksData.find((task: { id: string }) => task.id === "qa-task-1");
      const historical = { ...active, id: "qa-history", name: "QA History", status: "done", progress: 100,
        work: 4, workPlan: { source: "manual" }, remainingHours: 0,
        plannedDailyHours: { "2020-01-01": 3 }, order: 0 };
      const state = { ...seeded.state, projectStartDate: seeded.state.projectStartDate.slice(0, 10) + "T12:00:00.000Z",
        tasksData: [historical, ...seeded.state.tasksData.map((task: { id: string }) => task.id === "qa-task-1"
          ? { ...task, status: "in-progress", progress: 0, workPlan: { source: "manual" }, remainingHours: null, remainingUnits: null } : task)],
        assignments: [...seeded.state.assignments.map((assignment: { taskId: string }) => ({ ...assignment, actualHours: 8,
          actualDaily: { [seeded.state.projectStartDate.slice(0, 10)]: 8 } })),
          { taskId: "qa-history", resourceId: "qa-resource-1", units: 100, actualHours: 4, actualDaily: { [seeded.state.projectStartDate.slice(0, 10)]: 4 } }],
      };
      const saved = await request.put(stateUrl, { data: { state, viewState: seeded.viewState } });
      expect(saved.ok(), await saved.text()).toBe(true);
      const initial = await (await request.get(stateUrl)).json();
      const ledger = buildPeriodWorkLedger({ snapshot: deserializeSnapshot(initial.state), request: {
        kind: "custom", range: { kind: "custom", id: "qa", label: "QA", startDate: state.projectStartDate.slice(0, 10), endDate: state.projectStartDate.slice(0, 10) },
        freezeMode: "status", freezeBoundary: state.projectStartDate.slice(0, 10), budgetRows: [], availabilityDrafts: [],
      } });
      expect(ledger.issues.map(issue => issue.code)).toEqual(["historical_work_profile", "missing_remaining_estimate"]);
      await page.goto(`/gant/p/${encodeURIComponent(workspace.projectId!)}/?tab=planning`);
      await expect(page.getByTestId("period-planning-panel")).toBeVisible({ timeout: 60_000 });
      await expect(page.getByRole("button", { name: "Расчёт актуален", exact: true })).toBeVisible({ timeout: 60_000 });
      await page.getByTestId("period-kind-custom").click();
      await expect(page.getByTestId("workspace-save-status-label")).toHaveText("Сохранено", { timeout: 30_000 });
      await page.getByTestId("period-planning-preview").click();
      const list = page.getByRole("region", { name: "Вопросы к данным", exact: true });
      await expect(list).toBeVisible({ timeout: 60_000 });
      await expect(list.getByRole("heading", { level: 2 })).toHaveText("Вопросы для расчёта: 1");
      const before = await (await request.get(stateUrl)).json();
      const history = list.getByRole("button", { name: /История завершённых задач: 1/ });
      await expect(history).toHaveAttribute("aria-expanded", "false");
      await expect(list.getByRole("button", { name: /Посмотреть историю/ })).toHaveCount(0);
      const search = list.getByRole("textbox", { name: "Поиск по блокирующим вопросам" });
      await search.fill("QA Task 1");
      await expect(list).toContainText("Найдено вопросов: 1 из 1");
      await history.focus();
      await page.keyboard.press("Enter");
      await expect(history).toHaveAttribute("aria-expanded", "true");
      const historyLink = list.getByRole("button", { name: /Посмотреть историю/ });
      await page.screenshot({ path: `${artifacts}/list.png`, fullPage: true });
      await historyLink.focus();
      await page.keyboard.press("Enter");
      const drawer = page.getByTestId("task-drawer");
      await expect(drawer).toBeVisible();
      await expect(drawer).toHaveAttribute("data-task-id", "qa-history");
      const explanation = drawer.locator('[data-planning-field="history"]');
      await expect(explanation).toBeFocused();
      await expect(explanation).toContainText("Остаток равен нулю");
      await expect(explanation).toContainText("Менять план ради расчёта не требуется");
      await expect(drawer.getByLabel("Осталось, часы", { exact: true })).toBeDisabled();
      await expect(drawer.getByLabel("План задачи", { exact: true })).toBeDisabled();
      await page.screenshot({ path: `${artifacts}/history.png`, fullPage: true });
      await page.keyboard.press("Escape");
      await expect(drawer).toHaveCount(0);
      await page.getByTestId("planning-data-return").click();
      await expect(search).toHaveValue("QA Task 1");
      await expect(history).toHaveAttribute("aria-expanded", "true");
      await expect(historyLink).toBeFocused();
      await list.locator('[data-planning-target-id="qa-task-1"]').click();
      const remaining = drawer.getByLabel("Осталось, часы", { exact: true });
      await expect(remaining).toBeEnabled();
      await expect(remaining).toBeFocused();
      await remaining.fill("4");
      await remaining.press("Enter");
      await expect(page.getByTestId("workspace-save-status-label")).toHaveText("Сохранено", { timeout: 30_000 });
      await expect(page.getByRole("status").filter({ hasText: "После сохранения остатка" })).toBeVisible();
      await page.keyboard.press("Escape");
      await page.getByTestId("planning-data-return").click();
      await expect(search).toHaveValue("QA Task 1");
      await expect(history).toHaveAttribute("aria-expanded", "true");
      await list.getByRole("button", { name: "Проверить данные снова" }).click();
      await expect(list.getByRole("heading", { level: 2 })).toHaveText("Вопросы для расчёта: 0", { timeout: 60_000 });
      await expect(list).toContainText("Нет блокирующих вопросов. История и предупреждения не мешают расчёту.");
      await expect(history).toHaveAttribute("aria-expanded", "true");
      await page.screenshot({ path: `${artifacts}/zero-blockers.png`, fullPage: true });
      const overflow = await page.evaluate(() => ({ viewport: innerWidth, scroll: document.documentElement.scrollWidth }));
      expect(overflow.scroll).toBeLessThanOrEqual(overflow.viewport);
      const final = await (await request.get(stateUrl)).json();
      expect(final.state.tasksData.find((task: { id: string }) => task.id === "qa-task-1").remainingHours).toBe(4);
      expect(final.state.tasksData.find((task: { id: string }) => task.id === "qa-history")).toEqual(before.state.tasksData.find((task: { id: string }) => task.id === "qa-history"));
      expect(final.state.assignments).toEqual(before.state.assignments);
      // Acceptance is simulated only in this current-run QA workspace.
      const accepted = sharedLedger.acceptHistoricalWorkIssues({ snapshot: deserializeSnapshot(final.state),
        request: { freezeMode: "status", freezeBoundary: state.projectStartDate.slice(0, 10) },
        ...periodWorkCalendar, acceptedAt: new Date().toISOString() });
      const acceptedHistories = new Map<string, Task["planningHistory"]>(accepted.tasksData.map((task: Task) => [task.id, task.planningHistory]));
      const candidate = { ...final.state, tasksData: final.state.tasksData.map((task: Record<string, unknown>) => task.id === "qa-history"
        ? { ...task, planningHistory: acceptedHistories.get("qa-history") } : task) };
      const acceptedHistory = candidate.tasksData.find((task: { id: string; planningHistory?: Task["planningHistory"] }) => task.id === "qa-history")!;
      expect(acceptedHistory.planningHistory?.acceptedIssues?.length).toBe(1);
      expect({ ...acceptedHistory, planningHistory: undefined }).toEqual({ ...final.state.tasksData.find((task: { id: string }) => task.id === "qa-history"), planningHistory: undefined });
      expect((await request.put(stateUrl, { data: { state: candidate, viewState: final.viewState } })).ok()).toBe(true);
      await page.reload();
      await expect(page.getByTestId("period-planning-panel")).toBeVisible({ timeout: 60_000 });
      await expect(page.getByRole("button", { name: "Расчёт актуален", exact: true })).toBeVisible({ timeout: 60_000 });
      await expect(page.getByTestId("workspace-save-status-label")).toHaveText("Сохранено", { timeout: 30_000 });
      const restoredDialog = page.getByRole("dialog", { name: /Расчёт плана/ });
      await expect(restoredDialog).toBeVisible({ timeout: 30_000 });
      await restoredDialog.getByRole("button", { name: "Назад", exact: true }).click();
      await expect(restoredDialog).toBeHidden();
      await page.getByTestId("period-planning-preview").click();
      const refreshedDialog = page.getByRole("dialog", { name: /Расчёт плана/ });
      await expect(refreshedDialog).toBeVisible({ timeout: 60_000 });
      await expect(refreshedDialog).not.toContainText("есть расхождение старого планового распределения");
      await expect(history).toHaveCount(0, { timeout: 60_000 });
      expect(errors).toEqual([]);
      writeFileSync(`${artifacts}/evidence.json`, JSON.stringify({ url: page.url(), width, overflow, errors, historyUnchanged: true, remainingSaved: 4, qaHistoryAcceptanceRefreshed: true }, null, 2));
    });
  });
}
