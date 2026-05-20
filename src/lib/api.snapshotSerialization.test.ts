import { describe, expect, it } from "vitest";

import { serializeSnapshot } from "@/lib/api";
import type { ProjectSnapshot } from "@/lib/types";

describe("serializeSnapshot", () => {
  it("serializes date-like strings from live project state", () => {
    const snapshot = {
      projectName: "QA",
      projectStartDate: "2026-04-01",
      groups: [],
      roles: [],
      taskTypes: [],
      workNorms: [],
      epicTemplates: [],
      resources: [],
      resourceRates: [{ id: "rate-1", resourceId: "res-1", effectiveDate: "2026-04-01", hourlyRate: 10 }],
      resourceLoads: [{ id: "load-1", resourceId: "res-1", effectiveDate: "2026-04-01", maxUnits: 4 }],
      resourcePayments: [{ id: "payment-1", resourceId: "res-1", date: "2026-04-02", amount: 100 }],
      serviceExpenses: [{ id: "service-1", name: "Service", date: "2026-04-03", amount: 50 }],
      assignments: [],
      resourceCalendars: [
        {
          resourceId: "res-1",
          workingDays: [1, 2, 3, 4, 5],
          exceptions: [{ id: "absence-1", startDate: "2026-04-04", endDate: "2026-04-05", type: "vacation" }],
        },
      ],
      reportingPeriods: [
        {
          id: "period-1",
          kind: "week",
          label: "Week 1",
          startDate: "2026-04-01",
          endDate: "2026-04-07",
          order: 1,
        },
      ],
      weeklyProfile: null,
      weeklyReportHistory: [],
      weeklyReportLineConfig: [],
      tasksData: [
        {
          id: "task-1",
          name: "Task",
          startDate: "2026-04-01",
          duration: 1,
          progress: 0,
          dependencies: [],
          assignedResources: [],
          groupId: null,
          isParent: false,
          level: 0,
          order: 0,
          status: "todo",
          segments: [{ startDate: "2026-04-01", duration: 1, resourceId: "res-1", loadPercent: 100 }],
        },
      ],
    } as unknown as ProjectSnapshot;

    expect(() => serializeSnapshot(snapshot)).not.toThrow();
    expect(serializeSnapshot(snapshot).tasksData[0]?.startDate).toBe(new Date(2026, 3, 1).toISOString());
  });
});
