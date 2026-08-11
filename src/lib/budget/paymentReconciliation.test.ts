import { describe, expect, it } from "vitest";

import type {
  Resource,
  ResourcePayment,
  ResourceRateEntry,
  Task,
  TaskAssignment,
} from "@/lib/types";
import {
  buildCanonicalPaymentReconciliation,
  buildPaymentReconciliation,
  createYesterdayPaymentReconciliationDateRange,
} from "@/lib/budget/paymentReconciliation";

const resources: Resource[] = [
  {
    id: "res-1",
    firstName: "Анна",
    lastName: "Иванова",
    nickname: "ann",
    roleId: null,
    color: "#111111",
    maxUnits: 40,
    hourlyRate: 100,
    isActive: true,
  },
  {
    id: "res-2",
    firstName: "Борис",
    lastName: "Петров",
    nickname: "bor",
    roleId: null,
    color: "#222222",
    maxUnits: 40,
    hourlyRate: 120,
    isActive: true,
  },
];

const tasks: Task[] = [
  {
    id: "task-1",
    name: "Task 1",
    startDate: new Date(2026, 2, 10),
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
    breakDates: [],
    manualWorkingDates: [],
  },
];

const assignments: TaskAssignment[] = [
  {
    taskId: "task-1",
    resourceId: "res-1",
    units: 100,
    actualHours: 6,
    actualDaily: {
      "2026-03-10": 2,
      "2026-03-11": 4,
    },
  },
  {
    taskId: "task-1",
    resourceId: "res-2",
    units: 100,
    actualHours: 3,
  },
];

const resourceRates: ResourceRateEntry[] = [
  {
    id: "rate-1",
    resourceId: "res-1",
    effectiveDate: new Date(2026, 2, 1),
    hourlyRate: 100,
  },
  {
    id: "rate-2",
    resourceId: "res-1",
    effectiveDate: new Date(2026, 2, 11),
    hourlyRate: 150,
  },
];

const payments: ResourcePayment[] = [
  {
    id: "payment-1",
    resourceId: "res-1",
    date: new Date(2026, 2, 17),
    amount: 500,
  },
  {
    id: "payment-2",
    resourceId: "res-2",
    date: new Date(2026, 2, 17),
    amount: 100,
  },
];

