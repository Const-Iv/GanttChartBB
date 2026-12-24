import { acceptCorrections, applyReview } from "./hours-review";
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { serializeTimeDoctorApiReportToCsv, type TimeDoctorApiReport } from "../../src/lib/import/timeDoctorApiSource";
import { openQaWorkspaceRoute, uploadCsvToHiddenInput, withQaWorkspaceViaApi } from "./helpers";

type Snapshot = {
  administrativeWorkloadFacts?: Array<{ date: string; hours: number }>;
  tasksData: Array<Record<string, unknown>>;
  assignments: Array<{
    taskId: string;
    resourceId: string;
    actualDaily?: Record<string, number>;
    actualProvenance?: Record<string, Array<{ sourceRowId: string }>>;
  }>;
  importHistory: Array<{
    rowReceipts?: Array<{ sourceRowId: string; rowNumber: number; status: string }>;
    receiptSummary?: { appliedRowCount: number; appliedSeconds: number; conflictRowCount: number; parity: string };
  }>;
};

const reportWindowSeconds = (state: Snapshot) => {
  const inWindow = (date: string) => date.slice(0, 10) >= "2026-10-05" && date.slice(0, 10) <= "2026-10-13";
  const hours = state.assignments.flatMap(assignment => Object.entries(assignment.actualDaily ?? {}))
    .filter(([date]) => inWindow(date)).reduce((total, [, value]) => total + value, 0);
  const administrativeHours = (state.administrativeWorkloadFacts ?? []).filter(fact => inWindow(fact.date))
    .reduce((total, fact) => total + fact.hours, 0);
  return Math.round((hours + administrativeHours) * 3600);
};

