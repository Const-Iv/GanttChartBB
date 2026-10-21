import { describe, expect, it } from "vitest";
import { parseProjectDateKey } from "@/lib/schedule/projectTimeZone";
import { calculateScenarioScheduleIteratively } from "./scenarioPageSeams";
import { prepareScenarioTransfer } from "./prepareScenarioTransfer";
import { normalizeScenarioLines } from "./scenarioPageSeams";
import { buildScenarioTransferDailyLoad } from "./transferUnits";
import { getScenarioDependencyBoundary } from "./dependencyPolicy";
import { validateSchedule, autoFixScheduleErrors } from "./validateSchedule";
import { summarizeScenarioSchedule } from "./scheduleSummary";
import { getScenarioPlanningInputHash } from "./planningConstraints";
import { calculateScenarioMetrics } from "./calculateScenarioMetrics";
import { reconcileScenarioMoneyParts } from "./costs";
import { buildScenarioComparisonRow } from "./comparisonAnalysis";
import type { ScenarioCatalog, ScenarioLine, ScenarioPlanningMode } from "@/lib/types";

const startDate = parseProjectDateKey("2026-09-07");
const catalog: ScenarioCatalog = {
  roles: [], taskTypes: [{ id: "tt", name: "Work", preferredRoleIds: [], defaultUnits: 1 }],
  workNorms: [], resources: ["a", "b"].map(id => ({ id, firstName: id, lastName: "QA", roleId: null,
    color: "#000", maxUnits: 40, hourlyRate: 10, isActive: true })),
  resourceLoads: [], resourceRates: [], resourceCalendars: [], resourcePayments: [],
};
const lines = (type: "FS" | "SS" | "FF" | "SF", lag = 0): ScenarioLine[] => [
  { id: "first", taskTypeId: "tt", units: 1, customHoursPerUnit: 16, assignments: [{ resourceId: "a" }], dependencies: [] },
  { id: "second", taskTypeId: "tt", units: 1, customHoursPerUnit: 24, assignments: [{ resourceId: "b" }],
    dependencies: [{ predecessorLineId: "first", type, lag }] },
];
const calculate = (type: "FS" | "SS" | "FF" | "SF", mode: ScenarioPlanningMode, lag = 0) =>
  calculateScenarioScheduleIteratively(lines(type, lag), startDate, catalog, null, {
    planningConstraint: { mode, cycleBudget: 10000, targetDeadline: "2026-10-30", includeServices: true,
      activeBlockLimitPerResource: 5, interchangeableRoleIds: [] }, reportingPeriods: [], serviceExpenses: [],
  })!;

describe("scenario dependency parity across placement and compaction", () => {
  it.each(["none", "deadline", "cycle_budget", "budget_deadline"] as const)("starts SS work together in %s mode", mode => {
    const result = calculate("SS", mode);
    expect(result.unfixableErrors).toEqual([]);
    expect(result.schedule.slots.find(slot => slot.lineId === "second")?.startDate).toBe("2026-09-07");
    expect(result.schedule.forecastFinish).toBe("2026-09-09");
  });

  it.each(["none", "deadline"] as const)("preserves positive lag while compacting in %s mode", mode => {
    const result = calculate("SS", mode, 2);
    expect(result.unfixableErrors).toEqual([]);
    expect(result.schedule.slots.find(slot => slot.lineId === "second")?.startDate).toBe("2026-09-09");
  });

  it.each(["none", "deadline"] as const)("uses the predecessor finish with a negative FS lag in %s mode", mode => {
    const result = calculate("FS", mode, -1);
    expect(result.unfixableErrors).toEqual([]);
    expect(result.schedule.slots.find(slot => slot.lineId === "second")?.startDate).toBe("2026-09-07");
  });

  it.each(["FF", "SF"] as const)("does not force a finish-bound %s successor to wait for predecessor completion", type => {
    const result = calculate(type, "none");
    expect(result.unfixableErrors).toEqual([]);
    expect(result.schedule.slots.find(slot => slot.lineId === "second")?.startDate).toBe("2026-09-07");
    expect(result.schedule.forecastFinish).toBe("2026-09-09");
  });
});

