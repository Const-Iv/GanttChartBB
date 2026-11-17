import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";

import { deserializeSnapshot, serializeSnapshot } from "@/lib/api";
import { calculateProjectFromSnapshot } from "@/lib/calculation/projectCalculation";
import { applyPeriodPlanScheduleToSnapshot } from "@/lib/period-planning/applyPeriodPlan";
import { getProjectPlanDeadline } from "@/lib/period-planning/projectPlanComparison";
import { adaptProjectSliceToScenarioInput } from "@/lib/period-planning/projectSliceAdapter";
import type { PeriodPlanningRequest } from "@/lib/period-planning/types";
import { normalizeProjectPlanningPolicy } from "@/lib/projectPlanningPolicy";
import { formatDateKey, getTaskWorkingDates, parseDateKey } from "@/lib/schedule/dates";
import { isTaskCanonicalScheduleConsistent } from "@/lib/schedule/taskCanonical";
import { buildPeriodWorkLedger } from "./workLedger";
import { buildProjectProgressRollup } from "@/lib/progress/projectProgress";
import { calculateProjectForecast } from "./periodForecast";
import { validatePeriodPlan } from "./validatePeriodPlan";
import type { ProjectSnapshot, ScenarioCalculatedSchedule, Task } from "@/lib/types";
import { calculatePeriodPlanPreview } from "./calculatePeriodPlanPreview";

const task = (overrides: Partial<Task> = {}): Task => ({
  id: "replanned",
  name: "Replanned task",
  startDate: parseDateKey("2026-10-09"),
  duration: 2,
  constraintType: "ASAP",
  constraintDate: parseDateKey("2026-10-09"),
  dependencies: [],
  status: "todo",
  groupId: "group",
  parentId: null,
  isParent: false,
  isCollapsed: false,
  level: 0,
  order: 1,
  taskTypeId: null,
  work: 16,
  assignedResources: ["resource"],
  progress: 0,
  ...overrides,
});

const snapshot = (tasksData: Task[]): ProjectSnapshot => ({
  tasksData,
  groups: [{ id: "group", name: "Group", color: "#000", isCollapsed: false, order: 1 }],
  roles: [],
  taskTypes: [],
  workNorms: [],
  epicTemplates: [],
  resources: [{ id: "resource", firstName: "A", lastName: "B", roleId: null, color: "#000", maxUnits: 40, hourlyRate: 100, isActive: true }],
  assignments: tasksData.map(({ id }) => ({ taskId: id, resourceId: "resource", units: 100, actualHours: 0 })),
  resourceRates: [],
  resourceLoads: [],
  resourcePayments: [],
  serviceExpenses: [],
  resourceCalendars: [],
  reportingPeriods: [],
  weeklyProfile: null,
  weeklyReportHistory: [],
  weeklyReportLineConfig: [],
  projectStartDate: parseDateKey("2026-09-01"),
  projectName: "Schedule consistency",
});

const request: PeriodPlanningRequest = {
  kind: "custom",
  range: { kind: "custom", id: "september", label: "September", startDate: "2026-09-01", endDate: "2026-09-30" },
  freezeMode: "status",
  freezeBoundary: "2026-09-01",
  budgetRows: [],
  availabilityDrafts: [],
};

const apply = (base: ProjectSnapshot, hoursPerDay: Record<string, number>, planningRequest = request) => {
  const slice = adaptProjectSliceToScenarioInput({ snapshot: base, request: planningRequest });
  const dates = Object.keys(hoursPerDay).sort();
  const schedule: ScenarioCalculatedSchedule = {
    calculatedAt: "2026-09-02T00:00:00.000Z",
    inputHash: "approved",
    slots: [{ lineId: slice.taskMap[0].lineId, unitIndex: 0, resourceId: "resource", startDate: dates[0], endDate: dates.at(-1)!, hoursPerDay, totalHours: Object.values(hoursPerDay).reduce((sum, hours) => sum + hours, 0) }],
    totalDurationDays: dates.length,
    totalCalendarDays: 30,
    forecastStart: dates[0],
    forecastFinish: dates.at(-1)!,
  };
  const result = applyPeriodPlanScheduleToSnapshot({ snapshot: base, slice, schedule, freezeBoundary: planningRequest.freezeBoundary });
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error(result.reason);
  return result.snapshot;
};

