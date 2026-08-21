import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const Database = require("better-sqlite3");

const dbPath = path.resolve(process.cwd(), "tmp", `qa-project-changes-noop-${Date.now()}.sqlite`);
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
process.env.DB_PATH = dbPath;

const {
  applyProjectChanges,
  getProjectStateMetadata,
  initDb,
  listProjects,
  loadProjectState,
  loadProjectViewState,
  saveProjectState,
} = require("../../src/db");

const projectId = "qa-project-noop";
const fixedUpdatedAt = "2026-03-20T10:00:00.000Z";
const baseState = {
  projectName: "No-op Project",
  projectStartDate: "2026-03-10T00:00:00.000Z",
  tasksData: [],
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
  weeklyReportHistory: [],
  weeklyReportLineConfig: [],
};
const baseViewState = {
  activeTab: "gantt",
  dictTab: "roles",
};

const buildRevisionTask = (overrides = {}) => ({
  id: "epic-1",
  name: "Epic 1",
  startDate: "2026-03-10T00:00:00.000Z",
  duration: 5,
  dependencies: [],
  status: "todo",
  groupId: "group-1",
  parentId: null,
  isParent: true,
  isMilestone: false,
  isCollapsed: false,
  level: 0,
  order: 0,
  taskTypeId: null,
  workUnits: null,
  work: null,
  assignedResources: [],
  constraintType: "ASAP",
  constraintDate: null,
  progress: 0,
  actualStart: null,
  actualFinish: null,
  breakDates: [],
  manualWorkingDates: [],
  plannedDailyHours: {},
  segments: [],
  earlyStart: null,
  earlyFinish: null,
  lateStart: null,
  lateFinish: null,
  float: null,
  isCritical: false,
  ...overrides,
});

const createRevisionFixture = (suffix, taskOverrides = {}) => {
  const fixtureProjectId = `qa-project-revision-${suffix}`;
  const group = {
    id: "group-1",
    name: "Group 1",
    color: "#111111",
    isCollapsed: false,
    order: 0,
  };
  const task = buildRevisionTask(taskOverrides);
  const state = {
    ...baseState,
    projectName: `Revision ${suffix}`,
    groups: [group],
    tasksData: [task],
  };
  saveProjectState({ state, viewState: baseViewState }, fixtureProjectId);
  sqlite
    .prepare("UPDATE projects SET updated_at = ?, view_updated_at = NULL WHERE id = ?")
    .run(fixedUpdatedAt, fixtureProjectId);
  return { fixtureProjectId, group, state, task };
};

const buildRevisionPayload = ({
  fixtureProjectId,
  state,
  changes,
  changeId,
  baseProjectRevision,
  baseViewRevision,
  businessTouched,
}) => {
  const metadata = getProjectStateMetadata(fixtureProjectId);
  return {
    write: {
      changeId,
      baseProjectRevision: baseProjectRevision ?? metadata.projectRevision,
      baseViewRevision: baseViewRevision ?? metadata.viewRevision,
      ...(businessTouched === undefined ? {} : { businessTouched }),
    },
    project: {
      name: state.projectName,
      startDate: state.projectStartDate,
    },
    changes,
  };
};

let sqlite;

before(() => {
  initDb();
  saveProjectState({ state: baseState, viewState: baseViewState }, projectId);
  sqlite = new Database(dbPath);
  sqlite.prepare("UPDATE projects SET updated_at = ? WHERE id = ?").run(fixedUpdatedAt, projectId);
});

after(() => {
  sqlite?.close();
  fs.rmSync(dbPath, { force: true });
});

const getProject = () => listProjects().find((project) => project.id === projectId);

