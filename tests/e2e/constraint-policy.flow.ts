import { expect, test } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { openQaWorkspaceRoute, openTaskDrawerForTaskId, closeTaskDrawer, seedDrawerRegressionQaState, withQaWorkspaceViaApi } from "./helpers";

test("constraint provenance: existing editor, reload, external conflict and ordinary replan", async ({ page, request }) => {
  test.setTimeout(240_000);
  page.setDefaultTimeout(15_000);
  const artifactDir = `tmp/constraint-policy-browser/${Date.now()}`;
  mkdirSync(artifactDir, { recursive: true });
  const errors: string[] = [];
  page.on("response", async response => {
    if (response.status() >= 400) console.log("QA response", response.status(), response.request().method(), response.url(), (await response.text()).slice(0, 1000));
  });
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
  await withQaWorkspaceViaApi(page, request, async workspace => {
    if (!process.env.QA_E2E_DB_PATH || !process.env.QA_BACKEND_ORIGIN) throw new Error("Isolated runtime required");
    await seedDrawerRegressionQaState(request, workspace);
    const url = `${process.env.QA_BACKEND_ORIGIN}/api/state?projectId=${encodeURIComponent(workspace.projectId!)}`;
    const load = async () => (await request.get(url)).json();
    const initial = await load();
    const day = "2026-08-03";
    const work = { ...initial.state.tasksData[0], id: "qa-constraint", name: "QA Привязка", startDate: day,
      duration: 1, isParent: false, parentId: null, isCollapsed: false, level: 0, status: "todo", progress: 0,
      work: 4, remainingHours: 4, workPlan: { source: "manual" }, taskTypeId: null, segments: [], dependencies: [],
      assignedResources: ["qa-r"], plannedDailyHours: { [day]: 4 }, constraintType: "MSO", constraintDate: day,
      constraintMetadata: { version: 1, kind: "planning", origin: "owner_legacy_group_20260909", reason: "Старая дата" } };
    const seeded = { ...initial.state, projectStartDate: day, tasksData: [work],
      resources: [{ id: "qa-r", firstName: "QA", lastName: "Исполнитель", roleId: null, color: "#000000", maxUnits: 40, hourlyRate: 10, isActive: true }],
      assignments: [{ taskId: work.id, resourceId: "qa-r", units: 100, actualHours: 0 }], workNorms: [], resourceRates: [], resourceCalendars: [] };
    expect((await request.put(url, { data: { state: seeded, viewState: initial.viewState } })).ok()).toBe(true);
    await openQaWorkspaceRoute(page, workspace);
    await openTaskDrawerForTaskId(page, work.id);
    const drawer = page.getByTestId("task-drawer");
    await drawer.getByRole("button", { name: "📅 MSO", exact: true }).click();
    const choice = page.getByRole("button", { name: "MSOНачать точно", exact: true });
    await expect(choice).toBeVisible();
    await choice.focus();
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await load()).state.tasksData[0].constraintMetadata?.kind).toBe("external");
    await page.keyboard.press("Escape");
    await closeTaskDrawer(page);
    await page.reload();
    await openTaskDrawerForTaskId(page, work.id);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(drawer.getByRole("button", { name: "📅 MSO", exact: true })).toBeVisible();
    await page.screenshot({ path: `${artifactDir}/external-reload-390.png` });
    expect((await load()).state.tasksData[0].constraintMetadata.origin).toBe("constraint_editor");
    await closeTaskDrawer(page);
    const calculate = async () => {
      await page.goto(`/gant/p/${encodeURIComponent(workspace.projectId!)}/?tab=planning`);
      await expect(page.getByTestId("period-planning-panel")).toBeVisible({ timeout: 60_000 });
      await page.getByTestId("period-kind-custom").click();
      // This scenario replans unfinished work even when its old dates precede the period.
      await page.getByTestId("period-planning-freeze-boundary").uncheck();
      await expect(page.getByTestId("period-planning-freeze-boundary")).not.toBeChecked();
      await page.getByTestId("period-planning-budget-total").fill("10000");
      await expect(page.getByTestId("workspace-save-status-label")).toHaveText("Сохранено", { timeout: 30_000 });
      await page.getByTestId("period-planning-preview").click();
    };
    await calculate();
    await expect(page.getByRole("button", { name: "Применить вариант", exact: true })).toBeDisabled();
    await page.getByText(/Данные и история:/).click();
    const constraintIssue = page.getByTestId("planning-optimization-scroll-body")
      .getByRole("listitem").filter({ hasText: /^Задача «QA Привязка»/ });
    await expect(constraintIssue).toBeVisible();
    await expect(constraintIssue).toContainText("обязательная дата 2026-08-03, MSO");
    await page.screenshot({ path: `${artifactDir}/external-conflict.png` });
    await page.getByRole("dialog", { name: /Расчёт плана/ }).getByRole("button", { name: "Назад", exact: true }).click();
    await expect(page.getByRole("dialog", { name: /Расчёт плана/ })).toBeHidden();
    await page.waitForTimeout(1200);
    await expect(page.getByTestId("workspace-save-status-label")).toHaveText("Сохранено", { timeout: 30_000 });
    await page.goto("about:blank");
    const current = await load();
    current.state.tasksData[0].constraintMetadata = work.constraintMetadata;
    expect((await request.put(url, { data: { state: current.state, viewState: current.viewState } })).ok()).toBe(true);
    await page.setViewportSize({ width: 1346, height: 900 });
    await calculate();
    const apply = page.getByRole("button", { name: "Применить вариант", exact: true });
    await expect(apply).toBeEnabled({ timeout: 60_000 });
    await page.screenshot({ path: `${artifactDir}/ordinary-preview.png` });
    await apply.click();
    await expect(page.getByRole("dialog", { name: /Расчёт плана/ })).toBeHidden({ timeout: 60_000 });
    const applied = (await load()).state;
    expect(applied.tasksData[0].constraintType).toBe("ASAP");
    expect(applied.tasksData[0].constraintMetadata).toEqual(work.constraintMetadata);
    expect(applied.tasksData[0].planningHistory.beforeReplan.constraintType).toBe("MSO");
    expect(applied.tasksData[0].work).toBe(4);
    expect(Object.values(applied.tasksData[0].plannedDailyHours).reduce((sum: number, hours) => sum + Number(hours), 0)).toBe(4);
    expect(Object.keys(applied.tasksData[0].plannedDailyHours).every(date => date > day)).toBe(true);
    await page.reload();
    expect((await load()).state.tasksData[0].constraintMetadata).toEqual(work.constraintMetadata);
    expect(errors).toEqual([]);
    writeFileSync(`${artifactDir}/evidence.json`, JSON.stringify({ url: page.url(), database: process.env.QA_E2E_DB_PATH,
      assertions: ["external-editor-reload", "390px", "explicit-conflict", "ordinary-replan-apply-reload", "hours-preserved"], errors }, null, 2));
  });
});
