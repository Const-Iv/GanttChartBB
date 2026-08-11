import { describe, expect, it } from "vitest";

import { buildBottleneckAnalysis } from "@/lib/analytics/bottleneck";
import { calculateSchedule } from "@/lib/schedule/calculateSchedule";
import type {
  ReportingPeriod,
  Resource,
  ResourceCalendar,
  Task,
  TaskAssignment,
} from "@/lib/types";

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
  order: overrides.order ?? 1,
  taskTypeId: overrides.taskTypeId ?? null,
  workUnits: overrides.workUnits ?? 1,
  work: overrides.work ?? 0,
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

const makeResource = (overrides: Partial<Resource> & Pick<Resource, "id">): Resource => ({
  id: overrides.id,
  firstName: overrides.firstName ?? "Иван",
  lastName: overrides.lastName ?? "Иванов",
  nickname: overrides.nickname ?? "",
  roleId: overrides.roleId ?? null,
  color: overrides.color ?? "#000000",
  maxUnits: overrides.maxUnits ?? 10,
  hourlyRate: overrides.hourlyRate ?? 100,
  isActive: overrides.isActive ?? true,
});

const makeCalendar = (
  resourceId: string,
  workingDays: number[] = [1, 2, 3, 4, 5]
): ResourceCalendar => ({
  resourceId,
  workingDays,
  workingHoursPerDay: 0,
  exceptions: [],
});

const toDailyMap = (input: Record<string, Record<string, number>>) => {
  const map = new Map<string, Record<string, number>>();
  Object.entries(input).forEach(([resourceId, byDate]) => {
    map.set(resourceId, { ...byDate });
  });
  return map;
};

const toTaskResourceLoadMap = (
  input: Record<string, Record<string, Record<string, number>>>
): Map<string, Map<string, Record<string, number>>> => {
  const map = new Map<string, Map<string, Record<string, number>>>();
  Object.entries(input).forEach(([taskId, byResource]) => {
    const perResource = new Map<string, Record<string, number>>();
    Object.entries(byResource).forEach(([resourceId, byDate]) => {
      perResource.set(resourceId, { ...byDate });
    });
    map.set(taskId, perResource);
  });
  return map;
};

const reportingPeriods: ReportingPeriod[] = [
  {
    id: "week-1",
    kind: "week",
    label: "Неделя 1",
    startDate: new Date("2026-02-02T00:00:00"),
    endDate: new Date("2026-02-08T00:00:00"),
    order: 1,
    parentId: "cycle-1",
  },
  {
    id: "week-2",
    kind: "week",
    label: "Неделя 2",
    startDate: new Date("2026-02-09T00:00:00"),
    endDate: new Date("2026-02-15T00:00:00"),
    order: 2,
    parentId: "cycle-1",
  },
  {
    id: "cycle-1",
    kind: "cycle",
    label: "Цикл 1",
    startDate: new Date("2026-02-02T00:00:00"),
    endDate: new Date("2026-03-01T00:00:00"),
    order: 1,
    parentId: "quarter-1",
  },
];

