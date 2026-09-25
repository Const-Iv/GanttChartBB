import { expect, test } from "@playwright/test";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { openQaWorkspaceRoute, openTaskDrawerForTaskId, closeTaskDrawer, seedDrawerRegressionQaState, withQaWorkspaceViaApi } from "./helpers";

test("Work estimates: precise plan sources, independent facts and segment remainder persist on desktop and narrow screens", async ({ page, request }, testInfo) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  const artifactDir = path.resolve(".agent-optimization/outputs/browser-oracles/work-estimates-20260907/implementation", `${Date.now()}`);
  fs.mkdirSync(artifactDir, { recursive: true });
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
  await withQaWorkspaceViaApi(page, request, async workspace => {
    await seedDrawerRegressionQaState(request, workspace);
    const origin = process.env.QA_BACKEND_ORIGIN;
    if (!origin || !process.env.QA_E2E_DB_PATH) throw new Error("An isolated QA database and backend are required.");
    const stateUrl = `${origin}/api/state?projectId=${encodeURIComponent(workspace.projectId!)}`;
    const load = async () => (await request.get(stateUrl)).json();
    const initial = await load();
    const day = "2026-09-07";
    const norm = { id: "qa-two-minutes", taskTypeId: "qa-check", unitCount: 1, minutesPerUnit: 2 };
    const task = { ...initial.state.tasksData[0], id: "qa-work-estimate", name: "QA Проверка заданий", startDate: day,
      isParent: false, parentId: null, status: "todo", progress: 0, isCollapsed: false, level: 0,
      duration: 1, work: 2 / 60, workUnits: 1, workNormId: norm.id, taskTypeId: norm.taskTypeId,
      workPlan: { source: "norm", norm: { id: norm.id, unitCount: 1, minutesPerUnit: 2 } },
      assignedResources: ["qa-estimate-resource"], plannedDailyHours: { [day]: 2 / 60 },
      segments: [{ id: "qa-segment", startDate: day, duration: 1, status: "todo", loadHours: 2 / 60, unitCount: 1 }] };
    const saved = await request.put(stateUrl, { data: { state: { ...initial.state,
      projectStartDate: day, tasksData: [task], taskTypes: [{ id: norm.taskTypeId, name: "Проверка", color: "#000000" }], workNorms: [norm],
      resources: [{ id: "qa-estimate-resource", firstName: "QA", lastName: "Исполнитель", roleId: null, color: "#000000", maxUnits: 40, hourlyRate: 10, isActive: true }],
      assignments: [{ taskId: task.id, resourceId: "qa-estimate-resource", units: 100, actualHours: 5 / 60,
        actualDaily: { [day]: 2 / 60 } }], resourceCalendars: [], resourceRates: [],
    }, viewState: initial.viewState } });
    expect(saved.ok(), await saved.text()).toBe(true);
    await openQaWorkspaceRoute(page, workspace);
    await openTaskDrawerForTaskId(page, task.id);
    const drawer = page.getByTestId("task-drawer");
    const fields = drawer.getByRole("region", { name: "План, факт и остаток задачи" });
    await expect(fields.getByLabel("План задачи", { exact: true })).toHaveValue("0:02");
    await expect(drawer.getByLabel("План сегмента 1", { exact: true })).toHaveValue("0:02");
    await expect(fields).toContainText("Факт без однозначного сегмента: 0:03");
    await expect(fields).toContainText("Остаток работы: Нет данных");
    await fields.getByLabel("Осталось, единицы", { exact: true }).fill("1");
    await fields.getByLabel("Осталось, единицы", { exact: true }).press("Enter");
    await expect(fields).toContainText("Прогноз всего: 0:07");
    await fields.getByLabel("План задачи", { exact: true }).fill("0:42");
    await fields.getByLabel("План задачи", { exact: true }).press("Enter");
    await expect(fields.getByLabel("Источник плана", { exact: true })).toHaveValue("manual");
    await expect.poll(async () => (await load()).state.tasksData[0].work).toBe(0.7);
    await page.reload();
    await openTaskDrawerForTaskId(page, task.id);
    await expect(fields.getByLabel("План задачи", { exact: true })).toHaveValue("0:42");
    await expect(fields.getByLabel("Источник плана", { exact: true })).toHaveValue("manual");
    const afterManual = (await load()).state;
    expect(afterManual.tasksData[0].progress).toBe(0);
    expect(afterManual.tasksData[0].status).toBe("in-progress");
    expect(afterManual.assignments[0].actualHours).toBe(5 / 60);
    await fields.getByLabel("Источник плана", { exact: true }).selectOption("norm");
    await expect(fields.getByLabel("План задачи", { exact: true })).toHaveValue("0:02");
    await drawer.getByLabel("План сегмента 1", { exact: true }).fill("0:00:30");
    await drawer.getByLabel("План сегмента 1", { exact: true }).press("Enter");
    await expect(fields.getByLabel("Источник плана", { exact: true })).toHaveValue("manual");
    await expect(fields).toContainText("<1 мин");
    await expect(drawer).not.toContainText("<1 мин ч");
    await drawer.getByLabel("Осталось по сегменту 1", { exact: true }).fill("0:00:15");
    await drawer.getByLabel("Осталось по сегменту 1", { exact: true }).press("Enter");
    await expect.poll(async () => (await load()).state.tasksData[0].segments[0].remainingHours).toBe(15 / 3600);
    await page.screenshot({ path: path.join(artifactDir, "desktop.png") });
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(fields.getByLabel("План задачи", { exact: true })).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await fields.getByLabel("План задачи", { exact: true }).focus();
    await expect(fields.getByLabel("План задачи", { exact: true })).toBeFocused();
    await page.screenshot({ path: path.join(artifactDir, "narrow.png") });
    await closeTaskDrawer(page);
    await expect(drawer).toBeHidden();
    await page.reload();
    await openTaskDrawerForTaskId(page, task.id);
    await expect(drawer.getByLabel("Осталось по сегменту 1", { exact: true })).toHaveValue("0:00:15");
    expect(errors).toEqual([]);
    fs.writeFileSync(path.join(artifactDir, "evidence.json"), JSON.stringify({
      url: page.url(), database: process.env.QA_E2E_DB_PATH, frontendMode: process.env.QA_E2E_FRONTEND_MODE ?? "development",
      test: testInfo.title, result: "PASS", criticalPoints: ["norm-two-minutes", "manual-priority-reload", "dated-and-undated-fact-once",
        "remaining-units", "subminute-segment-plan", "segment-remainder-reload", "390px-no-overflow", "focus-and-close"], errors,
    }, null, 2));
  });
});


