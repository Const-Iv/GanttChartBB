import { describe, expect, it } from "vitest";
import {
  buildCanonicalBudgetActualSummary,
  collectBudgetActualFactDiagnostics,
  getAssignmentActualCost,
  getAssignmentActualCostUntil,
  getAssignmentActualHours,
  getAssignmentActualHoursUntil,
} from "@/lib/budget/actualHours";
import type { Resource, Task, TaskAssignment } from "@/lib/types";

const createTask = (overrides: Partial<Task>): Task => ({
  id: "task-1",
  name: "Task",
  startDate: new Date(2026, 3, 28),
  duration: 1,
  dependencies: [],
  status: "todo",
  groupId: "group-1",
  parentId: null,
  isParent: false,
  isCollapsed: false,
  level: 0,
  order: 0,
  progress: 0,
  ...overrides,
});

const createResource = (overrides: Partial<Resource>): Resource => ({
  id: "res-1",
  firstName: "Ilya",
  lastName: "Chernyshov",
  roleId: null,
  color: "#111827",
  maxUnits: 40,
  hourlyRate: 10,
  isActive: true,
  ...overrides,
});

const createAssignment = (overrides: Partial<TaskAssignment>): TaskAssignment => ({
  taskId: "task-1",
  resourceId: "res-1",
  units: 100,
  actualHours: 0,
  ...overrides,
});

describe("budget actual hours", () => {
  it("counts aggregate and dated detail once without dropping undated time or subsecond precision", () => {
    expect(getAssignmentActualHours({ actualHours: 5 / 60, actualDaily: { "2026-09-07": 2 / 60 } })).toBe(5 / 60);
    expect(getAssignmentActualHours({ actualHours: 0, actualDaily: { "2026-09-07": 1 / 36000 } })).toBe(1 / 36000);
  });
  it("uses actualDaily as the authoritative source when daily values exist", () => {
    expect(
      getAssignmentActualHours({
        actualHours: 0,
        actualDaily: {
          "2026-04-23": 0.25,
          "2026-04-24": 0.6667,
        },
      })
    ).toBe(0.9167);
  });

  it("falls back to actualHours when there is no daily map", () => {
    expect(
      getAssignmentActualHours({
        actualHours: 1.5,
      })
    ).toBe(1.5);
  });

  it("prices actualDaily by the effective rate for each actual date", () => {
    const cost = getAssignmentActualCost(
      {
        actualHours: 10,
        actualDaily: {
          "2026-04-23": 1,
          "2026-04-24": 2,
        },
      },
      {
        fallbackDate: new Date(2026, 3, 30),
        getHourlyRateForDate: date => (date.getDate() === 23 ? 5 : 10),
      }
    );

    expect(cost).toBe(25);
  });

  it("prices fallback actualHours by the fallback date rate", () => {
    const cost = getAssignmentActualCost(
      {
        actualHours: 2,
      },
      {
        fallbackDate: new Date(2026, 3, 24),
        getHourlyRateForDate: date => (date.getDate() === 24 ? 12 : 5),
      }
    );

    expect(cost).toBe(24);
  });

  it("limits actualDaily hours and cost by an inclusive cutoff date", () => {
    const assignment = {
      actualHours: 10,
      actualDaily: {
        "2026-04-23": 1,
        "2026-04-24": 2,
        "2026-04-25": 3,
      },
    };

    expect(getAssignmentActualHoursUntil(assignment, new Date(2026, 3, 24))).toBe(3);

    expect(
      getAssignmentActualCostUntil(assignment, {
        cutoffDate: new Date(2026, 3, 24),
        fallbackDate: new Date(2026, 3, 30),
        getHourlyRateForDate: date => (date.getDate() === 23 ? 5 : 10),
      })
    ).toBe(25);
  });

  it("uses fallback actualHours only when the fallback date is within the cutoff", () => {
    const assignment = {
      actualHours: 2,
    };

    expect(getAssignmentActualHoursUntil(assignment, new Date(2026, 3, 23), new Date(2026, 3, 24))).toBe(0);
    expect(getAssignmentActualHoursUntil(assignment, new Date(2026, 3, 24), new Date(2026, 3, 24))).toBe(2);

    expect(
      getAssignmentActualCostUntil(assignment, {
        cutoffDate: new Date(2026, 3, 23),
        fallbackDate: new Date(2026, 3, 24),
        getHourlyRateForDate: () => 12,
      })
    ).toBe(0);
  });

  it("separates budget-countable leaf facts from parent facts hidden outside budget rows", () => {
    const parent = createTask({ id: "task-admin-parent", name: "Админ", isParent: true });
    const child = createTask({
      id: "task-admin-child",
      name: "Админ",
      parentId: parent.id,
      level: 1,
    });
    const diagnostics = collectBudgetActualFactDiagnostics({
      tasks: [parent, child],
      resources: [createResource({ id: "res-ilya" })],
      assignments: [
        createAssignment({
          taskId: parent.id,
          resourceId: "res-ilya",
          actualHours: 428 / 3600,
          actualDaily: { "2026-04-28": 428 / 3600 },
        }),
        createAssignment({
          taskId: child.id,
          resourceId: "res-ilya",
          actualHours: 2,
          actualDaily: { "2026-04-28": 2 },
        }),
      ],
      cutoffDate: new Date(2026, 3, 28),
    });

    expect(diagnostics.countableHours).toBe(2);
    expect(diagnostics.unbudgetedHours).toBeCloseTo(428 / 3600, 8);
    expect(diagnostics.unbudgetedFacts).toEqual([
      expect.objectContaining({
        taskId: parent.id,
        taskName: "Админ",
        resourceId: "res-ilya",
        resourceName: "Ilya Chernyshov",
        dateKey: "2026-04-28",
        hours: 428 / 3600,
        reason: "parent-task",
      }),
    ]);
  });

  it("sums raw ledger seconds once instead of accumulating rounded assignment hours", () => {
    const tasks = [
      createTask({ id: "task-1", groupId: "group-1" }),
      createTask({ id: "task-2", groupId: "group-1" }),
    ];
    const summary = buildCanonicalBudgetActualSummary({
      tasks,
      resources: [createResource({ id: "res-1" })],
      assignments: [
        createAssignment({
          taskId: "task-1",
          actualDaily: { "2026-04-28": 1 / 3600 },
        }),
        createAssignment({
          taskId: "task-2",
          actualDaily: { "2026-04-28": 1 / 3600 },
        }),
      ],
      cutoffDate: new Date(2026, 3, 28),
      getHourlyRateForDate: () => 36,
    });

    expect(summary.totalHours).toBe(2 / 3600);
    expect(summary.totalCost).toBe(0.02);
    expect(summary.groups).toEqual([
      {
        groupId: "group-1",
        hours: 2 / 3600,
        cost: 0.02,
      },
    ]);
    expect(summary.completeness).toBe("complete");
  });

  it("includes all dated facts when cutoff is omitted", () => {
    const summary = buildCanonicalBudgetActualSummary({
      tasks: [createTask({})],
      resources: [createResource({})],
      assignments: [createAssignment({ actualDaily: { "2026-04-28": 1, "2026-05-01": 2 } })],
      getHourlyRateForDate: () => 10,
    });

    expect(summary.totalHours).toBe(3);
    expect(summary.totalCost).toBe(30);
  });
});
