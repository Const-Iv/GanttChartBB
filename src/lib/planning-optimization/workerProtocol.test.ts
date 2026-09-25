import { describe, expect, it } from "vitest";

import { calculatePeriodPlanPreview } from "@/lib/period-planning/calculatePeriodPlanPreview";
import { processPlanningOptimizationWorkerRequest } from "@/lib/planning-optimization/workerProtocol";
import type { PeriodPlanningRequest } from "@/lib/period-planning/types";
import type { ProjectSnapshot, Task } from "@/lib/types";

const task: Task = {
  id: "task-1",
  name: "Task",
  startDate: new Date("2026-08-24T00:00:00.000Z"),
  duration: 1,
  dependencies: [],
  status: "todo",
  groupId: "group-1",
  parentId: null,
  isParent: false,
  isCollapsed: false,
  level: 0,
  order: 1,
  taskTypeId: null,
  work: 8,
  assignedResources: ["resource-1"],
  progress: 0,
};

const snapshot: ProjectSnapshot = {
  tasksData: [task],
  groups: [{ id: "group-1", name: "Group", color: "#000", isCollapsed: false, order: 1 }],
  roles: [], taskTypes: [], workNorms: [], epicTemplates: [],
  resources: [{
    id: "resource-1", firstName: "Ivan", lastName: "Ivanov", roleId: null,
    color: "#000", maxUnits: 40, hourlyRate: 10, isActive: true,
  }],
  resourceRates: [], resourceLoads: [], resourcePayments: [], serviceExpenses: [],
  assignments: [{ taskId: "task-1", resourceId: "resource-1", units: 100, actualHours: 0 }],
  resourceCalendars: [], reportingPeriods: [], weeklyProfile: null,
  weeklyReportHistory: [], weeklyReportLineConfig: [],
  projectStartDate: new Date("2026-08-24T00:00:00.000Z"),
  projectName: "Project",
};

const request: PeriodPlanningRequest = {
  kind: "custom",
  range: {
    kind: "custom", id: "range", label: "Range",
    startDate: "2026-08-24", endDate: "2026-08-31",
  },
  freezeMode: "status",
  freezeBoundary: "2026-08-24",
  activeBlockLimitPerResource: 3,
  budgetRows: [],
  availabilityDrafts: [],
};

describe("planning optimization worker protocol", () => {
  it("keeps serialized worker and direct period results semantically equivalent", () => {
    const direct = calculatePeriodPlanPreview({ snapshot, request });
    const progress: number[] = [];
    const response = processPlanningOptimizationWorkerRequest({
      type: "run-period",
      requestId: "request-1",
      inputFingerprint: "fingerprint-1",
      snapshot: structuredClone(snapshot),
      request: structuredClone(request),
    }, item => progress.push(item.completedBlocks));

    expect(response.type).toBe("period-result");
    if (response.type !== "period-result") return;
    expect(response.inputFingerprint).toBe("fingerprint-1");
    expect(response.result.optimizationReceipt?.semanticResultHash).toBe(
      direct.optimizationReceipt?.semanticResultHash
    );
    const facts = (changes: typeof direct.taskChanges) => changes.map(({ reason, scheduleChange, ...row }) => { void reason; void scheduleChange; return row; });
    expect(facts(response.result.taskChanges)).toEqual(facts(direct.taskChanges));
    expect(response.result.taskChanges[0].reason).toBe("Распределение сохранено");
    expect(response.result.previewHash).toBe(direct.previewHash);
    expect(response.result.application).toBeNull();
    expect(response.candidates?.[response.result.optimizationCandidateId!]).toBe(response.result);
    expect(progress).toEqual([0, 1, 2]);
  });
});