const reloadAndCalculate = (applied: ProjectSnapshot) => {
  const reloaded = deserializeSnapshot(JSON.parse(JSON.stringify(serializeSnapshot(applied))));
  const result = calculateProjectFromSnapshot({
    ...reloaded,
    planningPolicy: normalizeProjectPlanningPolicy(reloaded.planningPolicy),
    administrativeWorkloadNorms: reloaded.administrativeWorkloadNorms ?? [],
    shouldUseLightweightResourceCalcs: false,
    maxLevelingIterations: 5,
    maxAllocationDays: 365,
  });
  return { reloaded, ...result.schedule };
};

const dateKeys = (value: Task) => getTaskWorkingDates(value).map(formatDateKey);

describe("approved period schedule survives canonical recalculation", () => {
  it("keeps the approved leveling anchor without creating a manual date lock", () => {
    const applied = apply(snapshot([task({ earlyStart: parseDateKey("2026-10-09"), earlyFinish: parseDateKey("2026-10-13"), lateStart: parseDateKey("2026-10-09"), lateFinish: parseDateKey("2026-10-13"), float: 5, isCritical: true })]), { "2026-09-24": 8, "2026-09-25": 8 });
    const result = reloadAndCalculate(applied);

    expect(dateKeys(result.scheduledTasks[0])).toEqual(["2026-09-24", "2026-09-25"]);
    expect(applied.tasksData[0].constraintType).toBe("ASAP");
    expect(formatDateKey(applied.tasksData[0].constraintDate!)).toBe("2026-09-24");
    expect(applied.tasksData[0].earlyStart).toBeUndefined();
    expect(applied.tasksData[0].earlyFinish).toBeUndefined();
    expect(applied.tasksData[0].lateStart).toBeUndefined();
    expect(applied.tasksData[0].lateFinish).toBeUndefined();
    expect(applied.tasksData[0].float).toBeUndefined();
    expect(applied.tasksData[0].isCritical).toBe(false);
    expect(getProjectPlanDeadline(applied)).toBe(formatDateKey(result.projectRollup.baseDeadlineDate!));
    const next = apply(result.reloaded, { "2026-09-21": 8, "2026-09-22": 8 });
    expect(validatePeriodPlan({ source: result.reloaded, candidate: next, request, activeBlockLimitPerResource: 1 }).valid).toBe(true);
    expect(dateKeys(reloadAndCalculate(next).scheduledTasks[0])).toEqual(["2026-09-21", "2026-09-22"]);
  });

  it.each(["SNET", "MSO"] as const)("preserves the manual %s meaning and date through apply and reload", (constraintType) => {
    const bound = constraintType === "MSO" ? "2026-09-24" : "2026-09-21";
    const source = snapshot([task({ constraintType, constraintDate: parseDateKey(bound) })]);
    const applied = apply(source, { "2026-09-24": 8, "2026-09-25": 8 });
    expect(applied.tasksData[0].constraintType).toBe(constraintType);
    expect(applied.tasksData[0].constraintDate).toEqual(source.tasksData[0].constraintDate);
    expect(dateKeys(reloadAndCalculate(applied).scheduledTasks[0])).toEqual(["2026-09-24", "2026-09-25"]);
    expect(validatePeriodPlan({ source, candidate: applied, request, activeBlockLimitPerResource: 1 }).valid).toBe(true);
    const invalid = apply(source, { "2026-09-17": 8, "2026-09-18": 8 });
    expect(validatePeriodPlan({ source, candidate: invalid, request, activeBlockLimitPerResource: 1 }).valid).toBe(false);
  });

  it.each(["ALAP", "SNLT", "FNET", "FNLT", "MFO"] as const)("retains approved dates with %s during the canonical forward/backward calculation", (constraintType) => {
    const bound = constraintType === "SNLT" ? "2026-09-24" : "2026-09-25";
    const source = snapshot([task({ constraintType, constraintDate: constraintType === "ALAP" ? undefined : parseDateKey(bound) }),
      task({ id: "fixed-later", status: "done", progress: 100, startDate: parseDateKey("2026-10-09"), duration: 1, work: 8 })]);
    const applied = apply(source, { "2026-09-24": 8, "2026-09-25": 8 });
    const calculated = reloadAndCalculate(applied);
    const result = calculated.scheduledTasks.find(item => item.id === "replanned")!;
    expect(applied.tasksData[0].constraintType).toBe(constraintType);
    expect(applied.tasksData[0].constraintDate).toEqual(source.tasksData[0].constraintDate);
    expect(validatePeriodPlan({ source, candidate: applied, request, activeBlockLimitPerResource: 1 }).valid).toBe(true);
    expect(dateKeys(result)).toEqual(["2026-09-24", "2026-09-25"]);
    expect(result.plannedDailyHours).toEqual({ "2026-09-24": 8, "2026-09-25": 8 });
  });

  it.each<{ name: string; hoursPerDay: Record<string, number>; breaks: string[]; manual: string[] }>([
    { name: "sparse weekdays", hoursPerDay: { "2026-09-24": 8, "2026-09-28": 8 }, breaks: ["2026-09-25"], manual: [] },
    { name: "approved weekend work", hoursPerDay: { "2026-09-25": 4, "2026-09-26": 4, "2026-09-28": 8 }, breaks: [], manual: ["2026-09-26"] },
  ])("keeps $name and replaces old pauses", ({ hoursPerDay, breaks, manual }) => {
    const applied = apply(snapshot([task({ constraintType: "ASAP", constraintDate: undefined, breakDates: ["2026-09-24", "2026-09-28"], manualWorkingDates: ["2026-10-10"] })]), hoursPerDay);
    const result = reloadAndCalculate(applied);
    const dates = Object.keys(hoursPerDay).sort();

    expect(dateKeys(applied.tasksData[0])).toEqual(dates);
    expect(applied.tasksData[0].duration).toBe(dates.length);
    expect(applied.tasksData[0].breakDates).toEqual(breaks);
    expect(applied.tasksData[0].manualWorkingDates).toEqual(manual);
    expect(isTaskCanonicalScheduleConsistent(applied.tasksData[0])).toBe(true);
    expect(dateKeys(result.scheduledTasks[0])).toEqual(dates);
    expect(result.scheduledTasks[0].plannedDailyHours).toEqual(hoursPerDay);
    expect(getProjectPlanDeadline(applied)).toBe(dates.at(-1));
    expect(formatDateKey(result.projectRollup.baseDeadlineDate!)).toBe(dates.at(-1));
  });

  it("preserves frozen history, completed tasks and facts without mutating its input", () => {
    const base = snapshot([
      task({ startDate: parseDateKey("2026-09-03"), duration: 4, work: 32, status: "in-progress", progress: 50, actualStart: parseDateKey("2026-09-03"), constraintDate: parseDateKey("2026-09-03"), breakDates: ["2026-09-07"], plannedDailyHours: { "2026-09-03": 8, "2026-09-04": 8, "2026-09-08": 8, "2026-09-09": 8 }, segments: [{ id: "historical", startDate: parseDateKey("2026-09-03"), duration: 2, status: "done", loadHours: 16, unitCount: 2 }, { id: "old-future", startDate: parseDateKey("2026-09-08"), duration: 2, status: "todo", loadHours: 16 }] }),
      task({ id: "fixed", status: "done", progress: 100, startDate: parseDateKey("2026-09-01"), duration: 1, work: 8, constraintDate: parseDateKey("2026-09-01"), actualFinish: parseDateKey("2026-09-01") }),
    ]);
    base.assignments[0] = { ...base.assignments[0], actualHours: 16, actualDaily: { "2026-09-03": 8, "2026-09-04": 8 } };
    const original = serializeSnapshot(base);
    const applied = apply(base, { "2026-09-10": 8, "2026-09-14": 8 }, { ...request, freezeMode: "status", freezeBoundary: "2026-09-07" });
    const result = reloadAndCalculate(applied);
    const expectedDates = ["2026-09-03", "2026-09-04", "2026-09-10", "2026-09-14"];

    expect(dateKeys(applied.tasksData[0])).toEqual(expectedDates);
    expect(dateKeys(result.scheduledTasks[0])).toEqual(expectedDates);
    expect(result.scheduledTasks[0].plannedDailyHours).toEqual({ "2026-09-10": 8, "2026-09-14": 8 });
    expect(result.scheduledTasks[0].segments?.[0]).toMatchObject(base.tasksData[0].segments![0]);
    expect(result.scheduledTasks[0].actualStart).toEqual(base.tasksData[0].actualStart);
    expect(applied.tasksData[1]).toEqual(base.tasksData[1]);
    expect(result.reloaded.assignments).toHaveLength(base.assignments.length);
    expect(result.reloaded.assignments).toEqual(expect.arrayContaining(base.assignments));
    expect(serializeSnapshot(base)).toEqual(original);
    expect(getProjectPlanDeadline(applied)).toBe("2026-09-14");
    expect(formatDateKey(result.projectRollup.baseDeadlineDate!)).toBe("2026-09-14");
  });

  it("preserves the total historical unit count when splitting across weekends", () => {
    const base = snapshot([task({
      startDate: parseDateKey("2026-09-04"),
      duration: 12,
      work: 96,
      remainingHours: 8,
      status: "in-progress",
      segments: [
        { id: "historical-weeks", startDate: parseDateKey("2026-09-04"), duration: 11, loadHours: 88, unitCount: 1, status: "todo" },
        { id: "future-day", startDate: parseDateKey("2026-09-21"), duration: 1, loadHours: 8, status: "todo" },
      ],
    })]);
    const applied = apply(base, { "2026-09-22": 8 }, { ...request, freezeMode: "status", freezeBoundary: "2026-09-21" });
    const result = reloadAndCalculate(applied);
    const past = result.scheduledTasks[0].segments?.filter(segment => formatDateKey(segment.startDate) < "2026-09-21") ?? [];

    expect(past).toHaveLength(0);
    expect(result.scheduledTasks[0].planningHistory?.beforeReplan?.segments).toEqual(serializeSnapshot(base).tasksData[0].segments);
  });

  it("keeps historical weekdays when an explicit historical weekend expands the calendar", () => {
    const base = snapshot([task({
      startDate: parseDateKey("2026-09-04"),
      duration: 3,
      work: 24,
      remainingHours: 8,
      status: "in-progress",
      segments: [{ id: "old-weekend-span", startDate: parseDateKey("2026-09-04"), duration: 3, loadHours: 24, status: "todo" }],
      plannedDailyHours: { "2026-09-04": 4, "2026-09-05": 4, "2026-09-07": 8, "2026-09-08": 8 },
    })]);
    const applied = apply(base, { "2026-09-09": 8 }, { ...request, freezeMode: "status", freezeBoundary: "2026-09-08" });
    const result = reloadAndCalculate(applied);

    expect(dateKeys(applied.tasksData[0])).toEqual(["2026-09-09"]);
    expect(dateKeys(result.scheduledTasks[0])).toEqual(dateKeys(applied.tasksData[0]));
    expect(getProjectPlanDeadline(applied)).toBe("2026-09-09");
    expect(formatDateKey(result.projectRollup.baseDeadlineDate!)).toBe("2026-09-09");
    expect(result.scheduledTasks[0].plannedDailyHours).toEqual({ "2026-09-09": 8 });
  });

  it.each(["2026-09-04", "2026-09-08"])("keeps historical weekend hours with legacy canonical start %s", (startDate) => {
    const base = snapshot([task({
      startDate: parseDateKey(startDate),
      constraintDate: parseDateKey(startDate),
      duration: 3,
      work: 24,
      remainingHours: 16,
      status: "in-progress",
      progress: 33,
      plannedDailyHours: { "2026-09-04": 4, "2026-09-05": 4, "2026-09-08": 16 },
    })]);
    const applied = apply(base, { "2026-09-10": 8, "2026-09-11": 8 }, { ...request, freezeMode: "status", freezeBoundary: "2026-09-07" });
    const result = reloadAndCalculate(applied);

    expect(dateKeys(result.scheduledTasks[0])).toEqual(["2026-09-10", "2026-09-11"]);
    expect(result.scheduledTasks[0].plannedDailyHours).toEqual({ "2026-09-10": 8, "2026-09-11": 8 });
    expect(result.scheduledTasks[0].planningHistory?.beforeReplan?.plannedDailyHours).toEqual(base.tasksData[0].plannedDailyHours);
    expect(result.scheduledTasks[0].segments?.reduce((sum, segment) => sum + (segment.loadHours ?? 0), 0)).toBe(16);
  });
});


