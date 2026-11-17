import { describe, expect, it } from "vitest";
import { validatePeriodPlan } from "./validatePeriodPlan";
import type { PeriodPlanningRequest } from "./types";
import type { ProjectSnapshot, Task } from "@/lib/types";
import { parseProjectDateKey } from "@/lib/schedule/projectTimeZone";
import { serializeSnapshot } from "@/lib/api";
import { createRequire } from "node:module";
import { createResourceDailyCapacityResolver, resolveResourceCalendarForDate } from "@/lib/resources/resourceCalendar";
import { buildPeriodPlanReport, collectPlannedAssignmentPoints } from "@/lib/reports/periodReports";
import { calculatePlannedResourceAllocation } from "@/lib/schedule/resourceAllocation";
import { calculatePeriodCosts } from "./periodCosts";

const request: PeriodPlanningRequest = {
  kind: "week", range: { kind: "week", id: "week", label: "Week", startDate: "2026-09-02", endDate: "2026-09-08" },
  freezeMode: "status", freezeBoundary: "2026-09-02", budgetRows: [], availabilityDrafts: [],
};
const task = (id: string, patch: Partial<Task> = {}): Task => ({
  id, name: id, startDate: parseProjectDateKey("2026-09-02"), duration: 1, work: 4,
  plannedDailyHours: { "2026-09-02": 4 }, assignedResources: ["resource"], status: "todo", progress: 0,
  dependencies: [], groupId: "group", parentId: null, isParent: false, isCollapsed: false, level: 0, order: 1, ...patch,
});
const snapshot = (tasksData = [task("task")]): ProjectSnapshot => ({
  tasksData, groups: [], roles: [], taskTypes: [], workNorms: [], epicTemplates: [],
  resources: [{ id: "resource", firstName: "QA", lastName: "Worker", roleId: null, color: "#000", maxUnits: 40, hourlyRate: 10, isActive: true }],
  assignments: tasksData.filter((work) => !work.isParent).map((work) => ({ taskId: work.id, resourceId: "resource", units: 100, actualHours: 0 })),
  resourceRates: [], resourceLoads: [], resourcePayments: [], resourceCalendars: [], serviceExpenses: [], reportingPeriods: [],
  weeklyProfile: null, weeklyReportHistory: [], weeklyReportLineConfig: [], projectStartDate: parseProjectDateKey("2026-09-02"), projectName: "Validation fixture",
});
const validate = (source: ProjectSnapshot, candidate = source, wip = 1, planningRequest = request) =>
  validatePeriodPlan({ source, candidate, request: planningRequest, activeBlockLimitPerResource: wip });
const codes = (source: ProjectSnapshot, candidate = source, wip = 1, planningRequest = request) =>
  validate(source, candidate, wip, planningRequest).violations.map((issue) => issue.code);

