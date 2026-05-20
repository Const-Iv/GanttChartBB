import { describe, expect, it } from "vitest";

import { buildPeriodPlanningVisualPreview } from "@/lib/period-planning/visualPreview";
import type { PeriodPlanningPreview } from "@/lib/period-planning/types";
import type { ProjectSnapshot, Task } from "@/lib/types";

const makeTask = (overrides: Partial<Task>): Task => ({
  id: overrides.id ?? "task-1",
  name: overrides.name ?? "Task",
  startDate: overrides.startDate ?? new Date(2026, 4, 18),
  duration: overrides.duration ?? 1,
  dependencies: overrides.dependencies ?? [],
  status: overrides.status ?? "todo",
  groupId: overrides.groupId ?? "group-course",
  parentId: overrides.parentId ?? null,
  isParent: overrides.isParent ?? false,
  isCollapsed: overrides.isCollapsed ?? false,
  level: overrides.level ?? 0,
  order: overrides.order ?? 1,
  progress: overrides.progress ?? 0,
  assignedResources: overrides.assignedResources,
  plannedDailyHours: overrides.plannedDailyHours,
});

const snapshot: ProjectSnapshot = {
  projectName: "MBA",
  projectStartDate: new Date(2026, 4, 18),
  groups: [
    { id: "group-course", name: "Курс 3.1", color: "#facc15", isCollapsed: false, order: 1 },
    { id: "group-later", name: "Курс 4.1", color: "#38bdf8", isCollapsed: false, order: 2 },
  ],
  roles: [],
  taskTypes: [],
  workNorms: [],
  epicTemplates: [],
  resources: [
    {
      id: "res-dasha",
      firstName: "Dasha",
      lastName: "PM",
      roleId: null,
      color: "#111111",
      maxUnits: 40,
      hourlyRate: 100,
      isActive: true,
    },
    {
      id: "res-katya",
      firstName: "Katya",
      lastName: "Designer",
      roleId: null,
      color: "#222222",
      maxUnits: 40,
      hourlyRate: 100,
      isActive: true,
    },
  ],
  resourceRates: [],
  resourceLoads: [],
  resourcePayments: [],
  serviceExpenses: [],
  assignments: [],
  resourceCalendars: [],
  reportingPeriods: [],
  weeklyProfile: null,
  weeklyReportHistory: [],
  weeklyReportLineConfig: [],
  tasksData: [
    makeTask({
      id: "epic-1",
      name: "Эпик слайды",
      groupId: "group-course",
      isParent: true,
      level: 0,
      order: 1,
    }),
    makeTask({
      id: "task-period",
      name: "Слайды урока 3.1",
      groupId: "group-course",
      parentId: "epic-1",
      level: 1,
      order: 2,
      assignedResources: ["res-dasha"],
      plannedDailyHours: { "2026-05-20": 4 },
    }),
    makeTask({
      id: "task-future-driver",
      name: "Финальная проверка",
      groupId: "group-later",
      level: 0,
      order: 3,
      assignedResources: ["res-katya"],
      startDate: new Date(2026, 5, 1),
      plannedDailyHours: { "2026-06-01": 6 },
    }),
  ],
};