it("replans a calculated remainder twice without duplicating work or changing the original plan and progress", () => {
  const base = snapshot([task({ startDate: parseDateKey("2026-09-01"), constraintDate: undefined, duration: 1,
    status: "in-progress", progress: 0, work: 10, plannedDailyHours: { "2026-09-01": 10 } })]);
  base.assignments[0].actualHours = 1;
  base.assignments[0].actualDaily = { "2026-09-01": 1 };
  const before = serializeSnapshot(base);
  const firstRequest = { ...request, freezeMode: "status" as const, freezeBoundary: "2026-09-09" };
  const first = apply(base, { "2026-09-09": 8, "2026-09-10": 1 }, firstRequest);
  expect(buildPeriodWorkLedger({ snapshot: first, request: firstRequest }).entries[0]).toMatchObject({
    estimateHours: 10, actualHours: 1, remainingHours: 9, remainingSource: "plan_minus_actual" });
  const nextRequest = { ...firstRequest, freezeBoundary: "2026-09-14" };
  const second = apply(deserializeSnapshot(JSON.parse(JSON.stringify(serializeSnapshot(first)))), { "2026-09-14": 8, "2026-09-15": 1 }, nextRequest);
  expect(second.tasksData[0].plannedDailyHours).toEqual({ "2026-09-14": 8, "2026-09-15": 1 });
  expect(second.tasksData[0].planningHistory?.beforeReplan?.plannedDailyHours).toEqual({ "2026-09-01": 10 });
  expect(second.tasksData[0].work).toBe(10);
  expect(second.tasksData[0].remainingHours).toBeUndefined();
  expect(second.assignments).toEqual(first.assignments);
  expect(buildProjectProgressRollup(second)).toEqual(buildProjectProgressRollup(base));
  expect(serializeSnapshot(base)).toEqual(before);
  const forecast = calculateProjectForecast({ source: base, snapshot: second, request: nextRequest });
  expect(forecast.actual?.hours).toBe(1);
  expect(forecast.remainingForecast?.hours).toBe(9);
  expect(forecast.forecastAtCompletion?.hours).toBe(10);
});

