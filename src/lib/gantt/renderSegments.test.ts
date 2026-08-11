import { describe, expect, it } from "vitest";

import { buildTaskRenderSegments } from "@/lib/gantt/renderSegments";
import { formatProjectDateKey } from "@/lib/schedule/projectTimeZone";
import type { Task, TaskSegment } from "@/lib/types";

const createSegment = (id: string, startDate: string, duration: number): TaskSegment => ({
  id,
  startDate: new Date(startDate),
  duration,
  status: "todo",
});

const createTask = (overrides: Partial<Task> & Pick<Task, "id" | "name" | "startDate" | "duration">): Task => ({
  id: overrides.id,
  name: overrides.name,
  startDate: overrides.startDate,
  duration: overrides.duration,
  dependencies: overrides.dependencies ?? [],
  status: overrides.status ?? "todo",
  groupId: overrides.groupId ?? "group-1",
  parentId: overrides.parentId ?? null,
  isParent: overrides.isParent ?? false,
  isMilestone: overrides.isMilestone,
  isCollapsed: overrides.isCollapsed ?? false,
  level: overrides.level ?? 0,
  order: overrides.order ?? 0,
  taskTypeId: overrides.taskTypeId,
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
  plannedDailyHours: overrides.plannedDailyHours,
});

describe("buildTaskRenderSegments", () => {
  it("keeps leaf tasks split by gaps between working dates", () => {
    const task = createTask({
      id: "leaf-task",
      name: "Leaf task",
      startDate: new Date("2026-04-03T00:00:00.000Z"),
      duration: 2,
      breakDates: ["2026-04-04", "2026-04-05"],
    });
    const segments = [createSegment("seg-leaf", "2026-04-03T00:00:00.000Z", 2)];

    const result = buildTaskRenderSegments(task, segments, []);

    expect(result).toHaveLength(2);
    expect(result.map((segment) => formatProjectDateKey(segment.startDate))).toEqual([
      "2026-04-03",
      "2026-04-06",
    ]);
    expect(result.map((segment) => segment.days)).toEqual([1, 1]);
  });

  it("renders parent epic as one continuous span from first to last child day", () => {
    const task = createTask({
      id: "parent-epic",
      name: "Parent epic",
      startDate: new Date("2026-04-03T00:00:00.000Z"),
      duration: 3,
      isParent: true,
      breakDates: ["2026-04-04", "2026-04-05"],
    });
    const segments = [createSegment("seg-parent", "2026-04-03T00:00:00.000Z", 3)];

    const result = buildTaskRenderSegments(task, segments, []);

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      segmentId: "seg-parent",
      days: 5,
    });
    expect(formatProjectDateKey(result[0].startDate)).toBe("2026-04-03");
    expect(formatProjectDateKey(result[0].endDate)).toBe("2026-04-07");
  });
});