describe("scenario costs follow the project dated cost rules", () => {
  const work: ScenarioLine[] = [{ id: "work", taskTypeId: "tt", units: 1, customHoursPerUnit: 16,
    assignments: [{ resourceId: "a" }], dependencies: [] }];
  const compare = (source: ScenarioCatalog, mode: ScenarioPlanningMode = "none", date = startDate,
    serviceExpenses: import("@/lib/types").ServiceExpense[] = []) => {
    const result = calculateScenarioScheduleIteratively(work, date, source, null, {
      planningConstraint: { mode, cycleBudget: 10000, targetDeadline: "2026-10-30", includeServices: true },
      reportingPeriods: [], serviceExpenses,
    })!;
    return buildScenarioComparisonRow({ scenarioId: "qa", scenarioName: "QA", lines: work, catalog: source,
      startDate: date, serviceExpenses,
      calculatedSchedule: result.schedule,
      metrics: { totalHours: 16, totalCost: 160, hoursByRole: {}, costByRole: {}, forecastStart: date,
        forecastFinish: parseProjectDateKey(result.schedule.forecastFinish),
        forecastDurationDays: result.schedule.totalDurationDays,
        forecastCalendarDurationDays: result.schedule.totalCalendarDays } });
  };

  it.each(["none", "deadline", "cycle_budget", "budget_deadline"] as const)("includes regular admin costs in %s mode", mode => {
    const source = { ...catalog, administrativeWorkloadNorms: [{ id: "admin", resourceId: "a", effectiveDate: startDate,
      mode: "percent" as const, capacityPercent: 50, fixedWeeklyHours: 0, dailyHoursPerWorkingDay: 0,
      weeklyCategoryHours: 0, otherWeeklyHours: 0 }] };
    const row = compare(source, mode);
    expect(row.totalBudget).toBe(320);
    expect(row.roleBreakdown.reduce((sum, role) => sum + role.laborCost, 0)).toBe(row.laborCost);
  });

  it("prices each work day at the rate effective on that day", () => {
    const source = { ...catalog, resourceRates: [{ id: "rise", resourceId: "a", effectiveDate: parseProjectDateKey("2026-09-08"), hourlyRate: 20 }] };
    const row = compare(source);
    expect(row.totalBudget).toBe(240);
    expect(row.roleBreakdown.reduce((sum, role) => sum + role.laborCost, 0)).toBe(240);
  });

  it("counts a dated service once across two months and excludes out-of-range and actual entries", () => {
    const date = parseProjectDateKey("2026-09-30");
    const expenses = [
      { id: "in", name: "Service", date, amount: 100, kind: "plan" as const, note: "" },
      { id: "out", name: "Outside", date: parseProjectDateKey("2026-09-01"), amount: 200, kind: "plan" as const, note: "" },
      { id: "actual", name: "Actual", date, amount: 300, kind: "actual" as const, note: "" },
    ];
    const row = compare(catalog, "none", date, expenses);
    expect(row.totalBudget).toBe(260);
    expect(row.cashFlow.reduce((sum, month) => sum + month.totalCost, 0)).toBe(260);
  });
});