it("preserves protected confirmed segment remainder after boundary apply and reload", () => {
  const base = snapshot([task({ status: "in-progress", work: 16, progress: 0,
    startDate: parseDateKey("2026-09-03"), constraintDate: undefined, duration: 4,
    plannedDailyHours: { "2026-09-03": 8, "2026-09-08": 8 },
    segments: [
      { id: "started", status: "in-progress", startDate: parseDateKey("2026-09-03"), duration: 1, loadHours: 8, remainingHours: 4 },
      { id: "future", status: "todo", startDate: parseDateKey("2026-09-08"), duration: 1, loadHours: 8, remainingHours: 8 },
    ] })]);
  base.assignments[0].actualHours = 4;
  base.assignments[0].actualDaily = { "2026-09-03": 4 };
  const before = serializeSnapshot(base);
  const planningRequest = { ...request, freezeMode: "boundary" as const, freezeBoundary: "2026-09-07",
    range: { ...request.range, startDate: "2026-09-07" } };
  const first = apply(base, { "2026-09-09": 8 }, planningRequest);
  const reloaded = deserializeSnapshot(JSON.parse(JSON.stringify(serializeSnapshot(first))));
  const work = buildPeriodWorkLedger({ snapshot: reloaded, request: planningRequest });
  expect(work.consistent).toBe(true);
  expect(work.entries[0]).toMatchObject({ remainingHours: 12, remainingSource: "segments", protectedRemainingHours: 4 });
  expect(reloaded.tasksData[0].segments?.find(segment => formatDateKey(segment.startDate) === "2026-09-03"))
    .toMatchObject({ status: "in-progress", remainingHours: 4, loadHours: 8 });
  const second = apply(reloaded, { "2026-09-10": 8 }, planningRequest);
  expect(buildPeriodWorkLedger({ snapshot: second, request: planningRequest }).entries[0].remainingHours).toBe(12);
  expect(validatePeriodPlan({ source: reloaded, candidate: second, request: planningRequest, activeBlockLimitPerResource: 1 }).valid).toBe(true);
  expect(serializeSnapshot(base)).toEqual(before);
});

