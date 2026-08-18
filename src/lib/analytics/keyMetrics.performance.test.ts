import { performance } from "node:perf_hooks";

import { describe, expect, it } from "vitest";

import { buildKeyMetricsPeriodRows } from "@/lib/analytics/keyMetrics";
import type { Group, ProjectSnapshot, ReportingPeriod, Resource, Task, TaskAssignment } from "@/lib/types";

const TASK_COUNT = 2_592;
const ASSIGNMENT_COUNT = 2_426;
const PERIOD_COUNT = 70;
const MAX_MEDIAN_MS = 400;
const perfGuardDescribe = process.env.PERF_GUARD === "1" ? describe : describe.skip;

const toDateKey = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const buildFixture = () => {
  const projectStartDate = new Date(2025, 0, 6);
  const groups: Group[] = [
    { id: "group-1", name: "Группа", color: "#111111", isCollapsed: false, order: 0 },
  ];
  const resources: Resource[] = Array.from({ length: 80 }, (_, index) => ({
    id: `resource-${index}`,
    firstName: `Сотрудник ${index}`,
    lastName: "",
    nickname: "",
    roleId: null,
    color: "#111111",
    maxUnits: 40,
    hourlyRate: 10 + (index % 10),
    isActive: true,
  }));
  const tasksData: Task[] = Array.from({ length: TASK_COUNT }, (_, index) => {
    const startDate = new Date(projectStartDate);
    startDate.setDate(startDate.getDate() + (index % (PERIOD_COUNT * 7)));
    const dateKey = toDateKey(startDate);
    return {
      id: `task-${index}`,
      name: `Задача ${index}`,
      startDate,
      duration: 1,
      dependencies: [],
      status: "todo",
      groupId: "group-1",
      parentId: null,
      isParent: false,
      isCollapsed: false,
      level: 0,
      order: index,
      taskTypeId: null,
      work: 8,
      assignedResources: index < ASSIGNMENT_COUNT ? [`resource-${index % resources.length}`] : [],
      progress: 0,
      actualStart: null,
      actualFinish: null,
      breakDates: [],
      manualWorkingDates: [],
      plannedDailyHours: { [dateKey]: 8 },
    };
  });
  const assignments: TaskAssignment[] = Array.from({ length: ASSIGNMENT_COUNT }, (_, index) => ({
    taskId: `task-${index}`,
    resourceId: `resource-${index % resources.length}`,
    units: 100,
    actualHours: 0,
  }));
  const periods: ReportingPeriod[] = Array.from({ length: PERIOD_COUNT }, (_, index) => {
    const startDate = new Date(projectStartDate);
    startDate.setDate(startDate.getDate() + index * 7);
    const endDate = new Date(startDate);
    endDate.setDate(endDate.getDate() + 6);
    return {
      id: `week-${index}`,
      kind: "week",
      label: `Неделя ${index + 1}`,
      startDate,
      endDate,
      order: index + 1,
    };
  });
  const snapshot: ProjectSnapshot = {
    tasksData,
    groups,
    roles: [],
    taskTypes: [],
    workNorms: [],
    epicTemplates: [],
    resources,
    resourceRates: [],
    resourceLoads: [],
    resourcePayments: [],
    serviceExpenses: [],
    assignments,
    resourceCalendars: [],
    reportingPeriods: periods,
    weeklyProfile: null,
    weeklyReportHistory: [],
    weeklyReportLineConfig: [],
    projectStartDate,
    projectName: "Key metrics performance fixture",
  };
  return { periods, snapshot };
};

perfGuardDescribe("key metrics large-project performance", () => {
  it("records the 2.6k task / 70 period calculation budget", () => {
    const { periods, snapshot } = buildFixture();
    const samples: number[] = [];

    for (let index = 0; index < 4; index += 1) {
      const startedAt = performance.now();
      const rows = buildKeyMetricsPeriodRows({ snapshot, baseline: snapshot, periods, kind: "week" });
      const elapsedMs = performance.now() - startedAt;
      expect(rows).toHaveLength(PERIOD_COUNT);
      if (index > 0) samples.push(elapsedMs);
    }

    const sorted = [...samples].sort((left, right) => left - right);
    const medianMs = sorted[Math.floor(sorted.length / 2)];
    console.info("[key-metrics-perf]", {
      tasks: TASK_COUNT,
      assignments: ASSIGNMENT_COUNT,
      periods: PERIOD_COUNT,
      samplesMs: samples.map((value) => Number(value.toFixed(1))),
      medianMs: Number(medianMs.toFixed(1)),
    });

    expect(Number.isFinite(medianMs)).toBe(true);
    expect(medianMs).toBeLessThan(MAX_MEDIAN_MS);
  }, 30_000);
});
