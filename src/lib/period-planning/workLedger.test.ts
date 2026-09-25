import { describe, expect, it } from "vitest";
import { buildPeriodWorkLedger, classifyPeriodWork, reconcilePeriodWork } from "./workLedger";
import type { ProjectSnapshot, Task } from "@/lib/types";
import type { PeriodPlanningRequest } from "./types";
import planningHistory from "../../../backend/src/lib/taskPlanningHistory";
import { serializeSnapshot } from "@/lib/api";

const task = (patch: Partial<Task> = {}): Task => ({
  id: "task", name: "Work", startDate: new Date("2026-09-02T00:00:00Z"), duration: 1,
  dependencies: [], status: "todo", groupId: "group", parentId: null, isParent: false,
  isCollapsed: false, level: 0, order: 1, progress: 0, work: 33.7, assignedResources: ["resource"], ...patch,
});
const request: PeriodPlanningRequest = {
  kind: "week", range: { kind: "week", id: "week", label: "Week", startDate: "2026-09-02", endDate: "2026-09-08" },
  freezeMode: "status", freezeBoundary: "2026-09-02", budgetRows: [], availabilityDrafts: [],
};
const snapshot = (work: Task): ProjectSnapshot => ({
  tasksData: [work], resources: [{ id: "resource", firstName: "Test", lastName: "Worker", roleId: "role", color: "#000", maxUnits: 40, hourlyRate: 10, isActive: true }],
  assignments: [{ taskId: work.id, resourceId: "resource", units: 40, actualHours: 0 }],
  roles: [], groups: [], taskTypes: [], workNorms: [], epicTemplates: [], resourceRates: [], resourceLoads: [],
  resourcePayments: [], serviceExpenses: [], resourceCalendars: [], reportingPeriods: [], weeklyProfile: null,
  weeklyReportHistory: [], weeklyReportLineConfig: [], projectStartDate: new Date("2026-09-02T00:00:00Z"), projectName: "Test",
});

