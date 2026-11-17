import { describe, expect, it } from "vitest";
import { createCedarProject, createCedarRequest } from "../tests/fixtures/period-planning-demo/cedar.mjs";
import { validatePeriodPlan } from "@/lib/period-planning/validatePeriodPlan";
import { calculatePeriodForecast, calculateProjectForecast } from "@/lib/period-planning/periodForecast";
import { buildPeriodWorkLedger } from "@/lib/period-planning/workLedger";
import { calculatePeriodPlanScenarioSchedule } from "@/lib/period-planning/calculatePeriodPlanScenarioSchedule";
import type { ProjectSnapshot } from "@/lib/types";
import type { PeriodPlanningRequest } from "@/lib/period-planning/types";

const asOf = "2026-11-11";
const fixture = () => createCedarProject(asOf) as unknown as ProjectSnapshot;
const requestFor = (s: ProjectSnapshot) => createCedarRequest(s, "baseline", asOf) as PeriodPlanningRequest;
const validate = (source: ProjectSnapshot, request = requestFor(source)) => validatePeriodPlan({ source, candidate: source,
  request, activeBlockLimitPerResource: 3, baseline: true });

describe("Cedar existing planning protections", () => {
  it("keeps a feasible finish when absence affects only unused analyst time", () => {
    const s = fixture(), request = requestFor(s);
    request.availabilityDrafts = [{ id: "slack", resourceId: "emma", startDate: "2026-11-18", endDate: "2026-11-20", type: "vacation" }];
    expect(validate(s, request).valid).toBe(true);
  });
  it.each([1, 2, 3])("replans at WIP %s without adding working hours or changing facts", wip => {
    const s = fixture(), request = requestFor(s), before = structuredClone(s);
    request.activeBlockLimitPerResource = wip;
    const result = calculatePeriodPlanScenarioSchedule({ snapshot: s, request, optimizationScope: "current-only" });
    expect(result.result?.validation?.valid).toBe(true);
    expect(s).toEqual(before);
  });
  it("detects a dated capacity reduction and permits a real shared assignment", () => {
    const s = fixture(), request = requestFor(s);
    s.resourceLoads.push({ id: "less-time", resourceId: "john", effectiveDate: new Date("2026-11-11T12:00:00Z"), maxUnits: 10 });
    expect(validate(s, request).valid).toBe(false);
    const shared = fixture();
    shared.assignments.push({ taskId: "cedar-P12", resourceId: "emma", units: 100, actualHours: 0 });
    shared.tasksData.find(t => t.id === "cedar-P12")!.assignedResources!.push("emma");
    const sharedRequest = requestFor(shared); sharedRequest.budgetRows = [];
    expect(validate(shared, sharedRequest).valid).toBe(true);
  });
  it("allows a dated manual weekend and rejects overlapping absence", () => {
    const s = fixture(), task = s.tasksData.find(t => t.id === "cedar-P12")!;
    Object.assign(task, { startDate: new Date("2027-03-20T12:00:00Z"), constraintDate: new Date("2027-03-20T12:00:00Z"), duration: 1,
      work: 1, remainingHours: 1, plannedDailyHours: { "2027-03-20": 1 }, manualWorkingDates: ["2027-03-20"] });
    const request = requestFor(s); request.budgetRows = [];
    expect(validate(s, request).valid).toBe(true);
    request.availabilityDrafts = [{ id: "manual-conflict", resourceId: "olivia", startDate: "2027-03-20", endDate: "2027-03-20", type: "dayoff" }];
    expect(validate(s, request).valid).toBe(false);
  });
  it.each(["vacation", "sick", "dayoff"] as const)("blocks work during %s without mutating the calendar", type => {
    const s = fixture(), request = requestFor(s), before = structuredClone(s);
    request.availabilityDrafts = [{ id: "demo-absence", resourceId: "john", startDate: asOf, endDate: "2026-11-17", type }];
    expect(validate(s, request).valid).toBe(false);
    expect(s).toEqual(before);
    request.availabilityDrafts = [];
    expect(validate(s, request).valid).toBe(true);
  });
  it.each(["FS", "SS", "FF", "SF"] as const)("checks %s and both lag directions on the same project", type => {
    const s = fixture();
    const task = s.tasksData.find(t => t.id === "cedar-R11")!;
    task.dependencies = [{ predecessorId: "cedar-R10", type, lag: -1 }];
    expect(validate(s).valid).toBe(true);
    task.dependencies[0].lag = 365;
    expect(validate(s).violations.some(v => v.code === "dependency_violation")).toBe(true);
  });
  it("rejects a cycle, a missing predecessor and a conflicting future commitment", () => {
    const s = fixture(), t = s.tasksData.find(t => t.id === "cedar-R10")!;
    t.dependencies.push({ predecessorId: "cedar-R11", type: "FS", lag: 0 });
    expect(validate(s).violations.some(v => v.code === "dependency_cycle")).toBe(true);
    t.dependencies = [{ predecessorId: "missing", type: "FS", lag: 0 }];
    expect(validate(s).violations.some(v => v.code === "missing_predecessor")).toBe(true);
    t.dependencies = [];
    t.constraintType = "MSO"; t.constraintDate = new Date("2027-03-01T12:00:00Z");
    t.constraintMetadata = { version: 1, kind: "external", origin: "owner", reason: "Учебное внешнее обязательство" };
    expect(validate(s).violations.some(v => v.code === "manual_constraint_violation")).toBe(true);
  });
  it("treats zero and below-administration budgets as real limits", () => {
    const s = fixture(), request = requestFor(s);
    for (const budget of [0, 100]) {
      request.budgetRows[0].budget = budget;
      expect(validate(s, request).violations.some(v => v.code === "budget_exceeded")).toBe(true);
    }
  });
  it("does not turn an unknown rate, remaining estimate or undated actual into zero", () => {
    const s = fixture(), request = requestFor(s);
    s.resources.find(r => r.id === "john")!.hourlyRate = Number.NaN;
    s.resourceRates = s.resourceRates.filter(r => r.resourceId !== "john");
    expect(calculateProjectForecast({ source: s, request }).forecastAtCompletion).toBeNull();
    const unknown = fixture();
    const task = unknown.tasksData.find(t => t.status === "in-progress")!;
    delete task.remainingHours;
    const assignment = unknown.assignments.find(a => a.taskId === task.id)!;
    assignment.actualHours = task.work!;
    assignment.actualDaily = { "2026-11-10": task.work! };
    expect(buildPeriodWorkLedger({ snapshot: unknown, request }).issues.some(i => i.code === "missing_remaining_estimate")).toBe(true);
    const undated = fixture();
    undated.assignments.find(a => (a.actualHours ?? 0) > 0)!.actualDaily = {};
    expect(calculateProjectForecast({ source: undated, request }).forecastAtCompletion).toBeNull();
  });
  it("prices a future rate change without rewriting actual cost", () => {
    const s = fixture(), request = requestFor(s);
    const old = calculateProjectForecast({ source: s, request });
    s.resourceRates.push({ id: "raise", resourceId: "john", effectiveDate: new Date("2026-12-01T12:00:00Z"), hourlyRate: 64 });
    const changed = calculateProjectForecast({ source: s, request });
    expect(changed.actual).toEqual(old.actual);
    expect(changed.forecastAtCompletion!.totalCost).toBeGreaterThan(old.forecastAtCompletion!.totalCost);
  });
  it("keeps a late invoice separate from the administrative horizon and flags plan/actual overlap", () => {
    const s = fixture(), request = requestFor(s);
    const old = calculateProjectForecast({ source: s, request });
    s.serviceExpenses.push({ id: "late", name: "Учебная поздняя услуга", kind: "plan", amount: 120, date: new Date("2027-03-01T12:00:00Z") });
    const changed = calculateProjectForecast({ source: s, request });
    expect(changed.deadline).toBe(old.deadline);
    expect(changed.forecastAtCompletion!.laborCost).toBe(old.forecastAtCompletion!.laborCost);
    expect(changed.forecastAtCompletion!.totalCost).toBeCloseTo(old.forecastAtCompletion!.totalCost + 120, 2);
    s.serviceExpenses.push({ ...s.serviceExpenses.at(-1)!, id: "late-actual", kind: "actual" });
    expect(calculateProjectForecast({ source: s, request }).issues.some(i => i.code === "ambiguous_service_actual_overlap")).toBe(true);
  });
  it("does not hide an unscheduled remainder in the past", () => {
    const s = fixture(), request = requestFor(s);
    const task = s.tasksData.find(t => t.status === "in-progress")!;
    task.plannedDailyHours = { "2026-11-10": task.work! };
    const forecast = calculatePeriodForecast({ source: s, request, startDate: asOf, endDate: "2027-02-09" });
    expect(forecast.forecastAtCompletion, JSON.stringify({ task, request, entry: buildPeriodWorkLedger({ snapshot: s, request }).entries.find(row => row.taskId === task.id) })).toBeNull();
  });
});
