import { describe, expect, it } from "vitest";
import type { ProjectSnapshot, Task } from "@/lib/types";
import { parseProjectDateKey } from "@/lib/schedule/projectTimeZone";
import { calculatePeriodPlanScenarioSchedule } from "./calculatePeriodPlanScenarioSchedule";
import { explainPeriodCostChanges, explainPeriodRebuildCapacity } from "./concreteExplanation";
import type { PeriodCandidateExplanation, PeriodExplanationCache } from "./candidateExplanations";

const source = (hours: number): ProjectSnapshot => ({
  projectName: "QA", projectStartDate: parseProjectDateKey("2026-09-01"),
  tasksData: [{ id: "work", name: "Existing work", startDate: parseProjectDateKey("2026-09-01"), duration: 1,
    dependencies: [], status: "todo", progress: 0, work: hours, remainingHours: hours, groupId: "g", parentId: null,
    isParent: false, isCollapsed: false, level: 0, order: 1, assignedResources: ["r"] } as Task],
  resources: [{ id: "r", firstName: "QA", lastName: "Worker", hourlyRate: 8, maxUnits: 30, roleId: null, color: "#000", isActive: true }],
  assignments: [{ taskId: "work", resourceId: "r", units: 100, actualHours: 0 }],
  groups: [], roles: [], taskTypes: [], workNorms: [], epicTemplates: [], resourceRates: [], resourceLoads: [], resourcePayments: [],
  resourceCalendars: [], serviceExpenses: [], reportingPeriods: [], weeklyProfile: null, weeklyReportHistory: [], weeklyReportLineConfig: [],
});

