import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { serializeSnapshot } from "@/lib/api";
import { parseProjectDateKey } from "@/lib/schedule/projectTimeZone";
import type { ProjectSnapshot, Task } from "@/lib/types";
import type { PeriodPlanningRequest } from "./types";
import { calculatePeriodForecast, calculateProjectForecast } from "./periodForecast";
import { calculatePeriodPlanScenarioSchedule } from "./calculatePeriodPlanScenarioSchedule";

const request: PeriodPlanningRequest = { kind: "custom", range: { kind: "custom", id: "qa", label: "QA",
  startDate: "2026-09-07", endDate: "2026-09-30" }, freezeMode: "status", freezeBoundary: "2026-09-07", budgetRows: [], availabilityDrafts: [] };
const task = (id: string, patch: Partial<Task> = {}): Task => ({
  id, name: id, startDate: parseProjectDateKey("2026-09-07"), duration: 1, work: 8,
  dependencies: [], status: "todo", progress: 0, groupId: "group", parentId: null, isParent: false,
  isCollapsed: false, level: 0, order: 1, assignedResources: ["r"], ...patch,
});
const source = (tasksData = [task("task")]): ProjectSnapshot => ({
  tasksData, groups: [], roles: [], taskTypes: [], workNorms: [], epicTemplates: [],
  resources: [{ id: "r", firstName: "QA", lastName: "Resource", roleId: null, color: "#000", maxUnits: 40, hourlyRate: 10, isActive: true }],
  assignments: tasksData.map(row => ({ taskId: row.id, resourceId: "r", units: 100, actualHours: 0 })),
  resourceRates: [], resourceLoads: [], resourcePayments: [], resourceCalendars: [], serviceExpenses: [], reportingPeriods: [],
  weeklyProfile: null, weeklyReportHistory: [], weeklyReportLineConfig: [],
  projectStartDate: parseProjectDateKey("2026-09-01"), projectName: "QA costs",
});
const forecast = (snapshot: ProjectSnapshot) => calculatePeriodForecast({ source: snapshot, request,
  startDate: "2026-09-01", endDate: "2026-09-30" });
const { confirmCompletedZeroActualHours } = createRequire(import.meta.url)("../../../backend/src/lib/periodForecast") as {
  confirmCompletedZeroActualHours: (input: { snapshot: ProjectSnapshot; request: PeriodPlanningRequest;
    taskIds: string[]; confirmedAt: string }) => ProjectSnapshot;
};
const confirmZero = (snapshot: ProjectSnapshot, taskIds = ["done"]) => confirmCompletedZeroActualHours({
  snapshot, request, taskIds, confirmedAt: "2026-09-10T07:00:00.000Z",
});

describe("explicit completed zero actual confirmation", () => {
  it("persists only the confirmed zero and leaves unconfirmed tasks and totals untouched", () => {
    const snapshot = source([task("done", { status: "done", progress: 100 }), task("unknown", { status: "done" })]);
    const before = structuredClone(snapshot);
    const confirmed = confirmZero(snapshot);
    expect(snapshot).toEqual(before);
    expect(confirmed.assignments).toEqual(before.assignments);
    expect(confirmed.tasksData[0]).toEqual({ ...before.tasksData[0], planningHistory: confirmed.tasksData[0].planningHistory });
    const result = forecast(confirmed);
    expect(result.issues.filter(row => row.code === "consumed_work_without_actual_cost").map(row => row.taskId)).toEqual(["unknown"]);
    expect(result.actual).toEqual(forecast(before).actual);
    expect(result.planned).toEqual(forecast(before).planned);
    expect(confirmZero(confirmed)).toEqual(confirmed);
    const allConfirmed = confirmZero(confirmed, ["unknown"]);
    expect(forecast(allConfirmed).forecastAtCompletion?.totalCost).toBe(0);
    expect(forecast(JSON.parse(JSON.stringify(serializeSnapshot(allConfirmed))) as ProjectSnapshot).issues).toEqual([]);
  });

  it("retains historical receipts and invalidates zero confirmation after material edits", () => {
    const snapshot = source([task("done", { status: "done", progress: 100,
      planningHistory: { version: 1, acceptedIssues: [{ code: "historical_work_profile", fingerprint: "old", acceptedAt: "2026-09-09T00:00:00Z" }] } })]);
    const confirmed = confirmZero(snapshot);
    expect(confirmed.tasksData[0].planningHistory?.acceptedIssues?.[0]).toEqual(snapshot.tasksData[0].planningHistory?.acceptedIssues?.[0]);
    confirmed.tasksData[0].work = 12;
    expect(forecast(confirmed).issues).toContainEqual({ kind: "forecast", code: "consumed_work_without_actual_cost", taskId: "done" });
    confirmed.tasksData[0].status = "in-progress";
    expect(forecast(confirmed).issues.some(row => row.code === "consumed_work_without_actual_cost")).toBe(true);
  });

  it("never overwrites positive actuals and rejects an ineligible batch atomically", () => {
    const snapshot = source([task("done", { status: "done" }), task("active", { status: "todo" })]);
    const before = structuredClone(snapshot);
    expect(() => confirmZero(snapshot, ["done", "active"])).toThrow("not eligible");
    expect(() => confirmZero(snapshot, ["missing"])).toThrow("not eligible");
    expect(snapshot).toEqual(before);
    snapshot.assignments[0].actualHours = 2;
    snapshot.assignments[0].actualDaily = { "2026-09-07": 2 };
    expect(() => confirmZero(snapshot)).toThrow("not eligible");
    expect(forecast(snapshot).actual?.totalCost).toBe(20);
  });
});