describe("buildPaymentReconciliation", () => {
  it("создает произвольный период по умолчанию за вчерашний день", () => {
    const range = createYesterdayPaymentReconciliationDateRange(new Date(2026, 4, 13, 15, 30));

    expect(range.startDate.toISOString()).toBe("2026-05-12T12:00:00.000Z");
    expect(range.endDate.toISOString()).toBe("2026-05-12T12:00:00.000Z");
  });

  it("считает начислено по фактическим часам и ставке на дату, а выплачено берет из resourcePayments", () => {
    const summary = buildPaymentReconciliation({
      resources,
      resourceRates,
      resourcePayments: payments,
      tasks,
      assignments,
    });

    expect(summary.totalHours).toBe(9);
    expect(summary.totalAccruedAmount).toBe(1160);
    expect(summary.totalPaidAmount).toBe(600);
    expect(summary.totalDeltaAmount).toBe(560);

    const anna = summary.rows.find((row) => row.resourceId === "res-1");
    expect(anna).toMatchObject({
      actualHours: 6,
      accruedAmount: 800,
      paidAmount: 500,
      deltaAmount: 300,
      paymentCount: 1,
    });

    const boris = summary.rows.find((row) => row.resourceId === "res-2");
    expect(boris).toMatchObject({
      actualHours: 3,
      accruedAmount: 360,
      paidAmount: 100,
      deltaAmount: 260,
      paymentCount: 1,
    });
  });

  it("берет позднюю ставку того же дня для начислений TimeDoctor", () => {
    const summary = buildPaymentReconciliation({
      resources: [
        {
          id: "res-evgeniya",
          firstName: "Евгения",
          lastName: "Баварова",
          nickname: "Evgeniya Bavarova",
          roleId: null,
          color: "#CC0000",
          maxUnits: 35,
          hourlyRate: 7,
          isActive: true,
        },
      ],
      resourceRates: [
        {
          id: "rate-correct",
          resourceId: "res-evgeniya",
          effectiveDate: new Date("2026-04-23T19:00:00.000Z"),
          hourlyRate: 7,
        },
        {
          id: "rate-stale",
          resourceId: "res-evgeniya",
          effectiveDate: new Date("2026-04-23T11:29:18.341Z"),
          hourlyRate: 1000,
        },
      ],
      resourcePayments: [],
      tasks,
      assignments: [
        {
          taskId: "task-1",
          resourceId: "res-evgeniya",
          units: 100,
          actualHours: 0.1131,
          actualDaily: {
            "2026-04-27": 0.1131,
          },
        },
      ],
    });

    expect(summary.totalHours).toBe(0.11);
    expect(summary.totalAccruedAmount).toBe(0.79);
  });

  it("фильтрует начисления и выплаты по включительному периоду", () => {
    const summary = buildPaymentReconciliation({
      resources,
      resourceRates,
      resourcePayments: payments,
      tasks,
      assignments,
      dateRange: {
        startDate: new Date(2026, 2, 11),
        endDate: new Date(2026, 2, 17),
      },
    });

    expect(summary.totalHours).toBe(4);
    expect(summary.totalAccruedAmount).toBe(600);
    expect(summary.totalPaidAmount).toBe(600);
    expect(summary.totalDeltaAmount).toBe(0);

    const anna = summary.rows.find((row) => row.resourceId === "res-1");
    expect(anna).toMatchObject({
      actualHours: 4,
      accruedAmount: 600,
      paidAmount: 500,
      deltaAmount: 100,
      paymentCount: 1,
    });

    const boris = summary.rows.find((row) => row.resourceId === "res-2");
    expect(boris).toMatchObject({
      actualHours: 0,
      accruedAmount: 0,
      paidAmount: 100,
      deltaAmount: -100,
      paymentCount: 1,
    });
  });

  it("скрывает сотрудников без факта и выплат внутри выбранного периода", () => {
    const summary = buildPaymentReconciliation({
      resources,
      resourceRates,
      resourcePayments: payments,
      tasks,
      assignments,
      dateRange: {
        startDate: new Date(2026, 2, 12),
        endDate: new Date(2026, 2, 16),
      },
    });

    expect(summary.rows).toHaveLength(0);
    expect(summary.totalHours).toBe(0);
    expect(summary.totalAccruedAmount).toBe(0);
    expect(summary.totalPaidAmount).toBe(0);
    expect(summary.totalDeltaAmount).toBe(0);
  });

  it("не включает родительские задачи в начислено к выплате", () => {
    const summary = buildPaymentReconciliation({
      resources,
      resourceRates,
      resourcePayments: [],
      tasks: [
        ...tasks,
        {
          id: "task-parent",
          name: "Parent",
          startDate: new Date(2026, 2, 10),
          duration: 1,
          dependencies: [],
          status: "todo",
          groupId: "group-1",
          parentId: null,
          isParent: true,
          isCollapsed: false,
          level: 0,
          order: 0,
          progress: 0,
          breakDates: [],
          manualWorkingDates: [],
        },
      ],
      assignments: [
        {
          taskId: "task-parent",
          resourceId: "res-1",
          units: 100,
          actualHours: 1,
          actualDaily: {
            "2026-03-10": 1,
          },
        },
        {
          taskId: "task-1",
          resourceId: "res-1",
          units: 100,
          actualHours: 2,
          actualDaily: {
            "2026-03-10": 2,
          },
        },
      ],
    });

    expect(summary.totalHours).toBe(2);
    expect(summary.totalAccruedAmount).toBe(200);
  });

  it("canonical formula leaves legacy total-only hours undated and visible", () => {
    const summary = buildCanonicalPaymentReconciliation({
      resources,
      resourceRates,
      resourcePayments: payments,
      tasks,
      assignments,
    });

    expect(summary.formulaVersion).toBe("payment-reconciliation/v2-actual-ledger");
    expect(summary.totalHours).toBe(6);
    expect(summary.totalAccruedAmount).toBe(800);
    expect(summary.totalPaidAmount).toBe(600);
    expect(summary.totalDeltaAmount).toBe(200);
    expect(summary.undatedHours).toBe(3);
    expect(summary.unbudgetedHours).toBe(0);
    expect(summary.completeness).toBe("partial");
  });

  it("canonical formula aggregates raw amounts before the final rounding", () => {
    const summary = buildCanonicalPaymentReconciliation({
      resources: [{ ...resources[0], hourlyRate: 0.5 }],
      resourceRates: [],
      resourcePayments: [],
      tasks,
      assignments: [{
        taskId: "task-1",
        resourceId: "res-1",
        units: 100,
        actualHours: 0.02,
        actualDaily: {
          "2026-03-10": 0.01,
          "2026-03-11": 0.01,
        },
      }],
    });

    expect(summary.totalAccruedAmount).toBe(0.01);
    expect(summary.rows[0].accruedAmount).toBe(0.01);
  });

  it("canonical formula exposes parent-task actual as unbudgeted without accrued cost", () => {
    const parentTask = {
      ...tasks[0],
      id: "task-parent",
      name: "Parent",
      isParent: true,
    };
    const summary = buildCanonicalPaymentReconciliation({
      resources,
      resourceRates,
      resourcePayments: [],
      tasks: [parentTask],
      assignments: [{
        taskId: parentTask.id,
        resourceId: "res-1",
        units: 100,
        actualHours: 1,
        actualDaily: { "2026-03-10": 1 },
      }],
    });

    expect(summary.totalHours).toBe(0);
    expect(summary.totalAccruedAmount).toBe(0);
    expect(summary.unbudgetedHours).toBe(1);
    expect(summary.completeness).toBe("partial");
  });
});
