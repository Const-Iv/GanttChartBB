import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { serializeSnapshot } from "@/lib/api";
import { buildPeriodPlanReport } from "@/lib/reports/periodReports";
import { calculatePeriodCosts } from "./periodCosts";
import { buildPeriodBudgetDiagnostics, buildPeriodFixedBudgetCosts } from "./periodBudget";
import { buildPeriodPlanningContext, calculatePeriodPlanScenarioSchedule } from "./calculatePeriodPlanScenarioSchedule";
import { buildPeriodWorkLedger } from "./workLedger";
import { validatePeriodPlan } from "./validatePeriodPlan";
import type { PeriodPlanningRequest } from "./types";
import type { ProjectSnapshot, Task } from "@/lib/types";

const request: PeriodPlanningRequest = {
  kind: "week", range: { kind: "week", id: "week", label: "Week", startDate: "2026-09-02", endDate: "2026-09-08" },
  freezeMode: "status", freezeBoundary: "2026-09-02", activeBlockLimitPerResource: 1,
  availabilityDrafts: [], budgetRows: [{ id: "budget", label: "Week", startDate: "2026-09-02", endDate: "2026-09-08", budget: 137 }],
};
const task = (id: string, work: number, status: Task["status"] = "todo"): Task => ({
  id, name: id, work, status, startDate: new Date("2026-09-02T00:00:00Z"), duration: 1, dependencies: [],
  plannedDailyHours: { "2026-09-02": work }, groupId: "group", parentId: null, isParent: false,
  isCollapsed: false, level: 0, order: 1, progress: status === "done" ? 100 : 0, assignedResources: ["resource"],
});
const snapshot = (recordFixedActuals = false): ProjectSnapshot => {
  const tasksData = [task("future", 1), task("fixed-a", 0.9, "done"), task("fixed-b", 0.8, "done")];
  return {
    tasksData, groups: [], roles: [], taskTypes: [], workNorms: [], epicTemplates: [],
    resources: [{ id: "resource", firstName: "QA", lastName: "Worker", roleId: null, color: "#000", maxUnits: 40, hourlyRate: 10, isActive: true }],
    assignments: tasksData.map((work) => ({ taskId: work.id, resourceId: "resource", units: 100,
      actualHours: recordFixedActuals && work.status === "done" ? work.work! : 0,
      actualDaily: recordFixedActuals && work.status === "done" ? { "2026-09-02": work.work! } : undefined })),
    resourceRates: [], resourceLoads: [], resourcePayments: [], resourceCalendars: [], reportingPeriods: [],
    serviceExpenses: [
      { id: "during", name: "During period", kind: "plan", date: new Date("2026-09-04T00:00:00Z"), amount: 100 },
      { id: "later", name: "Later period", kind: "plan", date: new Date("2026-10-01T00:00:00Z"), amount: 300 },
    ],
    weeklyProfile: null, weeklyReportHistory: [], weeklyReportLineConfig: [],
    projectStartDate: new Date("2026-09-02T00:00:00Z"), projectName: "Cost fixture",
  };
};