describe("period work ledger", () => {
  it("keeps the saved remainder distribution instead of comparing it with the full historical estimate", () => {
    const work = task({ status: "in-progress", work: 4, remainingHours: 1, duration: 2,
      plannedDailyHours: { "2026-09-02": 0.28, "2026-09-03": 0.72 } });
    work.planningHistory = planningHistory.captureTaskPlanningHistory(work, "2026-09-02");
    const source = snapshot(work);
    source.assignments[0].actualHours = 3;
    const before = structuredClone(source);
    const ledger = buildPeriodWorkLedger({ snapshot: source, request });
    expect(ledger.entries[0].derivedDailyHours).toEqual(work.plannedDailyHours);
    expect(ledger.entries[0]).toMatchObject({ estimateHours: 4, remainingHours: 1 });
    expect(source).toEqual(before);
  });

  it.each(["changed remainder", "stale dates"])("still corrects a saved profile with %s", reason => {
    const work = task({ status: "in-progress", work: 4, remainingHours: reason === "changed remainder" ? 2 : 1,
      duration: 2, plannedDailyHours: reason === "stale dates"
        ? { "2026-08-31": 0.28, "2026-09-01": 0.72 } : { "2026-09-02": 0.28, "2026-09-03": 0.72 } });
    work.planningHistory = planningHistory.captureTaskPlanningHistory(work, "2026-09-02");
    const ledger = buildPeriodWorkLedger({ snapshot: snapshot(work), request });
    const perDay = work.remainingHours! / 2;
    expect(ledger.entries[0].derivedDailyHours).toEqual({ "2026-09-02": perDay, "2026-09-03": perDay });
  });

  it.each<{ name: string; work: number; profile: Record<string, number>; actual: number; norm: boolean; errors: string[] }>([
    { name: "derived_profile_correction", work: 33.7, profile: { "2026-06-01": 1.7, "2026-06-02": 32 }, actual: 0, norm: false, errors: [] },
    { name: "protected_profile_exceeds_estimate", work: 0.7, profile: { "2026-09-02": 1 }, actual: 0, norm: false,
      errors: [] },
    { name: "protected_conflicting_estimates", work: 0.7, profile: { "2026-09-02": 1 }, actual: 0, norm: true,
      errors: [] },
    { name: "protected_explained_remainder", work: 4, profile: { "2026-09-01": 1, "2026-09-02": 3 }, actual: 1, norm: false, errors: [] },
    { name: "protected_ambiguous_remainder", work: 4, profile: { "2026-06-01": 1, "2026-06-02": 3 }, actual: 1, norm: false,
      errors: [] },
  ])("covers the historical reconciliation mechanism $name without rewriting the source", ({ work, profile, actual, norm, errors }) => {
    const source = snapshot(task({ work, ...(actual > 0 ? { remainingHours: work - actual } : {}), plannedDailyHours: profile, ...(norm ? { taskTypeId: "norm", workUnits: 1 } : {}) }));
    if (norm) source.workNorms = [{ id: "norm", taskTypeId: "norm", unitCount: 1, minutesPerUnit: 2 }];
    source.assignments[0].actualHours = actual;
    const before = structuredClone(source);
    const ledger = buildPeriodWorkLedger({ snapshot: source, request });
    expect(ledger.consistent).toBe(errors.length === 0);
    expect(ledger.issues.map(issue => issue.code).sort()).toEqual([...errors].sort());
    expect(ledger.entries[0]).toMatchObject({ estimateHours: work, actualHours: actual,
      remainingHours: work - actual,
      drift: "derived_profile_correction" });
    expect(source).toEqual(before);
  });
  it("accepts empty dates from API transport on fixed rows and still rejects changed dates", () => {
    const source = snapshot(task({ isParent: true }));
    const candidate = { ...source, tasksData: serializeSnapshot(source).tasksData } as unknown as ProjectSnapshot;
    expect(reconcilePeriodWork({ source, candidate, request }).consistent).toBe(true);
    candidate.tasksData[0].earlyFinish = new Date("2026-09-03T00:00:00Z");
    expect(reconcilePeriodWork({ source, candidate, request }).violations).toContainEqual({
      code: "fixed_task_changed", taskId: "task", fields: ["earlyFinish"],
    });
  });
  it("keeps confirmed remainder unchanged when actual time increases across the boundary", () => {
    const source = snapshot(task({ work: 10, remainingHours: 6, duration: 3, startDate: new Date("2026-09-01T00:00:00Z"),
      plannedDailyHours: { "2026-09-01": 3, "2026-09-02": 3, "2026-09-03": 4 } }));
    source.assignments[0] = { ...source.assignments[0], actualHours: 4, actualDaily: { "2026-09-01": 2, "2026-09-02": 2 } };
    const ledger = buildPeriodWorkLedger({ snapshot: source, request: { ...request, freezeMode: "boundary" } });
    expect(ledger.entries[0]).toMatchObject({ estimateHours: 10, actualHours: 4, remainingHours: 6 });
    source.assignments[0].actualHours = 8;
    expect(buildPeriodWorkLedger({ snapshot: source, request: { ...request, freezeMode: "boundary" } }).entries[0].remainingHours).toBe(6);
  });

  it("explains 33.7/1.7 overflow with a derived profile and leaves the raw source untouched", () => {
    const source = snapshot(task({ plannedDailyHours: { "2026-06-01": 1.7, "2026-06-02": 32 } }));
    const before = structuredClone(source);
    const result = buildPeriodWorkLedger({ snapshot: source, request });
    expect(result.consistent).toBe(true);
    expect(result.entries[0]).toMatchObject({ estimateHours: 33.7, rawProfileHours: 33.7,
      accountedHours: 33.7, overflowHours: 0, remainingHours: 33.7, drift: "derived_profile_correction",
      derivedDailyHours: { "2026-09-02": 33.7 } });
    expect(source).toEqual(before);
  });

  it("does not infer absence of actual work from todo status or add a total to its daily detail", () => {
    const source = snapshot(task({ work: 24 }));
    source.assignments[0] = { ...source.assignments[0], actualHours: 6, actualDaily: { "2026-09-01": 10 } };
    const result = buildPeriodWorkLedger({ snapshot: source, request });
    expect(result.entries[0]).toMatchObject({ scope: "remainder", actualHours: 10, resolvedRemainingHours: 14 });
    expect(result.entries[0].assignmentKeys).toEqual(['["task","resource"]']);
    expect(source.assignments[0].units).toBe(40);
  });

  it("adds independent assignment facts once and keeps fractional work", () => {
    const source = snapshot(task({ work: 0.03, remainingHours: 0.01 }));
    source.resources.push({ ...source.resources[0], id: "second" });
    source.assignments = [{ taskId: "task", resourceId: "resource", units: 50, actualHours: 0.01 },
      { taskId: "task", resourceId: "second", units: 25, actualHours: 0.01 }];
    const result = buildPeriodWorkLedger({ snapshot: source, request });
    expect(result.consistent).toBe(true);
    expect(result.totals).toMatchObject({ estimateHours: 0.03, actualHours: 0.02 });
    expect(result.totals.remainingHours).toBeCloseTo(0.01, 15);
  });

  it("uses the shared norm conversion instead of interpreting units as hours", () => {
    const result = classifyPeriodWork({ task: task({ work: undefined, taskTypeId: "norm", workUnits: 10 }),
      norm: { id: "norm", taskTypeId: "norm", unitCount: 1, minutesPerUnit: 30 },
      freezeMode: "status", freezeBoundary: "2026-09-02" });
    expect(result.remainingHours).toBe(5);
  });

  it("keeps a conflicting stored estimate visible and never infers it from a stale profile", () => {
    const source = snapshot(task({ work: 0.7, workUnits: 1, taskTypeId: "norm", plannedDailyHours: { "2026-09-02": 1 } }));
    source.workNorms = [{ id: "norm", taskTypeId: "norm", unitCount: 1, minutesPerUnit: 2 }];
    const result = buildPeriodWorkLedger({ snapshot: source, request });
    expect(result.entries[0]).toMatchObject({ estimateHours: 0.7, estimateSource: "stored", resolvedEstimateHours: 0.7,
      remainingHours: 0.7, resolvedRemainingHours: 0.7, rawProfileHours: 1 });
    expect(result.issues).toEqual([]);
    const zero = snapshot(task({ work: 0, plannedDailyHours: { "2026-09-02": 1 } }));
    expect(buildPeriodWorkLedger({ snapshot: zero, request }).entries[0].remainingHours).toBe(0);
  });

  it("preserves manual estimates and pinned norms when replanning against a newer catalog", () => {
    const norm = { id: "norm", taskTypeId: "norm", unitCount: 1, minutesPerUnit: 2 };
    const source = snapshot(task({ work: 0.7, workUnits: 1, taskTypeId: "norm", workPlan: { source: "manual" } }));
    source.workNorms = [norm];
    const manual = buildPeriodWorkLedger({ snapshot: source, request });
    expect(manual.consistent).toBe(true);
    expect(manual.entries[0]).toMatchObject({ estimateHours: 0.7, resolvedEstimateHours: 0.7, estimateSource: "manual" });
    source.tasksData[0].workPlan = { source: "norm", norm };
    source.workNorms = [{ ...norm, minutesPerUnit: 3 }];
    const normative = buildPeriodWorkLedger({ snapshot: source, request });
    expect(normative.consistent).toBe(true);
    expect(normative.entries[0]).toMatchObject({ estimateHours: 2 / 60, resolvedEstimateHours: 2 / 60, estimateSource: "norm" });
    expect(source.tasksData[0].workPlan.norm?.minutesPerUnit).toBe(2);
  });

  it.each<{ patch: Partial<Task>; code: string }>([
    { patch: { remainingHours: -1 }, code: "invalid_remaining_estimate" },
    { patch: { plannedDailyHours: { "2026-02-30": 1 } }, code: "invalid_planned_daily" },
    { patch: { plannedDailyHours: { "2026-09-02": -1 } }, code: "invalid_planned_daily" },
    { patch: { work: Number.NaN }, code: "invalid_estimate" },
    { patch: { status: "in-progress", plannedDailyHours: { "2026-06-01": 1.7, "2026-06-02": 32 } }, code: "missing_remaining_estimate" },
  ])("blocks $code instead of silently repairing protected or invalid data", ({ patch, code }) => {
    const result = buildPeriodWorkLedger({ snapshot: snapshot(task(patch)), request });
    expect(result.consistent).toBe(false);
    expect(result.issues).toContainEqual(expect.objectContaining({ code, taskId: "task" }));
  });

  it("rejects duplicate business identities before calculation", () => {
    const source = snapshot(task());
    source.tasksData.push({ ...source.tasksData[0] });
    source.assignments.push({ ...source.assignments[0] });
    const result = buildPeriodWorkLedger({ snapshot: source, request });
    expect(result.issues.map((issue) => issue.code)).toEqual(expect.arrayContaining(["duplicate_task", "duplicate_assignment"]));
  });

  const moved = (source: ProjectSnapshot): ProjectSnapshot => ({ ...structuredClone(source),
    tasksData: source.tasksData.map((work) => ({ ...work, startDate: new Date("2026-09-03T00:00:00Z"),
      plannedDailyHours: { "2026-09-03": work.work ?? 0 } })),
  });

  it("reconciles a corrected overflow profile without changing any estimate or assignment", () => {
    const source = snapshot(task({ plannedDailyHours: { "2026-06-01": 1.7, "2026-06-02": 32 } }));
    const result = reconcilePeriodWork({ source, candidate: moved(source), request });
    expect(result.violations).toEqual([]);
    expect(result.consistent).toBe(true);
  });

  it.each<{ code: string; mutate: (candidate: ProjectSnapshot) => void }>([
    { code: "removed_task", mutate: (candidate) => { candidate.tasksData = []; } },
    { code: "added_task", mutate: (candidate) => { candidate.tasksData.push(task({ id: "extra" })); } },
    { code: "task_identity_changed", mutate: (candidate) => { candidate.tasksData[0].work = 34; } },
    { code: "assignment_changed", mutate: (candidate) => { candidate.assignments[0].units = 100; } },
    { code: "assignment_changed", mutate: (candidate) => { candidate.assignments[0].actualDaily = { "2026-09-01": 1 }; } },
    { code: "removed_assignment", mutate: (candidate) => { candidate.assignments = []; } },
    { code: "remaining_hours_changed", mutate: (candidate) => { candidate.tasksData[0].plannedDailyHours = { "2026-09-03": 1.7 }; } },
    { code: "profile_outside_task_window", mutate: (candidate) => { candidate.tasksData[0].plannedDailyHours = { "2026-09-04": 33.7 }; } },
    { code: "source_catalog_changed", mutate: (candidate) => { candidate.resources[0].hourlyRate = 1; } },
    { code: "manual_constraint_changed", mutate: (candidate) => { candidate.tasksData[0].constraintType = "MSO"; } },
  ])("independently rejects a forged result: $code", ({ code, mutate }) => {
    const source = snapshot(task());
    const candidate = moved(source);
    mutate(candidate);
    const result = reconcilePeriodWork({ source, candidate, request });
    expect(result.consistent).toBe(false);
    expect(result.violations.map((violation) => violation.code)).toContain(code);
  });

  it("checks frozen history separately from the remaining hours", () => {
    const source = snapshot(task({ work: 4, remainingHours: 3, status: "in-progress", duration: 2,
      startDate: new Date("2026-09-01T00:00:00Z"), plannedDailyHours: { "2026-09-01": 1, "2026-09-02": 3 } }));
    source.assignments[0].actualHours = 1;
    const candidate = structuredClone(source);
    candidate.tasksData[0] = { ...candidate.tasksData[0], startDate: new Date("2026-09-03T00:00:00Z"), duration: 1,
      planningHistory: planningHistory.captureTaskPlanningHistory(source.tasksData[0], request.freezeBoundary),
      plannedDailyHours: { "2026-09-03": 3 } };
    expect(reconcilePeriodWork({ source, candidate, request }).consistent).toBe(true);
    candidate.tasksData[0].planningHistory!.beforeReplan!.plannedDailyHours = { "2026-09-01": 2 };
    expect(reconcilePeriodWork({ source, candidate, request }).violations.map((item) => item.code)).toContain("planning_history_changed");
  });

  it("keeps exact four-decimal totals over many small tasks", () => {
    const source = snapshot(task({ work: 0.03 }));
    source.tasksData = Array.from({ length: 100 }, (_, index) => task({ id: `task-${index}`, work: 0.03 }));
    source.assignments = source.tasksData.map((work) => ({ taskId: work.id, resourceId: "resource", units: 40, actualHours: 0 }));
    const result = reconcilePeriodWork({ source, candidate: moved(source), request });
    expect(result.consistent).toBe(true);
    expect(result.ledger.totals.remainingHours).toBe(3);
  });
});
