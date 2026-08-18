import { describe, expect, it } from "vitest";

import { buildTimeDoctorProgressForecast } from "@/lib/import/timeDoctorProgressForecast";
import type {
  TimeDoctorCompletedConflict,
  TimeDoctorImportDecisionItem,
  TimeDoctorImportPreview,
} from "@/lib/import/timeDoctorImportPlanner";
import type { Task } from "@/lib/types";

const createTask = (id: string, progress: number, work: number, status: Task["status"] = "todo"): Task => ({
  id,
  name: id,
  startDate: new Date("2026-08-18T00:00:00"),
  duration: 1,
  dependencies: [],
  status,
  groupId: "group-1",
  parentId: null,
  isParent: false,
  isCollapsed: false,
  level: 0,
  order: 0,
  work,
  progress,
});

const createDecision = (rowNumber: number): TimeDoctorImportDecisionItem => {
  const dateKey = `2026-08-${String(rowNumber).padStart(2, "0")}`;
  return ({
  id: `decision-${rowNumber}`,
  targetIdentityKey: "MBA RUS|Новая задача|resource-1",
  sourceTaskName: "Новая задача",
  effectiveTaskName: "Новая задача",
  newTaskName: "Новая задача",
  taskRuleMatch: null,
  resourceId: "resource-1",
  resourceName: "Анна Иванова",
  sourceProjectName: "MBA RUS",
  isForeignProject: false,
  incomingDaily: { [dateKey]: 1 },
  sourceRows: [{ sourceRowId: `row-${rowNumber}`, rowNumber, dateKey, hours: 1 }],
  dateKeys: [dateKey],
  totalHours: 1,
  selectedTargetTaskId: null,
  selectedCatalogTaskTypeId: null,
  createNewTaskConfirmed: true,
  targetCandidates: [],
  include: true,
  canOverride: true,
  autoSkipKind: null,
  autoSkipReason: null,
  collisionPolicy: null,
  groupNameHint: "Импорт",
  completionAction: "none",
  });
};

const createPreview = (decisions: TimeDoctorImportDecisionItem[]): TimeDoctorImportPreview => ({
  fileName: "td.csv",
  rawCsvText: "",
  columnOverrides: {},
  availableColumns: [],
  columnResolutions: [],
  columnIssues: [],
  hasBlockingColumnIssues: false,
  decisions,
  blocked: [],
  newResources: [],
  tasksSnapshot: [],
  assignmentsSnapshot: [],
  groupsSnapshot: [{ id: "group-1", name: "Импорт", color: "#000", isCollapsed: false, order: 0 }],
  resourcesSnapshot: [],
  taskPassportsSnapshot: {},
});

describe("buildTimeDoctorProgressForecast", () => {
  it("counts 28 rows for one new target as one task with the full planned work", () => {
    const preview = createPreview(Array.from({ length: 28 }, (_, index) => createDecision(index + 1)));
    const forecast = buildTimeDoctorProgressForecast({
      preview,
      completedConflicts: [],
      tasks: [createTask("done", 100, 28, "done")],
      taskTypes: [],
      workNorms: [],
    });

    expect(forecast).toMatchObject({
      beforePercent: 100,
      afterPercent: 50,
      deltaPercent: -50,
    });
    expect(forecast.newTasks).toHaveLength(1);
    expect(forecast.newTasks[0].name).toBe("Новая задача");
  });

  it("applies reopen progress and lists the task as the reason", () => {
    const doneTask = createTask("done-task", 100, 20, "done");
    const conflict: TimeDoctorCompletedConflict = {
      key: "conflict-1",
      taskId: doneTask.id,
      taskName: doneTask.name,
      resourceId: "resource-1",
      resourceName: "Анна Иванова",
      groupName: "Импорт",
      dateKeys: ["2026-08-18"],
      totalHours: 10,
      addedDaily: { "2026-08-18": 10 },
      mergedDaily: { "2026-08-18": 10 },
      mergedActualHours: 10,
      resolution: "reopen",
      planHours: 20,
      actualHoursBefore: 0,
      appliedSourceRows: [],
    };

    const forecast = buildTimeDoctorProgressForecast({
      preview: createPreview([]),
      completedConflicts: [conflict],
      tasks: [doneTask],
      taskTypes: [],
      workNorms: [],
    });

    expect(forecast.afterPercent).toBe(50);
    expect(forecast.deltaPercent).toBe(-50);
    expect(forecast.reopenedTasks).toEqual([{ id: doneTask.id, name: doneTask.name }]);
  });

  it("preserves progress for an hours-only update of an existing active task", () => {
    const task = createTask("existing-task", 0, 10, "todo");
    const decision = {
      ...createDecision(18),
      sourceTaskName: task.name,
      effectiveTaskName: task.name,
      newTaskName: task.name,
      selectedTargetTaskId: task.id,
      createNewTaskConfirmed: false,
      incomingDaily: { "2026-08-18": 5 },
      sourceRows: [{ sourceRowId: "row-18", rowNumber: 18, dateKey: "2026-08-18", hours: 5 }],
      dateKeys: ["2026-08-18"],
      totalHours: 5,
    };
    const preview = {
      ...createPreview([decision]),
      tasksSnapshot: [task],
    };

    const forecast = buildTimeDoctorProgressForecast({
      preview,
      completedConflicts: [],
      tasks: [task],
      taskTypes: [],
      workNorms: [],
    });

    expect(forecast.beforePercent).toBe(0);
    expect(forecast.afterPercent).toBe(0);
    expect(forecast.deltaPercent).toBe(0);
  });

  it("lists only unique zero-percent new tasks and unique reopened tasks as reasons", () => {
    const doneNewDecision = { ...createDecision(18), completionAction: "mark-done" as const };
    const doneTask = createTask("done-task", 100, 20, "done");
    const conflict: TimeDoctorCompletedConflict = {
      key: "conflict-1",
      taskId: doneTask.id,
      taskName: doneTask.name,
      resourceId: "resource-1",
      resourceName: "Анна Иванова",
      groupName: "Импорт",
      dateKeys: ["2026-08-18"],
      totalHours: 10,
      addedDaily: { "2026-08-18": 10 },
      mergedDaily: { "2026-08-18": 10 },
      mergedActualHours: 10,
      resolution: "reopen",
      planHours: 20,
      actualHoursBefore: 0,
      appliedSourceRows: [],
    };

    const forecast = buildTimeDoctorProgressForecast({
      preview: createPreview([doneNewDecision]),
      completedConflicts: [conflict, { ...conflict, key: "conflict-2" }],
      tasks: [doneTask],
      taskTypes: [],
      workNorms: [],
    });

    expect(forecast.newTasks).toEqual([]);
    expect(forecast.reopenedTasks).toEqual([{ id: doneTask.id, name: doneTask.name }]);
  });
});