const preview: PeriodPlanningPreview = {
  previewHash: "hash",
  oldDeadline: "2026-06-10",
  newDeadline: "2026-06-13",
  calculationMode: "standard",
  calculationLineCount: 2,
  calculationIterationCount: 1,
  deadlineExplanation: {
    status: "extended",
    oldDeadline: "2026-06-10",
    newDeadline: "2026-06-13",
    deltaCalendarDays: 3,
    savedCalendarDays: 0,
    delayedCalendarDays: 3,
    recalculatedTaskCount: 2,
    movedEarlierCount: 0,
    movedLaterCount: 2,
    unchangedCount: 0,
    topEarlierTasks: [],
    topDelayedTasks: [],
    deadlineHolderTasks: [
      {
        taskId: "task-future-driver",
        taskName: "Финальная проверка",
        previousEndDate: "2026-06-10",
        nextEndDate: "2026-06-13",
        savedCalendarDays: 0,
        delayedCalendarDays: 3,
        scope: "full",
        taskStatus: "todo",
        workHours: 6,
        dependencyCount: 1,
        resourceName: "Katya Designer",
        explanation: "Держит новый хвост проекта.",
        reason: "Зависит от слайдов",
      },
    ],
  },
  decisionReview: { agreementText: "", items: [] },
  budgetDiagnostics: [],
  bottleneck: null,
  recommendations: [],
  warnings: [],
  taskChanges: [
    {
      taskId: "task-period",
      taskName: "Слайды урока 3.1",
      previousStartDate: "2026-05-19",
      previousEndDate: "2026-05-20",
      nextStartDate: "2026-05-20",
      nextEndDate: "2026-05-21",
      scope: "full",
      taskStatus: "todo",
      workHours: 4,
      dependencyCount: 0,
      resourceName: "Dasha PM",
      reason: "Пересчитана задача целиком",
    },
    {
      taskId: "task-future-driver",
      taskName: "Финальная проверка",
      previousStartDate: "2026-06-01",
      previousEndDate: "2026-06-10",
      nextStartDate: "2026-06-04",
      nextEndDate: "2026-06-13",
      scope: "full",
      taskStatus: "todo",
      workHours: 6,
      dependencyCount: 1,
      resourceName: "Katya Designer",
      reason: "Пересчитана задача целиком",
    },
  ],
  application: {
    afterProjectState: {
      ...snapshot,
      tasksData: [
        makeTask({
          id: "epic-1",
          name: "Эпик слайды",
          groupId: "group-course",
          isParent: true,
          level: 0,
          order: 1,
        }),
        makeTask({
          id: "task-period",
          name: "Слайды урока 3.1",
          groupId: "group-course",
          parentId: "epic-1",
          level: 1,
          order: 2,
          assignedResources: ["res-dasha"],
          plannedDailyHours: { "2026-05-20": 4 },
        }),
        makeTask({
          id: "task-future-driver",
          name: "Финальная проверка",
          groupId: "group-later",
          level: 0,
          order: 3,
          assignedResources: ["res-katya"],
          startDate: new Date(2026, 5, 4),
          plannedDailyHours: { "2026-06-04": 6 },
        }),
      ],
    },
    changedTaskIds: ["task-period", "task-future-driver"],
    manifest: {
      previewHash: "hash",
      request: {
        kind: "week",
        range: {
          kind: "week",
          id: "week-1",
          label: "20-26 мая",
          startDate: "2026-05-20",
          endDate: "2026-05-26",
        },
        freezeMode: "boundary",
        freezeBoundary: "2026-05-20",
        budgetRows: [],
        availabilityDrafts: [],
      },
      inputHash: "input-hash",
      scheduleHash: "schedule-hash",
      budgetConstraints: [],
      generatedAt: "2026-05-20T00:00:00.000Z",
    },
  },
  applyAllowed: true,
  applyBlockedReason: null,
  blockingErrors: [],
};

describe("buildPeriodPlanningVisualPreview", () => {
  it("auto-focuses tasks that touch the selected period and keeps deadline drivers separate", () => {
    const model = buildPeriodPlanningVisualPreview({
      snapshot,
      preview,
      request: {
        kind: "week",
        range: {
          kind: "week",
          id: "week-1",
          label: "20-26 мая",
          startDate: "2026-05-20",
          endDate: "2026-05-26",
        },
        freezeMode: "boundary",
        freezeBoundary: "2026-05-20",
        budgetRows: [],
        availabilityDrafts: [],
      },
    });

    expect(model.autoVisibleTaskIds).toEqual(["task-period"]);
    expect(model.rows.map((row) => row.taskId)).toEqual(["task-period", "task-future-driver"]);
    expect(model.rows.find((row) => row.taskId === "task-period")).toMatchObject({
      isAutoVisible: true,
      groupName: "Курс 3.1",
      parentName: "Эпик слайды",
      resourceName: "Dasha PM",
    });
    expect(model.rows.find((row) => row.taskId === "task-future-driver")?.isAutoVisible).toBe(false);
    expect(model.deadlineDrivers.map((driver) => driver.taskId)).toEqual(["task-future-driver"]);
    expect(model.groupOptions.map((group) => group.label)).toEqual(["Курс 3.1", "Курс 4.1"]);
    expect(model.resourceOptions.map((resource) => resource.label)).toEqual(["Dasha PM", "Katya Designer"]);
    expect(model.resourceLoadRows).toEqual([
      { resourceName: "Dasha PM", taskCount: 1, workHours: 4, isAutoVisible: true },
    ]);
  });
});
