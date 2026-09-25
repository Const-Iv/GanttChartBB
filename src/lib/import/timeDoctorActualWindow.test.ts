import { describe, expect, it } from "vitest";

import { buildProjectRollupFromTasks } from "@/lib/schedule/recalculateProject";
import { formatDateKey } from "@/lib/schedule/dates";
import { formatProjectDateKey } from "@/lib/schedule/projectTimeZone";
import type { Task, TaskAssignment } from "@/lib/types";
import {
  applyTimeDoctorActualSegments,
  applyTimeDoctorActualWindow,
  collectTaskActualDaily,
  normalizeTimeDoctorActualSegmentDates,
  normalizeTimeDoctorActualTaskSchedule,
} from "@/lib/import/timeDoctorActualWindow";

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
  constraintMetadata: overrides.constraintMetadata,
  planningHistory: overrides.planningHistory,
  plannedDailyHours: overrides.plannedDailyHours,
  remainingHours: overrides.remainingHours,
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

  it("uses actualDaily as the authoritative task segment profile for Time Doctor imports", () => {
    const task = makeTask({
      id: "task-existing",
      name: "Existing task",
      startDate: new Date("2026-05-10T00:00:00.000Z"),
      duration: 1,
      work: 3,
      constraintType: "ASAP",
      constraintDate: null,
    });

    const updatedTask = applyTimeDoctorActualSegments(task, {
      "2026-05-10": 1,
      "2026-05-11": 1,
      "2026-05-13": 1,
    });

    expect(formatDateKey(updatedTask.startDate)).toBe("2026-05-10");
    expect(updatedTask.duration).toBe(3);
    expect(updatedTask.breakDates).toEqual(["2026-05-12"]);
    expect(updatedTask.manualWorkingDates).toEqual(["2026-05-10"]);
    expect(updatedTask.constraintType).toBe("MSO");
    expect(formatDateKey(updatedTask.constraintDate!)).toBe("2026-05-10");
    expect(formatDateKey(updatedTask.actualStart!)).toBe("2026-05-10");
    expect(formatDateKey(updatedTask.actualFinish!)).toBe("2026-05-13");
    expect(updatedTask.segments?.map(segment => formatDateKey(segment.startDate))).toEqual([
      "2026-05-10",
      "2026-05-11",
      "2026-05-13",
    ]);
    expect(updatedTask.segments?.map(segment => segment.duration)).toEqual([1, 1, 1]);
    expect(updatedTask.segments?.map(segment => segment.loadHours)).toEqual([1, 1, 1]);
  });

  it("sums actualDaily by task so Gantt segments match the same task-level fact used by load and budget", () => {
    const assignments: TaskAssignment[] = [
      {
        taskId: "task-existing",
        resourceId: "resource-1",
        units: 100,
        actualHours: 2,
        actualDaily: {
          "2026-05-10": 1,
          "2026-05-11": 1,
        },
      },
      {
        taskId: "task-existing",
        resourceId: "resource-2",
        units: 100,
        actualHours: 1,
        actualDaily: {
          "2026-05-11": 1,
        },
      },
      {
        taskId: "other-task",
        resourceId: "resource-1",
        units: 100,
        actualHours: 4,
        actualDaily: {
          "2026-05-13": 4,
        },
      },
    ];

    expect(collectTaskActualDaily("task-existing", assignments)).toEqual({
      "2026-05-10": 1,
      "2026-05-11": 2,
    });
  });

  it("marks actual segments done when the imported task is completed", () => {
    const task = makeTask({
      id: "task-done",
      name: "Done task",
      startDate: new Date("2026-05-11T00:00:00.000Z"),
      duration: 1,
      status: "done",
      progress: 100,
    });

    const updatedTask = applyTimeDoctorActualSegments(task, {
      "2026-05-11": 1,
      "2026-05-13": 1,
    });

    expect(updatedTask.segments?.map(segment => segment.status)).toEqual(["done", "done"]);
  });

  it("uses durable calendar dates for Time Doctor actual segments", () => {
    const task = makeTask({
      id: "task-durable",
      name: "Durable task",
      startDate: new Date("2026-05-01T00:00:00.000Z"),
      duration: 1,
    });

    const updatedTask = applyTimeDoctorActualSegments(task, {
      "2026-05-04": 1,
    });

    expect(formatProjectDateKey(updatedTask.startDate)).toBe("2026-05-04");
    expect(formatProjectDateKey(updatedTask.actualStart!)).toBe("2026-05-04");
    expect(updatedTask.segments?.map(segment => formatProjectDateKey(segment.startDate))).toEqual(["2026-05-04"]);
    expect(updatedTask.segments?.[0]?.startDate.toISOString()).toBe("2026-05-04T12:00:00.000Z");
  });

  it("repairs persisted Time Doctor actual segments from their date-key id", () => {
    const normalized = normalizeTimeDoctorActualSegmentDates([
      {
        id: "segment-task-durable-actual-2026-05-04",
        startDate: new Date("2026-05-03T19:00:00.000Z"),
        duration: 1,
        status: "in-progress",
      },
    ]);

    expect(normalized?.map(segment => formatProjectDateKey(segment.startDate))).toEqual(["2026-05-04"]);
    expect(normalized?.[0]?.startDate.toISOString()).toBe("2026-05-04T12:00:00.000Z");
  });

  it("preserves a replanned future and completed history when new actual work is imported", () => {
    const task = makeTask({ id: "replanned", name: "Replanned", startDate: new Date("2026-08-03T12:00:00.000Z"), duration: 2,
      status: "in-progress", constraintType: "MSO",
      constraintDate: new Date("2026-09-09T12:00:00.000Z"),
      constraintMetadata: { version: 1, kind: "external", origin: "owner", reason: "Event" },
      planningHistory: { version: 1, activeFrom: "2026-09-09", beforeReplan: { work: 10 } },
      plannedDailyHours: { "2026-09-09": 4 }, remainingHours: 4,
      segments: [{ id: "done", startDate: new Date("2026-08-03T12:00:00.000Z"), duration: 1, status: "done", loadHours: 2 },
        { id: "future", startDate: new Date("2026-09-09T12:00:00.000Z"), duration: 1, status: "todo", loadHours: 4 }],
    });
    const result = applyTimeDoctorActualSegments(task, { "2026-08-03": 2, "2026-09-08": 1 });
    for (const key of ["segments", "plannedDailyHours", "planningHistory", "constraintMetadata", "constraintDate", "remainingHours", "work", "progress"] as const) {
      expect(result[key]).toEqual(task[key]);
    }
    expect(formatProjectDateKey(result.actualFinish!)).toBe("2026-09-08");
  });

  it("repairs the task schedule window before canonical sync can rebuild Time Doctor actual segments", () => {
    const task = makeTask({
      id: "task-durable",
      name: "Durable task",
      startDate: new Date("2026-05-03T19:00:00.000Z"),
      duration: 1,
      constraintType: "MSO",
      constraintDate: new Date("2026-05-03T19:00:00.000Z"),
      segments: [
        {
          id: "segment-task-durable-actual-2026-05-04",
          startDate: new Date("2026-05-03T19:00:00.000Z"),
          duration: 1,
          status: "in-progress",
          loadHours: 1,
        },
      ],
    });

    const normalized = normalizeTimeDoctorActualTaskSchedule(task);

    expect(formatProjectDateKey(normalized.startDate)).toBe("2026-05-04");
    expect(normalized.duration).toBe(1);
    // An unclassified legacy obligation is not rewritten by actual-date repair.
    expect(normalized.constraintDate).toEqual(task.constraintDate);
    expect(formatProjectDateKey(normalized.actualStart!)).toBe("2026-05-04");
    expect(normalized.segments?.map(segment => segment.id)).toEqual(["segment-task-durable-actual-2026-05-04"]);
    expect(normalized.segments?.map(segment => formatProjectDateKey(segment.startDate))).toEqual(["2026-05-04"]);
  });

  it("ignores invalid and zero daily values when deriving actual segments and window", () => {
    const task = makeTask({
      id: "task-filtered",
      name: "Filtered task",
      startDate: new Date("2026-05-11T00:00:00.000Z"),
      duration: 1,
    });

    const updatedTask = applyTimeDoctorActualSegments(task, {
      "2026-05-12": 0,
      "2026-05-13": 1,
      broken: 2,
    });

    expect(formatProjectDateKey(updatedTask.actualStart!)).toBe("2026-05-13");
    expect(formatProjectDateKey(updatedTask.actualFinish!)).toBe("2026-05-13");
    expect(updatedTask.segments?.map(segment => formatProjectDateKey(segment.startDate))).toEqual(["2026-05-13"]);
  });
});
