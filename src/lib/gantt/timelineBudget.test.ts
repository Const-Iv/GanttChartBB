import { describe, expect, it } from "vitest";

import { buildTimelineBudgetModel } from "@/lib/gantt/timelineBudget";
import type { Group, ProjectSnapshot, ReportingPeriod, Resource, Task, TaskAssignment } from "@/lib/types";

const groups: Group[] = [
  { id: "group-a", name: "Группа A", color: "#111111", isCollapsed: false, order: 0 },
  { id: "group-b", name: "Группа B", color: "#222222", isCollapsed: false, order: 1 },
];

const resources: Resource[] = [
  {
    id: "resource-1",
    firstName: "Анна",
    lastName: "Иванова",
    nickname: "ann",
    telegramTag: "ann_ivanova",
    roleId: null,
    color: "#111111",
    maxUnits: 40,
    hourlyRate: 100,
    isActive: true,
  },
  {
    id: "resource-2",
    firstName: "Борис",
    lastName: "Петров",
    nickname: "bor",
    telegramTag: "@boris_petrov",
    roleId: null,
    color: "#222222",
    maxUnits: 40,
    hourlyRate: 200,
    isActive: true,
  },
];

const reportingPeriods: ReportingPeriod[] = [
  {
    id: "week-1",
    kind: "week",
    label: "Неделя 1",
    startDate: new Date(2025, 3, 2),
    endDate: new Date(2025, 3, 8),
    order: 1,
    parentId: "cycle-1",
  },
  {
    id: "cycle-1",
    kind: "cycle",
    label: "Цикл 1",
    startDate: new Date(2025, 3, 2),
    endDate: new Date(2025, 3, 29),
    order: 1,
    parentId: "quarter-1",
  },
  {
    id: "cycle-2",
    kind: "cycle",
    label: "Цикл 2",
    startDate: new Date(2025, 3, 30),
    endDate: new Date(2025, 4, 27),
    order: 2,
    parentId: "quarter-1",
  },
  {
    id: "quarter-1",
    kind: "quarter",
    label: "Квартал 1",
    startDate: new Date(2025, 3, 2),
    endDate: new Date(2025, 5, 24),
    order: 1,
    parentId: "year-1",
  },
];

const createTask = (params: {
  id: string;
  name: string;
  groupId: string;
  startDate: Date;
  duration?: number;
  parentId?: string | null;
  isParent?: boolean;
  level?: number;
  plannedDailyHours?: Record<string, number>;
  work?: number;
}): Task => ({
  id: params.id,
  name: params.name,
  startDate: params.startDate,
  duration: params.duration ?? 1,
  dependencies: [],
  status: "todo",
  groupId: params.groupId,
  parentId: params.parentId ?? null,
  isParent: params.isParent ?? false,
  isCollapsed: false,
  level: params.level ?? (params.parentId ? 1 : 0),
  order: 0,
  taskTypeId: null,
  work: params.work,
  assignedResources: [],
  progress: 0,
  actualStart: null,
  actualFinish: null,
  breakDates: [],
  manualWorkingDates: [],
  plannedDailyHours: params.plannedDailyHours,
});

const epicTask = createTask({
  id: "epic-1",
  name: "Эпик",
  groupId: "group-a",
  startDate: new Date(2025, 3, 2),
  isParent: true,
});

const tasks: Task[] = [
  epicTask,
  createTask({
    id: "task-1",
    name: "Задача A",
    groupId: "group-a",
    parentId: epicTask.id,
    startDate: new Date(2025, 3, 2),
    duration: 2,
    plannedDailyHours: {
      "2025-04-02": 4,
      "2025-04-03": 2,
    },
    work: 6,
  }),
  createTask({
    id: "task-2",
    name: "Задача B",
    groupId: "group-b",
    startDate: new Date(2025, 3, 5),
    plannedDailyHours: {
      "2025-04-05": 3,
    },
    work: 3,
  }),
];

const assignments: TaskAssignment[] = [
  {
    taskId: "task-1",
    resourceId: "resource-1",
    units: 100,
    actualHours: 0,
  },
  {
    taskId: "task-2",
    resourceId: "resource-2",
    units: 100,
    actualHours: 0,
  },
];

const createSnapshot = (overrides: Partial<ProjectSnapshot> = {}): ProjectSnapshot => ({
  tasksData: tasks,
  groups,
  roles: [],
  taskTypes: [],
  workNorms: [],
  epicTemplates: [],
  resources,
  resourceRates: [],
  resourceLoads: [],
  resourcePayments: [],
  serviceExpenses: [
    { id: "svc-1", name: "Плановый сервис", date: new Date(2025, 3, 3), amount: 50, kind: "plan" },
    { id: "svc-2", name: "Следующий сервис", date: new Date(2025, 4, 1), amount: 70, kind: "plan" },
    { id: "svc-fact", name: "Факт сервис", date: new Date(2025, 3, 3), amount: 999, kind: "actual" },
  ],
  assignments,
  resourceCalendars: [],
  reportingPeriods,
  weeklyProfile: null,
  weeklyReportHistory: [],
  weeklyReportLineConfig: [],
  projectStartDate: new Date(2025, 3, 2),
  projectName: "Test",
  ...overrides,
});