describe("buildBottleneckAnalysis", () => {
  it("считает CP% как часы на CP / емкость окна CP и допускает >100%", () => {
    const resource = makeResource({ id: "res-1", maxUnits: 10, firstName: "Петр", lastName: "Палыч" });
    const task = makeTask({
      id: "task-cp",
      name: "CP Task",
      startDate: new Date("2026-02-10T00:00:00"),
      duration: 1,
      work: 3,
      isCritical: true,
      assignedResources: ["res-1"],
    });
    const assignments: TaskAssignment[] = [
      { taskId: "task-cp", resourceId: "res-1", units: 100, actualHours: 0 },
    ];

    const result = buildBottleneckAnalysis({
      mode: "hybrid_forecast",
      pastPeriodKind: "week",
      selectedPastPeriodId: "week-1",
      reportingPeriods,
      analyticsIntervalStart: new Date("2026-02-10T00:00:00"),
      analyticsIntervalEnd: new Date("2026-02-10T00:00:00"),
      tasks: [task],
      tasksForSchedule: [task],
      assignments,
      resources: [resource],
      resourceCalendars: [makeCalendar(resource.id)],
      resourceLoads: [],
      projectStartDate: new Date("2026-02-01T00:00:00"),
      projectDeadline: new Date("2026-02-20T00:00:00"),
      resourceLoadMap: toDailyMap({ "res-1": { "2026-02-10": 3 } }),
      taskResourceLoadMap: toTaskResourceLoadMap({ "task-cp": { "res-1": { "2026-02-10": 3 } } }),
      resourceActualDailyMap: toDailyMap({ "res-1": {} }),
      now: new Date("2026-02-12T00:00:00"),
      getTaskWorkHours: (inputTask) => inputTask.work || 0,
    });

    expect(result.cpRows).toHaveLength(1);
    expect(result.cpRows[0].cpHours).toBe(3);
    expect(result.cpRows[0].capacityHours).toBe(2);
    expect(result.cpRows[0].cpLoadPercent).toBe(150);
  });

  it("считает backlog дней по remaining hours и средней доступной емкости", () => {
    const resource = makeResource({ id: "res-1", maxUnits: 6 });
    const task = makeTask({
      id: "task-backlog",
      name: "Backlog Task",
      startDate: new Date("2026-02-10T00:00:00"),
      duration: 3,
      work: 10,
      assignedResources: ["res-1"],
    });
    const assignments: TaskAssignment[] = [
      {
        taskId: "task-backlog",
        resourceId: "res-1",
        units: 100,
        actualHours: 4,
        actualDaily: { "2026-02-10": 4 },
      },
    ];

    const result = buildBottleneckAnalysis({
      mode: "hybrid_forecast",
      pastPeriodKind: "week",
      selectedPastPeriodId: "week-1",
      reportingPeriods,
      analyticsIntervalStart: new Date("2026-02-10T00:00:00"),
      analyticsIntervalEnd: new Date("2026-02-14T00:00:00"),
      tasks: [task],
      tasksForSchedule: [task],
      assignments,
      resources: [resource],
      resourceCalendars: [makeCalendar(resource.id, [1, 3, 5])],
      resourceLoads: [],
      projectStartDate: new Date("2026-02-01T00:00:00"),
      projectDeadline: new Date("2026-02-14T00:00:00"),
      resourceLoadMap: toDailyMap({ "res-1": {} }),
      taskResourceLoadMap: toTaskResourceLoadMap({}),
      resourceActualDailyMap: toDailyMap({ "res-1": { "2026-02-10": 4 } }),
      now: new Date("2026-02-10T00:00:00"),
      getTaskWorkHours: (inputTask) => inputTask.work || 0,
    });

    expect(result.backlogRows).toHaveLength(1);
    expect(result.backlogRows[0].remainingHours).toBe(6);
    expect(result.backlogRows[0].avgAvailableHoursPerDay).toBe(2);
    expect(result.backlogRows[0].backlogDays).toBe(3);
  });

  it("ранжирует Top-3 по сдвигу дедлайна и затем по taskWorkHours", () => {
    const resource = makeResource({ id: "res-1", maxUnits: 10 });
    const task1 = makeTask({
      id: "task-1",
      name: "Critical A",
      startDate: new Date("2026-01-05T00:00:00"),
      duration: 5,
      work: 10,
      isCritical: true,
      order: 1,
      assignedResources: ["res-1"],
    });
    const task2 = makeTask({
      id: "task-2",
      name: "Critical B",
      startDate: new Date("2026-01-05T00:00:00"),
      duration: 5,
      work: 4,
      isCritical: true,
      order: 2,
      assignedResources: ["res-1"],
    });
    const baseline = calculateSchedule([task1, task2].map((task) => ({ ...task })), new Date("2026-01-05T00:00:00"));
    const baselineDeadline = new Date(
      Math.max(...baseline.map((task) => (task.earlyFinish ? task.earlyFinish.getTime() : task.startDate.getTime())))
    );

    const result = buildBottleneckAnalysis({
      mode: "hybrid_forecast",
      pastPeriodKind: "week",
      selectedPastPeriodId: "week-1",
      reportingPeriods,
      analyticsIntervalStart: new Date("2026-01-05T00:00:00"),
      analyticsIntervalEnd: new Date("2026-01-30T00:00:00"),
      tasks: [task1, task2],
      tasksForSchedule: [task1, task2],
      assignments: [
        { taskId: "task-1", resourceId: "res-1", units: 100, actualHours: 0 },
        { taskId: "task-2", resourceId: "res-1", units: 100, actualHours: 0 },
      ],
      resources: [resource],
      resourceCalendars: [makeCalendar(resource.id)],
      resourceLoads: [],
      projectStartDate: new Date("2026-01-05T00:00:00"),
      projectDeadline: baselineDeadline,
      resourceLoadMap: toDailyMap({ "res-1": {} }),
      taskResourceLoadMap: toTaskResourceLoadMap({}),
      resourceActualDailyMap: toDailyMap({ "res-1": {} }),
      now: new Date("2026-02-12T00:00:00"),
      getTaskWorkHours: (inputTask) => inputTask.work || 0,
    });

    expect(result.deadlineImpactRows).toHaveLength(2);
    expect(result.deadlineImpactRows[0].taskId).toBe("task-1");
    expect(result.deadlineImpactRows[0].deadlineShiftDays).toBeGreaterThan(0);
    expect(result.deadlineImpactRows[1].taskId).toBe("task-2");
  });

  it("строит Top-3 deadline-impact для большого критического пути без неограниченных пересчетов CPM", () => {
    const resource = makeResource({ id: "res-1", maxUnits: 40 });
    const projectStartDate = new Date("2026-01-05T00:00:00");
    const tasks = Array.from({ length: 260 }, (_, index) =>
      makeTask({
        id: `critical-${index + 1}`,
        name: `Critical ${index + 1}`,
        startDate: projectStartDate,
        duration: 120,
        work: index + 1,
        isCritical: true,
        order: index + 1,
        assignedResources: ["res-1"],
      })
    );
    const baseline = calculateSchedule(tasks.map((task) => ({ ...task })), projectStartDate);
    const baselineDeadline = new Date(
      Math.max(...baseline.map((task) => (task.earlyFinish ? task.earlyFinish.getTime() : task.startDate.getTime())))
    );

    const startedAt = Date.now();
    const result = buildBottleneckAnalysis({
      mode: "hybrid_forecast",
      pastPeriodKind: "week",
      selectedPastPeriodId: "week-1",
      reportingPeriods,
      analyticsIntervalStart: projectStartDate,
      analyticsIntervalEnd: baselineDeadline,
      tasks,
      tasksForSchedule: tasks,
      assignments: [],
      resources: [resource],
      resourceCalendars: [makeCalendar(resource.id)],
      resourceLoads: [],
      projectStartDate,
      projectDeadline: baselineDeadline,
      resourceLoadMap: toDailyMap({ "res-1": {} }),
      taskResourceLoadMap: toTaskResourceLoadMap({}),
      resourceActualDailyMap: toDailyMap({ "res-1": {} }),
      now: new Date("2026-02-12T00:00:00"),
      getTaskWorkHours: (inputTask) => inputTask.work || 0,
    });
    const elapsedMs = Date.now() - startedAt;

    expect(elapsedMs).toBeLessThan(1_000);
    expect(result.deadlineImpactRows.map((row) => row.taskId)).toEqual([
      "critical-260",
      "critical-259",
      "critical-258",
    ]);
    expect(result.deadlineImpactRows.every((row) => row.deadlineShiftDays > 0)).toBe(true);
  });

  it("в режиме past_fact скрывает backlog/top3 и берет heatmap только из факта", () => {
    const resource = makeResource({ id: "res-1", maxUnits: 10 });

    const result = buildBottleneckAnalysis({
      mode: "past_fact",
      pastPeriodKind: "week",
      selectedPastPeriodId: "week-1",
      reportingPeriods,
      analyticsIntervalStart: new Date("2026-02-02T00:00:00"),
      analyticsIntervalEnd: new Date("2026-02-15T00:00:00"),
      tasks: [],
      tasksForSchedule: [],
      assignments: [],
      resources: [resource],
      resourceCalendars: [makeCalendar(resource.id)],
      resourceLoads: [],
      projectStartDate: new Date("2026-02-01T00:00:00"),
      projectDeadline: new Date("2026-02-20T00:00:00"),
      resourceLoadMap: toDailyMap({ "res-1": { "2026-02-04": 9 } }),
      taskResourceLoadMap: toTaskResourceLoadMap({}),
      resourceActualDailyMap: toDailyMap({ "res-1": { "2026-02-04": 2 } }),
      now: new Date("2026-02-12T00:00:00"),
    });

    expect(result.backlogRows).toHaveLength(0);
    expect(result.deadlineImpactRows).toHaveLength(0);
    expect(result.heatmapColumns).toHaveLength(1);
    expect(result.heatmapColumns[0].periodId).toBe("week-1");
    expect(result.heatmapRows[0].cells[0].hours).toBe(2);
  });

  it("включает вторник в каноническую отчетную неделю UTC+3", () => {
    const resource = makeResource({ id: "res-1", maxUnits: 10 });
    const canonicalWeek: ReportingPeriod = {
      id: "reporting-week-2026-04-01",
      kind: "week",
      label: "ОГ 26/27 · 1.1.1",
      startDate: new Date("2026-03-31T21:00:00.000Z"),
      endDate: new Date("2026-04-06T21:00:00.000Z"),
      order: 1,
      parentId: "reporting-cycle-2026-04-01",
    };

    const result = buildBottleneckAnalysis({
      mode: "past_fact",
      pastPeriodKind: "week",
      selectedPastPeriodId: canonicalWeek.id,
      reportingPeriods: [canonicalWeek],
      analyticsIntervalStart: new Date("2026-04-01T00:00:00"),
      analyticsIntervalEnd: new Date("2026-04-07T00:00:00"),
      tasks: [],
      tasksForSchedule: [],
      assignments: [],
      resources: [resource],
      resourceCalendars: [makeCalendar(resource.id)],
      resourceLoads: [],
      projectStartDate: new Date("2026-04-01T00:00:00"),
      projectDeadline: new Date("2026-04-30T00:00:00"),
      resourceLoadMap: toDailyMap({}),
      taskResourceLoadMap: toTaskResourceLoadMap({}),
      resourceActualDailyMap: toDailyMap({ "res-1": { "2026-04-07": 7 } }),
      now: new Date("2026-04-08T00:00:00"),
    });

    expect(result.heatmapRows[0].cells[0].hours).toBe(7);
  });

  it("в hybrid режиме применяет границу факт/план по выбранному прошлому периоду", () => {
    const resource = makeResource({ id: "res-1", maxUnits: 10 });

    const result = buildBottleneckAnalysis({
      mode: "hybrid_forecast",
      pastPeriodKind: "week",
      selectedPastPeriodId: "week-1",
      reportingPeriods,
      analyticsIntervalStart: new Date("2026-02-02T00:00:00"),
      analyticsIntervalEnd: new Date("2026-02-15T00:00:00"),
      tasks: [],
      tasksForSchedule: [],
      assignments: [],
      resources: [resource],
      resourceCalendars: [makeCalendar(resource.id)],
      resourceLoads: [],
      projectStartDate: new Date("2026-02-01T00:00:00"),
      projectDeadline: new Date("2026-02-20T00:00:00"),
      resourceLoadMap: toDailyMap({
        "res-1": {
          "2026-02-04": 1,
          "2026-02-11": 3,
        },
      }),
      taskResourceLoadMap: toTaskResourceLoadMap({}),
      resourceActualDailyMap: toDailyMap({
        "res-1": {
          "2026-02-04": 2,
          "2026-02-11": 5,
        },
      }),
      now: new Date("2026-02-10T00:00:00"),
    });

    expect(result.heatmapColumns).toHaveLength(2);
    expect(result.heatmapRows[0].cells[0].hours).toBe(2);
    expect(result.heatmapRows[0].cells[1].hours).toBe(3);
  });
});