describe("selected scenario transfer contract", () => {
  const sourceLines = normalizeScenarioLines(lines("SS", 1));
  const planningContext = { planningConstraint: { mode: "none" as const }, reportingPeriods: [], serviceExpenses: [] };
  const create = () => calculateScenarioScheduleIteratively(sourceLines, startDate, catalog, null, planningContext)!.schedule;
  const prepare = (schedule = create(), source = catalog) => prepareScenarioTransfer({ schedule,
    lines: sourceLines, startDate, catalog: source, planningContext });

  it("returns the exact selected result without recalculation or mutation", () => {
    const schedule = create();
    const before = structuredClone(schedule);
    const result = prepare(schedule);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.schedule).toBe(schedule);
    expect(schedule).toEqual(before);
  });

  it("rejects old calculation versions", () => {
    expect(prepare({ ...create(), inputHash: "legacy" }).ok).toBe(false);
  });

  it.each(["missing", "duplicate", "daily hours", "summary", "overload"])("rejects %s result without repair", kind => {
    const schedule = create();
    if (kind === "missing") schedule.slots.pop();
    if (kind === "duplicate") schedule.slots.push(structuredClone(schedule.slots[0]));
    if (kind === "daily hours") schedule.slots[0].hoursPerDay[schedule.slots[0].startDate] = 1;
    if (kind === "summary") schedule.forecastFinish = "2026-12-31";
    if (kind === "overload") {
      schedule.slots[0].hoursPerDay = { "2026-09-07": 16 };
      schedule.slots[0].endDate = "2026-09-07";
    }
    const before = structuredClone(schedule);
    expect(prepare(schedule).ok).toBe(false);
    expect(schedule).toEqual(before);
  });

  it.each(["base rate", "dated rate", "calendar exception", "admin"])("invalidates a changed %s", kind => {
    const source = structuredClone(catalog);
    if (kind === "base rate") source.resources[0].hourlyRate = 20;
    if (kind === "dated rate") source.resourceRates = [{ id: "rate", resourceId: "a", effectiveDate: startDate, hourlyRate: 20 }];
    if (kind === "calendar exception") source.resourceCalendars = [{ resourceId: "a", workingHoursPerDay: 8, workingDays: [1,2,3,4,5],
      exceptions: [{ id: "leave", startDate, endDate: startDate, type: "vacation" }] }];
    if (kind === "admin") source.administrativeWorkloadNorms = [{ id: "admin", resourceId: "a", effectiveDate: startDate,
      mode: "percent", capacityPercent: 50, fixedWeeklyHours: 0, dailyHoursPerWorkingDay: 0, weeklyCategoryHours: 0, otherWeeklyHours: 0 }];
    expect(prepare(create(), source).ok).toBe(false);
  });

  it("hashes work choice, earliest date and budget inputs", () => {
    const original = getScenarioPlanningInputHash(sourceLines, startDate, catalog, planningContext);
    for (const patch of [{ workNormId: "other" }, { earliestStartDate: "2026-10-01" }, { roleId: "other" }]) {
      expect(getScenarioPlanningInputHash([{ ...sourceLines[0], ...patch }, sourceLines[1]], startDate, catalog, planningContext)).not.toBe(original);
    }
    expect(getScenarioPlanningInputHash(sourceLines, startDate, catalog, { ...planningContext, serviceExpenses: [
      { id: "service", name: "Service", kind: "plan", date: startDate, amount: 100 },
    ] })).not.toBe(original);
  });

  it("preserves sub-second daily hours instead of rounding them away", () => {
    const profile = { "2026-09-07": 0.00001, "2026-09-08": 0.123456789 };
    expect(buildScenarioTransferDailyLoad({ ...create().slots[0], hoursPerDay: profile })).toEqual(profile);
  });

  it("does not compact work before its explicit earliest start", () => {
    const restricted = [{ ...sourceLines[0], earliestStartDate: "2026-09-15" }];
    const schedule = calculateScenarioScheduleIteratively(restricted, startDate, catalog, null, planningContext)!.schedule;
    expect(schedule.slots[0].startDate).toBe("2026-09-15");
  });
});


