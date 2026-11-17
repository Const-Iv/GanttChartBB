import { test, expect } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { createInitialSnapshot } from "../../src/lib/initialState";
import { deserializeSnapshot, serializeSnapshot } from "../../src/lib/api";
import type { Task } from "../../src/lib/types";
import { createDefaultPeriodPlanningDraft, getPeriodPlanningDraftStorageKey } from "../../src/lib/period-planning/draftStorage";
import { withQaWorkspaceViaApi, openQaWorkspaceRoute } from "./helpers";
import { buildPeriodWorkLedger } from "../../src/lib/period-planning/workLedger";
import { buildPeriodBudgetDiagnostics } from "../../src/lib/period-planning/periodBudget";

// This fixture is synthetic and is persisted only in the runner-owned QA database.
test("planning policy: visible WIP, reserve excluding administration and JSON read-back", async ({ page, request }) => {
  if (!process.env.QA_E2E_DB_PATH) throw new Error("Isolated QA database required");
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
  await withQaWorkspaceViaApi(page, request, async workspace => {
    const start = new Date("2026-01-05T12:00:00Z");
    const children: Task[] = [0, 1].map(index => ({
      id: `qa-policy-child-${index}`, name: `QA Policy ${index}`, startDate: start, duration: 1,
      dependencies: [], status: "todo", groupId: "qa-policy-group", parentId: `qa-policy-epic-${index}`,
      isParent: false, isCollapsed: false, level: 1, order: index * 2 + 1, taskTypeId: null,
      workUnits: 1, work: 1, customHoursPerUnit: 1, assignedResources: ["qa-policy-person"],
      constraintType: "ASAP", constraintDate: null, progress: 0, actualStart: null, actualFinish: null,
      breakDates: [], manualWorkingDates: [], plannedDailyHours: { "2026-01-05": 1 },
    }));
    const snapshot = { ...createInitialSnapshot(), projectName: workspace.projectName, projectStartDate: start,
      planningPolicy: { activeBlockLimitPerResource: 1, deadlineBufferMode: "none" as const,
        deadlineBufferValue: 0, budgetReservePercent: 15, source: "project_default" as const, sourceScenarioId: null },
      groups: [{ id: "qa-policy-group", name: "QA Policy", color: "#111111", isCollapsed: false, order: 0 }],
      tasksData: children.flatMap((child, index) => [
        { ...child, id: child.parentId!, parentId: null, isParent: true, level: 0, order: index * 2 }, child,
      ]),
      assignments: children.map(child => ({ taskId: child.id, resourceId: "qa-policy-person", units: 100, actualHours: 0 })),
      resources: [{ id: "qa-policy-person", firstName: "QA", lastName: "Policy", roleId: null,
        color: "#111111", maxUnits: 40, hourlyRate: 10, isActive: true }],
      resourceCalendars: [{ resourceId: "qa-policy-person", workingDays: [1, 2, 3, 4, 5], workingHoursPerDay: 8, exceptions: [] }],
      resourceLoads: [], resourceRates: [], resourcePayments: [], workNorms: [], administrativeWorkloadFacts: [],
      administrativeWorkloadNorms: [{ id: "qa-policy-admin", resourceId: "qa-policy-person", effectiveDate: start,
        mode: "hours" as const, fixedWeeklyHours: 10, capacityPercent: 0, dailyHoursPerWorkingDay: 0,
        weeklyCategoryHours: 0, otherWeeklyHours: 0 }],
      serviceExpenses: [{ id: "qa-policy-service", name: "QA Policy Service", kind: "plan" as const, amount: 60, date: start }],
    };
    const stateUrl = `${process.env.QA_BACKEND_ORIGIN}/api/state?projectId=${workspace.projectId}`;
    expect((await request.put(stateUrl, { data: { state: serializeSnapshot(snapshot) } })).ok()).toBe(true);
    const before = (await (await request.get(stateUrl)).json()).state;
    await openQaWorkspaceRoute(page, workspace, "budget");
    await expect(page.getByTestId("project-calculation-status")).toContainText("Нарушен WIP плана", { timeout: 60_000 });
    await expect(page.getByTestId("project-calculation-status")).toContainText("2 при лимите 1");
    await expect(page.getByTestId("budget-reserve-amount")).toHaveText("$12.00");
    await expect(page.getByTestId("budget-with-reserve")).toHaveText("$112.00");
    await expect(page.getByTestId("budget-reserve")).toContainText("Администрирование исключено");
    const evidence = `tmp/planning-policy-browser/${Date.now()}`;
    mkdirSync(evidence, { recursive: true });
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const warning = page.getByTestId("project-calculation-status").locator(".font-semibold").first();
      expect(await warning.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
      await page.screenshot({ path: `${evidence}/policy-${width}.png` });
    }
    await page.reload();
    await expect(page.getByTestId("budget-with-reserve")).toHaveText("$112.00", { timeout: 60_000 });
    await expect(page.getByTestId("project-calculation-status")).toContainText("Нарушен WIP плана");
    const after = (await (await request.get(stateUrl)).json()).state;
    expect(after).toEqual(before);
    expect(errors).toEqual([]);
    writeFileSync(`${evidence}/evidence.json`, JSON.stringify({ url: page.url(), errors,
      assertions: ["wip-visible", "no-hidden-replan", "reserve-excludes-admin", "services-included", "roundtrip", "reload", "1280", "390", "no-overflow"] }, null, 2));
  });
});

