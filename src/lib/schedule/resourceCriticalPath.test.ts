import { describe, expect, it } from "vitest";
import { buildProjectRollupFromTasks, recalculateProject } from "./recalculateProject";
import type { Resource, Task } from "@/lib/types";
import { calculateSchedule } from "./calculateSchedule";
import { calculateResourceCriticalPath } from "./resourceCriticalPath";
import { formatDateKey, parseDateKey, getTaskWorkingDates } from "./dates";
import type { PlannedResourceAllocation } from "./resourceAllocation";

const make = (id: string, start: string, duration = 1, dependencies: Task["dependencies"] = []): Task => ({
  id, name: id, startDate: parseDateKey(start), duration, dependencies, status: "todo",
  groupId: "g", parentId: null, isParent: false, isCollapsed: false, level: 0, order: Number(id) || 0,
  progress: 0, constraintType: "ASAP", constraintDate: parseDateKey(start), assignedResources: [],
});
const analyze = (input: Task[], hours = 8, resources: Record<string, string[]> = {}, unavailable: string[] = [], dailyHours: Record<string, Record<string, number>> = {}) => {
  const tasks = calculateSchedule(input, parseDateKey("2026-01-05"));
  const before = JSON.stringify(tasks);
  const allocation: PlannedResourceAllocation = { resourceLoadMap: new Map(), taskResourceLoadMap: new Map(), spilloverByTaskId: new Map() };
  for (const task of tasks) {
    if (task.id === "finish" || task.isParent) continue;
    const profile = new Map<string, Record<string, number>>();
    for (const resourceId of resources[task.id] ?? ["r"]) {
      const days = dailyHours[task.id] ?? Object.fromEntries(getTaskWorkingDates(task).map(date => [formatDateKey(date), hours]));
      profile.set(resourceId, days);
      const total = allocation.resourceLoadMap.get(resourceId) ?? {};
      for (const [key, value] of Object.entries(days)) total[key] = (total[key] ?? 0) + value;
      allocation.resourceLoadMap.set(resourceId, total);
    }
    allocation.taskResourceLoadMap.set(task.id, profile);
  }
  const result = calculateResourceCriticalPath({ tasks, projectStartDate: parseDateKey("2026-01-05"), allocation, getCapacity: () => 8, isAvailable: (_, date) => ![0, 6].includes(date.getUTCDay()) && !unavailable.includes(formatDateKey(date)), maxAllocationDays: 365 });
  expect(JSON.stringify(tasks)).toBe(before);
  expect(result.map(t => [t.id, t.startDate, t.earlyStart, t.earlyFinish, t.duration, t.dependencies, t.segments, t.plannedDailyHours])).toEqual(tasks.map(t => [t.id, t.startDate, t.earlyStart, t.earlyFinish, t.duration, t.dependencies, t.segments, t.plannedDailyHours]));
  return result;
};

