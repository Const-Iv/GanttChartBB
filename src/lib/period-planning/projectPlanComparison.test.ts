import { describe, expect, it } from "vitest";

import {
  buildProjectPlanCostComparison,
  getComparableRatio,
  getProjectPlanDeadline,
  getProjectPlanDurationDays,
  getProjectPlannedCost,
  roundProjectPlanMoney,
} from "@/lib/period-planning/projectPlanComparison";
import type { ProjectSnapshot, Task } from "@/lib/types";

const plannedTask = (overrides: Partial<Task> = {}): Task => ({
  id: "task-1",
  name: "Task",
  startDate: new Date(2026, 4, 18),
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
  assignedResources: ["expensive"],
  progress: 0,
  ...overrides,
});

const costSnapshot = (): ProjectSnapshot => ({
  projectName: "Cost contract",
  projectStartDate: new Date(2026, 4, 18),
  tasksData: [plannedTask()],
  groups: [{ id: "group-1", name: "Group", color: "#000", isCollapsed: false, order: 1 }],
  roles: [],
  taskTypes: [],
  workNorms: [],
  epicTemplates: [],
  resources: [
    { id: "expensive", firstName: "A", lastName: "One", roleId: null, color: "#000", maxUnits: 40, hourlyRate: 100, isActive: true },
    { id: "cheap", firstName: "B", lastName: "Two", roleId: null, color: "#000", maxUnits: 40, hourlyRate: 50, isActive: true },
  ],
  resourceRates: [],
  resourceLoads: [],
  resourcePayments: [],
  serviceExpenses: [],
  assignments: [{ taskId: "task-1", resourceId: "expensive", units: 100, actualHours: 0 }],
  resourceCalendars: [],
  reportingPeriods: [],
  weeklyProfile: null,
  weeklyReportHistory: [],
  weeklyReportLineConfig: [],
});

describe("period planning project comparison", () => {
  it("uses the same buffered deadline as the ordinary project", () => {
    const snapshot = costSnapshot();
    snapshot.planningPolicy = { activeBlockLimitPerResource: 5, deadlineBufferMode: "days", deadlineBufferValue: 2,
      source: "project_default", sourceScenarioId: null };
    expect(getProjectPlanDeadline(snapshot)).toBe("2026-05-21");
  });

  it("normalizes a candidate against a stable baseline", () => {
    expect(getComparableRatio(75, 100)).toBe(0.75);
    expect(getComparableRatio(100, 100)).toBe(1);
  });

  it("handles a zero or unknown baseline without NaN or Infinity", () => {
    expect(getComparableRatio(0, 0)).toBe(1);
    expect(getComparableRatio(10, 0)).toBeNull();
    expect(getComparableRatio(null, 100)).toBeNull();
    expect(getComparableRatio(Number.POSITIVE_INFINITY, 100)).toBeNull();
  });

  it("uses project-calendar days and one shared money rounding rule", () => {
    expect(getProjectPlanDurationDays({
      startDate: "2026-05-18",
      deadline: "2026-05-20",
    })).toBe(3);
    expect(getProjectPlanDurationDays({
      startDate: "invalid",
      deadline: "2026-05-20",
    })).toBeNull();
    expect(roundProjectPlanMoney(10.075)).toBe(10.08);
    expect(roundProjectPlanMoney(-10.075)).toBe(-10.08);
  });

  it("finds the latest leaf deadline without depending on task order", () => {
    const snapshot = costSnapshot();
    snapshot.tasksData = [
      plannedTask({
        id: "latest",
        startDate: new Date(2026, 5, 15),
        duration: 3,
      }),
      plannedTask({
        id: "parent-later",
        isParent: true,
        startDate: new Date(2026, 6, 1),
        duration: 10,
      }),
      plannedTask({
        id: "invalid",
        startDate: new Date(Number.NaN),
      }),
      plannedTask({
        id: "earlier",
        startDate: new Date(2026, 4, 18),
        duration: 2,
      }),
    ];

    expect(getProjectPlanDeadline(snapshot)).toBe("2026-06-17");
  });

  it("calculates baseline, candidate and delta from one full-project cost contract", () => {
    const previousSnapshot = costSnapshot();
    const nextSnapshot = {
      ...previousSnapshot,
      tasksData: [plannedTask({ assignedResources: ["cheap"] })],
      assignments: [{ taskId: "task-1", resourceId: "cheap", units: 100, actualHours: 0 }],
    };

    expect(getProjectPlannedCost({
      snapshot: previousSnapshot,
      deadline: "2026-05-19",
    })).toBe(1600);
    expect(getProjectPlannedCost({
      snapshot: nextSnapshot,
      deadline: "2026-05-19",
    })).toBe(800);
    expect(buildProjectPlanCostComparison({
      previousSnapshot,
      nextSnapshot,
      oldDeadline: "2026-05-19",
      newDeadline: "2026-05-19",
    })).toEqual({
      previousTotalCost: 1600,
      nextTotalCost: 800,
      deltaTotalCost: -800,
    });
    expect(buildProjectPlanCostComparison({
      previousSnapshot,
      nextSnapshot: null,
      oldDeadline: "2026-05-19",
      newDeadline: "2026-05-19",
    })).toBeNull();
  });
});
