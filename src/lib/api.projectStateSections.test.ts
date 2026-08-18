import { afterEach, describe, expect, it, vi } from "vitest";
import { createInitialSnapshot } from "@/lib/initialState";
import {
  getProjectStateShell,
  loadProjectStateSections,
  mergeProjectStateSectionBundles,
  serializeSnapshot,
  type ProjectStateSectionsBundle,
} from "@/lib/api";

const revision = (projectRevision: number, viewRevision = 2) => ({
  projectRevision,
  viewRevision,
  updatedAt: "2026-08-18T12:00:00.000Z",
  viewUpdatedAt: "2026-08-18T12:00:00.000Z",
});

const createBundles = () => {
  const snapshot = createInitialSnapshot();
  const resourceId = snapshot.resources[0]?.id ?? "resource-1";
  snapshot.administrativeWorkloadNorms = [{
    id: "admin-norm-1",
    resourceId,
    effectiveDate: new Date("2026-08-18T00:00:00.000Z"),
    mode: "detailed",
    capacityPercent: 0,
    fixedWeeklyHours: 0,
    dailyHoursPerWorkingDay: 1,
    weeklyCategoryHours: 2,
    otherWeeklyHours: 3,
  }];
  snapshot.administrativeWorkloadFacts = [{
    id: "admin-fact-1",
    resourceId,
    date: new Date("2026-08-18T00:00:00.000Z"),
    category: "daily",
    hours: 2,
  }];
  const serialized = serializeSnapshot(snapshot);
  const shell: ProjectStateSectionsBundle = {
    sections: {
      shell: {
        state: {
          projectName: serialized.projectName,
          projectStartDate: serialized.projectStartDate,
          planningPolicy: serialized.planningPolicy,
          reportingTimezone: serialized.reportingTimezone,
        },
        viewState: null,
      },
    },
    revision: revision(7),
  };
  const remaining: ProjectStateSectionsBundle = {
    sections: {
      schedule: { state: {
        tasksData: serialized.tasksData,
        groups: serialized.groups,
        workNorms: serialized.workNorms,
        resources: serialized.resources,
        resourceLoads: serialized.resourceLoads,
        administrativeWorkloadNorms: serialized.administrativeWorkloadNorms,
        administrativeWorkloadFacts: serialized.administrativeWorkloadFacts,
        assignments: serialized.assignments,
        resourceCalendars: serialized.resourceCalendars,
      } },
      catalog: { state: {
        roles: serialized.roles,
        taskTypes: serialized.taskTypes,
        epicTemplates: serialized.epicTemplates,
        resourceRates: serialized.resourceRates,
      } },
      budget: { state: {
        resourcePayments: serialized.resourcePayments,
        importHistory: serialized.importHistory,
        serviceExpenses: serialized.serviceExpenses,
      } },
      reporting: { state: {
        reportingPeriods: serialized.reportingPeriods,
        weeklyProfile: serialized.weeklyProfile,
        weeklyReportHistory: serialized.weeklyReportHistory,
        weeklyReportLineConfig: serialized.weeklyReportLineConfig,
      } },
    },
    revision: revision(7),
  };
  return { shell, remaining };
};

describe("project state section assembly", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("hydrates one complete snapshot only when every section has one revision", () => {
    const { shell, remaining } = createBundles();
    const merged = mergeProjectStateSectionBundles([shell, remaining]);

    expect(merged?.revision.projectRevision).toBe(7);
    expect(merged?.state?.projectName).toBe(createInitialSnapshot().projectName);
    expect(merged?.state?.projectStartDate).toBeInstanceOf(Date);
    expect(merged?.state?.tasksData.length).toBe(createInitialSnapshot().tasksData.length);
    expect(merged?.state?.administrativeWorkloadNorms).toEqual([
      expect.objectContaining({ id: "admin-norm-1", mode: "detailed", effectiveDate: expect.any(Date) }),
    ]);
    expect(merged?.state?.administrativeWorkloadFacts).toEqual([
      expect.objectContaining({ id: "admin-fact-1", category: "daily", date: expect.any(Date) }),
    ]);
  });

  it("rejects mixed project or view revisions", () => {
    const projectMismatch = createBundles();
    projectMismatch.remaining.revision = revision(8);
    expect(mergeProjectStateSectionBundles([projectMismatch.shell, projectMismatch.remaining])).toBeNull();

    const viewMismatch = createBundles();
    viewMismatch.remaining.revision = revision(7, 3);
    expect(mergeProjectStateSectionBundles([viewMismatch.shell, viewMismatch.remaining])).toBeNull();
  });

  it("exposes only lightweight shell identity before assembly", () => {
    const { shell } = createBundles();
    expect(getProjectStateShell(shell)).toEqual({
      projectName: createInitialSnapshot().projectName,
      projectStartDate: expect.any(String),
      projectRevision: 7,
    });
  });

  it("deduplicates simultaneous requests for the same normalized section identity", async () => {
    let releaseResponse!: (response: Response) => void;
    const fetchMock = vi.fn<typeof fetch>(() => new Promise<Response>((resolve) => {
      releaseResponse = resolve;
    }));
    vi.stubGlobal("fetch", fetchMock);

    const first = loadProjectStateSections("project-1", ["shell"]);
    const second = loadProjectStateSections("project-1", ["shell", "shell"]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    releaseResponse(new Response(JSON.stringify({
      sections: { shell: { state: { projectName: "Project", projectStartDate: "2026-08-18" } } },
      revision: revision(1),
    }), { status: 200, headers: { "content-type": "application/json" } }));

    expect(await first).toEqual(await second);
  });
});
