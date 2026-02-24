import { describe, expect, it } from "vitest";

import type { Task, TaskAssignment } from "@/lib/types";
import { formatDateKey, getTaskWorkingDates } from "@/lib/schedule/dates";
import { buildPlannedResourceLoadMap, resolveResourceLoadHoursForDate } from "@/lib/schedule/plannedLoad";

const createTask = (id: string, overrides: Partial<Task> = {}): Task => ({
  id,
  name: overrides.name ?? id,
  startDate: overrides.startDate ?? new Date(2026, 1, 23), // 2026-02-23
  duration: overrides.duration ?? 1,
  dependencies: overrides.dependencies ?? [],
  status: overrides.status ?? "todo",
  groupId: overrides.groupId ?? "group-1",
  parentId: overrides.parentId ?? null,
  isParent: overrides.isParent ?? false,
  isCollapsed: overrides.isCollapsed ?? false,
  level: overrides.level ?? 0,
  order: overrides.order ?? 1,
  taskTypeId: overrides.taskTypeId ?? null,
  workUnits: overrides.workUnits,
  work: overrides.work,
  assignedResources: overrides.assignedResources ?? [],
  earlyStart: overrides.earlyStart,
  earlyFinish: overrides.earlyFinish,
  lateStart: overrides.lateStart,
  lateFinish: overrides.lateFinish,
  float: overrides.float,
  isCritical: overrides.isCritical,
  constraintType: overrides.constraintType ?? "ASAP",
  constraintDate: overrides.constraintDate ?? null,
  progress: overrides.progress ?? 0,
  actualStart: overrides.actualStart ?? null,
  actualFinish: overrides.actualFinish ?? null,
  breakDates: overrides.breakDates ?? [],
  manualWorkingDates: overrides.manualWorkingDates ?? [],
  segments: overrides.segments,
});

const createAssignment = (taskId: string, resourceId: string, units = 100): TaskAssignment => ({
  taskId,
  resourceId,
  units,
  actualHours: 0,
  actualDaily: undefined,
});

describe("buildPlannedResourceLoadMap", () => {
  it("accumulates same-day overlap without smoothing by already-used capacity", () => {
    const resourceId = "res-1";
    const tasks = [
      createTask("task-1", { startDate: new Date(2026, 1, 23), duration: 1, work: 2 }),
      createTask("task-2", { startDate: new Date(2026, 1, 23), duration: 1, work: 2 }),
    ];
    const assignments = [
      createAssignment("task-1", resourceId),
      createAssignment("task-2", resourceId),
    ];

    const map = buildPlannedResourceLoadMap({
      tasks,
      assignments,
      resourceIds: [resourceId],
      getTaskWorkHours: task => task.work ?? 0,
      getTaskWorkingDates,
      getResourceCalendar: () => ({ workingHoursPerDay: 2 }),
      isResourceAvailableOnDate: () => true,
      formatDateKey,
    });

    const loadByDate = map.get(resourceId) || {};
    expect(loadByDate["2026-02-23"]).toBe(4);
  });

  it("reflects dependent task move into target date instead of keeping old split", () => {
    const resourceId = "res-1";
    const assignments = [
      createAssignment("task-1", resourceId),
      createAssignment("task-2", resourceId),
    ];

    const beforeMove = buildPlannedResourceLoadMap({
      tasks: [
        createTask("task-1", { startDate: new Date(2026, 1, 23), duration: 1, work: 2 }),
        createTask("task-2", { startDate: new Date(2026, 1, 24), duration: 1, work: 2 }),
      ],
      assignments,
      resourceIds: [resourceId],
      getTaskWorkHours: task => task.work ?? 0,
      getTaskWorkingDates,
      getResourceCalendar: () => ({ workingHoursPerDay: 2 }),
      isResourceAvailableOnDate: () => true,
      formatDateKey,
    });

    const afterMove = buildPlannedResourceLoadMap({
      tasks: [
        createTask("task-1", { startDate: new Date(2026, 1, 23), duration: 1, work: 2 }),
        createTask("task-2", { startDate: new Date(2026, 1, 23), duration: 1, work: 2 }),
      ],
      assignments,
      resourceIds: [resourceId],
      getTaskWorkHours: task => task.work ?? 0,
      getTaskWorkingDates,
      getResourceCalendar: () => ({ workingHoursPerDay: 2 }),
      isResourceAvailableOnDate: () => true,
      formatDateKey,
    });

    const beforeLoad = beforeMove.get(resourceId) || {};
    const afterLoad = afterMove.get(resourceId) || {};

    expect(beforeLoad["2026-02-23"]).toBe(2);
    expect(beforeLoad["2026-02-24"]).toBe(2);
    expect(afterLoad["2026-02-23"]).toBe(4);
    expect(afterLoad["2026-02-24"] ?? 0).toBe(0);
  });

  it("skips allocations on resource non-working dates", () => {
    const resourceId = "res-1";
    const taskDate = new Date(2026, 1, 23);

    const map = buildPlannedResourceLoadMap({
      tasks: [createTask("task-1", { startDate: taskDate, duration: 1, work: 2 })],
      assignments: [createAssignment("task-1", resourceId)],
      resourceIds: [resourceId],
      getTaskWorkHours: task => task.work ?? 0,
      getTaskWorkingDates,
      getResourceCalendar: () => ({ workingHoursPerDay: 2 }),
      isResourceAvailableOnDate: (_resourceId, date) => formatDateKey(date) !== "2026-02-23",
      formatDateKey,
    });

    const loadByDate = map.get(resourceId) || {};
    expect(loadByDate["2026-02-23"] ?? 0).toBe(0);
  });
});

describe("resolveResourceLoadHoursForDate", () => {
  it("uses planned load for day when actual exists only on other dates", () => {
    const hours = resolveResourceLoadHoursForDate({
      dateKey: "2026-02-24",
      actualLoad: { "2026-02-23": 2 },
      plannedLoad: { "2026-02-24": 4 },
    });
    expect(hours).toBe(4);
  });

  it("prioritizes actual load for the same date", () => {
    const hours = resolveResourceLoadHoursForDate({
      dateKey: "2026-02-23",
      actualLoad: { "2026-02-23": 1.5 },
      plannedLoad: { "2026-02-23": 4 },
    });
    expect(hours).toBe(1.5);
  });
});
