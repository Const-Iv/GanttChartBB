import { describe, expect, it } from "vitest";

import { applyPeriodPlanScheduleToSnapshot } from "@/lib/period-planning/applyPeriodPlan";
import {
  calculatePeriodPlanScenarioSchedule,
  PERIOD_PLANNING_ITERATIVE_OPTIMIZATION_LINE_LIMIT,
} from "@/lib/period-planning/calculatePeriodPlanScenarioSchedule";
import { calculatePeriodPlanPreview } from "@/lib/period-planning/calculatePeriodPlanPreview";
import { adaptProjectSliceToScenarioInput } from "@/lib/period-planning/projectSliceAdapter";
import type { PeriodPlanningRequest } from "@/lib/period-planning/types";
import type { ProjectSnapshot, Task } from "@/lib/types";

const formatDateKey = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

const task = (overrides: Partial<Task>): Task => ({
  id: "task-1",
  name: "Task",
  startDate: new Date("2026-05-18T00:00:00.000Z"),
  duration: 2,
  dependencies: [],
  status: "todo",
  groupId: "group-1",
  parentId: null,
  isParent: false,
  isCollapsed: false,
  level: 0,
  order: 1,
  taskTypeId: null,
  work: 16,
  assignedResources: ["res-1"],
  progress: 0,
  ...overrides,
});

const snapshot = (): ProjectSnapshot => ({
  tasksData: [task({})],
  groups: [{ id: "group-1", name: "Group", color: "#000", isCollapsed: false, order: 1 }],
  roles: [{ id: "role-1", name: "Role", color: "#000" }],
  taskTypes: [],
  workNorms: [],
  epicTemplates: [],
  resources: [
    {
      id: "res-1",
      firstName: "Ivan",
      lastName: "Ivanov",
      roleId: "role-1",
      color: "#000",
      maxUnits: 40,
      hourlyRate: 100,
      isActive: true,
    },
  ],
  resourceRates: [],
  resourceLoads: [],
  resourcePayments: [],
  serviceExpenses: [],
  assignments: [{ taskId: "task-1", resourceId: "res-1", units: 100, actualHours: 0 }],
  resourceCalendars: [],
  reportingPeriods: [],
  weeklyProfile: null,
  weeklyReportHistory: [],
  weeklyReportLineConfig: [],
  projectStartDate: new Date("2026-05-18T00:00:00.000Z"),
  projectName: "Project",
});

const request: PeriodPlanningRequest = {
  kind: "custom",
  range: {
    kind: "custom",
    id: "custom",
    label: "Custom",
    startDate: "2026-05-18",
    endDate: "2026-05-24",
  },
  freezeMode: "status",
  freezeBoundary: "2026-05-18",
  budgetRows: [
    {
      id: "limit-1",
      label: "Limit",
      startDate: "2026-05-18",
      endDate: "2026-05-24",
      budget: 100,
    },
  ],
  availabilityDrafts: [],
};

describe("period planning preview and apply adapter", () => {
  it("builds preview through shared scenario seam and keeps deficit applicable", () => {
    const preview = calculatePeriodPlanPreview({ snapshot: snapshot(), request });

    expect(preview.newDeadline).toBeTruthy();
    expect(preview.budgetDiagnostics[0]).toMatchObject({
      id: "limit-1",
      budgetLimit: 100,
    });
    expect(preview.warnings.join(" ")).toContain("Дефицит бюджета");
    expect(preview.applyAllowed).toBe(true);
  });

  it("keeps large zero-budget previews on the fast single-pass path", () => {
    const taskCount = PERIOD_PLANNING_ITERATIVE_OPTIMIZATION_LINE_LIMIT + 1;
    const base = snapshot();
    const largeSnapshot: ProjectSnapshot = {
      ...base,
      tasksData: Array.from({ length: taskCount }, (_, index) =>
        task({
          id: `task-${index + 1}`,
          name: `Task ${index + 1}`,
          order: index + 1,
          work: 8,
        })
      ),
      assignments: Array.from({ length: taskCount }, (_, index) => ({
        taskId: `task-${index + 1}`,
        resourceId: "res-1",
        units: 100,
        actualHours: 0,
      })),
    };
    const zeroBudgetRequest: PeriodPlanningRequest = {
      ...request,
      budgetRows: [{ ...request.budgetRows[0], budget: 0 }],
    };

    const calculation = calculatePeriodPlanScenarioSchedule({
      snapshot: largeSnapshot,
      request: zeroBudgetRequest,
    });
    const preview = calculatePeriodPlanPreview({
      snapshot: largeSnapshot,
      request: zeroBudgetRequest,
    });

    expect(calculation.optimizationMode).toBe("single_pass_large_slice");
    expect(calculation.result?.schedule.slots).toHaveLength(taskCount);
    expect(preview.applyAllowed).toBe(true);
    expect(preview.warnings.join(" ")).toContain("Большой срез");
    expect(preview.warnings.join(" ")).toContain("Дефицит бюджета");
  });

  it("applies schedule to a new snapshot without mutating the original", () => {
    const base = snapshot();
    const slice = adaptProjectSliceToScenarioInput({ snapshot: base, request });
    const preview = calculatePeriodPlanPreview({ snapshot: base, request });
    expect(preview.applyAllowed).toBe(true);
    const schedule = {
      calculatedAt: new Date().toISOString(),
      inputHash: "manual",
      slots: [
        {
          lineId: slice.taskMap[0].lineId,
          unitIndex: 0,
          resourceId: "res-1",
          startDate: "2026-05-20",
          endDate: "2026-05-20",
          hoursPerDay: { "2026-05-20": 16 },
          totalHours: 16,
        },
      ],
      totalDurationDays: 1,
      totalCalendarDays: 1,
      forecastStart: "2026-05-20",
      forecastFinish: "2026-05-20",
    };

    const result = applyPeriodPlanScheduleToSnapshot({
      snapshot: base,
      slice,
      schedule,
      freezeBoundary: request.freezeBoundary,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(base.tasksData[0].startDate.toISOString().slice(0, 10)).toBe("2026-05-18");
    expect(formatDateKey(result.snapshot.tasksData[0].startDate)).toBe("2026-05-20");
    expect(result.snapshot.tasksData[0].plannedDailyHours).toEqual({ "2026-05-20": 16 });
  });
});