describe("separate planned, actual, remaining and completion cost", () => {
  it("reserves only remaining production and services, keeping administration and actuals unchanged", () => {
    const snapshot = source([task("task", { work: 8, remainingHours: 4, status: "in-progress",
      plannedDailyHours: { "2026-09-07": 4 } })]);
    snapshot.planningPolicy = { activeBlockLimitPerResource: 5, deadlineBufferMode: "none", deadlineBufferValue: 0,
      budgetReservePercent: 15, source: "project_default", sourceScenarioId: null };
    snapshot.assignments[0].actualHours = 4;
    snapshot.assignments[0].actualDaily = { "2026-09-01": 4 };
    snapshot.administrativeWorkloadNorms = [{ id: "norm", resourceId: "r", effectiveDate: parseProjectDateKey("2026-09-01"),
      mode: "hours", fixedWeeklyHours: 10, capacityPercent: 0, dailyHoursPerWorkingDay: 0, weeklyCategoryHours: 0, otherWeeklyHours: 0 }];
    snapshot.serviceExpenses = [{ id: "service", name: "Service", kind: "plan", amount: 60, date: parseProjectDateKey("2026-09-07") }];
    const result = calculatePeriodForecast({ source: snapshot, request, startDate: "2026-09-07", endDate: "2026-09-07" });
    expect(result.actual?.totalCost).toBe(0);
    expect(result.remainingForecast).toMatchObject({ laborCost: 60, serviceCost: 60, reserveCost: 15, totalCost: 135 });
    expect(result.planned?.totalCost).toBe(120);
    expect(result.forecastAtCompletion?.totalCost).toBe(135);
    expect(calculateProjectForecast({ source: snapshot, request }).actual?.totalCost).toBe(40);
  });

  it("keeps exact minutes across the ledger, dated cost and completion forecast", () => {
    const snapshot = source(Array.from({ length: 3000 }, (_, index) => task(`small-${index}`, {
      work: 1 / 30, plannedDailyHours: { "2026-09-07": 1 / 30 },
    })));
    snapshot.resources[0].hourlyRate = 60;
    const result = forecast(snapshot);
    expect(result.issues).toEqual([]);
    expect(result.planned?.hours).toBe(100);
    expect(result.remainingForecast?.hours).toBe(100);
    expect(result.forecastAtCompletion?.hours).toBe(100);
    expect(result.planned?.totalCost).toBe(6000);
    expect(result.forecastAtCompletion?.totalCost).toBe(6000);
  });
  it("does not call removing already consumed labor from the plan an optimizer saving", () => {
    const snapshot = source([task("task", { work: 16, remainingHours: 8, duration: 2, status: "in-progress",
      plannedDailyHours: { "2026-09-07": 8, "2026-09-08": 8 } })]);
    snapshot.assignments[0].actualHours = 8;
    snapshot.assignments[0].actualDaily = { "2026-09-01": 8 };
    snapshot.resourceRates = [{ id: "new", resourceId: "r", effectiveDate: parseProjectDateKey("2026-09-07"), hourlyRate: 20 }];
    const result = calculatePeriodPlanScenarioSchedule({ snapshot, request, optimizationScope: "current-only" });
    const candidate = result.optimizationReceipt!.checkpoint.evaluations[0];
    expect(candidate.valid).toBe(true);
    expect(candidate.metrics.projectPlannedCost).toBe(160);
    expect(candidate.metrics.forecastAtCompletion).toBe(240);
    expect(candidate.result.financials?.actual?.totalCost).toBe(80);
    expect(candidate.progress.costDelta).toBe(0);
    expect(result.optimizationReceipt?.searchQuality?.costMetric).toBe("forecastAtCompletion");
  });
  it("keeps the 33.7/1.7 accounting correction out of the measured search saving", () => {
    const snapshot = source([task("task", { work: 33.7, plannedDailyHours: { "2026-09-07": 1.7 } })]);
    expect(forecast(snapshot).planned?.totalCost).toBe(17);
    expect(forecast(snapshot).remainingForecast?.totalCost).toBe(337);
    const result = calculatePeriodPlanScenarioSchedule({ snapshot, request, optimizationScope: "current-only" });
    const candidate = result.optimizationReceipt!.checkpoint.evaluations[0];
    expect(candidate.valid).toBe(true);
    expect(candidate.metrics.projectPlannedCost).toBe(337);
    expect(candidate.metrics.forecastAtCompletion).toBe(337);
    expect(candidate.progress.costDelta).toBe(0);
    expect(snapshot.tasksData[0].plannedDailyHours).toEqual({ "2026-09-07": 1.7 });
    const bases = result.optimizationReceipt!.comparisonBaselines!;
    expect(bases.publishedBaseline.reportedBaseline.projectPlannedCost).toBe(17);
    expect(bases.publishedBaseline.financials.planned?.totalCost).toBe(337);
    expect(bases.publishedBaseline.accountingCostDelta).toBe(320);
    expect(bases.publishedBaseline.corrections).toEqual([{ taskId: "task", rawProfileHours: 1.7,
      accountedHours: 1.7, canonicalHours: 33.7, deltaHours: 32 }]);
    expect(bases.publishedBaseline.validation.valid).toBe(false);
    expect(bases.constraintAdjustedBaselines[0].validity).toBe("valid");
    expect(bases.candidates[0].fromConstraintAdjusted).toEqual({ calendarDays: 0, fullCost: 0 });
  });
  it("includes expenses beyond the work horizon without extending administrative work or the old plan", () => {
    const snapshot = source();
    snapshot.projectStartDate = parseProjectDateKey("2026-09-07");
    snapshot.administrativeWorkloadNorms = [{ id: "norm", resourceId: "r", effectiveDate: parseProjectDateKey("2026-09-01"),
      mode: "hours", fixedWeeklyHours: 10, capacityPercent: 0, dailyHoursPerWorkingDay: 0, weeklyCategoryHours: 0, otherWeeklyHours: 0 }];
    snapshot.serviceExpenses = [
      { id: "past", name: "Past invoice", kind: "actual", amount: 30, date: parseProjectDateKey("2026-09-01") },
      { id: "late", name: "Later invoice", kind: "plan", amount: 70, date: parseProjectDateKey("2026-10-01") },
    ];
    const result = calculateProjectForecast({ source: snapshot, request });
    expect(result.deadline).toBe("2026-09-07");
    expect(result.planned?.totalCost).toBe(100);
    expect(result.actual?.totalCost).toBe(30);
    expect(result.remainingForecast?.totalCost).toBe(170);
    expect(result.forecastAtCompletion?.totalCost).toBe(200);
    expect(result.ranges).toEqual({ planned: { startDate: "2026-09-07", endDate: "2026-09-07" },
      actualAndRemaining: { startDate: "2026-09-01", endDate: "2026-10-01" }, administrativeForecastEndDate: "2026-09-07" });
  });
  it("keeps the original plan and prices only the remainder after dated actuals", () => {
    const snapshot = source([task("task", { work: 16, remainingHours: 8, duration: 2, status: "in-progress",
      plannedDailyHours: { "2026-09-07": 8, "2026-09-08": 8 } })]);
    snapshot.assignments[0].actualHours = 8;
    snapshot.assignments[0].actualDaily = { "2026-09-01": 8 };
    snapshot.resourceRates = [{ id: "new", resourceId: "r", effectiveDate: parseProjectDateKey("2026-09-07"), hourlyRate: 20 }];
    const before = structuredClone(snapshot);
    const result = forecast(snapshot);
    expect(result.planned?.totalCost).toBe(320);
    expect(result.actual?.totalCost).toBe(80);
    expect(result.remainingForecast?.totalCost).toBe(160);
    expect(result.forecastAtCompletion?.totalCost).toBe(240);
    expect(result.forecastAtCompletion?.hours).toBe(16);
    expect(snapshot).toEqual(before);
  });
  it("allows completion below the estimate and actual work above it without adding the plan again", () => {
    const snapshot = source([task("done", { status: "done" }), task("overrun", { status: "in-progress", remainingHours: 2 })]);
    snapshot.assignments[0].actualHours = 4;
    snapshot.assignments[0].actualDaily = { "2026-09-07": 4 };
    snapshot.assignments[1].actualHours = 10;
    snapshot.assignments[1].actualDaily = { "2026-09-07": 10 };
    const result = forecast(snapshot);
    expect(result.planned?.totalCost).toBe(160);
    expect(result.actual?.totalCost).toBe(140);
    expect(result.remainingForecast?.totalCost).toBe(20);
    expect(result.forecastAtCompletion?.totalCost).toBe(160);
  });
  it("does not invent costs for undated actuals or a progress-only completed part", () => {
    const snapshot = source([task("task", { status: "in-progress", progress: 50 })]);
    const progressOnly = forecast(snapshot);
    expect(progressOnly.remainingForecast?.totalCost).toBe(40);
    expect(progressOnly.forecastAtCompletion).toBeNull();
    expect(progressOnly.issues).toContainEqual({ kind: "forecast", code: "consumed_work_without_actual_cost", taskId: "task" });
    snapshot.assignments[0].actualHours = 4;
    expect(forecast(snapshot).actual).toBeNull();
    expect(forecast(snapshot).forecastAtCompletion).toBeNull();
  });
  it("subtracts recorded administrative hours by resource, date and category", () => {
    const snapshot = source([]);
    snapshot.administrativeWorkloadNorms = [{ id: "norm", resourceId: "r", effectiveDate: parseProjectDateKey("2026-09-01"),
      mode: "hours", fixedWeeklyHours: 10, capacityPercent: 0, dailyHoursPerWorkingDay: 0, weeklyCategoryHours: 0, otherWeeklyHours: 0 }];
    snapshot.administrativeWorkloadFacts = [{ id: "fact", resourceId: "r", date: parseProjectDateKey("2026-09-07"), category: "other", hours: 1 }];
    const result = calculatePeriodForecast({ source: snapshot, request, startDate: "2026-09-07", endDate: "2026-09-07" });
    expect(result.planned?.totalCost).toBe(20);
    expect(result.actual?.totalCost).toBe(10);
    expect(result.remainingForecast?.totalCost).toBe(10);
    expect(result.forecastAtCompletion?.totalCost).toBe(20);
  });
  it("uses dated services and keeps an ambiguous plan/actual pair unavailable", () => {
    const snapshot = source([]);
    snapshot.serviceExpenses = [
      { id: "actual", name: "Past", kind: "actual", amount: 30, date: parseProjectDateKey("2026-09-01") },
      { id: "future", name: "Future", kind: "plan", amount: 70, date: parseProjectDateKey("2026-09-10") },
    ];
    expect(forecast(snapshot).forecastAtCompletion?.totalCost).toBe(100);
    snapshot.serviceExpenses.push({ id: "paid", name: "Future", kind: "actual", amount: 20, date: parseProjectDateKey("2026-09-10") });
    const ambiguous = forecast(snapshot);
    expect(ambiguous.actual?.totalCost).toBe(50);
    expect(ambiguous.planned?.totalCost).toBe(70);
    expect(ambiguous.remainingForecast).toBeNull();
    expect(ambiguous.forecastAtCompletion).toBeNull();
    expect(ambiguous.issues).toContainEqual(expect.objectContaining({ code: "ambiguous_service_actual_overlap", serviceId: "future", actualServiceIds: ["paid"] }));
  });
  it("does not silently forget an unreconciled service plan in the past", () => {
    const snapshot = source([]);
    snapshot.serviceExpenses = [{ id: "unsettled", name: "Past plan", kind: "plan", amount: 25, date: parseProjectDateKey("2026-09-01") }];
    expect(forecast(snapshot).forecastAtCompletion).toBeNull();
    expect(forecast(snapshot).issues).toContainEqual(expect.objectContaining({ code: "unresolved_past_service_plan" }));
  });
  it("preserves four-decimal remainder and the same result through the real serializer", () => {
    const snapshot = source([task("task", { work: 0.03, duration: 3 })]);
    const result = forecast(snapshot);
    expect(result.remainingForecast?.hours).toBe(0.03);
    const require = createRequire(import.meta.url);
    const { calculatePeriodForecast: serverForecast } = require("../../../backend/src/lib/periodForecast");
    const serialized = serializeSnapshot(snapshot);
    expect(serverForecast({ source: serialized, snapshot: structuredClone(serialized), request,
      startDate: "2026-09-01", endDate: "2026-09-30" })).toEqual(result);
  });
});
