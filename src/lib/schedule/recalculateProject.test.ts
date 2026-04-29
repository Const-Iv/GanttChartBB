import { describe, expect, it } from "vitest";

import type { Task } from "@/lib/types";
import {
  buildProjectRollupFromTasks,
  recalculateProject,
} from "@/lib/schedule/recalculateProject";

const makeTask = (overrides: Partial<Task> & Pick<Task, "id" | "name" | "startDate" | "duration">): Task => ({
  id: overrides.id,
  name: overrides.name,
  startDate: overrides.startDate,
  duration: overrides.duration,
  dependencies: overrides.dependencies ?? [],
  status: overrides.status ?? "todo",
  groupId: overrides.groupId ?? "group-1",
  parentId: overrides.parentId ?? null,
  isParent: overrides.isParent ?? false,
  isCollapsed: overrides.isCollapsed ?? false,
  level: overrides.level ?? 0,
  order: overrides.order ?? 0,
  progress: overrides.progress ?? 0,
  constraintType: overrides.constraintType ?? "ASAP",
  constraintDate: overrides.constraintDate ?? null,
  breakDates: overrides.breakDates ?? [],
  manualWorkingDates: overrides.manualWorkingDates ?? [],
  assignedResources: overrides.assignedResources ?? [],
  work: overrides.work,
  workUnits: overrides.workUnits,
  earlyStart: overrides.earlyStart,
  earlyFinish: overrides.earlyFinish,
  lateStart: overrides.lateStart,
  lateFinish: overrides.lateFinish,
  float: overrides.float,
  isCritical: overrides.isCritical,
  segments: overrides.segments?.map((segment) => ({
    ...segment,
    startDate: new Date(segment.startDate),
  })),
});

