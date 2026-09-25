import { describe, expect, it } from "vitest";

import {
  buildActualWorkLedger,
  getCountableActualDailyEntries,
} from "@/lib/metrics/actualWorkLedger";
import type { Resource, Task, TaskAssignment } from "@/lib/types";

const task = (id: string, isParent = false): Task => ({
  id,
  name: id,
  startDate: new Date("2026-07-01T00:00:00.000Z"),
  duration: 1,
  dependencies: [],
  status: "todo",
  groupId: "group",
  parentId: null,
  isParent,
  isCollapsed: false,
  level: 0,
  order: 0,
  progress: 0,
});

const resource: Resource = {
  id: "resource",
  firstName: "Test",
  lastName: "Resource",
  nickname: "test",
  roleId: null,
  color: "#000000",
  maxUnits: 40,
  hourlyRate: 10,
  isActive: true,
};

describe("actual work ledger", () => {
  it("keeps only canonical project-day entries with positive finite hours", () => {
    expect(
      getCountableActualDailyEntries({
        "2026-07-01": 1.5,
        "2026-02-30": 2,
        "2026-07-01T00:00:00.000Z": 3,
        "2026-07-02": Number.NaN,
        "2026-07-03": 0,
      })
    ).toEqual([["2026-07-01", 1.5]]);
  });

  it("conserves raw seconds across dated, undated, budgeted and unbudgeted buckets", () => {
    const assignments: TaskAssignment[] = [
      {
        taskId: "leaf",
        resourceId: resource.id,
        units: 100,
        actualHours: 99,
        actualDaily: { "2026-07-01": 1.5, "2026-07-03": 2 },
      },
      { taskId: "leaf", resourceId: "missing", units: 100, actualHours: 0.25 },
      { taskId: "parent", resourceId: resource.id, units: 100, actualHours: 0.5 },
    ];

    const ledger = buildActualWorkLedger({
      tasks: [task("leaf"), task("parent", true)],
      assignments,
      resources: [resource],
      cutoffDate: new Date("2026-07-02T12:00:00.000Z"),
    });

    expect(ledger.totals).toEqual({
      allSeconds: 351_900,
      datedSeconds: 5_400,
      undatedSeconds: 346_500,
      budgetedSeconds: 349_200,
      unbudgetedSeconds: 2_700,
    });
    expect(ledger.totals.allSeconds).toBe(
      ledger.totals.budgetedSeconds + ledger.totals.unbudgetedSeconds
    );
    expect(ledger.totals.allSeconds).toBe(ledger.totals.datedSeconds + ledger.totals.undatedSeconds);
    expect(ledger.completeness).toBe("partial");
    expect(ledger.entries.find((entry) => entry.provenance === "legacyActualHours")?.dateKey).toBeNull();
  });
});