describe("resource-constrained latest dates", () => {
  it("rolls resource-critical leaves up after the resource backward pass", () => {
    const input = [
      { ...make("parent", "2026-01-05"), isParent: true },
      { ...make("1", "2026-01-05"), parentId: "parent" },
      make("2", "2026-01-06"),
    ];
    expect(calculateSchedule(input, parseDateKey("2026-01-05"))[0].float).toBe(1);
    const result = analyze(input);
    expect(result[0]).toMatchObject({ float: 0, isCritical: true });
    expect(result[1]).toMatchObject({ float: 0, isCritical: true });
    expect(buildProjectRollupFromTasks(result)).toMatchObject({
      criticalCountLeaf: 2,
      taskCountLeaf: 2,
      criticalPercentLeaf: 100,
    });
  });

  it("propagates a full resource queue and explicit dependencies without changing the plan", () => {
    const result = analyze([make("1", "2026-01-05"), make("2", "2026-01-06"), make("3", "2026-01-07"), make("finish", "2026-01-08", 1, [{ predecessorId: "3", type: "FS", lag: 1 }])]);
    expect(result.map(t => t.float)).toEqual([0, 0, 0, 0]);
  });
  it("allows a shared day when both tasks fit", () => {
    const result = analyze([make("1", "2026-01-05"), make("2", "2026-01-06"), make("finish", "2026-01-07", 1, [{ predecessorId: "2", type: "FS", lag: 1 }])], 4);
    expect(result[0].float).toBe(1);
    expect(result[0].isCritical).toBe(false);
  });
  it("handles a same-day handoff with split hours, as in Demo montage", () => {
    const result = analyze([make("1", "2026-01-05", 2), make("2", "2026-01-06", 2), make("finish", "2026-01-08", 1, [{ predecessorId: "2", type: "FS", lag: 1 }])], 8, {}, [], {
      "1": { "2026-01-05": 8, "2026-01-06": 4 },
      "2": { "2026-01-06": 4, "2026-01-07": 8 },
    });
    expect(result.map(t => t.float)).toEqual([0, 0, 0]);
    expect(result.map(t => formatDateKey(t.startDate))).toEqual(["2026-01-05", "2026-01-06", "2026-01-08"]);
  });
  it("preserves concurrent part-time windows", () => {
    const result = analyze([make("1", "2026-01-05", 2), make("2", "2026-01-05", 2), make("finish", "2026-01-08")], 4);
    expect(result[0].float).toBeGreaterThan(0);
    expect(result[1].float).toBeGreaterThan(0);
  });
  it("does not couple different resources", () => {
    const result = analyze([make("1", "2026-01-05"), make("2", "2026-01-06")], 8, { "1": ["a"], "2": ["b"] });
    expect(result[0].float).toBe(1);
  });
  it("uses a real idle working day as reserve", () => {
    const result = analyze([make("1", "2026-01-05"), make("2", "2026-01-07")]);
    expect(result[0].float).toBe(1);
  });
  it("does not treat absence as spare capacity", () => {
    const result = analyze([make("1", "2026-01-05"), make("2", "2026-01-07")], 8, {}, ["2026-01-06"]);
    expect(result[0].float).toBe(0);
  });
  it("propagates the resource bound to a technological predecessor", () => {
    const result = analyze([make("prep", "2026-01-05"), make("1", "2026-01-06", 1, [{ predecessorId: "prep", type: "FS", lag: 1 }]), make("2", "2026-01-07")], 8, { prep: ["other"] });
    expect(result.map(t => t.float)).toEqual([0, 0, 0]);
  });
  it("checks all assigned resources", () => {
    const result = analyze([make("1", "2026-01-05"), make("2", "2026-01-06")], 8, { "1": ["a", "b"], "2": ["b"] });
    expect(result[0].float).toBe(0);
  });
  it("does not fabricate resource criticality from an existing overload", () => {
    const result = analyze([make("1", "2026-01-05"), make("2", "2026-01-05"), make("finish", "2026-01-07")]);
    expect(result[0].float).toBe(2);
    expect(result[1].float).toBe(2);
  });
  it("keeps weekend gaps when finding a later placement", () => {
    const result = analyze([make("1", "2026-01-05", 2), make("finish", "2026-01-12")]);
    expect(formatDateKey(result[0].lateStart!)).toBe("2026-01-09");
    expect(result[0].float).toBe(4);
  });
  it("updates the canonical project rollup through the shared calculation entry", () => {
    const tasks = [make("1", "2026-01-05"), make("2", "2026-01-06")].map(t => ({ ...t, work: 8 }));
    const resource: Resource = { id: "r", firstName: "Demo", lastName: "Editor", roleId: null, color: "#000000", maxUnits: 100, hourlyRate: 1, isActive: true };
    const assignments = tasks.map(t => ({ taskId: t.id, resourceId: "r", units: 100, actualHours: 0 }));
    const result = recalculateProject({ tasksData: tasks, projectStartDate: parseDateKey("2026-01-05"), activeResources: [resource], groups: [],
      assignmentsByResourceIdMap: new Map([["r", assignments]]), assignmentsByTaskIdMap: new Map(assignments.map(a => [a.taskId, [a]])), resourceByIdMap: new Map([["r", resource]]),
      shouldUseLightweightResourceCalcs: true, maxLevelingIterations: 1, maxAllocationDays: 365,
      getTaskWorkHours: t => t.work ?? 0, getTaskDailyCapacityHours: () => 8,
      getResourceCalendar: () => ({ resourceId: "r", workingDays: [1, 2, 3, 4, 5], workingHoursPerDay: 8, exceptions: [] }), isResourceAvailableOnDate: () => true });
    expect(result.projectRollup.criticalCountLeaf).toBe(2);
    expect(result.scheduledTasks.map(t => t.float)).toEqual([0, 0]);
    expect(result.scheduledTasks.map(t => t.dependencies)).toEqual([[], []]);
  });
  it("keeps completed work out of the movable queue", () => {
    const done = { ...make("1", "2026-01-05"), status: "done" as const };
    const result = analyze([done, make("2", "2026-01-06")]);
    expect(result[0].float).toBe(1);
  });
});