describe("period budget uses the complete dated plan", () => {
  it("still requires dates for a tiny genuine actual without source evidence", () => {
    const source = snapshot();
    source.assignments[0].actualHours = 1e-8;
    const model = calculatePeriodCosts({ snapshot: source,
      startDate: request.range.startDate, endDate: request.range.endDate });
    expect(model.actual).toBeNull();
    expect(model.issues).toContainEqual(expect.objectContaining({ code: "undated_actual_hours", hours: 1e-8 }));
  });

  it("recognizes independently rounded imported totals only with matching source seconds", () => {
    const source = snapshot();
    const assignment = source.assignments[0];
    assignment.actualHours = 3.61416667;
    assignment.actualDaily = { "2026-09-02": 3.58583333, "2026-09-03": 0.02833333 };
    const provenance = { source: "time-doctor" as const, sourceFileName: "fixture.csv",
      sourceHash: "fixture", batchId: "fixture", importedAt: "2026-09-04T12:00:00Z", operation: "replace" as const };
    assignment.actualProvenance = {
      "2026-09-02": [{ ...provenance, sourceRowId: "first", seconds: 12909 }],
      "2026-09-03": [{ ...provenance, sourceRowId: "second", seconds: 102 }],
    };
    const before = structuredClone(source);
    const calculate = () => calculatePeriodCosts({ snapshot: source,
      startDate: request.range.startDate, endDate: request.range.endDate });
    expect(calculate().issues).not.toContainEqual(expect.objectContaining({ code: "undated_actual_hours" }));
    expect(calculate().actual?.hours).toBeCloseTo(3.61416666, 12);
    expect(source).toEqual(before);
    const serverCosts = createRequire(import.meta.url)("../../../backend/src/lib/periodCosts").calculatePeriodCosts;
    const serialized = serverCosts({ snapshot: serializeSnapshot(source),
      startDate: request.range.startDate, endDate: request.range.endDate });
    expect(serialized).toEqual(calculate());
    assignment.actualProvenance = undefined;
    expect(calculate().issues).toContainEqual(expect.objectContaining({ code: "undated_actual_hours" }));
    assignment.actualProvenance = before.assignments[0].actualProvenance;
    assignment.actualHours = 3.61416668;
    expect(calculate().issues).toContainEqual(expect.objectContaining({ code: "undated_actual_hours" }));
    assignment.actualHours = 3.61416667;
    assignment.actualProvenance!["2026-09-03"][0].seconds = 101;
    expect(calculate().issues).toContainEqual(expect.objectContaining({ code: "undated_actual_hours" }));
  });

  it("reserves administrative costs under the approved availability before declaring a fixed deficit", () => {
    const source = snapshot();
    source.tasksData = [task("future", 8)];
    source.assignments = [{ taskId: "future", resourceId: "resource", units: 100, actualHours: 0 }];
    source.serviceExpenses = [];
    source.administrativeWorkloadNorms = [{ id: "admin", resourceId: "resource", effectiveDate: new Date("2026-09-01T12:00:00Z"),
      mode: "hours", fixedWeeklyHours: 10, capacityPercent: 0, dailyHoursPerWorkingDay: 0, weeklyCategoryHours: 0, otherWeeklyHours: 0 }];
    const planningRequest: PeriodPlanningRequest = { ...request, budgetRows: [{ ...request.budgetRows[0], endDate: "2026-09-02", budget: 0 }],
      availabilityDrafts: [{ id: "leave", resourceId: "resource", startDate: "2026-09-02", endDate: "2026-09-02", type: "vacation" }] };
    expect(buildPeriodFixedBudgetCosts({ snapshot: source, request: planningRequest,
      ledger: buildPeriodWorkLedger({ snapshot: source, request: planningRequest }) })[0].totalCost).toBe(0);
    const result = calculatePeriodPlanScenarioSchedule({ snapshot: source, request: planningRequest, optimizationScope: "current-only" });
    expect(result.blockedReason).toBeUndefined();
    expect(result.result?.validation?.valid).toBe(true);
    expect(result.result?.schedule.slots[0].startDate).toBe("2026-09-03");
  });
  it("shares dated administrative and service costs with the canonical report", () => {
    const source = snapshot();
    source.administrativeWorkloadNorms = [{ id: "admin", resourceId: "resource", effectiveDate: new Date("2026-09-01T00:00:00Z"),
      mode: "percent", capacityPercent: 25, fixedWeeklyHours: 0, dailyHoursPerWorkingDay: 0, weeklyCategoryHours: 0, otherWeeklyHours: 0 }];
    source.administrativeWorkloadFacts = [{ id: "admin-fact", resourceId: "resource", date: new Date("2026-09-03T00:00:00Z"), category: "daily", hours: 1 }];
    source.serviceExpenses.push({ id: "actual-service", name: "Actual service", date: new Date("2026-09-03T00:00:00Z"), kind: "actual", amount: 25 });
    const model = calculatePeriodCosts({ snapshot: source, startDate: request.range.startDate, endDate: request.range.endDate });
    const report = buildPeriodPlanReport({ baseline: source, range: { ...request.range, kind: "week",
      startDate: new Date("2026-09-02T00:00:00Z"), endDate: new Date("2026-09-08T00:00:00Z") } });
    expect(model.issues).toEqual([]);
    expect(model.planned?.totalCost).toBe(227);
    expect(model.planned?.totalCost).toBe(report.summary.plannedCost);
    expect(model.actual?.totalCost).toBe(35);
  });

  it("keeps unknown costs and undated actuals unavailable instead of returning zero", () => {
    const source = snapshot();
    source.resources[0].hourlyRate = undefined as unknown as number;
    const missingRate = calculatePeriodCosts({ snapshot: source, startDate: request.range.startDate, endDate: request.range.endDate });
    expect(missingRate.planned).toBeNull();
    expect(missingRate.issues).toContainEqual(expect.objectContaining({ code: "unknown_rate" }));
    const unavailableBudget = buildPeriodBudgetDiagnostics({ snapshot: source, request })[0];
    expect(unavailableBudget.totalCost).toBeNull();
    expect(JSON.parse(JSON.stringify(unavailableBudget))).toEqual(unavailableBudget);
    source.resources[0].hourlyRate = 10;
    source.assignments[0].actualHours = 1;
    const undated = calculatePeriodCosts({ snapshot: source, startDate: request.range.startDate, endDate: request.range.endDate });
    expect(undated.planned?.totalCost).toBe(127);
    expect(undated.actual).toBeNull();
    expect(undated.issues).toContainEqual(expect.objectContaining({ code: "undated_actual_hours", hours: 1 }));
  });

  it("has the same cents on the server when fractional labor is split between assignments", () => {
    const source = snapshot();
    source.tasksData = [task("fractional", 0.3334)];
    source.resources = Array.from({ length: 3 }, (_, index) => ({ ...source.resources[0], id: `resource-${index}`, hourlyRate: 6 }));
    source.assignments = source.resources.map((resource) => ({ taskId: "fractional", resourceId: resource.id, units: 100, actualHours: 0 }));
    const report = buildPeriodBudgetDiagnostics({ snapshot: source, request })[0];
    const require = createRequire(import.meta.url);
    const { buildPeriodPlanPayload } = require("../../../backend/src/periodPlans");
    const server = buildPeriodPlanPayload({ snapshot: serializeSnapshot(source), range: request.range }).summary;
    expect(report.laborCost).toBe(2);
    expect(server.plannedLaborCost).toBe(report.laborCost);
    expect(server.plannedCost).toBe(report.totalCost);
  });

  it("includes the 17 dollars of fixed work and only services dated inside the period", () => {
    const source = snapshot(true);
    const before = structuredClone(source);
    expect(buildPeriodBudgetDiagnostics({ snapshot: source, request })[0]).toMatchObject({
      laborCost: 27, serviceCost: 100, totalCost: 127, remainingBudget: 10,
    });
    const fixed = buildPeriodFixedBudgetCosts({ snapshot: source, request, ledger: buildPeriodWorkLedger({ snapshot: source, request }) });
    expect(fixed[0]).toMatchObject({ laborCost: 17, serviceCost: 100, totalCost: 117 });
    const context = buildPeriodPlanningContext({ snapshot: source, request });
    expect(context.planningConstraint).toMatchObject({ includeServices: false, budgetLimits: [{ budget: 20 }] });
    expect(context.serviceExpenses).toEqual([]);
    expect(source).toEqual(before);
  });

  it("treats zero as a real limit and moves unfixed labor beyond an exhausted period", () => {
    const source = snapshot(true);
    const exhaustedRequest = { ...request, budgetRows: [{ ...request.budgetRows[0], budget: 117 }] };
    const calculation = calculatePeriodPlanScenarioSchedule({ snapshot: source, request: exhaustedRequest, optimizationScope: "current-only" });
    const dates = Object.keys(calculation.result!.schedule.slots[0].hoursPerDay);
    expect(dates.every((date) => date > request.range.endDate)).toBe(true);
    const zeroRequest = { ...request, budgetRows: [{ ...request.budgetRows[0], budget: 0 }] };
    expect(buildPeriodPlanningContext({ snapshot: source, request: zeroRequest }).planningConstraint)
      .toMatchObject({ mode: "cycle_budget", budgetLimits: [{ budget: 0 }] });
  });

  it("evaluates overlapping limits separately without adding their budgets", () => {
    const source = snapshot(true);
    const overlapping = { ...request, budgetRows: [...request.budgetRows,
      { ...request.budgetRows[0], id: "overlap", endDate: "2026-09-04", budget: 120 }] };
    expect(buildPeriodBudgetDiagnostics({ snapshot: source, request: overlapping }).map((row) => row.remainingBudget)).toEqual([10, -7]);
  });
  it("keeps the old planned amount separate and cannot certify unrecorded completed costs", () => {
    const source = snapshot();
    expect(buildPeriodBudgetDiagnostics({ snapshot: source, request })[0]).toMatchObject({
      plannedCost: 127, actualCost: 0, remainingForecastCost: 110, totalCost: null, remainingBudget: null,
    });
    expect(calculatePeriodPlanScenarioSchedule({ snapshot: source, request }).blockedReason).toMatch(/выполнение подтверждено, а фактические расходы неизвестны/);
  });
  it("cannot move spent money outside a period by postponing the remaining labor", () => {
    const source = snapshot();
    source.tasksData = [{ ...task("started", 8, "in-progress"), remainingHours: 2 }];
    source.assignments = [{ taskId: "started", resourceId: "resource", units: 100, actualHours: 6, actualDaily: { "2026-09-02": 6 } }];
    source.serviceExpenses = [];
    const planningRequest = { ...request, budgetRows: [{ ...request.budgetRows[0], budget: 50 }] };
    const candidate = structuredClone(source);
    candidate.tasksData[0].startDate = new Date("2026-09-09T12:00:00Z");
    candidate.tasksData[0].plannedDailyHours = { "2026-09-09": 2 };
    expect(buildPeriodBudgetDiagnostics({ source, snapshot: candidate, request: planningRequest })[0]).toMatchObject({
      plannedCost: 0, actualCost: 60, remainingForecastCost: 0, totalCost: 60, remainingBudget: -10,
    });
    expect(validatePeriodPlan({ source, candidate, request: planningRequest, activeBlockLimitPerResource: 1 }).valid).toBe(false);
    expect(calculatePeriodPlanScenarioSchedule({ snapshot: source, request: planningRequest }).blockedReason).toContain("60.00");
  });
});
