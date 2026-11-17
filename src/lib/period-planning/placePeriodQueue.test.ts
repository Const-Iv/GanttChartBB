import { describe, expect, it } from "vitest";
import { parseProjectDateKey } from "@/lib/schedule/projectTimeZone";
import type { ProjectSnapshot, Task } from "@/lib/types";
import type { PeriodPlanningRequest } from "./types";
import { adaptProjectSliceToScenarioInput } from "./projectSliceAdapter";
import { placePeriodQueue } from "./placePeriodQueue";
import { applyPeriodPlanScheduleToSnapshot } from "./applyPeriodPlan";
import { validatePeriodPlan } from "./validatePeriodPlan";

const request: PeriodPlanningRequest = { kind: "custom", range: { kind: "custom", id: "qa", label: "QA",
  startDate: "2026-09-07", endDate: "2026-09-30" }, freezeMode: "status", freezeBoundary: "2026-09-07", budgetRows: [], availabilityDrafts: [] };
const task = (id: string, patch: Partial<Task> = {}): Task => ({
  id, name: id, startDate: parseProjectDateKey("2026-09-07"), duration: 1, work: 8,
  dependencies: [], status: "todo", progress: 0, groupId: "group", parentId: null, isParent: false,
  isCollapsed: false, level: 0, order: 1, assignedResources: ["r1"], ...patch,
});
const snapshot = (tasksData: Task[]): ProjectSnapshot => ({
  tasksData, groups: [], roles: [], taskTypes: [], workNorms: [], epicTemplates: [],
  resources: ["r1", "r2"].map(id => ({ id, firstName: "QA", lastName: id, roleId: null,
    color: "#000", maxUnits: 40, hourlyRate: 10, isActive: true })),
  assignments: tasksData.filter(row => !row.isParent).flatMap(row => row.assignedResources!.map(resourceId => ({
    taskId: row.id, resourceId, units: 100, actualHours: 0,
  }))),
  resourceRates: [], resourceLoads: [], resourcePayments: [], resourceCalendars: [], serviceExpenses: [], reportingPeriods: [],
  weeklyProfile: null, weeklyReportHistory: [], weeklyReportLineConfig: [],
  projectStartDate: parseProjectDateKey("2026-09-07"), projectName: "QA placement",
});
const place = (source: ProjectSnapshot, planningRequest = request, wip = 1) => {
  const before = structuredClone(source);
  const slice = adaptProjectSliceToScenarioInput({ snapshot: source, request: planningRequest });
  const result = placePeriodQueue({ snapshot: source, slice, lines: slice.lines, activeBlockLimitPerResource: wip });
  expect(result.unfixableErrors).toEqual([]);
  const applied = applyPeriodPlanScheduleToSnapshot({ snapshot: source, slice, schedule: result.schedule,
    freezeBoundary: planningRequest.freezeBoundary, activeBlockLimitPerResource: wip });
  expect(applied.ok).toBe(true);
  if (!applied.ok) throw new Error(applied.reason);
  expect(validatePeriodPlan({ source, candidate: applied.snapshot, request: planningRequest, activeBlockLimitPerResource: wip }).violations).toEqual([]);
  expect(source).toEqual(before);
  return result.schedule;
};