describe("review boundaries for selected schedule", () => {
  const work = normalizeScenarioLines([{ ...lines("SS")[0], customHoursPerUnit: 4 }]);
  const context = { planningConstraint: { mode: "none" as const }, reportingPeriods: [], serviceExpenses: [] };
  const create = () => calculateScenarioScheduleIteratively(work, startDate, catalog, null, context)!.schedule;
  const transfer = (schedule: ReturnType<typeof create>, sourceContext = context) => prepareScenarioTransfer({
    schedule, lines: work, startDate, catalog, planningContext: sourceContext });
  it.each(["missing slots", "missing profile", "wrong assignee", "before project"])("rejects %s safely", kind => {
    const schedule = create();
    if (kind === "missing slots") delete (schedule as Partial<typeof schedule>).slots;
    if (kind === "missing profile") delete (schedule.slots[0] as Partial<typeof schedule.slots[0]>).hoursPerDay;
    if (kind === "wrong assignee") schedule.slots[0].resourceId = "b";
    if (kind === "before project") {
      Object.assign(schedule.slots[0], { startDate: "2026-09-04", endDate: "2026-09-04", hoursPerDay: { "2026-09-04": 4 } });
      Object.assign(schedule, summarizeScenarioSchedule({ startDate, slots: schedule.slots }));
    }
    expect(transfer(schedule).ok).toBe(false);
  });
  it("rejects a slot past the agreed deadline even with forged feasible diagnostics", () => {
    const planningContext = { ...context, planningConstraint: { mode: "deadline" as const, targetDeadline: "2026-09-08" } };
    const schedule = calculateScenarioScheduleIteratively(work, startDate, catalog, null, planningContext)!.schedule;
    Object.assign(schedule.slots[0], { startDate: "2026-09-09", endDate: "2026-09-09", hoursPerDay: { "2026-09-09": 4 } });
    Object.assign(schedule, summarizeScenarioSchedule({ startDate, slots: schedule.slots }));
    expect(prepareScenarioTransfer({ schedule, lines: work, startDate, catalog, planningContext }).ok).toBe(false);
  });
  it("includes fixed costs in an earlier budget window without task slots", () => {
    const source = { ...catalog, administrativeWorkloadNorms: [{ id: "admin", resourceId: "a", effectiveDate: startDate,
      mode: "percent" as const, capacityPercent: 50, fixedWeeklyHours: 0, dailyHoursPerWorkingDay: 0, weeklyCategoryHours: 0, otherWeeklyHours: 0 }] };
    const planningContext = { ...context, planningConstraint: { mode: "cycle_budget" as const, budgetLimits: [
      { id: "first", label: "First", startDate: "2026-09-07", endDate: "2026-09-08", budget: 1 },
      { id: "second", label: "Second", startDate: "2026-09-09", endDate: "2026-09-11", budget: 1000 },
    ] } };
    const delayed = [{ ...work[0], earliestStartDate: "2026-09-09" }];
    const schedule = calculateScenarioScheduleIteratively(delayed, startDate, source, null, planningContext)!.schedule;
    expect(schedule.cycleBudgetDiagnostics).toContainEqual(expect.objectContaining({ cycleId: "first", totalCost: 80, remainingBudget: -79 }));
    expect(schedule.optimizationDiagnostics?.budgetFeasible).toBe(false);
    expect(prepareScenarioTransfer({ schedule, lines: delayed, startDate, catalog: source, planningContext }).ok).toBe(false);
  });
});


describe("dated cost decomposition", () => {
  it("reconciles monthly cents to the exact project budget", () => {
    const date = parseProjectDateKey("2026-09-30");
    const source = { ...catalog, resources: catalog.resources.map(resource => ({ ...resource, maxUnits: 7.5, hourlyRate: 10.01 })) };
    const work = normalizeScenarioLines([{ ...lines("SS")[0], customHoursPerUnit: 3 }]);
    const schedule = calculateScenarioScheduleIteratively(work, date, source, null, {
      planningConstraint: { mode: "none" }, reportingPeriods: [], serviceExpenses: [],
    })!.schedule;
    const metrics = calculateScenarioMetrics(work, { ...source, projectStartDate: date, groups: [] });
    const row = buildScenarioComparisonRow({ scenarioId: "rounding", scenarioName: "Rounding", lines: work,
      metrics, startDate: date, catalog: source, serviceExpenses: [], calculatedSchedule: schedule });
    expect(row.totalBudget).toBe(30.03);
    expect(row.cashFlow.map(month => month.totalCost)).toEqual([15.02, 15.01]);
    expect(row.roleBreakdown.reduce((sum, role) => sum + role.laborCost, 0)).toBe(30.03);
  });
  it("includes administrative labor in role estimates before a schedule is calculated", () => {
    const source = { ...catalog, administrativeWorkloadNorms: [{ id: "admin", resourceId: "a", effectiveDate: startDate,
      mode: "percent" as const, capacityPercent: 50, fixedWeeklyHours: 0, dailyHoursPerWorkingDay: 0, weeklyCategoryHours: 0, otherWeeklyHours: 0 }] };
    const work = normalizeScenarioLines([{ ...lines("SS")[0], customHoursPerUnit: 16 }]);
    const metrics = calculateScenarioMetrics(work, { ...source, projectStartDate: startDate, groups: [] });
    const row = buildScenarioComparisonRow({ scenarioId: "estimate", scenarioName: "Estimate", lines: work,
      metrics, startDate, catalog: source, serviceExpenses: [], calculatedSchedule: null });
    expect(row.laborCost).toBeGreaterThan(160);
    expect(row.roleBreakdown.reduce((sum, role) => sum + role.laborCost, 0)).toBe(row.laborCost);
  });
  it("never introduces negative parts when many tiny costs are rounded", () => {
    const result = reconcileScenarioMoneyParts(Array(100).fill(0.005), 0.5);
    expect(result.every(cost => cost >= 0)).toBe(true);
    expect(result.reduce((sum, cost) => sum + cost, 0)).toBeCloseTo(0.5, 10);
  });
});