test("Planning data reconciliation: calculated remainder and exhausted-plan guard survive reload", async ({ page, request }, testInfo) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
  await withQaWorkspaceViaApi(page, request, async workspace => {
    await seedDrawerRegressionQaState(request, workspace);
    if (!process.env.QA_BACKEND_ORIGIN || !process.env.QA_E2E_DB_PATH) throw new Error("Isolated QA runtime required");
    const stateUrl = `${process.env.QA_BACKEND_ORIGIN}/api/state?projectId=${encodeURIComponent(workspace.projectId!)}`;
    const load = async () => (await request.get(stateUrl)).json();
    const initial = await load();
    const day = "2026-09-09";
    const work = { ...initial.state.tasksData[0], id: "qa-remainder", name: "QA Остаток работы", startDate: day,
      duration: 1, isParent: false, parentId: null, status: "todo", progress: 0, isCollapsed: false, level: 0,
      work: 10, workPlan: null, remainingHours: null, remainingUnits: null, taskTypeId: null, segments: [],
      dependencies: [], assignedResources: ["qa-r"], plannedDailyHours: { [day]: 10 }, constraintType: "MSO", constraintDate: day };
    const seeded = { ...initial.state, projectStartDate: day, tasksData: [work],
      resources: [{ id: "qa-r", firstName: "QA", lastName: "Исполнитель", roleId: null, color: "#000000", maxUnits: 100, hourlyRate: 10, isActive: true }],
      assignments: [{ taskId: work.id, resourceId: "qa-r", units: 100, actualHours: 1, actualDaily: { "2026-09-08": 1 } }],
      workNorms: [], resourceRates: [], resourceCalendars: [] };
    expect((await request.put(stateUrl, { data: { state: seeded, viewState: initial.viewState } })).ok()).toBe(true);
    await openQaWorkspaceRoute(page, workspace);
    await openTaskDrawerForTaskId(page, work.id);
    const drawer = page.getByTestId("task-drawer");
    const fields = drawer.getByRole("region", { name: "План, факт и остаток задачи" });
    await expect(fields).toContainText("Расчётный остаток (план − факт): 9:00");
    await expect(fields.getByLabel("Осталось, часы", { exact: true })).toHaveValue("");
    await expect(fields.getByLabel("Источник плана", { exact: true })).toContainText("Сохранённая оценка задачи");
    const first = await load();
    expect(first.state.tasksData[0]).toMatchObject({ status: "in-progress", progress: 0, work: 10 });
    for (const width of [1346, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await expect(fields.getByLabel("Осталось, часы", { exact: true })).toBeVisible();
      await fields.getByLabel("Осталось, часы", { exact: true }).focus();
      await expect(fields.getByLabel("Осталось, часы", { exact: true })).toBeFocused();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await page.screenshot({ path: testInfo.outputPath(`remainder-${width}.png`) });
    }
    await closeTaskDrawer(page);
    await page.goto("about:blank");
    const current = await load();
    current.state.assignments[0].actualHours = 12;
    current.state.assignments[0].actualDaily = { "2026-09-08": 12 };
    expect((await request.put(stateUrl, { data: { state: current.state, viewState: current.viewState } })).ok()).toBe(true);
    await openQaWorkspaceRoute(page, workspace);
    await openTaskDrawerForTaskId(page, work.id);
    await expect(fields).toContainText("Плановые часы уже израсходованы, но задача не завершена");
    await expect(fields).toContainText("Остаток работы: Нет данных");
    await closeTaskDrawer(page);
    await page.goto(`/gant/p/${encodeURIComponent(workspace.projectId!)}/?tab=planning`);
    await expect(page.getByTestId("period-planning-panel")).toBeVisible({ timeout: 60_000 });
    await page.getByTestId("period-kind-custom").click();
    await page.getByTestId("period-planning-budget-total").fill("10000");
    await expect(page.getByTestId("workspace-save-status-label")).toHaveText("Сохранено", { timeout: 30_000 });
    await page.getByTestId("period-planning-preview").click();
    const questions = page.getByRole("region", { name: "Вопросы к данным" });
    await expect(questions).toBeVisible({ timeout: 60_000 });
    await expect(questions.getByRole("heading")).toContainText("Вопросы к данным: 1");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath("remaining-question-390.png") });
    await expect(page.getByRole("button", { name: "Применить вариант", exact: true })).toBeDisabled();
    await questions.getByRole("button", { name: "Открыть поле задачи →" }).click();
    await expect(fields.getByLabel("Осталось, часы", { exact: true })).toBeFocused();
    await fields.getByLabel("Осталось, часы", { exact: true }).fill("2:00");
    await fields.getByLabel("Осталось, часы", { exact: true }).press("Enter");
    await expect(fields).toContainText("Прогноз всего: 14:00");
    await expect.poll(async () => (await load()).state.tasksData[0].remainingHours).toBe(2);
    await closeTaskDrawer(page);
    await page.getByRole("button", { name: "Вернуться к вопросам", exact: true }).click();
    await page.getByRole("button", { name: "Проверить данные снова", exact: true }).click();
    await expect(questions).toBeHidden({ timeout: 60_000 });
    const apply = page.getByRole("button", { name: "Применить вариант", exact: true });
    await expect(apply).toBeEnabled({ timeout: 60_000 });
    const beforeApply = await load();
    await apply.click();
    await expect(page.getByRole("dialog", { name: /Расчёт плана/ })).toBeHidden({ timeout: 60_000 });
    const applied = await load();
    expect(applied.state.tasksData[0].work).toBe(10);
    expect(applied.state.tasksData[0].planningHistory.beforeReplan.plannedDailyHours).toEqual(beforeApply.state.tasksData[0].plannedDailyHours);
    expect(Object.values(applied.state.tasksData[0].plannedDailyHours).reduce((sum: number, hours) => sum + Number(hours), 0)).toBe(2);
    expect(applied.state.assignments).toEqual(beforeApply.state.assignments);
    await openQaWorkspaceRoute(page, workspace);
    await page.reload();
    await openTaskDrawerForTaskId(page, work.id);
    await expect(fields.getByLabel("Осталось, часы", { exact: true })).toHaveValue("2:00");
    expect((await load()).state.tasksData[0]).toMatchObject({ work: 10, progress: 0, status: "in-progress", remainingHours: 2 });
    await page.screenshot({ path: testInfo.outputPath("confirmed-remainder.png") });
    expect(errors).toEqual([]);
    await testInfo.attach("reconciliation-evidence", { body: JSON.stringify({ url: page.url(), database: process.env.QA_E2E_DB_PATH,
      points: ["10-1=9", "manual-field-empty", "saved-estimate-source", "fact-starts-task", "1346-and-390", "12-hours-blocks-apply", "question-opens-focused-field", "recheck-resolves-question", "apply-persists-remainder-once", "manual-2-survives-reload"], errors }), contentType: "application/json" });
  });
});