describe("independent whole-snapshot period validation", () => {
  it.each(["status", "boundary"] as const)("carries personal started blocks across the %s boundary", freezeMode => {
    const source = snapshot([task("parent-a", { isParent: true }), task("parent-b", { isParent: true }),
      ...["a", "b"].map(id => task(`${id}-done`, { parentId: `parent-${id}`, status: "done",
        startDate: parseProjectDateKey("2026-09-01"), actualFinish: parseProjectDateKey("2026-09-01"),
        plannedDailyHours: { "2026-09-01": 4 } })),
      task("a-next", { parentId: "parent-a", startDate: parseProjectDateKey("2026-09-03"), plannedDailyHours: { "2026-09-03": 4 } }),
      task("b-next", { parentId: "parent-b", startDate: parseProjectDateKey("2026-09-04"), plannedDailyHours: { "2026-09-04": 4 } })]);
    expect(validate(source, source, 1, { ...request, freezeMode }).violations)
      .toContainEqual(expect.objectContaining({ code: "wip_exceeded", resourceId: "resource", date: "2026-09-02", actual: 2 }));
    expect(validate(source, source, 2, { ...request, freezeMode }).valid).toBe(true);
    source.tasksData = source.tasksData.filter(row => row.id !== "b-next");
    source.assignments = source.assignments.filter(row => row.taskId !== "b-next");
    expect(validate(source, source, 1, { ...request, freezeMode }).valid).toBe(true);
  });

  it.each(["MSO", "SNET", "SNLT"] as const)("records a violated actual %s start as history and rejects forged actuals", constraintType => {
    const actual = constraintType === "SNET" ? "2026-08-03" : "2026-08-05";
    const source = snapshot([task("started", { status: "in-progress", remainingHours: 4,
      actualStart: parseProjectDateKey(actual), constraintType, constraintDate: parseProjectDateKey("2026-08-04") })]);
    const result = validate(source);
    expect(result.violations).not.toContainEqual(expect.objectContaining({ code: "manual_constraint_violation" }));
    expect(result.warnings).toContainEqual(expect.objectContaining({ code: "historical_start_constraint_violation",
      severity: "warning", date: actual, expectedDate: "2026-08-04" }));
    const candidate = structuredClone(source);
    candidate.tasksData[0].actualStart = parseProjectDateKey("2026-08-04");
    expect(codes(source, candidate)).toContain("task_identity_changed");
  });

  it("uses actual starts on both sides of a start dependency and preserves a past violation as a warning", () => {
    const source = snapshot([task("predecessor", { actualStart: parseProjectDateKey("2026-08-04"), status: "in-progress",
      remainingHours: 4, assignedResources: ["resource"] }), task("successor", { actualStart: parseProjectDateKey("2026-08-03"),
      status: "in-progress", remainingHours: 4, dependencies: [{ predecessorId: "predecessor", type: "SS", lag: 0 }] })]);
    const result = validate(source, source, 2);
    expect(result.violations).not.toContainEqual(expect.objectContaining({ code: "dependency_violation" }));
    expect(result.warnings).toContainEqual(expect.objectContaining({ code: "historical_start_dependency_violation",
      taskId: "successor", date: "2026-08-03", expectedDate: "2026-08-04" }));
    source.tasksData[1].actualStart = null;
    source.tasksData[0].actualStart = parseProjectDateKey("2026-09-03");
    expect(codes(source, source, 2)).toContain("dependency_violation");
  });

  it("does not count overdue movable work as a feasible published incumbent under the new start date", () => {
    const source = snapshot([task("overdue", { startDate: parseProjectDateKey("2026-09-01"), plannedDailyHours: { "2026-09-01": 4 } })]);
    expect(validatePeriodPlan({ source, candidate: source, request, activeBlockLimitPerResource: 1, baseline: true }).violations)
      .toContainEqual(expect.objectContaining({ code: "movable_work_before_period", taskId: "overdue", date: "2026-09-01" }));
    source.tasksData[0].status = "done";
    expect(validatePeriodPlan({ source, candidate: source, request, activeBlockLimitPerResource: 1, baseline: true }).valid).toBe(true);
  });
  it("rejects unsupported request and calendar structures before interpretation", () => {
    const source = snapshot();
    const require = createRequire(import.meta.url);
    const { verifyPeriodPlan } = require("../../../backend/src/lib/periodPlanVerification");
    const input = { source, candidate: source, request, activeBlockLimitPerResource: 1 };
    expect(verifyPeriodPlan({ ...input, request: { ...request, freezeMode: "unknown" } }).violations)
      .toContainEqual({ code: "unsupported_request", taskId: null });
    expect(verifyPeriodPlan({ ...input, candidate: { ...source, tasksData: [null] } }).valid).toBe(false);
    expect(verifyPeriodPlan({ ...input, request: { ...request, budgetRows: [null] } }).valid).toBe(false);
    const limit = { id: "repeated", label: "Budget", startDate: "2026-09-02", endDate: "2026-09-08", budget: 100 };
    expect(codes(source, source, 1, { ...request, budgetRows: [limit, limit] })).toContain("invalid_request_identity");
    source.resourceCalendars = [{ resourceId: "resource", workingDays: [1, 2, 3, 4, 5], workingHoursPerDay: 8,
      exceptions: [{ id: "unknown", type: "vacation", startDate: new Date("invalid"), endDate: parseProjectDateKey("2026-09-04") }] }];
    expect(codes(source)).toContain("unsupported_calendar_exception");
    source.resourceCalendars = [];
    source.resources[0].isActive = false;
    expect(codes(source)).toContain("inactive_resource");
  });

  it("keeps diagnostic report parity but blocks ambiguous same-day changes", () => {
    const source = snapshot();
    source.resourceLoads = [
      { id: "old", resourceId: "resource", effectiveDate: new Date("2026-09-01T22:00:00Z"), maxUnits: 20 },
      { id: "new", resourceId: "resource", effectiveDate: new Date("2026-09-02T02:00:00Z"), maxUnits: 40 },
    ];
    source.resourceRates = source.resourceLoads.map((load, index) => ({ id: load.id, resourceId: load.resourceId,
      effectiveDate: load.effectiveDate, hourlyRate: index === 0 ? 5 : 10 }));
    source.administrativeWorkloadNorms = [{ id: "admin", resourceId: "resource", effectiveDate: parseProjectDateKey("2026-09-01"),
      mode: "percent", capacityPercent: 50, fixedWeeklyHours: 0, dailyHoursPerWorkingDay: 0, weeklyCategoryHours: 0, otherWeeklyHours: 0 }];
    const planningRequest = { ...request, budgetRows: [{ id: "budget", label: "Day", startDate: "2026-09-02", endDate: "2026-09-02", budget: 80 }] };
    const require = createRequire(import.meta.url);
    const { verifyPeriodPlan, buildPeriodBudgetDiagnostics } = require("../../../backend/src/lib/periodPlanVerification");
    const { createResourceDailyCapacityResolver: serverCapacity } = require("../../../backend/src/lib/resourceCapacity");
    const serialized = JSON.parse(JSON.stringify(serializeSnapshot(source)));
    expect(serverCapacity(serialized)("resource", "2026-09-02"))
      .toBe(createResourceDailyCapacityResolver(source)("resource", parseProjectDateKey("2026-09-02")));
    const server = verifyPeriodPlan({ source: serialized, candidate: serialized, request: planningRequest, activeBlockLimitPerResource: 1 });
    expect(server).toEqual(validate(source, source, 1, planningRequest));
    expect(server.valid).toBe(false);
    expect(server.violations).toContainEqual(expect.objectContaining({ code: "duplicate_effective_resource_day" }));
    const report = buildPeriodPlanReport({ baseline: source, range: { kind: "week", id: "day", label: "Day",
      startDate: parseProjectDateKey("2026-09-02"), endDate: parseProjectDateKey("2026-09-02") } });
    expect(buildPeriodBudgetDiagnostics({ snapshot: serialized, request: planningRequest })[0].totalCost).toBe(report.summary.plannedCost);
    serialized.tasksData[0].work = 3;
    expect(verifyPeriodPlan({ source: serializeSnapshot(source), candidate: serialized, request: planningRequest, activeBlockLimitPerResource: 1 }).valid).toBe(false);
  });

  it("accepts an unchanged feasible incumbent including fixed neighboring work", () => {
    const source = snapshot([task("movable"), task("fixed", { status: "done" })]);
    expect(validate(source)).toMatchObject({ valid: true, violations: [] });
  });

  it("validates a published uniform plan without inventing a missing saved profile", () => {
    const source = snapshot([task("task", { plannedDailyHours: undefined })]);
    const result = validatePeriodPlan({ source, candidate: source, request, activeBlockLimitPerResource: 1, baseline: true });
    expect(result).toMatchObject({ valid: true, violations: [] });
    expect(source.tasksData[0].plannedDailyHours).toBeUndefined();
    expect(validate(source).valid).toBe(false);
  });

  it("detects overload caused by fixed work omitted from search slots", () => {
    const source = snapshot([task("movable", { work: 6, plannedDailyHours: { "2026-09-02": 6 } }), task("fixed", { status: "done" })]);
    expect(codes(source)).toContain("resource_overload");
  });

  it("checks every assignment with its actual fraction", () => {
    const source = snapshot([task("task", { work: 8, plannedDailyHours: { "2026-09-02": 8 } })]);
    source.resources.push({ ...source.resources[0], id: "second", maxUnits: 20 });
    source.resources[1].hourlyRate = 30;
    source.assignments = [{ taskId: "task", resourceId: "resource", units: 25, actualHours: 0 },
      { taskId: "task", resourceId: "second", units: 75, actualHours: 0 }];
    expect(validate(source).violations).toContainEqual(expect.objectContaining({ code: "resource_overload", resourceId: "second", actual: 4.8, expected: 4 }));
    const gantt = calculatePlannedResourceAllocation({ activeResources: source.resources, tasks: source.tasksData, groups: source.groups,
      assignmentsByResourceIdMap: new Map(source.resources.map((resource) => [resource.id, source.assignments.filter((assignment) => assignment.resourceId === resource.id)])),
      assignmentsByTaskIdMap: new Map([["task", source.assignments]]), resourceByIdMap: new Map(source.resources.map((resource) => [resource.id, resource])),
      getResourceCalendar: (resourceId, date) => resolveResourceCalendarForDate(resourceId, date, source),
      isResourceAvailableOnDate: () => true, maxAllocationDays: 365 });
    expect(gantt.resourceLoadMap.get("second")?.["2026-09-02"]).toBe(4.8);
    expect(collectPlannedAssignmentPoints(source).filter((point) => point.assignment.resourceId === "second").map((point) => point.hours)).toEqual([4.8]);
    expect(calculatePeriodCosts({ snapshot: source, startDate: "2026-09-02", endDate: "2026-09-02" }).planned?.laborCost).toBe(176);
    source.resources[1].maxUnits = 30;
    expect(validate(source).valid).toBe(true);
  });

  it.each(["FS", "SS", "FF", "SF"] as const)("checks %s including negative working-day lag", (type) => {
    const source = snapshot([task("predecessor", { startDate: parseProjectDateKey("2026-09-07"), plannedDailyHours: { "2026-09-07": 4 } }),
      task("successor", { startDate: parseProjectDateKey("2026-09-04"), plannedDailyHours: { "2026-09-04": 4 }, dependencies: [{ predecessorId: "predecessor", type, lag: 0 }] })]);
    expect(codes(source)).toContain("dependency_violation");
    source.tasksData[1].dependencies[0].lag = -1;
    expect(validate(source).valid).toBe(true);
    source.tasksData[1].dependencies[0].lag = 1;
    expect(validate(source).violations).toContainEqual(expect.objectContaining({ code: "dependency_violation", expected: "2026-09-08" }));
  });

  it("uses actual completion of a fixed predecessor", () => {
    const source = snapshot([task("done", { status: "done", actualFinish: parseProjectDateKey("2026-09-04") }),
      task("future", { dependencies: [{ predecessorId: "done", type: "FS", lag: 0 }] })]);
    expect(validate(source).violations).toContainEqual(expect.objectContaining({ code: "dependency_violation", expected: "2026-09-04" }));
  });

  it("detects cycles, missing predecessors and unsupported dependency types", () => {
    const source = snapshot([task("a", { dependencies: [{ predecessorId: "b", type: "FS", lag: 0 }] }),
      task("b", { dependencies: [{ predecessorId: "a", type: "FS", lag: 0 }] })]);
    expect(codes(source)).toContain("dependency_cycle");
    source.tasksData[0].dependencies[0].predecessorId = "missing";
    expect(codes(source)).toContain("missing_predecessor");
    source.tasksData[1].dependencies[0].type = "UNKNOWN" as Task["dependencies"][number]["type"];
    expect(codes(source)).toContain("unsupported_dependency");
  });

  it.each(["SNET", "SNLT", "FNET", "FNLT", "MSO", "MFO"] as const)("preserves the manual %s bound", (constraintType) => {
    const bound = ["SNLT", "FNLT"].includes(constraintType) ? "2026-09-01" : "2026-09-03";
    expect(codes(snapshot([task("task", { constraintType, constraintDate: parseProjectDateKey(bound) })]))).toContain("manual_constraint_violation");
  });

  it("checks absences from the request and rejects forged persisted calendars", () => {
    const source = snapshot();
    const planningRequest = { ...request, availabilityDrafts: [{ id: "absence", resourceId: "resource", startDate: "2026-09-02", endDate: "2026-09-02", type: "vacation" as const }] };
    expect(codes(source, source, 1, planningRequest)).toEqual(expect.arrayContaining(["resource_overload", "calendar_changes_mismatch"]));
  });

  it("honors an existing manual weekend but never uses it to bypass an absence", () => {
    const source = snapshot([task("task", { startDate: parseProjectDateKey("2026-09-05"),
      manualWorkingDates: ["2026-09-05"], plannedDailyHours: { "2026-09-05": 4 } })]);
    expect(validate(source).valid).toBe(true);
    const withAbsence = { ...request, availabilityDrafts: [{ id: "vacation", resourceId: "resource",
      startDate: "2026-09-05", endDate: "2026-09-05", type: "vacation" as const }] };
    expect(codes(source, source, 1, withAbsence)).toContain("resource_overload");
    const original = snapshot();
    expect(codes(original, source)).toContain("resource_unavailable");
  });

  it("counts semantic blocks once across child tasks and across gaps", () => {
    const source = snapshot([task("parent-a", { isParent: true }), task("parent-b", { isParent: true }),
      task("a1", { parentId: "parent-a" }), task("b1", { parentId: "parent-b" }),
      task("a2", { parentId: "parent-a", startDate: parseProjectDateKey("2026-09-04"), plannedDailyHours: { "2026-09-04": 4 } }),
      task("b2", { parentId: "parent-b", startDate: parseProjectDateKey("2026-09-04"), plannedDailyHours: { "2026-09-04": 4 } })]);
    expect(codes(source)).toContain("wip_exceeded");
    expect(validate(source, source, 2).valid).toBe(true);
    source.tasksData.filter((work) => !work.isParent).forEach((work) => { work.parentId = "parent-a"; });
    expect(validate(source).valid).toBe(true);
  });

  it("does not treat unknown cost as free work or accept a smaller overlapping budget", () => {
    const source = snapshot();
    source.resources[0].hourlyRate = undefined as unknown as number;
    expect(codes(source)).not.toContain("unknown_cost");
    source.resources[0].hourlyRate = 10;
    const planningRequest = { ...request, budgetRows: [
      { id: "wide", label: "Wide", startDate: "2026-09-02", endDate: "2026-09-08", budget: 40 },
      { id: "tight", label: "Tight", startDate: "2026-09-02", endDate: "2026-09-03", budget: 39.99 },
    ] };
    expect(validate(source, source, 1, planningRequest).violations).toContainEqual(expect.objectContaining({ code: "budget_exceeded", budgetId: "tight", expected: 39.99, actual: 40 }));
  });
});