for (const freezeMode of ["boundary", "status"] as const) {
  test(`planning policy: ${freezeMode} period applies without losing protected work or deadline buffer`, async ({ page, request }) => {
    if (!process.env.QA_E2E_DB_PATH) throw new Error("Isolated QA database required");
    test.setTimeout(240_000);
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
    await withQaWorkspaceViaApi(page, request, async workspace => {
      const start = new Date("2026-01-05T12:00:00Z");
      const children: Task[] = ["2026-01-05", "2026-01-07"].map((date, index) => ({
        id: `qa-freeze-task-${index}`, name: `QA Freeze ${index}`, startDate: new Date(`${date}T12:00:00Z`),
        duration: 1, dependencies: [], status: "todo", groupId: "qa-freeze-group", parentId: `qa-freeze-epic-${index}`,
        isParent: false, isCollapsed: false, level: 1, order: index * 2 + 1, taskTypeId: null,
        work: 2, workUnits: 1, customHoursPerUnit: 2, assignedResources: ["qa-freeze-person"],
        constraintType: "ASAP", constraintDate: null, progress: 0, actualStart: null, actualFinish: null,
        breakDates: [], manualWorkingDates: [], plannedDailyHours: { [date]: 2 },
      }));
      const snapshot = { ...createInitialSnapshot(), projectName: workspace.projectName, projectStartDate: start,
        planningPolicy: { activeBlockLimitPerResource: 1, deadlineBufferMode: "days" as const,
          deadlineBufferValue: 2, budgetReservePercent: 15, source: "project_default" as const, sourceScenarioId: null },
        groups: [{ id: "qa-freeze-group", name: "QA Freeze", color: "#111111", isCollapsed: false, order: 0 }],
        tasksData: children.flatMap((child, index) => [
          { ...child, id: child.parentId!, parentId: null, isParent: true, level: 0, order: index * 2 }, child,
        ]),
        assignments: children.map(child => ({ taskId: child.id, resourceId: "qa-freeze-person", units: 100, actualHours: 0 })),
        resources: [{ id: "qa-freeze-person", firstName: "QA", lastName: "Freeze", roleId: null,
          color: "#111111", maxUnits: 40, hourlyRate: 10, isActive: true }],
        resourceCalendars: [{ resourceId: "qa-freeze-person", workingDays: [1, 2, 3, 4, 5], workingHoursPerDay: 8, exceptions: [] }],
        resourceLoads: [], resourceRates: [], resourcePayments: [], workNorms: [],
        administrativeWorkloadNorms: [], administrativeWorkloadFacts: [], serviceExpenses: [],
      };
      const stateUrl = `${process.env.QA_BACKEND_ORIGIN}/api/state?projectId=${workspace.projectId}`;
      const load = async () => (await (await request.get(stateUrl)).json()).state;
      const seeded = await request.put(stateUrl, { data: { state: serializeSnapshot(snapshot) } });
      expect(seeded.ok(), await seeded.text()).toBe(true);
      const before = await load();
      const draft = createDefaultPeriodPlanningDraft({ projectId: workspace.projectId!, previewSession: null,
        input: { kind: "custom", selectedPeriodId: "custom", activeBlockLimitPerResource: 1,
          customStartDate: "2026-01-06", customEndDate: "2026-02-03", budgetTotal: 10000,
          budgetRows: [{ id: "qa-freeze-budget", label: "QA Budget", startDate: "2026-01-06", endDate: "2026-02-03", budget: 10000 }],
          budgetSource: "manual", freezeMode, availabilityDrafts: [], draftResourceId: "",
          draftStartDate: null, draftEndDate: null, draftType: "vacation" },
        ui: { dialogOpen: false, comparisonOpen: false, versionName: "QA Freeze", approvalReason: "QA Freeze",
          selectedGroupId: null, selectedTaskId: null, visibleRowLimits: {}, bodyScrollTop: null, registryScrollTop: null, detailScrollTop: null } });
      await page.addInitScript(({ key, draft }) => {
        const marker = `${key}:qa-seeded`;
        if (!sessionStorage.getItem(marker)) {
          localStorage.setItem(key, JSON.stringify(draft));
          sessionStorage.setItem(marker, "1");
        }
      }, { key: getPeriodPlanningDraftStorageKey(workspace.projectId!)!, draft });
      await openQaWorkspaceRoute(page, workspace, "planning");
      await expect(page.getByTestId("period-planning-freeze-boundary")).toBeChecked({ checked: freezeMode === "boundary" });
      await expect(page.getByTestId("workspace-save-status-label")).toHaveText("Сохранено", { timeout: 60_000 });
      await page.getByTestId("period-planning-preview").click();
      const dialog = page.getByRole("dialog", { name: /Расчёт плана/ });
      await expect(dialog).toBeVisible();
      await expect(page.getByText("Проверка всех вариантов завершена", { exact: true })).toBeVisible({ timeout: 150_000 });
      const apply = page.getByRole("button", { name: "Применить вариант", exact: true });
      await expect(apply).toBeEnabled();
      await apply.click();
      await expect(dialog).toBeHidden({ timeout: 60_000 });
      await page.reload();
      await expect(page.getByTestId("workspace-save-status-label")).toHaveText("Сохранено", { timeout: 60_000 });
      const after = await load();
      expect(after.assignments).toEqual(before.assignments);
      expect(after.planningPolicy).toMatchObject({ deadlineBufferMode: "days", deadlineBufferValue: 2, budgetReservePercent: 15 });
      const leaves = after.tasksData.filter((task: Task) => !task.isParent) as Task[];
      expect(leaves.map(task => task.id).sort()).toEqual(children.map(task => task.id).sort());
      for (const task of leaves) {
        expect(task.work).toBe(2);
        expect(task.status).toBe("todo");
        expect(task.dependencies).toEqual([]);
        expect(Object.values(task.plannedDailyHours ?? {}).reduce((sum, hours) => sum + hours, 0)).toBe(2);
      }
      const first = leaves.find(task => task.id === children[0].id)!;
      if (freezeMode === "boundary") expect(first.plannedDailyHours).toEqual({ "2026-01-05": 2 });
      else expect(Object.keys(first.plannedDailyHours ?? {}).every(date => date >= "2026-01-06")).toBe(true);
      expect(errors).toEqual([]);
      const evidence = `tmp/planning-policy-browser/${Date.now()}-${freezeMode}`;
      mkdirSync(evidence, { recursive: true });
      await page.screenshot({ path: `${evidence}/applied-reload.png`, fullPage: true });
      writeFileSync(`${evidence}/evidence.json`, JSON.stringify({ url: page.url(), freezeMode, errors,
        assertions: ["preview-complete", "apply", "api-readback", "reload", "work-preserved", "assignments-preserved", "deadline-buffer-preserved", "reserve-percent-preserved", "freeze-mode-respected"] }, null, 2));
    });
  });
}