test("Planning history reconciliation: accepted warnings remain resolved after reload and return on meaningful edits", async ({ page, request }, testInfo) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
  await withQaWorkspaceViaApi(page, request, async workspace => {
    await seedDrawerRegressionQaState(request, workspace);
    if (!process.env.QA_BACKEND_ORIGIN || !process.env.QA_E2E_DB_PATH) throw new Error("Isolated QA runtime required");
    const stateUrl = `${process.env.QA_BACKEND_ORIGIN}/api/state?projectId=${encodeURIComponent(workspace.projectId!)}`;
    const load = async () => (await request.get(stateUrl)).json();
    const initial = await load();
    const historyTask = { ...initial.state.tasksData[0], id: "qa-history", name: "QA Сохранённая история", startDate: "2026-09-09",
      duration: 1, isParent: false, parentId: null, status: "done", progress: 100, isCollapsed: false, level: 0,
      work: 10, workPlan: null, remainingHours: null, remainingUnits: null, taskTypeId: null, segments: [],
      dependencies: [], assignedResources: ["qa-r"], plannedDailyHours: { "2026-09-07": 12 } };
    expect((await request.put(stateUrl, { data: { state: { ...initial.state, projectStartDate: "2026-09-09", tasksData: [historyTask],
      resources: [{ id: "qa-r", firstName: "QA", lastName: "Исполнитель", roleId: null, color: "#000000", maxUnits: 100, hourlyRate: 10, isActive: true }],
      assignments: [{ taskId: historyTask.id, resourceId: "qa-r", units: 100, actualHours: 10, actualDaily: { "2026-09-08": 10 } }],
      workNorms: [], resourceRates: [], resourceCalendars: [] }, viewState: initial.viewState } })).ok()).toBe(true);
    const openQuestions = async (restored = false) => {
      await page.goto(`/gant/p/${encodeURIComponent(workspace.projectId!)}/?tab=planning`);
      await expect(page.getByTestId("project-app-loading")).toHaveCount(0, { timeout: 60_000 });
      await expect(page.getByTestId("project-app-ready")).toBeVisible({ timeout: 60_000 });
      const calculation = page.getByRole("dialog", { name: /Расчёт плана/ });
      if (restored) {
        await expect(calculation).toBeVisible({ timeout: 60_000 });
        await calculation.getByRole("button", { name: "Назад", exact: true }).click();
        await expect(calculation).toBeHidden();
      }
      await expect(page.getByTestId("period-planning-panel")).toBeVisible();
      await page.getByTestId("period-kind-custom").click();
      await expect(page.getByTestId("workspace-save-status-label")).toHaveText("Сохранено", { timeout: 30_000 });
      await page.getByTestId("period-planning-preview").click();
    };
    const questions = page.getByRole("region", { name: "Вопросы к данным" });
    await openQuestions();
    await expect(questions).toContainText("Предупреждения: 1", { timeout: 60_000 });
    await page.screenshot({ path: testInfo.outputPath("history-before.png") });
    await page.goto("about:blank");
    const before = await load();
    const requireBackend = createRequire(path.resolve("package.json"));
    const { preparePlanningDataReconciliation } = requireBackend("./backend/src/lib/planningDataReconciliation");
    const { getTaskWorkingDateKeys, getTaskSegmentWorkingDateKeys } = requireBackend("./backend/src/periodPlans");
    const bundle = preparePlanningDataReconciliation({ projectId: workspace.projectId, revision: before.revision.projectRevision,
      snapshot: before.state, acceptedAt: new Date().toISOString(), request: { freezeMode: "boundary", freezeBoundary: "2026-09-09" },
      getWorkingDateKeys: getTaskWorkingDateKeys, getSegmentWorkingDateKeys: getTaskSegmentWorkingDateKeys });
    expect(bundle.summary.acceptedHistory).toBe(1);
    expect((await request.patch(stateUrl, { data: bundle.patch })).ok()).toBe(true);
    await openQuestions(true);
    await expect(questions).toBeHidden();
    await page.reload();
    await expect(page.getByRole("heading", { name: /Расчёт плана/ })).toBeVisible({ timeout: 60_000 });
    await expect(questions).toBeHidden();
    await page.screenshot({ path: testInfo.outputPath("history-accepted-reload.png") });
    await page.goto("about:blank");
    const changed = await load();
    expect(changed.state.assignments).toEqual(before.state.assignments);
    expect(changed.state.tasksData[0].plannedDailyHours).toEqual(before.state.tasksData[0].plannedDailyHours);
    changed.state.tasksData[0].work = 11;
    expect((await request.put(stateUrl, { data: { state: changed.state, viewState: changed.viewState } })).ok()).toBe(true);
    await openQuestions(true);
    await expect(questions).toContainText("Предупреждения: 1", { timeout: 60_000 });
    await page.screenshot({ path: testInfo.outputPath("history-changed.png") });
    expect(errors).toEqual([]);
  });
});
