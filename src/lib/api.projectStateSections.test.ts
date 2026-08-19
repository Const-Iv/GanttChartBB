import { afterEach, describe, expect, it, vi } from "vitest";
import { createInitialSnapshot } from "@/lib/initialState";
import {
  getProjectStateShell,
  loadProjectStateStaged,
  loadProjectStateSections,
  mergeProjectStateBackgroundBundle,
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
  const critical: ProjectStateSectionsBundle = {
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
    },
    revision: revision(7),
  };
  const background: ProjectStateSectionsBundle = {
    sections: {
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
  const remaining: ProjectStateSectionsBundle = {
    sections: { ...critical.sections, ...background.sections },
    revision: revision(7),
  };
  return { shell, critical, background, remaining };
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

  it("rejects mixed project revisions without coupling non-view sections to view revision", () => {
    const projectMismatch = createBundles();
    projectMismatch.remaining.revision = revision(8);
    expect(mergeProjectStateSectionBundles([projectMismatch.shell, projectMismatch.remaining])).toBeNull();

    const viewMismatch = createBundles();
    viewMismatch.remaining.revision = revision(7, 3);
    expect(mergeProjectStateSectionBundles([viewMismatch.shell, viewMismatch.remaining])).not.toBeNull();

    const duplicateShell = createBundles();
    duplicateShell.shell.revision = revision(7, 3);
    expect(mergeProjectStateSectionBundles([createBundles().shell, duplicateShell.shell], ["shell"]))
      .toBeNull();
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

  it("starts critical and background requests together and exposes critical before background", async () => {
    const { shell, critical, background } = createBundles();
    let resolveCritical!: (response: Response) => void;
    let resolveBackground!: (response: Response) => void;
    const fetchMock = vi.fn<typeof fetch>((input) => {
      const sections = new URL(String(input), "http://test").searchParams.get("sections");
      if (sections === "shell") {
        return Promise.resolve(new Response(JSON.stringify(shell), { status: 200 }));
      }
      if (sections === "catalog,schedule") {
        return new Promise<Response>((resolve) => { resolveCritical = resolve; });
      }
      if (sections === "budget,reporting") {
        return new Promise<Response>((resolve) => { resolveBackground = resolve; });
      }
      throw new Error(`Unexpected sections: ${sections}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    const onCritical = vi.fn();
    let settled = false;
    const staged = loadProjectStateStaged("project-staged", { onCritical });
    void staged.finally(() => { settled = true; });

    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    expect(fetchMock.mock.calls.map(([input]) =>
      new URL(String(input), "http://test").searchParams.get("sections")
    ))
      .toEqual(["shell", "catalog,schedule", "budget,reporting"]);

    resolveCritical(new Response(JSON.stringify(critical), { status: 200 }));
    await vi.waitFor(() => expect(onCritical).toHaveBeenCalledTimes(1));
    expect(settled).toBe(false);
    expect(onCritical.mock.calls[0]?.[0]).toBeTruthy();

    resolveBackground(new Response(JSON.stringify(background), { status: 200 }));
    const result = await staged;
    expect(result.status).toBe("ready");
    expect(result.complete?.state?.tasksData).toBe(result.critical?.state?.tasksData);
  });

  it("keeps a usable critical snapshot when background loading fails", async () => {
    const { shell, critical } = createBundles();
    vi.stubGlobal("fetch", vi.fn<typeof fetch>((input) => {
      const sections = new URL(String(input), "http://test").searchParams.get("sections");
      if (sections === "shell") return Promise.resolve(new Response(JSON.stringify(shell), { status: 200 }));
      if (sections === "catalog,schedule") {
        return Promise.resolve(new Response(JSON.stringify(critical), { status: 200 }));
      }
      return Promise.resolve(new Response("failure", { status: 500 }));
    }));
    const onCritical = vi.fn();

    const result = await loadProjectStateStaged("project-background-error", { onCritical });
    expect(result.status).toBe("background-error");
    expect(result.critical?.state?.tasksData.length).toBeGreaterThan(0);
    expect(result.complete).toBeNull();
    expect(onCritical).toHaveBeenCalledTimes(1);
  });

  it("restarts from shell once after a project revision mismatch", async () => {
    const first = createBundles();
    first.critical.revision = revision(8);
    first.background.revision = revision(8);
    const second = createBundles();
    second.shell.revision = revision(8);
    second.critical.revision = revision(8);
    second.background.revision = revision(8);
    let shellAttempt = 0;
    const fetchMock = vi.fn<typeof fetch>((input) => {
      const sections = new URL(String(input), "http://test").searchParams.get("sections");
      if (sections === "shell") {
        shellAttempt += 1;
        return Promise.resolve(new Response(JSON.stringify(shellAttempt === 1 ? first.shell : second.shell), { status: 200 }));
      }
      const bundle = shellAttempt === 1 ? first : second;
      return Promise.resolve(new Response(JSON.stringify(
        sections === "catalog,schedule" ? bundle.critical : bundle.background,
      ), { status: 200 }));
    });
    vi.stubGlobal("fetch", fetchMock);
    const onShell = vi.fn();

    const result = await loadProjectStateStaged("project-revision-retry", { onShell });
    expect(result.status).toBe("ready");
    expect(result.complete?.revision.projectRevision).toBe(8);
    expect(onShell.mock.calls.map(([, attempt]) => attempt)).toEqual([1, 2]);
    expect(fetchMock).toHaveBeenCalledTimes(6);
  });

  it("merges only background fields into an already deserialized critical snapshot", () => {
    const { shell, critical, background } = createBundles();
    const criticalSnapshot = mergeProjectStateSectionBundles(
      [shell, critical],
      ["shell", "schedule", "catalog"],
    );
    expect(criticalSnapshot).not.toBeNull();
    const complete = mergeProjectStateBackgroundBundle(criticalSnapshot!, background);
    expect(complete?.state?.tasksData).toBe(criticalSnapshot?.state?.tasksData);
    expect(complete?.state?.reportingPeriods.length).toBeGreaterThan(0);
  });
});
