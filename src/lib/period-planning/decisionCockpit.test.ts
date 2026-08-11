import { describe, expect, it } from "vitest";

import type { PeriodPlanApprovalPreview } from "@/lib/api";
import {
  buildPeriodPlanningDecisionCockpit,
  resolvePeriodPlanningVisibleRowLimit,
} from "@/lib/period-planning/decisionCockpit";
import type { PeriodPlanningPreview, PeriodPlanningRequest } from "@/lib/period-planning/types";
import type { ProjectSnapshot, Task } from "@/lib/types";

const task = (id: string, name: string, startDate: string, order: number): Task => ({
  id,
  name,
  startDate: new Date(`${startDate}T00:00:00.000Z`),
  duration: 2,
  dependencies: [],
  status: "todo",
  groupId: "group-1",
  parentId: null,
  isParent: false,
  isCollapsed: false,
  level: 0,
  order,
  progress: 0,
});

const snapshot: ProjectSnapshot = {
  projectName: "MBA",
  projectStartDate: new Date("2026-05-01T00:00:00.000Z"),
  groups: [{ id: "group-1", name: "Курс", color: "#facc15", isCollapsed: false, order: 1 }],
  roles: [], taskTypes: [], workNorms: [], epicTemplates: [], resources: [], resourceRates: [],
  resourceLoads: [], resourcePayments: [], serviceExpenses: [], assignments: [], resourceCalendars: [],
  reportingPeriods: [], weeklyProfile: null, weeklyReportHistory: [], weeklyReportLineConfig: [],
  tasksData: [task("inside", "В периоде", "2026-05-20", 1), task("cascade", "После периода", "2026-06-02", 2)],
};

const request: PeriodPlanningRequest = {
  kind: "week",
  range: { kind: "week", id: "week-1", label: "20–26 мая", startDate: "2026-05-20", endDate: "2026-05-26" },
  freezeMode: "boundary",
  freezeBoundary: "2026-05-20",
  budgetRows: [],
  availabilityDrafts: [],
};

const preview: PeriodPlanningPreview = {
  previewHash: "preview-1",
  oldDeadline: "2026-06-03",
  newDeadline: "2026-06-06",
  calculationMode: "standard",
  calculationLineCount: 2,
  calculationIterationCount: 1,
  deadlineExplanation: {
    status: "extended", oldDeadline: "2026-06-03", newDeadline: "2026-06-06", deltaCalendarDays: 3,
    savedCalendarDays: 0, delayedCalendarDays: 3, recalculatedTaskCount: 2, movedEarlierCount: 0,
    movedLaterCount: 2, unchangedCount: 0, topEarlierTasks: [], topDelayedTasks: [],
    deadlineHolderTasks: [{
      taskId: "cascade", taskName: "После периода", previousEndDate: "2026-06-03", nextEndDate: "2026-06-06",
      savedCalendarDays: 0, delayedCalendarDays: 3, scope: "full", taskStatus: "todo", workHours: 8,
      dependencyCount: 1, resourceName: "Без исполнителя", explanation: "Держит дедлайн", reason: "Зависимость",
    }],
  },
  decisionReview: { agreementText: "", items: [] },
  budgetDiagnostics: [], bottleneck: null, recommendations: [],
  warnings: [
    "Нельзя применить: общий риск.",
    "Проверьте доступность.",
    "Бюджет второго периода превышен. Это жесткое ограничение и блокирует применение.",
  ],
  taskChanges: [
    { taskId: "inside", taskName: "В периоде", previousStartDate: "2026-05-20", previousEndDate: "2026-05-21", nextStartDate: "2026-05-22", nextEndDate: "2026-05-23", scope: "full", taskStatus: "todo", workHours: 8, dependencyCount: 0, resourceName: null, reason: "Пересчитана" },
    { taskId: "cascade", taskName: "После периода", previousStartDate: "2026-06-02", previousEndDate: "2026-06-03", nextStartDate: "2026-06-05", nextEndDate: "2026-06-06", scope: "full", taskStatus: "todo", workHours: 8, dependencyCount: 1, resourceName: null, reason: "Пересчитана" },
  ],
  application: null,
  applyAllowed: false,
  applyBlockedReason: "Общий риск.",
  blockingErrors: [],
};

