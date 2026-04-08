import { describe, expect, it } from "vitest";

import { buildProjectRollupFromTasks } from "@/lib/schedule/recalculateProject";
import { formatDateKey } from "@/lib/schedule/dates";
import type { Task } from "@/lib/types";
import { applyTimeDoctorActualWindow } from "@/lib/import/timeDoctorActualWindow";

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
  isMilestone: overrides.isMilestone ?? false,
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
  actualStart: overrides.actualStart ?? null,
  actualFinish: overrides.actualFinish ?? null,
  earlyStart: overrides.earlyStart,
  earlyFinish: overrides.earlyFinish,
  lateStart: overrides.lateStart,
  lateFinish: overrides.lateFinish,
  float: overrides.float,
  isCritical: overrides.isCritical,
  segments: overrides.segments?.map(segment => ({
    ...segment,
    startDate: new Date(segment.startDate),
  })),
});

describe("timeDoctorActualWindow", () => {
  it("keeps planned schedule intact when factual TD dates arrive for an existing task", () => {
    const plannedTask = makeTask({
      id: "task-existing",
      name: "Existing task",
      startDate: new Date("2026-04-20T00:00:00.000Z"),
      duration: 4,
      constraintDate: new Date("2026-04-20T00:00:00.000Z"),
      breakDates: ["2026-04-22"],
      manualWorkingDates: ["2026-04-25"],
      earlyFinish: new Date("2026-04-24T00:00:00.000Z"),
    });
    const plannedDeadline = buildProjectRollupFromTasks([plannedTask]).deadlineDate?.toISOString();

    const updatedTask = applyTimeDoctorActualWindow(plannedTask, ["2026-05-19", "2026-05-11", "2026-05-12"]);

    expect(updatedTask.startDate.toISOString()).toBe(plannedTask.startDate.toISOString());
    expect(updatedTask.duration).toBe(plannedTask.duration);
    expect(updatedTask.constraintDate?.toISOString()).toBe(plannedTask.constraintDate?.toISOString());
    expect(updatedTask.breakDates).toEqual(plannedTask.breakDates);
    expect(updatedTask.manualWorkingDates).toEqual(plannedTask.manualWorkingDates);
    expect(formatDateKey(updatedTask.actualStart!)).toBe("2026-05-11");
    expect(formatDateKey(updatedTask.actualFinish!)).toBe("2026-05-19");
    expect(buildProjectRollupFromTasks([updatedTask]).deadlineDate?.toISOString()).toBe(plannedDeadline);
  });

  it("preserves explicit null actualFinish for reopened completed tasks", () => {
    const reopenedTask = makeTask({
      id: "task-reopened",
      name: "Reopened task",
      startDate: new Date("2026-04-20T00:00:00.000Z"),
      duration: 2,
      status: "in-progress",
      actualStart: new Date("2026-04-20T00:00:00.000Z"),
      actualFinish: null,
    });

    const updatedTask = applyTimeDoctorActualWindow(reopenedTask, ["2026-05-19", "2026-05-18"], {
      preserveNullActualFinish: true,
    });

    expect(formatDateKey(updatedTask.actualStart!)).toBe("2026-05-18");
    expect(updatedTask.actualFinish).toBeNull();
  });
});
