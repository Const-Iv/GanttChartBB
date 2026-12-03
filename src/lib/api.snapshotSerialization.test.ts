import { afterEach, describe, expect, it, vi } from "vitest";

import {
  buildCurrentProjectWorkspaceDocument,
  deserializeSnapshot,
  serializeSnapshot,
} from "@/lib/api";
import type { ProjectSnapshot } from "@/lib/types";

describe("serializeSnapshot", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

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

    snapshot.tasksData[0].manualStartDay = "2026-04-04";
    const reopened = deserializeSnapshot(JSON.parse(JSON.stringify(serializeSnapshot(snapshot))));
    expect(reopened.tasksData[0].manualStartDay).toBe("2026-04-04");
    expect(() => serializeSnapshot(snapshot)).not.toThrow();
    expect(serializeSnapshot(snapshot).tasksData[0]?.startDate).toBe("2026-04-01T12:00:00.000Z");
    expect(serializeSnapshot(snapshot).importHistory?.[0]?.importedAt).toBe("2026-04-02T10:00:00.000Z");
  });

  it("hydrates business dates by the fixed UTC+3 date key", () => {
    const snapshot = deserializeSnapshot({
      projectName: "Timezone QA",
      projectStartDate: "2026-08-04T21:00:00.000Z",
      groups: [], roles: [], taskTypes: [], workNorms: [], epicTemplates: [], resources: [],
      resourceRates: [], resourceLoads: [], resourcePayments: [], serviceExpenses: [], assignments: [],
      resourceCalendars: [], weeklyProfile: null, weeklyReportHistory: [], weeklyReportLineConfig: [],
      reportingPeriods: [{
        id: "reporting-week-2026-08-05",
        kind: "week",
        label: "ОГ 26/27 · 2.1.3",
        startDate: "2026-08-04T21:00:00.000Z",
        endDate: "2026-08-10T21:00:00.000Z",
        order: 19,
      }],
      tasksData: [],
    } as unknown as Parameters<typeof deserializeSnapshot>[0]);

    expect(snapshot.projectStartDate.toISOString()).toBe("2026-08-05T12:00:00.000Z");
    expect(snapshot.reportingPeriods[0]?.startDate.toISOString()).toBe("2026-08-05T12:00:00.000Z");
    expect(snapshot.reportingPeriods[0]?.endDate.toISOString()).toBe("2026-08-11T12:00:00.000Z");
  });

  it("fails closed when a required or optional snapshot business date is malformed", () => {
    const baseSnapshot = {
      projectName: "Invalid date QA",
      projectStartDate: "2026-04-01",
      groups: [], roles: [], taskTypes: [], workNorms: [], epicTemplates: [], resources: [],
      resourceRates: [], resourceLoads: [], resourcePayments: [], serviceExpenses: [], assignments: [],
      resourceCalendars: [], reportingPeriods: [], weeklyProfile: null, weeklyReportHistory: [],
      weeklyReportLineConfig: [], tasksData: [],
    } as unknown as Parameters<typeof deserializeSnapshot>[0];

    expect(() => deserializeSnapshot({ ...baseSnapshot, projectStartDate: "not-a-date" })).toThrow(
      "Invalid required business date"
    );
    expect(() => deserializeSnapshot({
      ...baseSnapshot,
      tasksData: [{
        id: "task-1",
        name: "Task",
        startDate: "2026-02-31",
        constraintDate: "not-a-date",
        duration: 1,
        progress: 0,
        dependencies: [],
        assignedResources: [],
        groupId: null,
        isParent: false,
        level: 0,
        order: 0,
        status: "todo",
      }],
    } as unknown as Parameters<typeof deserializeSnapshot>[0])).toThrow("Invalid required business date");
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

  it("keeps server provenance while exporting the current local tab as workspace v3", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({
        version: 3,
        state: { projectName: "Server version" },
        viewState: null,
        scenarios: [{ id: "scenario-server" }],
        planBaselines: [{ id: "baseline-server" }],
        periodPlanVersions: [{ id: "period-plan-server" }],
        pmPlanVersions: [{ id: "pm-plan-server" }],
        pmPlanCorrectAssignments: [{ id: "correct-plan-server" }],
        pmPlanDeletionBackups: [{ id: "deleted-plan-server" }],
        taskCompletionEvents: [{ id: "completion-server" }],
      }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const localSnapshot = deserializeSnapshot({
      projectName: "Local unsaved version",
      projectStartDate: "2026-08-05T12:00:00.000Z",
      groups: [], roles: [], taskTypes: [], workNorms: [], epicTemplates: [], resources: [],
      resourceRates: [], resourceLoads: [], resourcePayments: [], serviceExpenses: [], assignments: [],
      resourceCalendars: [], reportingPeriods: [], weeklyProfile: null, weeklyReportHistory: [],
      weeklyReportLineConfig: [], tasksData: [],
    } as unknown as Parameters<typeof deserializeSnapshot>[0]);

    const exported = await buildCurrentProjectWorkspaceDocument(
      localSnapshot,
      { activeTab: "analytics" } as unknown as NonNullable<
        Parameters<typeof buildCurrentProjectWorkspaceDocument>[1]
      >,
      "project/1",
    );

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/state/workspace?projectId=project%2F1",
      expect.objectContaining({ credentials: "include" }),
    );
    expect(exported).toMatchObject({
      version: 3,
      state: { projectName: "Local unsaved version" },
      viewState: { activeTab: "analytics" },
      pmPlanVersions: [{ id: "pm-plan-server" }],
      pmPlanCorrectAssignments: [{ id: "correct-plan-server" }],
      pmPlanDeletionBackups: [{ id: "deleted-plan-server" }],
      taskCompletionEvents: [{ id: "completion-server" }],
    });
  });
});