it("keeps different confirmed remainders on separate protected segments", () => {
  const base = snapshot([task({ status: "in-progress", work: 24, progress: 0,
    startDate: parseDateKey("2026-09-02"), constraintDate: undefined, duration: 5,
    plannedDailyHours: { "2026-09-02": 8, "2026-09-03": 8, "2026-09-08": 8 },
    segments: [
      { id: "first", status: "in-progress", startDate: parseDateKey("2026-09-02"), duration: 1, loadHours: 8, remainingHours: 1 },
      { id: "second", status: "in-progress", startDate: parseDateKey("2026-09-03"), duration: 1, loadHours: 8, remainingHours: 3 },
      { id: "future", status: "todo", startDate: parseDateKey("2026-09-08"), duration: 1, loadHours: 8, remainingHours: 8 },
    ] })]);
  base.assignments[0].actualHours = 12;
  base.assignments[0].actualDaily = { "2026-09-02": 7, "2026-09-03": 5 };
  const planningRequest = { ...request, freezeMode: "boundary" as const, freezeBoundary: "2026-09-07" };
  const after = apply(base, { "2026-09-09": 8 }, planningRequest);
  expect(after.tasksData[0].segments?.filter(segment => segment.status === "in-progress").map(segment => segment.remainingHours)).toEqual([1, 3]);
  expect(buildPeriodWorkLedger({ snapshot: after, request: planningRequest }).entries[0].remainingHours).toBe(12);
});