describe("whole-project constrained period placement", () => {
  it.each([0, 12.5, 15])("includes a %s percent reserve when placing work across budget windows", percent => {
    const source = snapshot([task("budgeted", { plannedDailyHours: { "2026-09-07": 8 } })]);
    source.planningPolicy = { activeBlockLimitPerResource: 1, deadlineBufferMode: "none", deadlineBufferValue: 0,
      budgetReservePercent: percent, source: "project_default", sourceScenarioId: null };
    const req = { ...request, budgetRows: [
      { id: "first", label: "First day", startDate: "2026-09-07", endDate: "2026-09-07", budget: 80 },
      { id: "later", label: "Later", startDate: "2026-09-08", endDate: "2026-09-30", budget: 100 },
    ] };
    const schedule = place(source, req);
    expect(schedule.slots.reduce((sum, slot) => sum + slot.totalHours, 0)).toBe(8);
    if (percent > 0) expect(schedule.forecastFinish).toBe("2026-09-08");
    else expect(schedule.forecastFinish).toBe("2026-09-07");
  });

  it("reserves fixed services and new labor together without reserving administration", () => {
    const source = snapshot([task("budgeted", { plannedDailyHours: { "2026-09-07": 8 } })]);
    source.resources = source.resources.filter(resource => resource.id === "r1");
    source.planningPolicy = { activeBlockLimitPerResource: 1, deadlineBufferMode: "none", deadlineBufferValue: 0,
      budgetReservePercent: 15, source: "project_default", sourceScenarioId: null };
    source.serviceExpenses = [{ id: "service", name: "Service", kind: "plan", amount: 20, date: parseProjectDateKey("2026-09-07") }];
    source.administrativeWorkloadNorms = [{ id: "admin", resourceId: "r1", effectiveDate: parseProjectDateKey("2026-09-07"),
      mode: "hours", fixedWeeklyHours: 5, capacityPercent: 0, dailyHoursPerWorkingDay: 0, weeklyCategoryHours: 0, otherWeeklyHours: 0 }];
    const req = { ...request, budgetRows: [
      { id: "first", label: "First day", startDate: "2026-09-07", endDate: "2026-09-07", budget: 80 },
      { id: "later", label: "Later", startDate: "2026-09-08", endDate: "2026-09-09", budget: 100 },
    ] };
    const schedule = place(source, req);
    expect(schedule.forecastFinish).toBe("2026-09-08");
    expect(schedule.slots[0].hoursPerDay["2026-09-07"]).toBeGreaterThan(4);
  });

  it("keeps the unfinished current plan when planning a future period", () => {
    const source = snapshot([
      task("current", { startDate: parseProjectDateKey("2026-09-04"), work: 4, plannedDailyHours: { "2026-09-04": 4 } }),
      task("crossing", { startDate: parseProjectDateKey("2026-09-04"), duration: 2, work: 8,
        plannedDailyHours: { "2026-09-04": 4, "2026-09-07": 4 } }),
    ]);
    const req = { ...request, freezeMode: "boundary" as const };
    const slice = adaptProjectSliceToScenarioInput({ snapshot: source, request: req });
    expect(slice.taskMap.map(item => [item.taskId, item.remainingHours])).toEqual([["crossing", 4]]);
    const placed = placePeriodQueue({ snapshot: source, slice, lines: slice.lines, activeBlockLimitPerResource: 1 });
    const applied = applyPeriodPlanScheduleToSnapshot({ snapshot: source, slice, schedule: placed.schedule,
      freezeBoundary: req.freezeBoundary, activeBlockLimitPerResource: 1 });
    if (!applied.ok) throw new Error(applied.reason);
    expect(applied.snapshot.tasksData[0]).toEqual(source.tasksData[0]);
    expect(applied.snapshot.tasksData[1].plannedDailyHours).toEqual({ "2026-09-04": 4, "2026-09-07": 4 });
    expect(validatePeriodPlan({ source, candidate: applied.snapshot, request: req, activeBlockLimitPerResource: 1 }).violations).toEqual([]);
  });

  it("finishes an inherited personal block before opening another one", () => {
    const source = snapshot([task("parent-a", { isParent: true }), task("parent-b", { isParent: true }),
      task("a-done", { parentId: "parent-a", status: "done", startDate: parseProjectDateKey("2026-09-04"),
        plannedDailyHours: { "2026-09-04": 1 }, work: 1, actualFinish: parseProjectDateKey("2026-09-04") }),
      task("b-new", { parentId: "parent-b", work: 1, order: 0 }),
      task("a-next", { parentId: "parent-a", work: 1, constraintType: "SNET", constraintDate: parseProjectDateKey("2026-09-09") })]);
    const schedule = place(source);
    expect(schedule.slots.find(slot => slot.lineId === "period-task-a-next")?.startDate).toBe("2026-09-09");
    expect(schedule.slots.find(slot => slot.lineId === "period-task-b-new")?.startDate).toBe("2026-09-10");
  });

  it.each(["MSO", "SNET", "SNLT"] as const)("places the remainder of an actually started task under %s without changing history", constraintType => {
    let source = snapshot([task("started", { status: "in-progress", work: 8, remainingHours: 4,
      actualStart: parseProjectDateKey("2026-08-03"), constraintType,
      constraintDate: parseProjectDateKey("2026-08-03"),
      constraintMetadata: { version: 1, kind: "external", origin: "owner", reason: "Start commitment" } })]);
    source.assignments[0].actualHours = 4;
    source.assignments[0].actualDaily = { "2026-08-03": 4 };
    const initial = structuredClone(source);
    for (const day of ["2026-09-07", "2026-09-14"]) {
      const req = { ...request, freezeBoundary: day, range: { ...request.range, startDate: day } };
      const slice = adaptProjectSliceToScenarioInput({ snapshot: source, request: req });
      const placed = placePeriodQueue({ snapshot: source, slice, lines: slice.lines, activeBlockLimitPerResource: 1 });
      expect(placed.unfixableErrors).toEqual([]);
      expect(placed.schedule.slots[0].startDate).toBe(day);
      const applied = applyPeriodPlanScheduleToSnapshot({ snapshot: source, slice, schedule: placed.schedule,
        freezeBoundary: day, activeBlockLimitPerResource: 1 });
      if (!applied.ok) throw new Error(applied.reason);
      expect(validatePeriodPlan({ source, candidate: applied.snapshot, request: req, activeBlockLimitPerResource: 1 }).valid).toBe(true);
      for (const key of ["actualStart", "constraintType", "constraintDate", "constraintMetadata", "remainingHours"] as const) {
        expect(applied.snapshot.tasksData[0][key]).toEqual(initial.tasksData[0][key]);
      }
      expect(applied.snapshot.assignments).toEqual(initial.assignments);
      source = applied.snapshot;
    }
  });

  it("does not release a strict old start from status alone", () => {
    const source = snapshot([task("unknown-start", { status: "in-progress", remainingHours: 4,
      constraintType: "MSO", constraintDate: parseProjectDateKey("2026-08-03") })]);
    const slice = adaptProjectSliceToScenarioInput({ snapshot: source, request });
    expect(placePeriodQueue({ snapshot: source, slice, lines: slice.lines, activeBlockLimitPerResource: 1 }).unfixableErrors.length).toBeGreaterThan(0);
  });

  it.each(["MFO", "FNLT"] as const)("keeps the %s finish bound strict for started work", constraintType => {
    const source = snapshot([task("started", { status: "in-progress", remainingHours: 4,
      actualStart: parseProjectDateKey("2026-08-03"), constraintType,
      constraintDate: parseProjectDateKey("2026-08-04") })]);
    const slice = adaptProjectSliceToScenarioInput({ snapshot: source, request });
    expect(placePeriodQueue({ snapshot: source, slice, lines: slice.lines, activeBlockLimitPerResource: 1 }).unfixableErrors.length).toBeGreaterThan(0);
  });

  it("moves a classified old anchor twice while preserving history, actuals and financial inputs", () => {
    let source = snapshot([task("old", { startDate: parseProjectDateKey("2026-08-03"),
      constraintType: "MSO", constraintDate: parseProjectDateKey("2026-08-03"),
      constraintMetadata: { version: 1, kind: "planning", origin: "owner_legacy_group_20260909", reason: "Старая дата" },
      remainingHours: 4, workPlan: { source: "manual" }, status: "in-progress", progress: 50,
      actualStart: parseProjectDateKey("2026-08-03"),
    })]);
    source.assignments[0].actualHours = 4;
    source.assignments[0].actualDaily = { "2026-08-03": 4 };
    const initial = structuredClone(source);
    let history: Task["planningHistory"];
    for (const date of ["2026-09-09", "2026-09-16"]) {
      const req = { ...request, freezeMode: "status" as const, freezeBoundary: date,
        range: { ...request.range, startDate: date } };
      const slice = adaptProjectSliceToScenarioInput({ snapshot: source, request: req });
      const result = placePeriodQueue({ snapshot: source, slice, lines: slice.lines, activeBlockLimitPerResource: 1 });
      expect(result.unfixableErrors).toEqual([]);
      expect(result.schedule.slots[0].hoursPerDay).toEqual({ [date]: 4 });
      const applied = applyPeriodPlanScheduleToSnapshot({ snapshot: source, slice, schedule: result.schedule,
        freezeBoundary: date, activeBlockLimitPerResource: 1 });
      expect(applied.ok).toBe(true);
      if (!applied.ok) throw new Error(applied.reason);
      expect(validatePeriodPlan({ source, candidate: applied.snapshot, request: req, activeBlockLimitPerResource: 1 }).violations).toEqual([]);
      const moved = applied.snapshot.tasksData[0];
      expect(moved.constraintType).toBe("ASAP");
      for (const key of ["work", "remainingHours", "progress", "actualStart", "constraintMetadata"] as const) {
        expect(moved[key]).toEqual(initial.tasksData[0][key]);
      }
      expect(applied.snapshot.assignments).toEqual(initial.assignments);
      expect(applied.snapshot.resourcePayments).toEqual(initial.resourcePayments);
      if (history) expect(moved.planningHistory?.beforeReplan).toEqual(history.beforeReplan);
      history = moved.planningHistory;
      source = applied.snapshot;
    }
  });

  it("keeps external and unclassified legacy dates strict and rejects candidate provenance forgery", () => {
    for (const metadata of [undefined, { version: 1 as const, kind: "external" as const, origin: "owner", reason: "Мероприятие" }]) {
      const source = snapshot([task("event", { constraintType: "MSO", constraintDate: parseProjectDateKey("2026-08-03"),
        constraintMetadata: metadata })]);
      const slice = adaptProjectSliceToScenarioInput({ snapshot: source, request });
      const result = placePeriodQueue({ snapshot: source, slice, lines: slice.lines, activeBlockLimitPerResource: 1 });
      expect(result.unfixableErrors.length).toBeGreaterThan(0);
      if (metadata) {
        expect(result.unfixableErrors[0].message).toContain("Мероприятие");
        expect(result.unfixableErrors[0].message).toContain("2026-08-03");
        expect(result.unfixableErrors[0].message).toContain("event");
      }
      const candidate = structuredClone(source);
      candidate.tasksData[0].constraintType = "ASAP";
      candidate.tasksData[0].constraintMetadata = { version: 1, kind: "planning", origin: "forged", reason: "forged" };
      const codes = validatePeriodPlan({ source, candidate, request, activeBlockLimitPerResource: 1 }).violations.map(row => row.code);
      expect(codes).toContain("manual_constraint_changed");
      expect(codes).toContain("task_identity_changed");
    }
  });
  it("retries an uncommitted block after a fixed interval instead of crossing the WIP limit", () => {
    const source = snapshot([
      task("parent-a", { isParent: true, work: 0 }), task("parent-b", { isParent: true, work: 0 }),
      task("move", { parentId: "parent-a", work: 16, duration: 2 }),
      task("fixed", { parentId: "parent-b", status: "done", work: 4,
        startDate: parseProjectDateKey("2026-09-08"), plannedDailyHours: { "2026-09-08": 4 } }),
    ]);
    expect(place(source).slots[0].hoursPerDay).toEqual({ "2026-09-09": 8, "2026-09-10": 8 });
    expect(place(source, request, 2).slots[0].hoursPerDay).toEqual({ "2026-09-07": 8, "2026-09-08": 4, "2026-09-09": 4 });
  });
  it("keeps room for later tasks before opening a block across a saturated future interval", () => {
    const source = snapshot([
      task("parent-a", { isParent: true, work: 0 }), task("parent-b", { isParent: true, work: 0 }),
      task("first", { parentId: "parent-a", work: 4 }),
      task("last", { parentId: "parent-a", work: 4, constraintType: "SNET",
        constraintDate: parseProjectDateKey("2026-09-09"), dependencies: [{ predecessorId: "first", type: "FS", lag: 0 }] }),
      task("fixed", { parentId: "parent-b", status: "done", work: 4,
        startDate: parseProjectDateKey("2026-09-08"), plannedDailyHours: { "2026-09-08": 4 } }),
    ]);
    const slots = place(source).slots;
    expect(slots[0].startDate).toBe("2026-09-09");
    expect(slots[1].endDate).toBe("2026-09-09");
  });
  it("can split a work item to preserve both an exact start and a finish dependency", () => {
    const source = snapshot([
      task("fixed", { status: "done", assignedResources: ["r2"], startDate: parseProjectDateKey("2026-09-10") }),
      task("move", { constraintType: "MSO", constraintDate: parseProjectDateKey("2026-09-07"),
        dependencies: [{ predecessorId: "fixed", type: "FF", lag: 0 }] }),
    ]);
    expect(place(source).slots[0].hoursPerDay).toEqual({ "2026-09-07": 4, "2026-09-10": 4 });
  });
  it("reserves fixed neighbors before placing movable work", () => {
    const source = snapshot([task("fixed", { status: "done", plannedDailyHours: { "2026-09-07": 8 } }), task("move")]);
    expect(place(source).slots[0].startDate).toBe("2026-09-08");
  });
  it("splits simultaneous assignments by canonical capacity weights and keeps fractions", () => {
    const source = snapshot([task("move", { assignedResources: ["r1", "r2"] })]);
    source.resources[1].maxUnits = 20;
    source.assignments[0].units = 25;
    source.assignments[1].units = 75;
    const schedule = place(source);
    expect(schedule.slots[0].hoursPerDay["2026-09-07"]).toBeCloseTo(20 / 3, 14);
    expect(schedule.slots[0].hoursPerDay["2026-09-08"]).toBeCloseTo(4 / 3, 14);
    expect(Object.values(schedule.slots[0].hoursPerDay).reduce((sum, value) => sum + value, 0)).toBe(8);
  });
  it.each([1 / 30, 1 / 3600, 1e-8])("places and certifies %s hours without a minimum allocation quantum", hours => {
    const source = snapshot([task("small", { work: hours, assignedResources: ["r1", "r2"] })]);
    const schedule = place(source);
    expect(schedule.slots).toHaveLength(1);
    expect(schedule.slots[0].totalHours).toBe(hours);
    expect(schedule.slots[0].hoursPerDay).toEqual({ "2026-09-07": hours });
  });
  it("checks every overlapping limit, including a zero limit, while retaining fixed services", () => {
    const source = snapshot([task("move")]);
    source.serviceExpenses = [{ id: "service", name: "QA", kind: "plan", date: parseProjectDateKey("2026-09-07"), amount: 10 }];
    const planningRequest = { ...request, budgetRows: [
      { id: "whole", label: "Whole", startDate: "2026-09-07", endDate: "2026-09-09", budget: 90 },
      { id: "first", label: "First", startDate: "2026-09-07", endDate: "2026-09-07", budget: 30 },
      { id: "zero", label: "Zero", startDate: "2026-09-08", endDate: "2026-09-08", budget: 0 },
    ] };
    expect(place(source, planningRequest).slots[0].hoursPerDay).toEqual({ "2026-09-07": 2, "2026-09-09": 6 });
  });
  it.each(["FS", "SS", "FF", "SF"] as const)("supports %s and a negative lag across a fixed predecessor", type => {
    const source = snapshot([
      task("fixed", { status: "done", startDate: parseProjectDateKey("2026-09-10"), duration: 2, work: 16,
        actualStart: parseProjectDateKey("2026-09-10"), actualFinish: parseProjectDateKey("2026-09-11"), assignedResources: ["r2"] }),
      task("move", { dependencies: [{ predecessorId: "fixed", type, lag: -1 }] }),
    ]);
    expect(place(source).slots[0].endDate).toBe(type[0] === "F" ? "2026-09-10" : "2026-09-09");
  });
  it("honors manual workdays, absence, dated capacity, and a manual finish", () => {
    const source = snapshot([task("move", { work: 16, duration: 2, constraintType: "MFO",
      constraintDate: parseProjectDateKey("2026-09-12"), manualWorkingDates: ["2026-09-12"] })]);
    source.resourceLoads = [{ id: "load", resourceId: "r1", effectiveDate: parseProjectDateKey("2026-09-07"), maxUnits: 20 }];
    const planningRequest: PeriodPlanningRequest = { ...request, availabilityDrafts: [{ id: "leave", resourceId: "r1", type: "vacation",
      startDate: "2026-09-09", endDate: "2026-09-09" }] };
    const slot = place(source, planningRequest).slots[0];
    expect(slot.endDate).toBe("2026-09-12");
    expect(slot.hoursPerDay["2026-09-09"]).toBeUndefined();
    expect(slot.hoursPerDay["2026-09-12"]).toBe(4);
  });
  it("respects the frozen successor's latest allowable predecessor completion", () => {
    const source = snapshot([task("move"), task("fixed", { status: "done", assignedResources: ["r2"],
      startDate: parseProjectDateKey("2026-09-08"), dependencies: [{ predecessorId: "move", type: "FS", lag: 1 }] })]);
    expect(place(source).slots[0].endDate).toBe("2026-09-07");
  });
  it("uses completed actual history when an old successor plan extends into the new period", () => {
    const source = snapshot([task("move", { work: 24, duration: 3 }), task("fixed", { status: "done", assignedResources: ["r2"],
      startDate: parseProjectDateKey("2026-09-08"), duration: 2,
      actualStart: parseProjectDateKey("2026-08-19"), actualFinish: parseProjectDateKey("2026-08-21"),
      plannedDailyHours: { "2026-08-19": 8 },
      dependencies: [{ predecessorId: "move", type: "FS", lag: 0 }] })]);
    expect(place(source).slots[0].startDate).toBe("2026-09-07");
  });
  it("preserves a completed historical profile without reserving future capacity or WIP for it", () => {
    const source = snapshot([
      task("parent-a", { isParent: true, work: 0 }), task("parent-b", { isParent: true, work: 0 }),
      task("move", { parentId: "parent-a", work: 16, duration: 2 }),
      task("fixed", { parentId: "parent-b", status: "done", work: 8,
        startDate: parseProjectDateKey("2026-09-08"), plannedDailyHours: { "2026-09-08": 8 },
        actualStart: parseProjectDateKey("2026-08-19"), actualFinish: parseProjectDateKey("2026-08-21") }),
    ]);
    expect(place(source).slots[0].hoursPerDay).toEqual({ "2026-09-07": 8, "2026-09-08": 8 });
  });
  it("fails explicitly when a manual start is unavailable instead of moving the lock", () => {
    const source = snapshot([task("move", { constraintType: "MSO", constraintDate: parseProjectDateKey("2026-09-07") })]);
    const planningRequest: PeriodPlanningRequest = { ...request, availabilityDrafts: [{ id: "leave", resourceId: "r1", type: "vacation",
      startDate: "2026-09-07", endDate: "2026-09-07" }] };
    const slice = adaptProjectSliceToScenarioInput({ snapshot: source, request: planningRequest });
    expect(placePeriodQueue({ snapshot: source, slice, lines: slice.lines, activeBlockLimitPerResource: 1 }).unfixableErrors).toHaveLength(1);
  });
});