describe("dependency repair preserves already valid units", () => {
  it("moves only the affected unit and later units", () => {
    const work = lines("FS", 1).map(line => ({ ...line, units: 2, customHoursPerUnit: 4 }));
    const slots = [["first", 0, "a", "2026-09-07"], ["first", 1, "a", "2026-09-09"],
      ["second", 0, "b", "2026-09-08"], ["second", 1, "b", "2026-09-09"]].map(([lineId, unitIndex, resourceId, date]) => ({
      lineId: String(lineId), unitIndex: Number(unitIndex), resourceId: String(resourceId), startDate: String(date), endDate: String(date),
      hoursPerDay: { [String(date)]: 4 }, totalHours: 4,
    }));
    const schedule = { calculatedAt: "qa", inputHash: "qa", slots, ...summarizeScenarioSchedule({ startDate, slots }) };
    const context = { ...catalog, projectStartDate: startDate };
    const errors = validateSchedule(schedule, work, context).errors;
    expect(errors).toHaveLength(1);
    const fixed = autoFixScheduleErrors(slots, errors, work, context);
    expect(fixed.slots.find(slot => slot.lineId === "second" && slot.unitIndex === 0)?.startDate).toBe("2026-09-08");
    expect(fixed.slots.find(slot => slot.lineId === "second" && slot.unitIndex === 1)?.startDate).toBe("2026-09-10");
    expect(validateSchedule({ ...schedule, slots: fixed.slots }, work, context).isValid).toBe(true);
  });
});


describe("unsupported dependency and project-start boundaries", () => {
  it.each([0.5, 10001, -10001])("rejects unsupported lag %s before transfer", lag => {
    const work = normalizeScenarioLines(lines("SS"));
    const context = { planningConstraint: { mode: "none" as const }, reportingPeriods: [], serviceExpenses: [] };
    const schedule = calculateScenarioScheduleIteratively(work, startDate, catalog, null, context)!.schedule;
    work[1].dependencies![0].lag = lag;
    schedule.inputHash = getScenarioPlanningInputHash(work, startDate, catalog, context);
    expect(prepareScenarioTransfer({ schedule, lines: work, startDate, catalog, planningContext: context }).ok).toBe(false);
  });
  it("does not reserve regular administration before the new project starts", () => {
    const date = parseProjectDateKey("2026-09-09");
    const source = { ...catalog, administrativeWorkloadNorms: [{ id: "admin", resourceId: "a", effectiveDate: startDate,
      mode: "percent" as const, capacityPercent: 50, fixedWeeklyHours: 0, dailyHoursPerWorkingDay: 0, weeklyCategoryHours: 0, otherWeeklyHours: 0 }] };
    const work = normalizeScenarioLines([{ ...lines("SS")[0], customHoursPerUnit: 4 }]);
    const planningContext = { planningConstraint: { mode: "cycle_budget" as const, budgetLimits: [
      { id: "budget", label: "Budget", startDate: "2026-09-07", endDate: "2026-09-11", budget: 180 },
    ] }, reportingPeriods: [], serviceExpenses: [] };
    const schedule = calculateScenarioScheduleIteratively(work, date, source, null, planningContext)!.schedule;
    expect(schedule.slots[0].startDate).toBe("2026-09-09");
    expect(schedule.cycleBudgetDiagnostics?.[0].totalCost).toBe(160);
    expect(schedule.optimizationDiagnostics?.budgetFeasible).toBe(true);
  });
});


describe("invalid dependency lag terminates before calendar iteration", () => {
  it.each([-1e100, 1e100, 0.5, Number.NaN])("rejects %s without traversing calendar days", lag => {
    expect(() => getScenarioDependencyBoundary({ type: "SS", lag }, { startDate: "2026-09-07", endDate: "2026-09-07" })).toThrow(RangeError);
  });
});