const shapeRow = (row: Record<string, unknown>) => Object.fromEntries(
  Object.entries(row).filter(([key]) => key !== "project_id").map(([key, raw]) => {
    let value = raw;
    if (typeof raw === "string" && /^(\[|\{|null)/.test(raw.trim())) {
      try { value = JSON.parse(raw); } catch { /* Keep plain display values. */ }
    }
    const name = key === "order_index" ? "order" : key.replace(/_([a-z])/g, (_, char: string) => char.toUpperCase());
    if (["isParent", "isMilestone", "isCollapsed", "isCritical", "isActive"].includes(name)) value = Boolean(value);
    return [name, value];
  }),
);

const collectErrors = (page: Page) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
  return errors;
};

const finishImport = async (page: Page, keepDone = false) => {
    await acceptCorrections(page);
  await expect(page.getByRole("button", { name: "Подтвердить задачи", exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "Подтвердить задачи", exact: true }).click();
  await expect(page.getByText(/Завершённые задачи \(\d+\)/)).toBeVisible();
  if (keepDone) {
    const lifecycle = page.locator("select").filter({ has: page.locator('option[value="keep-done"]') });
    for (const select of await lifecycle.all()) await select.selectOption("keep-done");
  }
  await page.getByRole("button", { name: "Подтвердить", exact: true }).click();
    await applyReview(page);
  await expect(page.getByRole("heading", { name: "Импорт Time Doctor" })).toBeHidden({ timeout: 60_000 });
  await expect(page.getByTestId("workspace-save-status-label")).toHaveText("Сохранено", { timeout: 60_000 });
};

const expectReceipt = (state: Snapshot, count: number, seconds: number) => {
  const latest = state.importHistory.at(-1);
  expect(latest?.receiptSummary).toMatchObject({ appliedRowCount: count, appliedSeconds: seconds, conflictRowCount: 0, parity: "verified" });
  expect(latest?.rowReceipts).toHaveLength(count);
  expect(new Set(latest?.rowReceipts?.map(row => row.sourceRowId)).size).toBe(count);
  expect(latest?.rowReceipts?.every(row => row.status === "applied")).toBe(true);
};

test("PR smoke: time doctor completed tasks preserve same-resource same-day source rows", async ({ page, request }) => {
  test.setTimeout(180_000);
  page.setDefaultTimeout(30_000);
  const errors = collectErrors(page);
  await withQaWorkspaceViaApi(page, request, async workspace => {
    const stateUrl = `${process.env.QA_BACKEND_ORIGIN}/api/state?projectId=${encodeURIComponent(workspace.projectId!)}`;
    const payload = await (await request.get(stateUrl)).json();
    const resourceId = "qa-td-batch-resource";
    const tasks = ["6.1.1 Проверка видео", "6.1.2 Проверка видео"].map((name, index) => ({
      id: `qa-td-batch-${index}`, name, startDate: "2026-10-05T00:00:00.000Z", duration: 1,
      dependencies: [], status: "done", progress: 100, groupId: "qa-td-batch-group", parentId: null,
      isParent: false, isMilestone: false, isCollapsed: false, level: 0, order: index,
      taskTypeId: null, work: 1, workPlan: { source: "manual" }, assignedResources: [resourceId],
      constraintType: "ASAP", constraintDate: null, actualStart: null, actualFinish: null,
      breakDates: [], manualWorkingDates: [], segments: [],
    }));
    const saved = await request.put(stateUrl, { data: { state: {
      ...payload.state, projectName: workspace.projectName, projectStartDate: "2026-10-05T00:00:00.000Z",
      tasksData: tasks, groups: [{ id: "qa-td-batch-group", name: "Проверка видео", color: "#111827", isCollapsed: false, order: 0 }], assignments: [], resourceRates: [], resourceLoads: [], resourceCalendars: [],
      resources: [{ id: resourceId, firstName: "Polina", lastName: "Efremova", nickname: "Polina Efremova", roleId: null, isActive: true, color: "#111827", hourlyRate: 10, maxUnits: 40 }],
    }, viewState: payload.viewState } });
    expect(saved.ok(), await saved.text()).toBe(true);
    const before = (await (await request.get(stateUrl)).json()).state as Snapshot;
    await openQaWorkspaceRoute(page, workspace, "budget");
    const csv = ["Project,User,Task,Date,Time Tracked (Digital)",
      `${workspace.projectName},Polina Efremova,6.1.1 Проверка видео,10/05/2026,0:30:23`,
      `${workspace.projectName},Polina Efremova,6.1.1 Проверка видео,10/05/2026,0:02:08`,
      `${workspace.projectName},Polina Efremova,6.1.2 Проверка видео,10/05/2026,0:26:16`,
      `${workspace.projectName},Polina Efremova,6.1.2 Проверка видео,10/05/2026,0:04:11`].join("\n");
    await uploadCsvToHiddenInput(page, "time-doctor-import-file-input", "td-completed-batch.csv", csv);
    await expect(page.getByTestId("time-doctor-effect-hours")).toContainText("1:03");
    const projectState = (url:URL) => url.pathname.endsWith("/api/state") && url.searchParams.get("projectId")===workspace.projectId;
    let sends=0;
    await page.route(projectState,async route=>{
      if(route.request().method()!=="PATCH" || !route.request().postDataJSON()?.importOperation) return route.continue();
      sends++;
      const savedResponse=await route.fetch();
      expect(savedResponse.ok()).toBe(true);
      // The server committed but the proxy lost the acknowledgment body.
      return route.fulfill({response:savedResponse,body:"",status:200});
    });
    await finishImport(page, true);
    await page.unroute(projectState);
    expect(sends).toBe(1);
    const after = (await (await request.get(stateUrl)).json()).state as Snapshot;
    expectReceipt(after, 4, 3778);
    expect(reportWindowSeconds(after) - reportWindowSeconds(before)).toBe(3778);
    expect(after.tasksData.map(task => task.status)).toEqual(["done", "done"]);
    expect(after.assignments.map(assignment => Math.round((assignment.actualDaily?.["2026-10-05"] ?? 0) * 3600)).sort()).toEqual([1827, 1951]);
    expect(after.assignments.flatMap(assignment => Object.values(assignment.actualProvenance ?? {}).flat())).toHaveLength(4);
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("project-app-ready")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId("workspace-save-status-label")).toHaveText("Сохранено", { timeout: 60_000 });
    const reloaded = (await (await request.get(stateUrl)).json()).state as Snapshot;
    expectReceipt(reloaded, 4, 3778);
    expect(reloaded.assignments).toEqual(after.assignments);
    expect(reloaded.tasksData.map(task => task.status)).toEqual(["done", "done"]);
    await uploadCsvToHiddenInput(page, "time-doctor-import-file-input", "td-completed-batch.csv", csv);
    await expect(page.getByTestId("time-doctor-effect-hours")).toContainText("0:00");
    await page.getByRole("button", { name: "Отменить", exact: true }).click();
    const replay = (await (await request.get(stateUrl)).json()).state as Snapshot;
    expect(replay.assignments).toEqual(after.assignments);
    expect(errors).toEqual([]);
  });
});

test("PR smoke: time doctor MBA RUS full report preserves 174 rows and exact-file replay", async ({ page, request }) => {
  test.skip(!process.env.QA_TIME_DOCTOR_MBA_FIXTURE, "Requires a private, ignored read-only MBA RUS snapshot.");
  test.setTimeout(300_000);
  page.setDefaultTimeout(30_000);
  const errors = collectErrors(page);
  const raw = JSON.parse(readFileSync(process.env.QA_TIME_DOCTOR_MBA_FIXTURE!, "utf8")) as {
    report: TimeDoctorApiReport; project: { administrative_workload_facts: string };
    [key: string]: unknown;
  };
  await withQaWorkspaceViaApi(page, request, async workspace => {
    const stateUrl = `${process.env.QA_BACKEND_ORIGIN}/api/state?projectId=${encodeURIComponent(workspace.projectId!)}`;
    const payload = await (await request.get(stateUrl)).json();
    const copy = Object.fromEntries(["tasks", "assignments", "resources", "groups", "resourceRates", "resourceLoads", "resourceCalendars", "taskTypes", "workNorms"].map(key => [key === "tasks" ? "tasksData" : key, (raw[key] as Array<Record<string, unknown>>).map(shapeRow)]));
    const saved = await request.put(stateUrl, { data: { state: {
      ...payload.state, ...copy, projectName: workspace.projectName, projectStartDate: "2026-04-23T00:00:00.000Z",
      administrativeWorkloadFacts: JSON.parse(raw.project.administrative_workload_facts || "[]"),
    }, viewState: payload.viewState } });
    expect(saved.ok(), await saved.text()).toBe(true);
    const before = (await (await request.get(stateUrl)).json()).state as Snapshot;
    await openQaWorkspaceRoute(page, workspace, "budget");
    const csv = serializeTimeDoctorApiReportToCsv({ ...raw.report, projectName: workspace.projectName });
    await uploadCsvToHiddenInput(page, "time-doctor-import-file-input", "td-mba-rus-full.csv", csv);
    await expect(page.getByTestId("time-doctor-import-decision-row")).toHaveCount(174);
    // Collapse the default employee breakdown to leave the decision table visible at 720px.
    await page.getByTestId("time-doctor-effect-summary-toggle").click();
    // These two source rows require an explicit target decision independently of the batch defect.
    for (const rowNumber of [29, 159]) {
      const row = page.getByTestId("time-doctor-import-decision-row").filter({ has: page.locator("td:first-child").filter({ hasText: new RegExp(`^${rowNumber}$`) }) });
      await row.getByRole("button", { name: "Проверить" }).click();
      const details = row.locator("xpath=following-sibling::tr[1]");
      await details.getByRole("combobox", { name: "Склеить с задачей" }).click();
      await details.getByRole("option", { name: "Создать новую задачу", exact: true }).click();
      await row.getByRole("button", { name: "Свернуть" }).click();
    }
    await expect(page.getByTestId("time-doctor-effect-hours")).toContainText("68:03");
    await finishImport(page);
    const after = (await (await request.get(stateUrl)).json()).state as Snapshot;
    expectReceipt(after, 174, 244962);
    expect(reportWindowSeconds(after) - reportWindowSeconds(before)).toBe(244962);
    for (const [taskId, seconds] of [["task-scenario-1778243843150-482-1", 1951], ["task-scenario-1778243843150-482-2", 1827]] as const) {
      const assignment = after.assignments.find(item => item.taskId === taskId && item.resourceId === "res-1776940683638");
      expect(Math.round((assignment?.actualDaily?.["2026-10-05"] ?? 0) * 3600)).toBe(seconds);
    }
    for (const rowNumber of [16, 18]) expect(after.importHistory.at(-1)?.rowReceipts?.find(row => row.rowNumber === rowNumber)?.status).toBe("applied");
    const dailyBeforeReplay = after.assignments.map(assignment => [assignment.taskId, assignment.resourceId, assignment.actualDaily]);
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("project-app-ready")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId("workspace-save-status-label")).toHaveText("Сохранено", { timeout: 60_000 });
    const reloaded = (await (await request.get(stateUrl)).json()).state as Snapshot;
    expectReceipt(reloaded, 174, 244962);
    expect(reloaded.assignments).toEqual(after.assignments);
    expect(reloaded.administrativeWorkloadFacts).toEqual(after.administrativeWorkloadFacts);
    expect(reportWindowSeconds(reloaded) - reportWindowSeconds(before)).toBe(244962);
    expect(reloaded.tasksData.map(task => [task.id, task.status])).toEqual(after.tasksData.map(task => [task.id, task.status]));
    await uploadCsvToHiddenInput(page, "time-doctor-import-file-input", "td-mba-rus-full.csv", csv);
    await expect(page.getByTestId("time-doctor-effect-hours")).toContainText("0:00");
    await page.getByRole("button", { name: "Отменить", exact: true }).click();
    const replay = (await (await request.get(stateUrl)).json()).state as Snapshot;
    expect(replay.assignments.map(assignment => [assignment.taskId, assignment.resourceId, assignment.actualDaily])).toEqual(dailyBeforeReplay);
    expect(replay.administrativeWorkloadFacts).toEqual(after.administrativeWorkloadFacts);
    expect(errors).toEqual([]);
  });
});