describe("concrete period causes", () => {
  it("keeps opposite task cost changes visible when the project delta is zero", () => {
    const snapshot = source(1);
    snapshot.tasksData.push({ ...snapshot.tasksData[0], id: "other", name: "Other work", assignedResources: ["r2"] });
    snapshot.resources.push({ ...snapshot.resources[0], id: "r2" });
    snapshot.assignments.push({ taskId: "other", resourceId: "r2", units: 100, actualHours: 0 });
    snapshot.resourceRates = [
      { id: "r-old", resourceId: "r", effectiveDate: parseProjectDateKey("2026-09-01"), hourlyRate: 7.5 },
      { id: "r-new", resourceId: "r", effectiveDate: parseProjectDateKey("2026-09-02"), hourlyRate: 8 },
      { id: "r2-old", resourceId: "r2", effectiveDate: parseProjectDateKey("2026-09-01"), hourlyRate: 8 },
      { id: "r2-new", resourceId: "r2", effectiveDate: parseProjectDateKey("2026-09-02"), hourlyRate: 7.5 },
    ];
    const result = calculatePeriodPlanScenarioSchedule({ snapshot, request: { kind: "custom", freezeMode: "status", freezeBoundary: "2026-09-07",
      range: { kind: "custom", id: "qa", label: "QA", startDate: "2026-09-07", endDate: "2026-09-30" }, budgetRows: [], availabilityDrafts: [] } });
    const cache = result.optimizationReceipt!.periodExplanations!;
    const explanation = cache.explanations[cache.candidates[result.selectedCandidateId!]];
    expect(explanation.reconciliation.total.fullCost).toBe(0);
    expect(explanation.concreteEvidence?.costs.rows.map(row => row.delta).sort()).toEqual([-0.5, 0.5]);
    expect(explanation.concreteEvidence?.costs.reconciled).toBe(true);
  });
  it("proves the exact 24-day extension from mandatory work and dated capacity", () => {
    const snapshot = source(170.6);
    const cache = { states: {
      before: { outcome: { deadline: "2026-10-09" } },
      after: { outcome: { deadline: "2026-11-02" }, valid: true, complete: true,
        profiles: { work: { "2026-11-02": 170.6 } },
        materialization: { request: { range: { startDate: "2026-09-23" } } } },
    }, profileSets: {} } as unknown as PeriodExplanationCache;
    const explanation = { chain: [{ kind: "rebuild", beforeKey: "before", afterKey: "after", delta: { calendarDays: 24 } }],
      taskChanges: [{ taskId: "work", name: "Existing work", remainingHours: 170.6, before: {} }] } as PeriodCandidateExplanation;
    expect(explainPeriodRebuildCapacity(snapshot, cache, explanation)).toMatchObject({ hours: 170.6,
      availableBefore: 78, shortage: 92.6, workingDaysAfter: 16, finish: "2026-11-02", days: 24 });
    cache.states.after.outcome.deadline = "2026-11-03";
    expect(explainPeriodRebuildCapacity(snapshot, cache, explanation)).toBeNull();
    cache.states.after.outcome.deadline = "2026-11-02";
    snapshot.tasksData[0].manualWorkingDates = ["2026-09-26", "2026-09-27"];
    expect(explainPeriodRebuildCapacity(snapshot, cache, explanation)).toBeNull();
    snapshot.tasksData[0].manualWorkingDates = [];
    cache.states.after.profiles = { work: { "2026-09-01": 170.6 } };
    expect(explainPeriodRebuildCapacity(snapshot, cache, explanation)).toBeNull();
  });
  it("does not call a shared assignment's whole work mandatory for each resource", () => {
    const snapshot = source(170.6);
    snapshot.assignments.push({ taskId: "work", resourceId: "other", units: 100, actualHours: 0 });
    const cache = { states: { before: { outcome: { deadline: "2026-10-09" } }, after: {
      valid: true, complete: true, outcome: { deadline: "2026-11-02" }, materialization: { request: { range: { startDate: "2026-09-23" } } },
    } }, profileSets: {} } as unknown as PeriodExplanationCache;
    const explanation = { chain: [{ kind: "rebuild", beforeKey: "before", afterKey: "after", delta: { calendarDays: 24 } }],
      taskChanges: [{ taskId: "work", remainingHours: 170.6 }] } as PeriodCandidateExplanation;
    expect(explainPeriodRebuildCapacity(snapshot, cache, explanation)).toBeNull();
  });
  it("caps manual weekend capacity by eligible work and the control's predecessor dates", () => {
    const snapshot = source(169.8);
    snapshot.tasksData.push({ ...snapshot.tasksData[0], id: "manual", remainingHours: 0.8,
      manualWorkingDates: ["2026-09-26"], dependencies: [{ predecessorId: "predecessor", type: "FS", lag: 0 }] });
    snapshot.assignments.push({ taskId: "manual", resourceId: "r", units: 100, actualHours: 0 });
    const cache = { states: { before: { outcome: { deadline: "2026-10-09" } }, after: {
      valid: true, complete: true, outcome: { deadline: "2026-11-02" },
      profiles: { predecessor: { "2026-09-24": 1 }, work: { "2026-11-02": 169.8 }, manual: { "2026-09-26": 0.8 } },
      materialization: { request: { range: { startDate: "2026-09-23" } } },
    } }, profileSets: {} } as unknown as PeriodExplanationCache;
    const explanation = { chain: [{ kind: "rebuild", beforeKey: "before", afterKey: "after", delta: { calendarDays: 24 } }],
      taskChanges: [{ taskId: "work", remainingHours: 169.8 }, { taskId: "manual", remainingHours: 0.8 }] } as PeriodCandidateExplanation;
    expect(explainPeriodRebuildCapacity(snapshot, cache, explanation)).toMatchObject({
      availableBefore: 78.8, regularBefore: 78, manualBefore: 0.8, shortage: 91.8, workingDaysAfter: 16,
    });
    cache.states.after.profiles!.predecessor = { "2026-10-15": 1 };
    expect(explainPeriodRebuildCapacity(snapshot, cache, explanation)).toMatchObject({
      availableBefore: 78, manualBefore: 0, shortage: 92.6,
    });
  });
  it("explains a dated rate change without modifying actuals, remaining hours or rates", () => {
    const snapshot = source(1);
    snapshot.resourceRates = [{ id: "old", resourceId: "r", effectiveDate: parseProjectDateKey("2026-09-01"), hourlyRate: 7.5 },
      { id: "new", resourceId: "r", effectiveDate: parseProjectDateKey("2026-09-02"), hourlyRate: 8 }];
    const original = structuredClone(snapshot);
    const result = calculatePeriodPlanScenarioSchedule({ snapshot, request: { kind: "custom", freezeMode: "status", freezeBoundary: "2026-09-07",
      range: { kind: "custom", id: "qa", label: "QA", startDate: "2026-09-07", endDate: "2026-09-30" },
      budgetRows: [], availabilityDrafts: [] } });
    const cache = result.optimizationReceipt!.periodExplanations!;
    const explanation = cache.explanations[cache.candidates[result.selectedCandidateId!]];
    expect(explanation).toHaveProperty("concreteEvidence.version", "period-concrete-v1");
    expect(JSON.parse(JSON.stringify(explanation))).toHaveProperty("concreteEvidence.costs.rows.0.delta", 0.5);
    expect(explainPeriodCostChanges(snapshot, cache, explanation)).toMatchObject({ reconciled: true, rows: [{
      taskId: "work", remainingHours: 1, oldCost: 7.5, newCost: 8, delta: 0.5, oldRate: 7.5, newRate: 8, historicalRate: true,
    }] });
    expect(snapshot).toEqual(original);
  });
});
