import { describe, expect, it } from "vitest";

import {
  calculateProjectFromSnapshot,
  deserializeProjectCalculationResult,
  processProjectCalculationRequest,
  shouldUseProjectCalculationWorker,
  type ProjectCalculationInputSnapshot,
} from "@/lib/calculation/projectCalculation";
import type { Group, Resource, Task, TaskAssignment, WorkNorm } from "@/lib/types";

const groups: Group[] = [{ id: "group-1", name: "Group", color: "#000000", isCollapsed: false, order: 0 }];
const resources: Resource[] = [{
  id: "resource-1",
  firstName: "QA",
  lastName: "Resource",
  roleId: null,
  color: "#111111",
  maxUnits: 40,
  hourlyRate: 0,
  isActive: true,
}];
const workNorms: WorkNorm[] = [{ id: "norm-1", taskTypeId: "type-1", unitCount: 1, minutesPerUnit: 60 }];
const tasksData: Task[] = Array.from({ length: 4 }, (_, index) => ({
  id: `task-${index + 1}`,
  name: `Task ${index + 1}`,
  startDate: new Date(Date.UTC(2026, 0, 5, 12)),
  duration: 1,
  dependencies: index === 0 ? [] : [{ predecessorId: `task-${index}`, type: "FS", lag: 0 }],
  status: "todo",
  groupId: "group-1",
  parentId: null,
  isParent: false,
  isCollapsed: false,
  level: 0,
  order: index,
  taskTypeId: "type-1",
  workUnits: 8,
  work: 8,
  assignedResources: ["resource-1"],
  constraintType: "ASAP",
  constraintDate: null,
  progress: 0,
  actualStart: null,
  actualFinish: null,
  breakDates: [],
  manualWorkingDates: [],
}));
const assignments: TaskAssignment[] = tasksData.map((task) => ({
  taskId: task.id,
  resourceId: "resource-1",
  units: 100,
  actualHours: 0,
}));
const snapshot: ProjectCalculationInputSnapshot = {
  tasksData,
  projectStartDate: new Date(Date.UTC(2026, 0, 5, 12)),
  planningPolicy: {
    activeBlockLimitPerResource: 2,
    source: "project_default",
    sourceScenarioId: null,
    deadlineBufferMode: "none",
    deadlineBufferValue: 0,
  },
  groups,
  assignments,
  resources,
  resourceCalendars: [{ resourceId: "resource-1", workingDays: [1, 2, 3, 4, 5], workingHoursPerDay: 8, exceptions: [] }],
  resourceLoads: [],
  administrativeWorkloadNorms: [],
  workNorms,
  shouldUseLightweightResourceCalcs: true,
  maxLevelingIterations: 12,
  maxAllocationDays: 730,
};

describe("project calculation worker seam", () => {
  it.each([false, true])("reports invalid WIP without changing the manual plan (lightweight: %s)", lightweight => {
    const children = [0, 1].map(index => ({ ...tasksData[index], id: `child-${index}`,
      dependencies: [], parentId: `epic-${index}`, work: 1, workUnits: 1,
      plannedDailyHours: { "2026-01-05": 1 } }));
    const input = { ...snapshot, shouldUseLightweightResourceCalcs: lightweight,
      planningPolicy: { ...snapshot.planningPolicy, activeBlockLimitPerResource: 1 },
      tasksData: [...children.map((child, index) => ({ ...child, id: `epic-${index}`, isParent: true, parentId: null })), ...children],
      assignments: children.map(child => ({ ...assignments[0], taskId: child.id })) };
    const before = structuredClone(input);
    const result = calculateProjectFromSnapshot(input);
    expect(result.schedule).toHaveProperty("planningErrors", expect.arrayContaining([
      expect.objectContaining({ code: "wip_exceeded", resourceId: "resource-1", actual: 2, expected: 1 }),
    ]));
    expect(input).toEqual(before);
  });

  it("keeps direct and serialized worker results equivalent", () => {
    const direct = calculateProjectFromSnapshot(snapshot);
    const response = processProjectCalculationRequest({
      requestId: "request-1",
      sourceRevision: 7,
      snapshot,
    });

    expect(response.ok).toBe(true);
    if (!response.ok) return;
    const fromWorker = deserializeProjectCalculationResult(response, resources);
    expect(fromWorker.schedule.tasksForSchedule).toEqual(direct.schedule.tasksForSchedule);
    expect(fromWorker.schedule.scheduledTasks).toEqual(direct.schedule.scheduledTasks);
    expect({ ...fromWorker.schedule.projectRollup, calculatedAt: null })
      .toEqual({ ...direct.schedule.projectRollup, calculatedAt: null });
    expect([...fromWorker.plannedResourceLoad.resourceLoadMap.entries()])
      .toEqual([...direct.plannedResourceLoad.resourceLoadMap.entries()]);
    expect([...fromWorker.plannedResourceLoad.taskResourceLoadMap.entries()])
      .toEqual([...direct.plannedResourceLoad.taskResourceLoadMap.entries()]);
    expect([...fromWorker.plannedResourceLoad.spilloverByTaskId.entries()])
      .toEqual([...direct.plannedResourceLoad.spilloverByTaskId.entries()]);
    expect(response).toMatchObject({ requestId: "request-1", sourceRevision: 7, stats: { tasks: 4, assignments: 4 } });
  });

  it("requires a worker for approved large-project shapes", () => {
    expect(shouldUseProjectCalculationWorker({ tasksData: Array(500) as Task[], assignments: [] })).toBe(true);
    expect(shouldUseProjectCalculationWorker({ tasksData, assignments })).toBe(false);
  });

  it("preserves deadline policy and administrative capacity in the worker snapshot", () => {
    const administrativeWorkloadNorms = [{
      id: "admin-1",
      resourceId: "resource-1",
      effectiveDate: new Date(Date.UTC(2026, 0, 1)),
      mode: "hours" as const,
      capacityPercent: 0,
      fixedWeeklyHours: 20,
      dailyHoursPerWorkingDay: 0,
      weeklyCategoryHours: 0,
      otherWeeklyHours: 0,
    }];
    const withoutBuffer = calculateProjectFromSnapshot({
      ...snapshot,
      administrativeWorkloadNorms,
    });
    const response = processProjectCalculationRequest({
      requestId: "request-policy-admin",
      sourceRevision: 8,
      snapshot: {
        ...snapshot,
        administrativeWorkloadNorms,
        planningPolicy: {
          ...snapshot.planningPolicy,
          deadlineBufferMode: "days",
          deadlineBufferValue: 2,
        },
      },
    });

    expect(response.ok).toBe(true);
    if (!response.ok) return;
    const result = deserializeProjectCalculationResult(response, resources);
    expect(result.schedule.projectRollup.deadlineDate?.getTime())
      .toBeGreaterThan(withoutBuffer.schedule.projectRollup.deadlineDate?.getTime() ?? 0);
    const taskDailyLoads = [...result.plannedResourceLoad.taskResourceLoadMap.values()]
      .flatMap((resourceMap) => Object.values(resourceMap.get("resource-1") ?? {}));
    expect(taskDailyLoads).toContain(4);
    expect(Math.max(...taskDailyLoads)).toBeLessThanOrEqual(4);
  });
});