const toDateKey = (value: Date) => {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

describe("buildProjectRollupFromTasks", () => {
  it("counts only leaf tasks and ignores parent dates in rollup", () => {
    const parent = makeTask({
      id: "parent-1",
      name: "Parent",
      startDate: new Date("2026-03-01T00:00:00.000Z"),
      duration: 20,
      isParent: true,
      earlyFinish: new Date("2026-04-01T00:00:00.000Z"),
    });
    const leafA = makeTask({
      id: "task-a",
      name: "Task A",
      startDate: new Date("2026-03-10T00:00:00.000Z"),
      duration: 2,
      parentId: "parent-1",
      earlyFinish: new Date("2026-03-12T00:00:00.000Z"),
      isCritical: true,
    });
    const leafB = makeTask({
      id: "task-b",
      name: "Task B",
      startDate: new Date("2026-03-15T00:00:00.000Z"),
      duration: 3,
      parentId: "parent-1",
      earlyFinish: new Date("2026-03-20T00:00:00.000Z"),
      isCritical: false,
    });

    const rollup = buildProjectRollupFromTasks([parent, leafA, leafB]);

    expect(rollup.startDate?.toISOString()).toBe("2026-03-10T00:00:00.000Z");
    expect(rollup.deadlineDate?.toISOString()).toBe("2026-03-19T00:00:00.000Z");
    expect(rollup.taskCountLeaf).toBe(2);
    expect(rollup.projectDaysCalendar).toBe(10);
    expect(rollup.criticalCountLeaf).toBe(1);
    expect(rollup.criticalPercentLeaf).toBe(50);
  });

  it("reports deadline as the last working day instead of the exclusive finish boundary", () => {
    const rollup = buildProjectRollupFromTasks([
      makeTask({
        id: "one-day",
        name: "One day",
        startDate: new Date("2026-03-16T00:00:00.000Z"),
        duration: 1,
        earlyFinish: new Date("2026-03-17T00:00:00.000Z"),
      }),
    ]);

    expect(rollup.deadlineDate?.toISOString()).toBe("2026-03-16T00:00:00.000Z");
    expect(rollup.projectDaysCalendar).toBe(1);
  });

  it("returns empty rollup for project without leaf tasks", () => {
    const rollup = buildProjectRollupFromTasks([]);
    expect(rollup.startDate).toBeNull();
    expect(rollup.deadlineDate).toBeNull();
    expect(rollup.projectDaysCalendar).toBeNull();
    expect(rollup.taskCountLeaf).toBe(0);
    expect(rollup.criticalCountLeaf).toBe(0);
    expect(rollup.criticalPercentLeaf).toBe(0);
  });
});

describe("recalculateProject", () => {
  it("moves project deadline when task duration increases", () => {
    const baseTask = makeTask({
      id: "task-1",
      name: "Task 1",
      startDate: new Date("2026-03-02T00:00:00.000Z"),
      duration: 1,
    });
    const shortResult = recalculateProject({
      tasksData: [baseTask],
      projectStartDate: new Date("2026-03-02T00:00:00.000Z"),
      activeResources: [],
      groups: [],
      assignmentsByResourceIdMap: new Map(),
      assignmentsByTaskIdMap: new Map(),
      resourceByIdMap: new Map(),
      shouldUseLightweightResourceCalcs: true,
      maxLevelingIterations: 1,
      maxAllocationDays: 1,
      getTaskWorkHours: task => task.work ?? 0,
      getTaskDailyCapacityHours: () => 8,
      getResourceCalendar: () => ({
        resourceId: "resource-1",
        workingDays: [1, 2, 3, 4, 5],
        workingHoursPerDay: 8,
        exceptions: [],
      }),
      isResourceAvailableOnDate: () => true,
    });

    const longResult = recalculateProject({
      tasksData: [{ ...baseTask, duration: 5 }],
      projectStartDate: new Date("2026-03-02T00:00:00.000Z"),
      activeResources: [],
      groups: [],
      assignmentsByResourceIdMap: new Map(),
      assignmentsByTaskIdMap: new Map(),
      resourceByIdMap: new Map(),
      shouldUseLightweightResourceCalcs: true,
      maxLevelingIterations: 1,
      maxAllocationDays: 1,
      getTaskWorkHours: task => task.work ?? 0,
      getTaskDailyCapacityHours: () => 8,
      getResourceCalendar: () => ({
        resourceId: "resource-1",
        workingDays: [1, 2, 3, 4, 5],
        workingHoursPerDay: 8,
        exceptions: [],
      }),
      isResourceAvailableOnDate: () => true,
    });

    expect(shortResult.projectRollup.deadlineDate).not.toBeNull();
    expect(longResult.projectRollup.deadlineDate).not.toBeNull();
    expect(longResult.projectRollup.deadlineDate!.getTime()).toBeGreaterThan(
      shortResult.projectRollup.deadlineDate!.getTime()
    );
  });

  it("preserves explicit task segments after schedule start alignment", () => {
    const segmentedTask = makeTask({
      id: "task-segments",
      name: "Task Segments",
      startDate: new Date("2026-03-15T00:00:00.000Z"),
      duration: 2,
      breakDates: ["2026-03-16"],
      manualWorkingDates: ["2026-03-15"],
      work: 7.5,
      workUnits: 1.5,
      segments: [
        {
          id: "seg-1",
          startDate: new Date("2026-03-15T00:00:00.000Z"),
          duration: 1,
          status: "todo",
        },
        {
          id: "seg-2",
          startDate: new Date("2026-03-17T00:00:00.000Z"),
          duration: 1,
          status: "todo",
          loadHours: 7.5,
          unitCount: 1.5,
        },
      ],
    });

    const result = recalculateProject({
      tasksData: [segmentedTask],
      projectStartDate: new Date("2026-03-15T00:00:00.000Z"),
      activeResources: [],
      groups: [],
      assignmentsByResourceIdMap: new Map(),
      assignmentsByTaskIdMap: new Map(),
      resourceByIdMap: new Map(),
      shouldUseLightweightResourceCalcs: true,
      maxLevelingIterations: 1,
      maxAllocationDays: 1,
      getTaskWorkHours: task => task.work ?? 0,
      getTaskDailyCapacityHours: () => 8,
      getResourceCalendar: () => ({
        resourceId: "resource-1",
        workingDays: [1, 2, 3, 4, 5],
        workingHoursPerDay: 8,
        exceptions: [],
      }),
      isResourceAvailableOnDate: () => true,
    });

    const scheduledTask = result.scheduledTasks[0];
    expect(scheduledTask?.segments).toHaveLength(2);
    expect(scheduledTask?.segments?.map(segment => segment.startDate.toISOString())).toEqual([
      "2026-03-17T00:00:00.000Z",
      "2026-03-19T00:00:00.000Z",
    ]);
  });

  it("keeps a weekend explicit segment without auto-adding weekday segments", () => {
    const weekendTask = makeTask({
      id: "task-weekend-explicit-segment",
      name: "Weekend explicit segment",
      startDate: new Date("2026-03-21T00:00:00.000Z"),
      duration: 1,
      constraintType: "MSO",
      constraintDate: new Date("2026-03-21T00:00:00.000Z"),
      manualWorkingDates: ["2026-03-21"],
      work: 2,
      segments: [
        {
          id: "seg-weekend",
          startDate: new Date("2026-03-21T00:00:00.000Z"),
          duration: 1,
          status: "todo",
          loadHours: 2,
        },
      ],
    });

    const result = recalculateProject({
      tasksData: [weekendTask],
      projectStartDate: new Date("2026-03-16T00:00:00.000Z"),
      activeResources: [],
      groups: [],
      assignmentsByResourceIdMap: new Map(),
      assignmentsByTaskIdMap: new Map(),
      resourceByIdMap: new Map(),
      shouldUseLightweightResourceCalcs: true,
      maxLevelingIterations: 1,
      maxAllocationDays: 14,
      getTaskWorkHours: task => task.work ?? 0,
      getTaskDailyCapacityHours: () => 0.3,
      getResourceCalendar: () => ({
        resourceId: "resource-1",
        workingDays: [1, 2, 3, 4, 5],
        workingHoursPerDay: 8,
        exceptions: [],
      }),
      isResourceAvailableOnDate: () => true,
    });

    const scheduledTask = result.scheduledTasks[0];

    expect(scheduledTask.duration).toBe(1);
    expect(toDateKey(scheduledTask.startDate)).toBe("2026-03-21");
    expect(scheduledTask.manualWorkingDates).toEqual(["2026-03-21"]);
    expect(scheduledTask.segments).toHaveLength(1);
    expect(scheduledTask.segments?.[0]).toMatchObject({
      id: "seg-weekend",
      duration: 1,
      loadHours: 2,
    });
    expect(toDateKey(scheduledTask.segments?.[0].startDate ?? new Date())).toBe("2026-03-21");
  });

  it("derives parent epic window from child working dates instead of stale manual weekends", () => {
    const parent = makeTask({
      id: "parent-epic",
      name: "Parent Epic",
      startDate: new Date("2026-03-25T00:00:00.000Z"),
      duration: 5,
      isParent: true,
      manualWorkingDates: ["2026-03-29"],
    });
    const childA = makeTask({
      id: "child-a",
      name: "Child A",
      startDate: new Date("2026-03-25T00:00:00.000Z"),
      duration: 1,
      constraintType: "MSO",
      constraintDate: new Date("2026-03-25T00:00:00.000Z"),
      parentId: "parent-epic",
      order: 1,
    });
    const childB = makeTask({
      id: "child-b",
      name: "Child B",
      startDate: new Date("2026-03-26T00:00:00.000Z"),
      duration: 1,
      constraintType: "MSO",
      constraintDate: new Date("2026-03-26T00:00:00.000Z"),
      parentId: "parent-epic",
      order: 2,
    });
    const childC = makeTask({
      id: "child-c",
      name: "Child C",
      startDate: new Date("2026-03-30T00:00:00.000Z"),
      duration: 1,
      constraintType: "MSO",
      constraintDate: new Date("2026-03-30T00:00:00.000Z"),
      parentId: "parent-epic",
      order: 3,
    });
    const childD = makeTask({
      id: "child-d",
      name: "Child D",
      startDate: new Date("2026-03-31T00:00:00.000Z"),
      duration: 1,
      constraintType: "MSO",
      constraintDate: new Date("2026-03-31T00:00:00.000Z"),
      parentId: "parent-epic",
      order: 4,
    });

    const result = recalculateProject({
      tasksData: [parent, childA, childB, childC, childD],
      projectStartDate: new Date("2026-03-24T00:00:00.000Z"),
      activeResources: [],
      groups: [],
      assignmentsByResourceIdMap: new Map(),
      assignmentsByTaskIdMap: new Map(),
      resourceByIdMap: new Map(),
      shouldUseLightweightResourceCalcs: true,
      maxLevelingIterations: 1,
      maxAllocationDays: 14,
      getTaskWorkHours: task => task.work ?? 0,
      getTaskDailyCapacityHours: () => 8,
      getResourceCalendar: () => ({
        resourceId: "resource-1",
        workingDays: [1, 2, 3, 4, 5],
        workingHoursPerDay: 8,
        exceptions: [],
      }),
      isResourceAvailableOnDate: () => true,
    });

    const scheduledParent = result.scheduledTasks.find(task => task.id === "parent-epic");

    expect(scheduledParent).toBeDefined();
    expect(toDateKey(scheduledParent?.startDate ?? new Date())).toBe("2026-03-25");
    expect(scheduledParent?.duration).toBe(4);
    expect(scheduledParent?.manualWorkingDates).toEqual([]);
    expect(scheduledParent?.breakDates).toEqual(["2026-03-27", "2026-03-28", "2026-03-29"]);
  });

  it("keeps parent manual weekend only when a child actually works that weekend", () => {
    const parent = makeTask({
      id: "parent-weekend",
      name: "Parent Weekend",
      startDate: new Date("2026-03-24T00:00:00.000Z"),
      duration: 3,
      isParent: true,
    });
    const weekendChild = makeTask({
      id: "weekend-child",
      name: "Weekend Child",
      startDate: new Date("2026-03-29T00:00:00.000Z"),
      duration: 1,
      constraintType: "MSO",
      constraintDate: new Date("2026-03-29T00:00:00.000Z"),
      manualWorkingDates: ["2026-03-29"],
      parentId: "parent-weekend",
      order: 1,
    });
    const weekdayChild = makeTask({
      id: "weekday-child",
      name: "Weekday Child",
      startDate: new Date("2026-03-31T00:00:00.000Z"),
      duration: 1,
      constraintType: "MSO",
      constraintDate: new Date("2026-03-31T00:00:00.000Z"),
      parentId: "parent-weekend",
      order: 2,
    });

    const result = recalculateProject({
      tasksData: [parent, weekendChild, weekdayChild],
      projectStartDate: new Date("2026-03-24T00:00:00.000Z"),
      activeResources: [],
      groups: [],
      assignmentsByResourceIdMap: new Map(),
      assignmentsByTaskIdMap: new Map(),
      resourceByIdMap: new Map(),
      shouldUseLightweightResourceCalcs: true,
      maxLevelingIterations: 1,
      maxAllocationDays: 14,
      getTaskWorkHours: task => task.work ?? 0,
      getTaskDailyCapacityHours: () => 8,
      getResourceCalendar: () => ({
        resourceId: "resource-1",
        workingDays: [1, 2, 3, 4, 5],
        workingHoursPerDay: 8,
        exceptions: [],
      }),
      isResourceAvailableOnDate: () => true,
    });

    const scheduledParent = result.scheduledTasks.find(task => task.id === "parent-weekend");

    expect(scheduledParent).toBeDefined();
    expect(toDateKey(scheduledParent?.startDate ?? new Date())).toBe("2026-03-29");
    expect(scheduledParent?.duration).toBe(2);
    expect(scheduledParent?.manualWorkingDates).toEqual(["2026-03-29"]);
    expect(scheduledParent?.breakDates).toEqual(["2026-03-30"]);
  });
});