const approvalPreview: PeriodPlanApprovalPreview = {
  formulaVersion: "period-plan-comparison/v1", previewHash: "preview-1", sourceProjectRevision: 1,
  baseline: { source: "correct_version", versionId: "v1", versionName: "План 1", baselineId: "b1", approvedAt: null, effectiveFrom: null },
  sourceStateHash: "source", candidateStateHash: "candidate", comparisonHash: "comparison",
  comparison: {
    formulaVersion: "period-plan-comparison/v1",
    range: { id: "week-1", kind: "week", label: "20–26 мая", startDate: "2026-05-20", endDate: "2026-05-26" },
    baselineDeadline: "2026-06-03", candidateDeadline: "2026-06-06", deadlineDeltaDays: 3,
    baselineTaskCount: 2, candidateTaskCount: 2, changedTaskCount: 2, addedTaskCount: 0, removedTaskCount: 0,
    movedEarlierCount: 0, movedLaterCount: 2, unchangedTaskCount: 0,
    baselinePlannedCost: 100, candidatePlannedCost: 120, plannedCostDelta: 20,
    baselineResourceCount: 1, candidateResourceCount: 1, affectedResourceCount: 1,
    taskDeltas: [
      { taskId: "inside", taskName: "В периоде", changeType: "rescheduled", baselineStartDate: "2026-05-20", baselineEndDate: "2026-05-21", candidateStartDate: "2026-05-22", candidateEndDate: "2026-05-23", startDeltaDays: 2, endDeltaDays: 2 },
      { taskId: "cascade", taskName: "После периода", changeType: "rescheduled", baselineStartDate: "2026-06-02", baselineEndDate: "2026-06-03", candidateStartDate: "2026-06-05", candidateEndDate: "2026-06-06", startDeltaDays: 3, endDeltaDays: 3 },
    ],
  },
};

describe("buildPeriodPlanningDecisionCockpit", () => {
  it("keeps a restored selected task inside the rendered registry window", () => {
    expect(resolvePeriodPlanningVisibleRowLimit({
      rows: [{ taskId: "first" }, { taskId: "second" }, { taskId: "restored" }],
      selectedTaskId: "restored",
      storedLimit: 2,
      pageSize: 2,
    })).toBe(3);
  });

  it("partitions changes, prioritizes the deadline driver and deduplicates equivalent reasons", () => {
    const model = buildPeriodPlanningDecisionCockpit({ snapshot, preview, approvalPreview, request });

    expect(model.comparisonAvailable).toBe(true);
    expect(model.notices).toEqual([
      expect.objectContaining({ severity: "blocker", message: "Общий риск." }),
      expect.objectContaining({ severity: "risk", message: "Проверьте доступность." }),
      expect.objectContaining({ severity: "blocker", message: expect.stringContaining("Бюджет второго периода") }),
    ]);
    expect(model.groups[0].rows.map((row) => row.taskId)).toEqual(["inside"]);
    expect(model.groups[1].rows.map((row) => row.taskId)).toEqual(["cascade"]);
    expect(model.groups[1].rows[0]).toMatchObject({ isDeadlineDriver: true, reason: "Зависимость" });
    expect(model.selectedTaskId).toBe("cascade");
    expect(model.ganttComparison).toMatchObject({ baselineLabel: "План 1", candidateLabel: "Preview · 20–26 мая" });
  });

  it("marks comparison as unavailable without claiming that there are no changes", () => {
    const model = buildPeriodPlanningDecisionCockpit({ snapshot, preview, approvalPreview: null, request });

    expect(model.comparisonAvailable).toBe(false);
    expect(model.ganttComparison).toBeNull();
    expect(model.notices[0]).toMatchObject({ severity: "blocker", message: expect.stringContaining("baseline недоступно") });
    expect(model.groups.flatMap((group) => group.rows)).toHaveLength(2);
  });
});