for (const regression of ["protected-remainder", "budget-reserve"] as const) {
  test(`planning policy regression: ${regression} survives preview apply and reload`, async ({ page, request }) => {
    if (!process.env.QA_E2E_DB_PATH) throw new Error("Isolated QA database required");
    test.setTimeout(240_000);
    const errors: string[] = [];
    page.on("response", async response => {
      if (!response.url().includes("period-replans")) return;
      const body = await response.json().catch(() => ({}));
      console.log("QA period response", JSON.stringify({ path: new URL(response.url()).pathname, status: response.status(),
        code: body.code, error: body.error, message: body.message, applied: body.applied, found: body.found }));
    });
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
    await withQaWorkspaceViaApi(page, request, async workspace => {
      const protectedWork = regression === "protected-remainder";
      const start = new Date("2026-01-05T12:00:00Z");
      const work: Task = {
        id: "qa-regression-task", name: "QA Regression", startDate: protectedWork ? start : new Date("2026-01-06T12:00:00Z"),
        duration: protectedWork ? 3 : 1, work: protectedWork ? 16 : 8,
        status: protectedWork ? "in-progress" : "todo", progress: 0,
        dependencies: [], groupId: "qa-regression-group", parentId: null, isParent: false,
        isCollapsed: false, level: 0, order: 0, taskTypeId: null, assignedResources: ["qa-regression-person"],
        constraintType: "ASAP", constraintDate: null, actualStart: null, actualFinish: null,
        breakDates: [], manualWorkingDates: [],
        plannedDailyHours: protectedWork ? { "2026-01-05": 8, "2026-01-07": 8 } : { "2026-01-06": 8 },
        ...(protectedWork ? { segments: [
          { id: "protected", status: "in-progress" as const, startDate: start, duration: 1, loadHours: 8, remainingHours: 4 },
          { id: "future", status: "todo" as const, startDate: new Date("2026-01-07T12:00:00Z"), duration: 1, loadHours: 8, remainingHours: 8 },
        ] } : {}),
      };
      const snapshot = { ...createInitialSnapshot(), projectName: workspace.projectName, projectStartDate: start,
        tasksData: [work], groups: [{ id: work.groupId!, name: "QA Regression", color: "#111111", isCollapsed: false, order: 0 }],
        planningPolicy: { activeBlockLimitPerResource: 1, deadlineBufferMode: "none" as const, deadlineBufferValue: 0,
          budgetReservePercent: 15, source: "project_default" as const, sourceScenarioId: null },
        resources: [{ id: "qa-regression-person", firstName: "QA", lastName: "Regression", roleId: null,
          color: "#111111", maxUnits: 40, hourlyRate: 10, isActive: true }],
        assignments: [{ taskId: work.id, resourceId: "qa-regression-person", units: 100,
          actualHours: protectedWork ? 4 : 0, ...(protectedWork ? { actualDaily: { "2026-01-05": 4 } } : {}) }],
        resourceCalendars: [], resourceLoads: [], resourceRates: [], resourcePayments: [], workNorms: [],
        administrativeWorkloadNorms: [], administrativeWorkloadFacts: [], serviceExpenses: [],
      };
      const budgetRows = protectedWork
        ? [{ id: "large", label: "QA Budget", startDate: "2026-01-06", endDate: "2026-02-03", budget: 10000 }]
        : [{ id: "first", label: "First day", startDate: "2026-01-06", endDate: "2026-01-06", budget: 80 },
          { id: "later", label: "Later", startDate: "2026-01-07", endDate: "2026-02-03", budget: 100 }];
      const freezeMode = protectedWork ? "boundary" as const : "status" as const;
      const stateUrl = `${process.env.QA_BACKEND_ORIGIN}/api/state?projectId=${workspace.projectId}`;
      const seeded = await request.put(stateUrl, { data: { state: serializeSnapshot(snapshot) } });
      expect(seeded.ok(), await seeded.text()).toBe(true);
      const draft = createDefaultPeriodPlanningDraft({ projectId: workspace.projectId!, previewSession: null,
        input: { kind: "custom", selectedPeriodId: "custom", activeBlockLimitPerResource: 1,
          customStartDate: "2026-01-06", customEndDate: "2026-02-03", budgetTotal: protectedWork ? 10000 : 180,
          budgetRows, budgetSource: "manual", freezeMode, availabilityDrafts: [], draftResourceId: "",
          draftStartDate: null, draftEndDate: null, draftType: "vacation" },
        ui: { dialogOpen: false, comparisonOpen: false, versionName: "QA Regression", approvalReason: "QA Regression",
          selectedGroupId: null, selectedTaskId: null, visibleRowLimits: {}, bodyScrollTop: null, registryScrollTop: null, detailScrollTop: null } });
      await page.addInitScript(({ key, draft }) => {
        if (!sessionStorage.getItem(`${key}:qa-seeded`)) {
          localStorage.setItem(key, JSON.stringify(draft));
          sessionStorage.setItem(`${key}:qa-seeded`, "1");
        }
      }, { key: getPeriodPlanningDraftStorageKey(workspace.projectId!)!, draft });
      await page.setViewportSize({ width: protectedWork ? 1280 : 390, height: 900 });
      await openQaWorkspaceRoute(page, workspace, "planning");
      await expect(page.getByTestId("workspace-save-status-label")).toHaveText("Сохранено", { timeout: 60_000 });
      await page.getByTestId("period-planning-preview").click();
      const dialog = page.getByRole("dialog", { name: /Расчёт плана/ });
      await expect(dialog).toBeVisible();
      await expect(page.getByText("Проверка всех вариантов завершена", { exact: true })).toBeVisible({ timeout: 150_000 });
      const apply = page.getByRole("button", { name: "Применить вариант", exact: true });
      await expect(apply).toBeEnabled();
      await apply.click();
      await expect(dialog).toBeHidden({ timeout: 60_000 });
      await page.reload();
      await expect(page.getByTestId("workspace-save-status-label")).toHaveText("Сохранено", { timeout: 60_000 });
      const after = deserializeSnapshot((await (await request.get(stateUrl)).json()).state);
      const planningRequest = { kind: "custom" as const, range: { kind: "custom" as const, id: "custom", label: "QA Regression",
        startDate: "2026-01-06", endDate: "2026-02-03" }, freezeBoundary: "2026-01-06", freezeMode, budgetRows, availabilityDrafts: [] };
      const ledger = buildPeriodWorkLedger({ snapshot: after, request: planningRequest });
      expect(ledger.consistent).toBe(true);
      expect(ledger.entries[0].remainingHours).toBe(protectedWork ? 12 : 8);
      if (protectedWork) expect(after.tasksData[0].segments?.find(segment => segment.status === "in-progress")?.remainingHours).toBe(4);
      else {
        expect(after.tasksData[0].plannedDailyHours?.["2026-01-07"]).toBeGreaterThan(0);
        expect(buildPeriodBudgetDiagnostics({ snapshot: after, request: planningRequest }).every(row => row.totalCost !== null && row.totalCost <= row.budgetLimit)).toBe(true);
      }
      expect(after.assignments).toEqual(snapshot.assignments);
      expect(errors).toEqual([]);
      const evidence = `.agent-optimization/outputs/browser-oracles/planning-two-fixes-${Date.now()}-${regression}`;
      mkdirSync(evidence, { recursive: true });
      await page.screenshot({ path: `${evidence}/applied-reload.png`, fullPage: true });
      writeFileSync(`${evidence}/evidence.json`, JSON.stringify({ url: page.url(), regression, errors,
        assertions: ["preview-complete", "apply", "reload", "consistent-remainder", "assignments-preserved", "budget-with-reserve"] }, null, 2));
    });
  });
}