describe("gantt/timelineBudget", () => {
  it.each(["week", "cycle", "quarter"] as const)("limits administrative hours and cost to the project in a %s", (kind) => {
    const snapshot = createSnapshot({
      administrativeWorkloadNorms: [{
        id: "admin-1",
        resourceId: "resource-1",
        effectiveDate: new Date(2025, 3, 1),
        mode: "hours",
        fixedWeeklyHours: 5,
        capacityPercent: 0,
        dailyHoursPerWorkingDay: 0,
        weeklyCategoryHours: 0,
        otherWeeklyHours: 0,
      }],
      serviceExpenses: [{ id: "after-deadline", name: "Service", date: new Date(2025, 3, 7), amount: 50, kind: "plan" }],
    });
    const model = buildTimelineBudgetModel({
      snapshot,
      projectDeadline: new Date(2025, 3, 3, 1),
      periods: [{ ...reportingPeriods[1], kind, startDate: new Date(2025, 3, 1),
        endDate: kind === "week" ? new Date(2025, 3, 7) : reportingPeriods[1].endDate }],
    });

    // April 2 and 3 are included; the task on April 5 and service on April 7 retain their costs.
    expect(model.periodTotalsById.get("cycle-1")).toMatchObject({
      plannedHours: 11,
      plannedLaborCost: 1400,
      plannedServiceCost: 50,
      plannedCost: 1450,
    });
    expect(model.groupCostsByPeriodId.get("cycle-1")?.get("group-a")).toBe(600);
    expect(model.groupCostsByPeriodId.get("cycle-1")?.get("group-b")).toBe(600);
  });

  it("does not accrue administration in periods outside the project", () => {
    const snapshot = createSnapshot({
      administrativeWorkloadNorms: [{
        id: "admin-1", resourceId: "resource-1", effectiveDate: new Date(2025, 2, 1),
        mode: "hours", fixedWeeklyHours: 5, capacityPercent: 0,
        dailyHoursPerWorkingDay: 0, weeklyCategoryHours: 0, otherWeeklyHours: 0,
      }],
    });
    const model = buildTimelineBudgetModel({
      snapshot,
      projectDeadline: new Date(2025, 3, 3),
      periods: [
        { ...reportingPeriods[0], id: "before", startDate: new Date(2025, 2, 24), endDate: new Date(2025, 2, 28) },
        reportingPeriods[2],
      ],
    });
    expect(model.periodTotalsById.get("before")).toMatchObject({ plannedHours: 0, plannedCost: 0 });
    expect(model.periodTotalsById.get("cycle-2")).toMatchObject({ plannedHours: 0, plannedLaborCost: 0, plannedCost: 70 });
  });

  it("builds project totals with labor and planned services by period", () => {
    const model = buildTimelineBudgetModel({
      snapshot: createSnapshot(),
      projectDeadline: new Date(2025, 3, 29),
      periods: [reportingPeriods[1], reportingPeriods[2]],
    });

    expect(model.periodTotalsById.get("cycle-1")).toMatchObject({
      plannedLaborCost: 1200,
      plannedServiceCost: 50,
      plannedCost: 1250,
    });
    expect(model.periodTotalsById.get("cycle-2")).toMatchObject({
      plannedLaborCost: 0,
      plannedServiceCost: 70,
      plannedCost: 70,
    });
    expect(model.serviceCostsByPeriodId.get("cycle-1")).toBe(50);
    expect(model.serviceCostsByPeriodId.get("cycle-2")).toBe(70);
    expect(model.hasServiceBudget).toBe(true);
  });

  it("aggregates group and epic labor without spreading services", () => {
    const model = buildTimelineBudgetModel({
      snapshot: createSnapshot(),
      projectDeadline: new Date(2025, 3, 29),
      periods: [reportingPeriods[1]],
    });

    expect(model.groupCostsByPeriodId.get("cycle-1")?.get("group-a")).toBe(600);
    expect(model.groupCostsByPeriodId.get("cycle-1")?.get("group-b")).toBe(600);
    expect(model.epicCostsByPeriodId.get("cycle-1")?.get("epic-1")).toBe(600);
    expect(model.groupCostsByPeriodId.get("cycle-1")?.get("group-services-summary")).toBeUndefined();
  });

  it("keeps unassigned tasks at zero labor cost and ignores unsupported periods", () => {
    const model = buildTimelineBudgetModel({
      snapshot: createSnapshot({
        assignments: [],
        serviceExpenses: [],
      }),
      projectDeadline: new Date(2025, 3, 29),
      periods: [
        reportingPeriods[0],
        {
          id: "year-1",
          kind: "year",
          label: "Год",
          startDate: new Date(2025, 3, 2),
          endDate: new Date(2026, 2, 31),
          order: 1,
        },
      ],
    });

    expect(model.periodTotalsById.get("week-1")).toMatchObject({
      plannedLaborCost: 0,
      plannedServiceCost: 0,
      plannedCost: 0,
    });
    expect(model.periodTotalsById.has("year-1")).toBe(false);
    expect(model.groupCostsByPeriodId.get("week-1")).toBeUndefined();
    expect(model.hasServiceBudget).toBe(false);
  });
});