it("passes independent server evidence for a boundary plan with protected remainder", () => {
  const base = snapshot([task({ status: "in-progress", work: 16, progress: 0,
    startDate: parseDateKey("2026-09-03"), constraintDate: undefined, duration: 4,
    plannedDailyHours: { "2026-09-03": 8, "2026-09-08": 8 },
    segments: [
      { id: "started", status: "in-progress", startDate: parseDateKey("2026-09-03"), duration: 1, loadHours: 8, remainingHours: 4 },
      { id: "future", status: "todo", startDate: parseDateKey("2026-09-08"), duration: 1, loadHours: 8, remainingHours: 8 },
    ] })]);
  base.assignments[0].actualHours = 4;
  base.assignments[0].actualDaily = { "2026-09-03": 4 };
  const planningRequest = { ...request, freezeMode: "boundary" as const, freezeBoundary: "2026-09-07",
    range: { ...request.range, startDate: "2026-09-07" } };
  const preview = calculatePeriodPlanPreview({ snapshot: base, request: planningRequest, projectId: "qa", projectRevision: 1 });
  expect(preview.applyAllowed).toBe(true);
  if (!preview.application) throw new Error("Expected an applicable plan");
  const { assertPeriodCandidateEvidence } = createRequire(import.meta.url)("../../../backend/src/lib/periodCandidateEvidence");
  expect(() => assertPeriodCandidateEvidence({ source: serializeSnapshot(base),
    candidate: serializeSnapshot(preview.application!.afterProjectState), request: preview.application!.manifest.request,
    receipt: preview.optimizationReceipt, candidateId: preview.optimizationCandidateId,
    evidence: preview.application!.manifest.candidateEvidence })).not.toThrow();
});

it("preserves confirmed segment remainder across successive planning versions", () => {
  const base = snapshot([task({ status: "in-progress", work: 10, progress: 0,
    startDate: parseDateKey("2026-09-01"), constraintDate: undefined, duration: 1,
    segments: [{ id: "confirmed", status: "in-progress", startDate: parseDateKey("2026-09-01"), duration: 1, loadHours: 10, remainingHours: 2 }] })]);
  base.assignments[0].actualHours = 12;
  const planningRequest = { ...request, freezeMode: "status" as const, freezeBoundary: "2026-09-09" };
  const first = apply(base, { "2026-09-09": 2 }, planningRequest);
  expect(first.tasksData[0].remainingHours).toBeUndefined();
  expect(buildPeriodWorkLedger({ snapshot: first, request: planningRequest }).entries[0]).toMatchObject({ remainingHours: 2, remainingSource: "segments" });
  const second = apply(first, { "2026-09-14": 2 }, { ...planningRequest, freezeBoundary: "2026-09-14" });
  expect(second.tasksData[0].work).toBe(10);
  expect(buildPeriodWorkLedger({ snapshot: second, request: planningRequest }).entries[0].remainingHours).toBe(2);
});


it("forecast does not turn a completed historical warning into another work blocker", () => {
  const base = snapshot([task({ work: 10, status: "in-progress", progress: 0 }),
    task({ id: "done-history", status: "done", work: 1, plannedDailyHours: { "2026-09-01": 2 } })]);
  base.assignments[0].actualHours = 12;
  base.assignments[0].actualDaily = { "2026-09-08": 12 };
  const result = calculateProjectForecast({ source: base, request });
  expect(result.forecastAtCompletion).toBeNull();
  expect(result.issues.filter(issue => issue.code === "inconsistent_work_ledger")).toEqual([
    expect.objectContaining({ taskId: "replanned", workIssueCode: "missing_remaining_estimate" }),
  ]);
});
