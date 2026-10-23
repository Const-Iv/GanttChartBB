import { test, expect } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { withQaWorkspaceViaApi, openQaWorkspaceRoute, switchProjectTabForQa } from "./helpers";
import { deserializeSnapshot } from "../../src/lib/api";
import { calculatePeriodCosts } from "../../src/lib/period-planning/periodCosts";
import { preparePeriodPublishedBaseline } from "../../src/lib/period-planning/comparisonBaselines";
import { formatProjectDateKey } from "../../src/lib/schedule/projectTimeZone";
import { createDefaultPeriodPlanningDraft, getPeriodPlanningDraftStorageKey } from "../../src/lib/period-planning/draftStorage";
import type { PeriodPlanningRequest } from "../../src/lib/period-planning/types";
import type { ScenarioCalculatedSchedule } from "../../src/lib/types";

for (const width of [1280, 390]) test(`PR smoke: scenario transfer parity at ${width}px`, async ({ page, request }) => {
  test.setTimeout(240_000);
  page.setDefaultTimeout(20_000);
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", e => { if (e.type() === "error") errors.push(e.text()); });
  await page.setViewportSize({ width, height: 900 });
  await withQaWorkspaceViaApi(page, request, async workspace => {
    const origin = process.env.QA_BACKEND_ORIGIN;
    const stateUrl = `${origin}/api/state?projectId=${workspace.projectId}`;
    const scenariosUrl = `${origin}/api/scenarios?projectId=${workspace.projectId}`;
    const initial = await (await request.get(stateUrl)).json();
    const start = "2026-09-07";
    const state = { ...initial.state, projectStartDate: start, tasksData: [], groups: [], assignments: [],
      roles: [], taskTypes: [{ id: "tt", name: "Parity work", preferredRoleIds: [], defaultUnits: 1 }],
      workNorms: [{ id: "wrong", taskTypeId: "tt", unitCount: 1, minutesPerUnit: 60 },
        { id: "selected", taskTypeId: "tt", unitCount: 2, minutesPerUnit: 480 }],
      resources: ["a", "b"].map(id => ({ id, firstName: id, lastName: "QA", roleId: null,
        color: "#000000", maxUnits: 40, hourlyRate: 10, isActive: true })),
      resourceLoads: [], resourceCalendars: [], resourcePayments: [], epicTemplates: [],
      resourceRates: [{ id: "base", resourceId: "a", effectiveDate: start, hourlyRate: 10 },
        { id: "rise", resourceId: "a", effectiveDate: "2026-09-09", hourlyRate: 20 }],
      administrativeWorkloadNorms: [{ id: "admin", resourceId: "a", effectiveDate: start, mode: "percent",
        capacityPercent: 50, fixedWeeklyHours: 0, dailyHoursPerWorkingDay: 0, weeklyCategoryHours: 0, otherWeeklyHours: 0 }],
      administrativeWorkloadFacts: [], serviceExpenses: [{ id: "service", name: "Dated service", date: "2026-09-09", amount: 100, kind: "plan" }],
    };
    expect((await request.put(stateUrl, { data: { state, viewState: { ...initial.viewState, activeTab: "scenarios" } } })).ok()).toBe(true);
    const created = await request.post(scenariosUrl, { data: { name: "QA transfer parity", startDate: start, catalog: null,
      calculatedSchedule: null, planningConstraint: { mode: "none", includeServices: true, activeBlockLimitPerResource: 3 },
      lines: [{ id: "first", taskTypeId: "tt", title: "First", units: 1, workNormId: "selected", assignments: [{ resourceId: "a" }], dependencies: [] },
        { id: "second", taskTypeId: "tt", title: "Second", units: 1, customHoursPerUnit: 8,
          assignments: [{ resourceId: "b" }], dependencies: [{ predecessorLineId: "first", type: "SS", lag: 1 }] }],
    } });
    expect(created.ok(), await created.text()).toBe(true);
    const scenarioId = (await created.json()).scenario.id;
    const scenarioUrl = `${origin}/api/scenarios/${scenarioId}?projectId=${workspace.projectId}`;
    await page.goto(`/gant/p/${workspace.projectId}/?tab=scenarios`);
    await expect(page.getByRole("heading", { name: "Сценарии оценки" })).toBeVisible({ timeout: 60_000 });
    const card = () => page.getByText("QA transfer parity", { exact: true }).locator("xpath=ancestor::div[contains(@class, 'border')][1]");
    await card().getByTitle("Редактировать", { exact: true }).click();
    await page.getByRole("button", { name: "Сделать расчёт по сценарию", exact: true }).click();
    await expect(page.getByText("Раб. дни:", { exact: true }).locator("..")).toContainText("4");
    await expect(page.getByText("Бюджет:", { exact: true }).locator("..").first()).toContainText("660");
    await page.getByRole("main").getByRole("button", { name: "Сохранить", exact: true }).click();
    await expect(card()).toBeVisible({ timeout: 30_000 });
    const selected = (await (await request.get(scenarioUrl)).json()).scenario.calculatedSchedule as ScenarioCalculatedSchedule;
    expect(selected.forecastFinish).toBe("2026-09-10");
    expect(selected.slots.find(s => s.lineId === "first")?.hoursPerDay).toEqual({
      "2026-09-07": 4, "2026-09-08": 4, "2026-09-09": 4, "2026-09-10": 4,
    });
    expect(selected.slots.find(s => s.lineId === "second")?.startDate).toBe("2026-09-08");
    await card().getByRole("button", { name: "В проект + план", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Перенос сценария в проект" })).toBeVisible();
    const transfer = page.getByRole("button", { name: "Подтвердить перенос", exact: true });
    await expect(transfer).toBeDisabled();
    await page.getByLabel("Понимаю, что все текущие задачи будут заменены").check();
    await transfer.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "Перенос сценария в проект" })).toBeHidden({ timeout: 60_000 });
    await page.reload();
    await expect(page.getByTestId("workspace-save-status-label")).toHaveText("Сохранено", { timeout: 60_000 });
    const after = (await (await request.get(stateUrl)).json()).state;
    const leaves = after.tasksData.filter((t: { isParent: boolean }) => !t.isParent);
    expect(leaves).toHaveLength(2);
    const first = leaves.find((t: { name: string }) => t.name === "First");
    const second = leaves.find((t: { name: string }) => t.name === "Second");
    for (const [task, lineId] of [[first, "first"], [second, "second"]] as const) {
      const slot = selected.slots.find(s => s.lineId === lineId)!;
      expect(task.plannedDailyHours).toEqual(slot.hoursPerDay);
      expect(task.work).toBe(slot.totalHours);
    }
    expect(first.workPlan.norm.id).toBe("selected");
    expect(first.workUnits).toBe(2);
    expect(second.dependencies).toContainEqual({ predecessorId: first.id, type: "SS", lag: 1 });
    const snapshot = deserializeSnapshot(after);
    for (const [task, lineId] of [[first, "first"], [second, "second"]] as const) {
      const saved = snapshot.tasksData.find(t => t.id === task.id)!;
      expect(formatProjectDateKey(saved.startDate)).toBe(selected.slots.find(s => s.lineId === lineId)!.startDate);
    }
    const costs = calculatePeriodCosts({ snapshot, startDate: start, endDate: selected.forecastFinish });
    expect(costs.planned?.totalCost).toBe(660);
    expect(costs.planned?.hours).toBe(40);
    const planning: PeriodPlanningRequest = { kind: "custom", range: { id: "parity", kind: "custom", label: "Parity",
      startDate: start, endDate: selected.forecastFinish }, freezeMode: "status", freezeBoundary: start,
      activeBlockLimitPerResource: 3, availabilityDrafts: [], budgetRows: [{ id: "budget", label: "Budget",
        startDate: start, endDate: selected.forecastFinish, budget: 10000 }] };
    const published = preparePeriodPublishedBaseline({ snapshot, request: planning, activeBlockLimitPerResource: 3 });
    expect(published.baseline.corrections).toEqual([]);
    expect(published.baseline.validation.valid, JSON.stringify(published.baseline.validation.violations)).toBe(true);
    expect(published.baseline.accountingCostDelta).toBe(0);
    expect(published.snapshot.tasksData).toEqual(snapshot.tasksData);
    const draft = createDefaultPeriodPlanningDraft({ projectId: workspace.projectId!, previewSession: null,
      input: { kind: "custom", selectedPeriodId: "parity", customStartDate: start, customEndDate: selected.forecastFinish,
        activeBlockLimitPerResource: 3, budgetRows: planning.budgetRows, budgetTotal: 10000, budgetSource: "manual",
        freezeMode: "status", availabilityDrafts: [], draftResourceId: "", draftStartDate: null, draftEndDate: null, draftType: "vacation" },
      ui: { dialogOpen: false, comparisonOpen: false, versionName: "", approvalReason: "", selectedGroupId: null,
        selectedTaskId: null, visibleRowLimits: {}, bodyScrollTop: null, registryScrollTop: null, detailScrollTop: null } });
    await page.addInitScript(({ key, draft }) => localStorage.setItem(key, JSON.stringify(draft)), {
      key: getPeriodPlanningDraftStorageKey(workspace.projectId!)!, draft,
    });
    await openQaWorkspaceRoute(page, workspace, "planning");
    await switchProjectTabForQa(page, workspace, "planning");
    await expect(page.getByTestId("period-planning-panel")).toBeVisible({ timeout: 60_000 });
    await page.getByTestId("period-planning-preview").click();
    const dialog = page.getByTestId("planning-optimization-workspace");
    await expect(dialog).toBeVisible({ timeout: 60_000 });
    await expect(dialog.getByText("Текущий план", { exact: true }).first()).toBeVisible();
    const artifact = `tmp/scenario-period-parity/browser-${width}`;
    mkdirSync(artifact, { recursive: true });
    await page.screenshot({ path: `${artifact}/first-period.png`, fullPage: true });
    const readBack = (await (await request.get(stateUrl)).json()).state;
    expect(readBack).toEqual(after);
    await expect(dialog.getByText("$660.00", { exact: true }).first()).toBeVisible();
    await expect(dialog.getByText("Даты и часы работ сохранены.", { exact: false }).first()).toBeVisible();
    await dialog.getByRole("button", { name: "Применить вариант", exact: true }).click();
    await expect(dialog).toBeHidden({ timeout: 60_000 });
    await page.reload();
    await expect(page.getByTestId("workspace-save-status-label")).toHaveText("Сохранено", { timeout: 60_000 });
    const replanned = (await (await request.get(stateUrl)).json()).state;
    const taskPlans = (state: typeof after) => state.tasksData.filter((task: { isParent: boolean }) => !task.isParent)
      .map((task: { id: string; work: number; startDate: string; plannedDailyHours: object; assignedResources: string[] }) => ({
        id: task.id, work: task.work, startDate: task.startDate, plannedDailyHours: task.plannedDailyHours, assignedResources: task.assignedResources,
      }));
    expect(taskPlans(replanned)).toEqual(taskPlans(after));
    expect(calculatePeriodCosts({ snapshot: deserializeSnapshot(replanned), startDate: start, endDate: selected.forecastFinish }).planned).toEqual(costs.planned);

    const savedScenario = (await (await request.get(scenarioUrl)).json()).scenario;
    expect((await request.post(scenariosUrl, { data: { ...savedScenario, name: "QA stale calculation",
      calculatedSchedule: { ...selected, inputHash: "legacy" } } })).ok()).toBe(true);
    await page.reload();
    await page.getByRole("button", { name: "Сценарии", exact: true }).click();
    const staleBefore = (await (await request.get(stateUrl)).json()).state;
    const staleCard = page.getByText("QA stale calculation", { exact: true }).locator("xpath=ancestor::div[contains(@class, 'border')][1]");
    await staleCard.getByRole("button", { name: "В проект + план", exact: true }).click();
    await page.getByLabel("Понимаю, что все текущие задачи будут заменены").check();
    await page.getByRole("button", { name: "Подтвердить перенос", exact: true }).click();
    await expect(page.getByText(/Расчёт сценария устарел\./)).toBeVisible();
    await page.getByRole("button", { name: "Отменить", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Перенос сценария в проект" })).toBeHidden();
    expect((await (await request.get(stateUrl)).json()).state).toEqual(staleBefore);
    expect(errors).toEqual([]);
    writeFileSync(`${artifact}/evidence.json`, JSON.stringify({ width, url: page.url(), selected,
      costs, baseline: published.baseline, errors, transferReadBack: true, previewDidNotMutate: true,
      firstReplanAppliedWithoutDeltas: true, staleTransferRejectedWithoutWrite: true }, null, 2));
  });
});

test("PR smoke: scenario transfer parity after deadline recommendations", async ({ page, request }) => {
  test.setTimeout(180_000);
  page.setDefaultTimeout(20_000);
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await withQaWorkspaceViaApi(page, request, async workspace => {
    const origin = process.env.QA_BACKEND_ORIGIN;
    const stateUrl = `${origin}/api/state?projectId=${workspace.projectId}`;
    const initial = await (await request.get(stateUrl)).json();
    const state = { ...initial.state, tasksData: [], assignments: [], groups: [], projectStartDate: "2026-09-07",
      roles: [{ id: "dev", name: "Developer", color: "#000000" }],
      taskTypes: [{ id: "work", name: "Work", preferredRoleIds: ["dev"], defaultUnits: 1 }],
      workNorms: [{ id: "norm", taskTypeId: "work", unitCount: 1, minutesPerUnit: 60 }],
      resources: [{ id: "worker", firstName: "QA", lastName: "Developer", roleId: "dev", color: "#000000", maxUnits: 40, hourlyRate: 10, isActive: true }],
      resourceLoads: [], resourceRates: [], resourceCalendars: [], resourcePayments: [], serviceExpenses: [],
      administrativeWorkloadNorms: [], administrativeWorkloadFacts: [], epicTemplates: [],
    };
    expect((await request.put(stateUrl, { data: { state, viewState: { ...initial.viewState, activeTab: "scenarios" } } })).ok()).toBe(true);
    expect((await request.post(`${origin}/api/scenarios?projectId=${workspace.projectId}`, { data: {
      name: "QA deadline receipt", startDate: "2026-09-07", catalog: null,
      lines: [{ id: "line", taskTypeId: "work", units: 16, assignments: [], dependencies: [] }],
      planningConstraint: { mode: "deadline", targetDeadline: "2026-09-07", includeServices: true, activeBlockLimitPerResource: 3 },
    } })).ok()).toBe(true);
    await page.goto(`/gant/p/${workspace.projectId}/?tab=scenarios`);
    const card = () => page.getByText("QA deadline receipt", { exact: true }).locator("xpath=ancestor::div[contains(@class, 'border')][1]");
    await expect(card()).toBeVisible({ timeout: 60_000 });
    await card().getByTitle("Редактировать", { exact: true }).click();
    await page.getByRole("button", { name: "Сделать расчёт по сценарию", exact: true }).click();
    const apply = page.getByRole("button", { name: "Применить рекомендации", exact: true });
    await expect(apply).toBeEnabled();
    await apply.click();
    await expect(apply).toBeHidden();
    await expect.poll(async () => (await (await request.get(stateUrl)).json()).state.resources.length).toBeGreaterThan(1);
    await expect(page.getByTestId("workspace-save-status-label")).toHaveText("Сохранено", { timeout: 60_000 });
    await page.getByRole("button", { name: "Сделать расчёт по сценарию", exact: true }).click();
    await page.getByRole("main").getByRole("button", { name: "Сохранить", exact: true }).click();
    await expect(card()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("workspace-save-status-label")).toHaveText("Сохранено", { timeout: 60_000 });
    await expect(page.getByText("Данные устарели", { exact: true }).first()).toBeHidden();
    expect(errors).toEqual([]);
  });
});
