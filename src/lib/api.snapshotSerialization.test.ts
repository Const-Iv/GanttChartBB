import { describe, expect, it } from "vitest";

import { deserializeSnapshot, serializeSnapshot } from "@/lib/api";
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
      importHistory: [{
        id: "import-1",
        kind: "payment-csv",
        importedAt: "2026-04-02T10:00:00.000Z",
        sourceHash: null,
        sourceFileName: null,
        previewHours: null,
        actualHours: null,
        previewAccruedAmount: null,
        actualAccruedAmount: null,
        previewPaidAmount: 100,
        actualPaidAmount: 90,
        appliedRevision: 4,
        rollbackAvailable: true,
      }],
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
    expect(serializeSnapshot(snapshot).importHistory?.[0]?.importedAt).toBe("2026-04-02T10:00:00.000Z");
  });

  it("hydrates old weekly report snapshots without line facts", () => {
    const serialized = {
      projectName: "QA",
      projectStartDate: new Date(2026, 3, 1).toISOString(),
      groups: [],
      roles: [],
      taskTypes: [],
      workNorms: [],
      epicTemplates: [],
      resources: [],
      resourceRates: [],
      resourceLoads: [],
      resourcePayments: [],
      serviceExpenses: [],
      assignments: [],
      resourceCalendars: [],
      reportingPeriods: [],
      weeklyProfile: null,
      weeklyReportLineConfig: [],
      weeklyReportHistory: [
        {
          id: "weekly-old",
          periodId: "week-old",
          periodLabel: "Old week",
          rangeStartDate: new Date(2026, 2, 2).toISOString(),
          rangeEndDate: new Date(2026, 2, 8).toISOString(),
          source: "generated" as const,
          generatedAt: new Date(2026, 2, 8).toISOString(),
          updatedAt: new Date(2026, 2, 8).toISOString(),
          recommendations: {
            goodNews: "",
            challenges: "",
            nextGoals: "",
            conclusions: "",
          },
          narrative: {
            goodNews: "",
            challenges: "",
            nextGoals: "",
            conclusions: "",
          },
          markdown: "old weekly",
          snapshot: {
            projectName: "QA",
            periodId: "week-old",
            periodLabel: "Old week",
            rangeStartDate: new Date(2026, 2, 2).toISOString(),
            rangeEndDate: new Date(2026, 2, 8).toISOString(),
            kickoffDate: null,
            finishLabel: "Finish",
            deadlineDate: null,
            overallProgressLabel: "Progress",
            overallProgressPercent: 0,
            elapsedToDeadlinePercent: null,
            weeklyPlannedHours: 0,
            weeklyActualHours: 0,
            totalActualHours: 0,
            projectManagerName: "",
            idealConceptLabel: "ИК",
            idealConceptUrl: "",
            projectLinkLabel: "Проект",
            projectLinkUrl: "",
            groupRollups: [],
            milestoneRollups: [],
            lineSnapshots: [],
          },
        },
      ],
      tasksData: [],
    };

    const snapshot = deserializeSnapshot(serialized);

    expect(snapshot.weeklyReportHistory[0]?.snapshot?.lineFacts).toEqual([]);
    expect(snapshot.importHistory).toEqual([]);
  });

  it("hydrates legacy import history as non-reversible", () => {
    const snapshot = deserializeSnapshot({
      projectName: "Legacy",
      projectStartDate: new Date("2026-04-01").toISOString(),
      groups: [], roles: [], taskTypes: [], workNorms: [], epicTemplates: [], resources: [],
      resourceRates: [], resourceLoads: [], resourcePayments: [], serviceExpenses: [], assignments: [],
      resourceCalendars: [], reportingPeriods: [], weeklyProfile: null, weeklyReportHistory: [],
      weeklyReportLineConfig: [], tasksData: [],
      importHistory: [{
        id: "legacy",
        kind: "payment-csv",
        importedAt: new Date("2026-04-02").toISOString(),
        sourceHash: null,
        sourceFileName: null,
        previewHours: null,
        actualHours: null,
        previewAccruedAmount: null,
        actualAccruedAmount: null,
        previewPaidAmount: 10,
        actualPaidAmount: 10,
      }],
    } as unknown as Parameters<typeof deserializeSnapshot>[0]);

    expect(snapshot.importHistory?.[0]).toMatchObject({
      id: "legacy",
      appliedRevision: null,
      rollbackAvailable: false,
    });
  });
});