describe("applyProjectChanges no-op guard", () => {
  it("does not touch updated_at for an identical project/view payload with no entity changes", () => {
    const beforeMetadata = getProjectStateMetadata(projectId);
    const acknowledgment = applyProjectChanges(
      {
        write: {
          changeId: "noop-1",
          baseProjectRevision: beforeMetadata.projectRevision,
          baseViewRevision: beforeMetadata.viewRevision,
        },
        project: {
          name: baseState.projectName,
          startDate: new Date(baseState.projectStartDate),
          viewState: baseViewState,
        },
        changes: {},
      },
      projectId
    );

    assert.equal(getProject().updatedAt, fixedUpdatedAt);
    assert.equal(acknowledgment.applied, false);
    assert.equal(acknowledgment.projectRevision, beforeMetadata.projectRevision);
    assert.equal(acknowledgment.viewRevision, beforeMetadata.viewRevision);
  });

  it("saves view changes without mutating the business revision or timestamp", () => {
    const beforeMetadata = getProjectStateMetadata(projectId);
    const payload = {
      write: {
        changeId: "view-change-1",
        baseProjectRevision: beforeMetadata.projectRevision,
        baseViewRevision: beforeMetadata.viewRevision,
      },
      project: {
        name: baseState.projectName,
        startDate: new Date(baseState.projectStartDate),
        viewState: {
          ...baseViewState,
          activeTab: "analytics",
        },
      },
      changes: {},
    };
    const acknowledgment = applyProjectChanges(
      payload,
      projectId
    );

    assert.equal(getProject().updatedAt, fixedUpdatedAt);
    assert.equal(acknowledgment.projectRevision, beforeMetadata.projectRevision);
    assert.equal(acknowledgment.viewRevision, beforeMetadata.viewRevision + 1);
    assert.equal(loadProjectViewState(projectId).activeTab, "analytics");

    const replay = applyProjectChanges(payload, projectId);
    assert.deepEqual(replay, { ...acknowledgment, replayed: true });
    assert.deepEqual(getProjectStateMetadata(projectId), {
      ...getProjectStateMetadata(projectId),
      projectRevision: acknowledgment.projectRevision,
      viewRevision: acknowledgment.viewRevision,
    });
  });

  it("keeps stale view-only writes isolated by normalized authenticated principal", () => {
    const fixture = createRevisionFixture("principal-view-isolation");
    const beforeMetadata = getProjectStateMetadata(fixture.fixtureProjectId, "Alice");

    const writeView = (principal, activeTab, index) =>
      applyProjectChanges(
        {
          write: {
            changeId: `shared-view-action-${index}`,
            baseProjectRevision: beforeMetadata.projectRevision,
            baseViewRevision: 999,
          },
          project: {
            name: fixture.state.projectName,
            startDate: fixture.state.projectStartDate,
            viewState: { ...baseViewState, activeTab, actionIndex: index },
          },
          changes: {},
        },
        fixture.fixtureProjectId,
        principal
      );

    ["analytics", "budget", "planning"].forEach((activeTab, index) => {
      const acknowledgment = writeView(" Alice ", activeTab, index + 1);
      assert.equal(acknowledgment.projectRevision, beforeMetadata.projectRevision);
      assert.equal(acknowledgment.viewRevision, index + 1);
    });
    ["team", "dict", "scenarios"].forEach((activeTab, index) => {
      const acknowledgment = writeView("BOB", activeTab, index + 1);
      assert.equal(acknowledgment.projectRevision, beforeMetadata.projectRevision);
      assert.equal(acknowledgment.viewRevision, index + 1);
    });

    assert.equal(loadProjectViewState(fixture.fixtureProjectId, "alice").activeTab, "planning");
    assert.equal(loadProjectViewState(fixture.fixtureProjectId, " bob ").activeTab, "scenarios");
    assert.equal(loadProjectViewState(fixture.fixtureProjectId).activeTab, "gantt");
    assert.equal(getProjectStateMetadata(fixture.fixtureProjectId, "ALICE").viewRevision, 3);
    assert.equal(getProjectStateMetadata(fixture.fixtureProjectId, "bob").viewRevision, 3);
    assert.equal(getProject().updatedAt, fixedUpdatedAt);
  });

  it("rejects a stale business revision and accepts the current revision once", () => {
    const beforeMetadata = getProjectStateMetadata(projectId);
    const stalePayload = {
      write: {
        changeId: "business-stale-1",
        baseProjectRevision: Math.max(0, beforeMetadata.projectRevision - 1),
        baseViewRevision: beforeMetadata.viewRevision,
      },
      project: {
        name: "Stale write must not win",
        startDate: new Date(baseState.projectStartDate),
      },
      changes: {},
    };

    assert.throws(
      () => applyProjectChanges(stalePayload, projectId),
      (error) => error?.code === "PROJECT_REVISION_CONFLICT"
    );
    assert.equal(getProject().name, baseState.projectName);

    const currentPayload = {
      ...stalePayload,
      write: {
        ...stalePayload.write,
        changeId: "business-current-1",
        baseProjectRevision: beforeMetadata.projectRevision,
      },
      project: {
        ...stalePayload.project,
        name: "Current revision wins",
      },
    };
    const acknowledgment = applyProjectChanges(currentPayload, projectId);
    assert.equal(acknowledgment.applied, true);
    assert.equal(acknowledgment.projectRevision, beforeMetadata.projectRevision + 1);
    assert.equal(getProject().name, "Current revision wins");
  });

  it("rejects stale business intent even when its final entity value is already identical", () => {
    const fixture = createRevisionFixture("stale-identical-intent");
    const beforeMetadata = getProjectStateMetadata(fixture.fixtureProjectId);
    const concurrentGroup = { ...fixture.group, name: "Shared target" };
    const concurrentTask = { ...fixture.task, name: "Concurrent task change" };

    applyProjectChanges(
      buildRevisionPayload({
        ...fixture,
        changeId: "concurrent-group-and-task",
        changes: {
          groups: { upsert: [concurrentGroup] },
          tasks: { upsert: [concurrentTask] },
        },
      }),
      fixture.fixtureProjectId,
    );

    const staleIntent = buildRevisionPayload({
      ...fixture,
      changeId: "stale-identical-group-intent",
      baseProjectRevision: beforeMetadata.projectRevision,
      businessTouched: true,
      changes: { groups: { upsert: [concurrentGroup] } },
    });

    assert.throws(
      () => applyProjectChanges(staleIntent, fixture.fixtureProjectId),
      (error) => error?.code === "PROJECT_REVISION_CONFLICT",
    );
    assert.equal(loadProjectState(fixture.fixtureProjectId).tasksData[0].name, "Concurrent task change");
  });

  it("keeps supporting legacy direct DB callers without write metadata", () => {
    applyProjectChanges(
      {
        project: {
          name: "Current revision wins",
          startDate: new Date(baseState.projectStartDate),
          viewState: {
            ...baseViewState,
            activeTab: "analytics",
          },
        },
        changes: {},
      },
      projectId
    );

    assert.equal(loadProjectViewState(projectId).activeTab, "analytics");
  });

  it("rejects duplicate actual provenance rows in both snapshot and patch writes", () => {
    const sourceRef = {
      source: "time-doctor",
      sourceFileName: "time-doctor.csv",
      sourceHash: "sha256-fixture",
      batchId: "time-doctor:sha256-fixture",
      sourceRowId: "sha256-fixture:row-2",
      importedAt: "2026-07-23T08:00:00.000Z",
      operation: "append",
      seconds: 3600,
    };
    const duplicateAssignment = {
      taskId: "task-1",
      resourceId: "resource-1",
      units: 1,
      actualHours: 2,
      actualDaily: { "2026-07-22": 2 },
      actualProvenance: {
        "2026-07-22": [sourceRef, { ...sourceRef }],
      },
    };

    assert.throws(
      () => saveProjectState({ ...baseState, assignments: [duplicateAssignment] }, projectId),
      /Duplicate actual provenance.*date=2026-07-22.*sourceRowId=sha256-fixture:row-2/
    );
    assert.throws(
      () => applyProjectChanges(
        {
          project: {
            name: getProject().name,
            startDate: new Date(baseState.projectStartDate),
          },
          changes: {
            assignments: { upsert: [duplicateAssignment] },
          },
        },
        projectId
      ),
      /Duplicate actual provenance.*date=2026-07-22.*sourceRowId=sha256-fixture:row-2/
    );
  });

  it("classifies a group collapse-only upsert as a view change", () => {
    const fixture = createRevisionFixture("group-collapse");
    const beforeMetadata = getProjectStateMetadata(fixture.fixtureProjectId);
    const payload = buildRevisionPayload({
      ...fixture,
      changeId: "group-collapse-only",
      baseProjectRevision: Math.max(0, beforeMetadata.projectRevision - 1),
      changes: {
        groups: { upsert: [{ ...fixture.group, isCollapsed: true }] },
      },
    });
    const acknowledgment = applyProjectChanges(payload, fixture.fixtureProjectId);

    const afterMetadata = getProjectStateMetadata(fixture.fixtureProjectId);
    assert.equal(acknowledgment.projectRevision, beforeMetadata.projectRevision);
    assert.equal(acknowledgment.viewRevision, beforeMetadata.viewRevision + 1);
    assert.equal(afterMetadata.updatedAt, fixedUpdatedAt);
    assert.notEqual(afterMetadata.viewUpdatedAt, null);
    assert.equal(loadProjectState(fixture.fixtureProjectId).groups[0].isCollapsed, false);
    assert.deepEqual(loadProjectViewState(fixture.fixtureProjectId).collapsedGroupIds, ["group-1"]);

    const replay = applyProjectChanges(payload, fixture.fixtureProjectId);
    assert.deepEqual(replay, { ...acknowledgment, replayed: true });
  });

  it("treats equivalent project-day timestamps as the same metadata during a view-only patch", () => {
    const fixture = createRevisionFixture("same-project-day-collapse");
    const beforeMetadata = getProjectStateMetadata(fixture.fixtureProjectId);
    const payload = buildRevisionPayload({
      ...fixture,
      state: {
        ...fixture.state,
        projectStartDate: "2026-03-10T12:00:00.000Z",
      },
      changeId: "same-project-day-collapse-only",
      baseProjectRevision: Math.max(0, beforeMetadata.projectRevision - 1),
      changes: {
        groups: { upsert: [{ ...fixture.group, isCollapsed: true }] },
      },
    });
    const acknowledgment = applyProjectChanges(payload, fixture.fixtureProjectId);

    const afterMetadata = getProjectStateMetadata(fixture.fixtureProjectId);
    assert.equal(acknowledgment.projectRevision, beforeMetadata.projectRevision);
    assert.equal(acknowledgment.viewRevision, beforeMetadata.viewRevision + 1);
    assert.equal(afterMetadata.updatedAt, fixedUpdatedAt);
  });

  it("keeps explicit personal collapse arrays authoritative during a full save", () => {
    const fixture = createRevisionFixture("full-save-explicit-collapse");
    saveProjectState(
      {
        state: fixture.state,
        viewState: {
          ...baseViewState,
          collapsedGroupIds: [fixture.group.id],
          collapsedTopLevelEpicIds: [fixture.task.id],
        },
      },
      fixture.fixtureProjectId,
      "alice"
    );

    assert.equal(loadProjectState(fixture.fixtureProjectId).groups[0].isCollapsed, false);
    assert.equal(loadProjectState(fixture.fixtureProjectId).tasksData[0].isCollapsed, false);
    assert.deepEqual(loadProjectViewState(fixture.fixtureProjectId, "alice"), {
      ...baseViewState,
      collapsedGroupIds: [fixture.group.id],
      collapsedTopLevelEpicIds: [fixture.task.id],
    });
  });

  it("does not replace personal view state when a full save omits viewState", () => {
    const fixture = createRevisionFixture("full-save-without-view");
    saveProjectState(
      {
        state: fixture.state,
        viewState: { ...baseViewState, activeTab: "analytics" },
      },
      fixture.fixtureProjectId,
      "alice"
    );
    const beforeViewMetadata = getProjectStateMetadata(fixture.fixtureProjectId, "alice");

    saveProjectState({ state: fixture.state }, fixture.fixtureProjectId, "alice");

    const afterViewMetadata = getProjectStateMetadata(fixture.fixtureProjectId, "alice");
    assert.equal(loadProjectViewState(fixture.fixtureProjectId, "alice").activeTab, "analytics");
    assert.equal(afterViewMetadata.viewRevision, beforeViewMetadata.viewRevision);
    assert.equal(afterViewMetadata.viewUpdatedAt, beforeViewMetadata.viewUpdatedAt);
  });

  it("inherits collapse arrays when an older client sends view state without them", () => {
    const fixture = createRevisionFixture("legacy-view-collapse-fallback");
    applyProjectChanges(
      buildRevisionPayload({
        ...fixture,
        changeId: "legacy-view-collapse-first",
        changes: {
          groups: { upsert: [{ ...fixture.group, isCollapsed: true }] },
        },
      }),
      fixture.fixtureProjectId,
      "alice"
    );
    const metadata = getProjectStateMetadata(fixture.fixtureProjectId, "alice");

    applyProjectChanges(
      {
        write: {
          changeId: "legacy-view-without-collapse-arrays",
          baseProjectRevision: metadata.projectRevision,
          baseViewRevision: metadata.viewRevision,
        },
        project: {
          name: fixture.state.projectName,
          startDate: fixture.state.projectStartDate,
          viewState: { ...baseViewState, activeTab: "analytics" },
        },
        changes: {},
      },
      fixture.fixtureProjectId,
      "alice"
    );

    assert.deepEqual(loadProjectViewState(fixture.fixtureProjectId, "alice"), {
      ...baseViewState,
      activeTab: "analytics",
      collapsedGroupIds: [fixture.group.id],
      collapsedTopLevelEpicIds: [],
    });
  });

  it("rejects stale business data hidden inside a collapse upsert", () => {
    const fixture = createRevisionFixture("stale-business-data");
    const beforeBusinessChange = getProjectStateMetadata(fixture.fixtureProjectId);
    applyProjectChanges(
      buildRevisionPayload({
        ...fixture,
        changeId: "rename-before-collapse",
        changes: {
          groups: { upsert: [{ ...fixture.group, name: "Current group name" }] },
        },
      }),
      fixture.fixtureProjectId
    );

    assert.throws(
      () =>
        applyProjectChanges(
          buildRevisionPayload({
            ...fixture,
            changeId: "stale-collapse-after-rename",
            baseProjectRevision: beforeBusinessChange.projectRevision,
            changes: {
              groups: { upsert: [{ ...fixture.group, isCollapsed: true }] },
            },
          }),
          fixture.fixtureProjectId
        ),
      (error) => error?.code === "PROJECT_REVISION_CONFLICT"
    );
    const savedGroup = loadProjectState(fixture.fixtureProjectId).groups[0];
    assert.equal(savedGroup.name, "Current group name");
    assert.equal(savedGroup.isCollapsed, false);
    assert.deepEqual(loadProjectViewState(fixture.fixtureProjectId).collapsedGroupIds ?? [], []);
  });

  it("classifies a top-level epic collapse-only upsert as a view change", () => {
    const fixture = createRevisionFixture("epic-collapse");
    const beforeMetadata = getProjectStateMetadata(fixture.fixtureProjectId);
    const acknowledgment = applyProjectChanges(
      buildRevisionPayload({
        ...fixture,
        changeId: "epic-collapse-only",
        changes: {
          tasks: { upsert: [{ ...fixture.task, isCollapsed: true }] },
        },
      }),
      fixture.fixtureProjectId
    );

    const afterMetadata = getProjectStateMetadata(fixture.fixtureProjectId);
    assert.equal(acknowledgment.projectRevision, beforeMetadata.projectRevision);
    assert.equal(acknowledgment.viewRevision, beforeMetadata.viewRevision + 1);
    assert.equal(afterMetadata.updatedAt, fixedUpdatedAt);
    assert.notEqual(afterMetadata.viewUpdatedAt, null);
    assert.equal(loadProjectState(fixture.fixtureProjectId).tasksData[0].isCollapsed, false);
    assert.deepEqual(loadProjectViewState(fixture.fixtureProjectId).collapsedTopLevelEpicIds, ["epic-1"]);
  });

  it("accepts a stale view revision for a collapse-only upsert", () => {
    const fixture = createRevisionFixture("stale-view");
    const beforeMetadata = getProjectStateMetadata(fixture.fixtureProjectId);
    const acknowledgment = applyProjectChanges(
      buildRevisionPayload({
        ...fixture,
        changeId: "stale-view-collapse",
        baseViewRevision: beforeMetadata.viewRevision + 1,
        changes: {
          groups: { upsert: [{ ...fixture.group, isCollapsed: true }] },
        },
      }),
      fixture.fixtureProjectId
    );
    assert.equal(acknowledgment.projectRevision, beforeMetadata.projectRevision);
    assert.equal(acknowledgment.viewRevision, beforeMetadata.viewRevision + 1);
    assert.equal(loadProjectState(fixture.fixtureProjectId).groups[0].isCollapsed, false);
    assert.deepEqual(loadProjectViewState(fixture.fixtureProjectId).collapsedGroupIds, ["group-1"]);
  });

  it("increments the view revision once for a combined group and epic collapse", () => {
    const fixture = createRevisionFixture("combined-collapse");
    const beforeMetadata = getProjectStateMetadata(fixture.fixtureProjectId);
    const acknowledgment = applyProjectChanges(
      buildRevisionPayload({
        ...fixture,
        changeId: "combined-collapse",
        changes: {
          groups: { upsert: [{ ...fixture.group, isCollapsed: true }] },
          tasks: { upsert: [{ ...fixture.task, isCollapsed: true }] },
        },
      }),
      fixture.fixtureProjectId
    );

    const savedState = loadProjectState(fixture.fixtureProjectId);
    assert.equal(acknowledgment.projectRevision, beforeMetadata.projectRevision);
    assert.equal(acknowledgment.viewRevision, beforeMetadata.viewRevision + 1);
    assert.equal(savedState.groups[0].isCollapsed, false);
    assert.equal(savedState.tasksData[0].isCollapsed, false);
    assert.deepEqual(loadProjectViewState(fixture.fixtureProjectId), {
      ...baseViewState,
      collapsedGroupIds: ["group-1"],
      collapsedTopLevelEpicIds: ["epic-1"],
    });
  });

  it("increments both revisions for a mixed collapse and business change", () => {
    const fixture = createRevisionFixture("mixed-change");
    const beforeMetadata = getProjectStateMetadata(fixture.fixtureProjectId);
    const acknowledgment = applyProjectChanges(
      buildRevisionPayload({
        ...fixture,
        changeId: "mixed-collapse-business",
        changes: {
          groups: {
            upsert: [{ ...fixture.group, name: "Renamed group", isCollapsed: true }],
          },
        },
      }),
      fixture.fixtureProjectId
    );

    const afterMetadata = getProjectStateMetadata(fixture.fixtureProjectId);
    assert.equal(acknowledgment.projectRevision, beforeMetadata.projectRevision + 1);
    assert.equal(acknowledgment.viewRevision, beforeMetadata.viewRevision + 1);
    assert.notEqual(afterMetadata.updatedAt, fixedUpdatedAt);
    assert.notEqual(afterMetadata.viewUpdatedAt, null);
    const savedGroup = loadProjectState(fixture.fixtureProjectId).groups[0];
    assert.equal(savedGroup.name, "Renamed group");
    assert.equal(savedGroup.isCollapsed, false);
    assert.deepEqual(loadProjectViewState(fixture.fixtureProjectId).collapsedGroupIds, ["group-1"]);
  });

  it("uses the final repeated upsert state and keeps an identical result as a no-op", () => {
    const fixture = createRevisionFixture("repeated-upsert");
    const beforeMetadata = getProjectStateMetadata(fixture.fixtureProjectId);
    const payload = buildRevisionPayload({
      ...fixture,
      changeId: "repeated-collapse-noop",
      changes: {
        groups: {
          upsert: [
            { ...fixture.group, isCollapsed: true },
            { ...fixture.group, isCollapsed: false },
          ],
        },
      },
    });
    const acknowledgment = applyProjectChanges(payload, fixture.fixtureProjectId);

    assert.equal(acknowledgment.applied, false);
    assert.equal(acknowledgment.projectRevision, beforeMetadata.projectRevision);
    assert.equal(acknowledgment.viewRevision, beforeMetadata.viewRevision);
    assert.deepEqual(getProjectStateMetadata(fixture.fixtureProjectId), beforeMetadata);

    const replay = applyProjectChanges(payload, fixture.fixtureProjectId);
    assert.deepEqual(replay, { ...acknowledgment, replayed: true });
  });

  it("increments both revisions for a delete plus an unrelated collapse", () => {
    const fixture = createRevisionFixture("delete-and-collapse");
    const secondGroup = {
      ...fixture.group,
      id: "group-2",
      name: "Group 2",
      order: 1,
    };
    saveProjectState(
      {
        state: { ...fixture.state, groups: [fixture.group, secondGroup] },
        viewState: baseViewState,
      },
      fixture.fixtureProjectId
    );
    sqlite
      .prepare("UPDATE projects SET updated_at = ?, view_updated_at = NULL WHERE id = ?")
      .run(fixedUpdatedAt, fixture.fixtureProjectId);
    const beforeMetadata = getProjectStateMetadata(fixture.fixtureProjectId);

    const acknowledgment = applyProjectChanges(
      buildRevisionPayload({
        ...fixture,
        changeId: "delete-one-collapse-another",
        changes: {
          groups: {
            delete: [fixture.group.id],
            upsert: [{ ...secondGroup, isCollapsed: true }],
          },
        },
      }),
      fixture.fixtureProjectId
    );

    assert.equal(acknowledgment.projectRevision, beforeMetadata.projectRevision + 1);
    assert.equal(acknowledgment.viewRevision, beforeMetadata.viewRevision + 1);
    assert.deepEqual(loadProjectState(fixture.fixtureProjectId).groups, [
      { ...secondGroup, isCollapsed: false },
    ]);
    assert.deepEqual(loadProjectViewState(fixture.fixtureProjectId).collapsedGroupIds, ["group-2"]);
  });

  it("cleans deleted collapse ids for every principal before an id can be reused", () => {
    const fixture = createRevisionFixture("cross-principal-collapse-cleanup");
    const collapseFor = (principal, changeId) =>
      applyProjectChanges(
        buildRevisionPayload({
          ...fixture,
          changeId,
          changes: {
            groups: { upsert: [{ ...fixture.group, isCollapsed: true }] },
            tasks: { upsert: [{ ...fixture.task, isCollapsed: true }] },
          },
        }),
        fixture.fixtureProjectId,
        principal
      );

    collapseFor("alice", "collapse-before-delete-alice");
    collapseFor("bob", "collapse-before-delete-bob");
    const bobBeforeDelete = getProjectStateMetadata(fixture.fixtureProjectId, "bob");
    const businessMetadata = getProjectStateMetadata(fixture.fixtureProjectId, "alice");

    applyProjectChanges(
      buildRevisionPayload({
        ...fixture,
        changeId: "delete-collapsed-entities",
        baseProjectRevision: businessMetadata.projectRevision,
        changes: {
          groups: { delete: [fixture.group.id] },
          tasks: { delete: [fixture.task.id] },
        },
      }),
      fixture.fixtureProjectId,
      "alice"
    );

    assert.deepEqual(loadProjectViewState(fixture.fixtureProjectId, "alice").collapsedGroupIds, []);
    assert.deepEqual(loadProjectViewState(fixture.fixtureProjectId, "alice").collapsedTopLevelEpicIds, []);
    assert.deepEqual(loadProjectViewState(fixture.fixtureProjectId, "bob").collapsedGroupIds, []);
    assert.deepEqual(loadProjectViewState(fixture.fixtureProjectId, "bob").collapsedTopLevelEpicIds, []);
    assert.equal(
      getProjectStateMetadata(fixture.fixtureProjectId, "bob").viewRevision,
      bobBeforeDelete.viewRevision + 1
    );
  });

  it("keeps ambiguous task and delete-plus-upsert operations on the business fail-safe path", () => {
    const fixture = createRevisionFixture("fail-safe", {
      id: "nested-parent",
      parentId: "epic-parent",
      level: 1,
    });
    const beforeTaskMetadata = getProjectStateMetadata(fixture.fixtureProjectId);
    const taskAcknowledgment = applyProjectChanges(
      buildRevisionPayload({
        ...fixture,
        changeId: "nested-collapse-business",
        changes: {
          tasks: { upsert: [{ ...fixture.task, isCollapsed: true }] },
        },
      }),
      fixture.fixtureProjectId
    );
    assert.equal(taskAcknowledgment.projectRevision, beforeTaskMetadata.projectRevision + 1);
    assert.equal(taskAcknowledgment.viewRevision, beforeTaskMetadata.viewRevision);
    assert.equal(loadProjectState(fixture.fixtureProjectId).tasksData[0].isCollapsed, true);

    const beforeDeleteMetadata = getProjectStateMetadata(fixture.fixtureProjectId);
    const deleteAcknowledgment = applyProjectChanges(
      buildRevisionPayload({
        ...fixture,
        changeId: "delete-upsert-business",
        changes: {
          groups: {
            delete: [fixture.group.id],
            upsert: [{ ...fixture.group, isCollapsed: true }],
          },
        },
      }),
      fixture.fixtureProjectId
    );
    assert.equal(deleteAcknowledgment.projectRevision, beforeDeleteMetadata.projectRevision + 1);
    assert.equal(deleteAcknowledgment.viewRevision, beforeDeleteMetadata.viewRevision);
  });

  it("keeps a missing collapse entity on the business fail-safe path", () => {
    const fixture = createRevisionFixture("missing-row");
    const beforeMetadata = getProjectStateMetadata(fixture.fixtureProjectId);
    const acknowledgment = applyProjectChanges(
      buildRevisionPayload({
        ...fixture,
        changeId: "missing-group-business",
        changes: {
          groups: {
            upsert: [
              {
                ...fixture.group,
                id: "group-missing",
                name: "Inserted group",
                isCollapsed: true,
              },
            ],
          },
        },
      }),
      fixture.fixtureProjectId
    );

    assert.equal(acknowledgment.projectRevision, beforeMetadata.projectRevision + 1);
    assert.equal(acknowledgment.viewRevision, beforeMetadata.viewRevision + 1);
    assert.deepEqual(loadProjectViewState(fixture.fixtureProjectId).collapsedGroupIds, ["group-missing"]);
  });
});
