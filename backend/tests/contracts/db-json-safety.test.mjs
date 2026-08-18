import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const Database = require("better-sqlite3");

const dbPath = path.resolve(process.cwd(), "tmp", `qa-json-safety-${Date.now()}.sqlite`);
process.env.DB_PATH = dbPath;

const {
  initDb,
  saveProjectState,
  loadProjectState,
  loadProjectViewState,
  saveNamedState,
  loadSavedState,
  createPlanBaseline,
  loadPlanBaseline,
  loadPlanBaselineRecord,
  listPlanBaselines,
  deletePlanBaseline,
  createPeriodPlanVersion,
  loadPeriodPlanVersion,
  listPmPlanVersions,
  loadPmPlanVersion,
  createPmPlanDraft,
  approvePmPlanVersion,
  assignCorrectPmPlanVersion,
  resolveCorrectPmPlanVersion,
  deleteOrArchivePmPlanVersion,
  listTaskCompletionEvents,
  deleteProject,
  createScenario,
  getScenario,
  cloneScenario,
  restoreProjectWorkspace,
} = require("../../src/db");

const createProjectState = (projectName) => ({
  projectName,
  projectStartDate: "2026-03-10T00:00:00.000Z",
  groups: [
    { id: "group-1", name: "Core", color: "#111111", isCollapsed: false, order: 1 },
  ],
  roles: [],
  taskTypes: [],
  workNorms: [],
  epicTemplates: [],
  resources: [
    {
      id: "res-1",
      firstName: "Иван",
      lastName: "Иванов",
      nickname: "",
      roleId: null,
      color: "#222222",
      maxUnits: 40,
      hourlyRate: 100,
      isActive: true,
    },
  ],
  resourceRates: [],
  resourceLoads: [],
  resourcePayments: [],
  serviceExpenses: [],
  assignments: [
    {
      taskId: "task-1",
      resourceId: "res-1",
      units: 100,
      actualHours: 1.5,
      actualDaily: { "2026-03-10": 1.5 },
      actualProvenance: {
        "2026-03-10": [
          {
            source: "time-doctor",
            sourceFileName: "td.csv",
            sourceHash: "fixture-hash",
            batchId: "time-doctor:fixture-hash",
            sourceRowId: "fixture-hash:row-2",
            importedAt: "2026-03-10T12:00:00.000Z",
            operation: "append",
            seconds: 5400,
          },
        ],
      },
    },
  ],
  resourceCalendars: [],
  reportingPeriods: [],
  weeklyProfile: null,
  weeklyReportHistory: [],
  weeklyReportLineConfig: [],
  tasksData: [
    {
      id: "task-1",
      name: "Task 1",
      startDate: "2026-03-10T00:00:00.000Z",
      duration: 2,
      dependencies: [],
      status: "todo",
      groupId: "group-1",
      parentId: null,
      isParent: false,
      isMilestone: false,
      isCollapsed: false,
      level: 0,
      order: 1,
      taskTypeId: null,
      workUnits: 8,
      work: 8,
      assignedResources: ["res-1"],
      progress: 0,
      breakDates: [],
      manualWorkingDates: [],
      plannedDailyHours: {
        "2026-03-10": 4,
        "2026-03-11": 4,
      },
      segments: [
        {
          id: "segment-task-1-1",
          startDate: "2026-03-10T00:00:00.000Z",
          duration: 2,
          status: "todo",
        },
      ],
      isCritical: false,
    },
  ],
});

const createWorkspaceViewState = () => ({
  activeTab: "analytics",
  dictTab: "services",
  taskFilters: { name: "task", groupId: "group-1", status: "todo", taskTypeId: "" },
  ganttGroupFilterIds: ["group-1"],
  ganttGroupFilterImplicitAll: false,
  ganttResourceFilterIds: ["res-1"],
  ganttResourceFilterImplicitAll: false,
  ganttIncludeUnassigned: true,
  taskViewShowCompleted: false,
  timelineSortMode: "assignee_asc",
  showHeatmap: false,
  showCriticalPathVisuals: false,
  inactiveHeatmapExpanded: true,
  expandedTaskSegments: ["task-1"],
  expandedResourceId: "res-1",
  teamIntervalStart: "2026-03-10T00:00:00.000Z",
  teamIntervalEnd: "2026-03-20T00:00:00.000Z",
  selectedPlanBaselineId: "",
  analyticsRoleIds: [],
  analyticsResourceIds: ["res-1"],
  analyticsIntervalStart: "2026-03-10T00:00:00.000Z",
  analyticsIntervalEnd: "2026-03-12T00:00:00.000Z",
  analyticsIntervalIsDefault: false,
  tableSorts: {
    budgetAssignments: { key: "date", direction: "desc" },
  },
  tableFilters: {
    budgetAssignments: { status: "todo" },
  },
  planFactPeriodKind: "cycle",
  planFactDimension: "resource",
  planFactMetric: "budget",
  planFactPeriodSort: { key: "period", direction: "asc" },
  bottleneckMode: "past_fact",
  bottleneckPastPeriodKind: "week",
  bottleneckPastPeriodId: "week-1",
  periodReportKind: "cycle",
  periodReportDay: "2026-03-10",
  periodReportPeriodId: "cycle-1",
  selectedScenarioIds: [],
  comparisonBaselineScenarioId: "",
  comparisonTopMetric: "balance",
  comparisonExpandedRoleRows: {},
});

const createPeriodPlanPayload = (baselineId) => ({
  kind: "cycle",
  rangeId: "cycle-1",
  label: "Cycle 1",
  status: "draft",
  baselineId,
  source: "generated",
  startDate: "2026-03-10T00:00:00.000Z",
  endDate: "2026-03-14T00:00:00.000Z",
  payload: {
    range: {
      kind: "cycle",
      id: "cycle-1",
      label: "Cycle 1",
      startDate: "2026-03-10T00:00:00.000Z",
      endDate: "2026-03-14T00:00:00.000Z",
    },
    summary: {
      plannedHours: 8,
      plannedCost: 800,
      plannedProgressStart: 0,
      plannedProgressEnd: 10,
      plannedProgressDelta: 10,
      plannedCostPer1Percent: 80,
    },
    employeeRows: [],
    dateRows: [],
    groupRows: [],
    markdown: "# Team plan",
  },
  markdown: "# Team plan",
});

const withDb = (callback) => {
  const db = new Database(dbPath, { fileMustExist: true });
  try {
    return callback(db);
  } finally {
    db.close();
  }
};

const overwriteJsonField = (sql, ...params) => {
  withDb((db) => {
    db.prepare(sql).run(...params);
  });
};

before(() => {
  initDb();
});

after(() => {
  [dbPath, `${dbPath}-wal`, `${dbPath}-shm`].forEach((filePath) => {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  });
});

describe("DB JSON safety", () => {
  it("roundtrips the project reporting timezone through saved state", () => {
    const projectId = "qa-reporting-timezone-roundtrip";
    saveProjectState(
      {
        ...createProjectState("Reporting Timezone"),
        reportingTimezone: "Indian/Antananarivo",
      },
      projectId,
    );

    const loaded = loadProjectState(projectId);

    assert.equal(loaded.reportingTimezone, "Indian/Antananarivo");
    assert.deepEqual(loaded.assignments[0].actualProvenance, {
      "2026-03-10": [
        {
          source: "time-doctor",
          sourceFileName: "td.csv",
          sourceHash: "fixture-hash",
          batchId: "time-doctor:fixture-hash",
          sourceRowId: "fixture-hash:row-2",
          importedAt: "2026-03-10T12:00:00.000Z",
          operation: "append",
          seconds: 5400,
        },
      ],
    });
  });

  it("fails fast on malformed critical task JSON", () => {
    const projectId = "qa-json-critical-task";
    saveProjectState(createProjectState("Critical Task JSON"), projectId);

    overwriteJsonField(
      "UPDATE tasks SET dependencies = ? WHERE project_id = ? AND id = ?",
      "{invalid-json",
      projectId,
      "task-1",
    );

    assert.throws(
      () => loadProjectState(projectId),
      /Corrupted JSON in tasks\.dependencies, projectId=qa-json-critical-task, rowId=task-1/,
    );
  });

  it("fails fast on malformed weekly history JSON", () => {
    const projectId = "qa-json-weekly-history";
    const state = {
      ...createProjectState("Weekly History JSON"),
      weeklyProfile: {
        id: "default",
        kickoffDate: "2026-03-10T00:00:00.000Z",
        finishLabel: "Готовность проекта",
        deadlineDate: "2026-03-31T00:00:00.000Z",
        overallProgressLabel: "Реализовано по проекту",
        projectManagerName: "Иван Иванов",
        idealConceptLabel: "ИК",
        idealConceptUrl: "https://example.com/ik",
        projectLinkLabel: "Проект",
        projectLinkUrl: "https://example.com/project",
      },
      weeklyReportHistory: [],
      weeklyReportLineConfig: [],
    };
    saveProjectState(state, projectId);

    overwriteJsonField(
      "UPDATE projects SET weekly_report_history = ? WHERE id = ?",
      "{broken-weekly-history",
      projectId,
    );

    assert.throws(
      () => loadProjectState(projectId),
      /Corrupted JSON in projects\.weekly_report_history, projectId=qa-json-weekly-history, rowId=qa-json-weekly-history/,
    );
  });

  it("fails fast on malformed saved state payload", () => {
    const projectId = "qa-json-saved-state";
    const state = createProjectState("Saved State JSON");
    saveProjectState(state, projectId);
    const saved = saveNamedState("Snapshot 1", state, projectId);

    overwriteJsonField(
      "UPDATE saved_states SET payload = ? WHERE project_id = ? AND id = ?",
      "{broken-payload",
      projectId,
      saved.id,
    );

    assert.throws(
      () => loadSavedState(saved.id, projectId),
      new RegExp(`Corrupted JSON in saved_states\\.payload, projectId=${projectId}, rowId=${saved.id}`),
    );
  });

  it("fails fast on malformed plan baseline payload", () => {
    const projectId = "qa-json-plan-baseline";
    const state = createProjectState("Plan Baseline JSON");
    saveProjectState(state, projectId);
    const baseline = createPlanBaseline("Baseline 1", state, projectId);

    overwriteJsonField(
      "UPDATE plan_baselines SET payload = ? WHERE project_id = ? AND id = ?",
      "{broken-baseline",
      projectId,
      baseline.id,
    );

    assert.throws(
      () => loadPlanBaseline(baseline.id, projectId),
      new RegExp(`Corrupted JSON in plan_baselines\\.payload, projectId=${projectId}, rowId=${baseline.id}`),
    );
  });

  it("creates immutable baseline v2 and keeps legacy history separate", () => {
    const projectId = "qa-plan-baseline-v2";
    const state = createProjectState("Baseline v2");
    saveProjectState(state, projectId);

    const baseline = createPlanBaseline("B2", state, projectId, {
      reportingMode: "as-reported",
      effectiveFrom: "2026-07-23T00:00:00.000Z",
      reason: "Approved scope cutover",
    });
    const listed = listPlanBaselines(projectId).find((item) => item.id === baseline.id);
    const record = loadPlanBaselineRecord(baseline.id, projectId);

    assert.equal(listed.schemaVersion, "metric-baseline/v2");
    assert.equal(listed.reportingMode, "as-reported");
    assert.equal(listed.immutable, true);
    assert.match(listed.scopeHash, /^[a-f0-9]{64}$/);
    assert.equal(record.metadata.reason, "Approved scope cutover");
    assert.equal(loadPlanBaseline(baseline.id, projectId).projectName, "Baseline v2");
    assert.throws(() => deletePlanBaseline(baseline.id, projectId), /immutable/);
    assert.throws(
      () => createPlanBaseline("Restated", state, projectId, { reportingMode: "restated" }),
      /sourceBaselineId/,
    );
  });

  it("falls back with warning on malformed optional scenario cache JSON", () => {
    const projectId = "qa-json-scenario-optional";
    saveProjectState(createProjectState("Scenario Optional JSON"), projectId);
    const created = createScenario(
      "Scenario 1",
      [
        {
          id: "line-1",
          taskTypeId: "task-type-1",
          units: 1,
          dependencies: [],
        },
      ],
      "2026-03-10T00:00:00.000Z",
      null,
      projectId,
      null,
    );

    overwriteJsonField(
      "UPDATE scenarios SET calculated_schedule = ? WHERE project_id = ? AND id = ?",
      "{broken-cache",
      projectId,
      created.id,
    );

    const warnings = [];
    const originalWarn = console.warn;
    console.warn = (...args) => {
      warnings.push(args.map((value) => String(value)).join(" "));
    };

    try {
      const scenario = getScenario(created.id, projectId);
      assert.ok(scenario);
      assert.equal(scenario.calculatedSchedule, null);
    } finally {
      console.warn = originalWarn;
    }

    assert.equal(warnings.length, 1);
    assert.match(
      warnings[0],
      new RegExp(`Optional JSON parse fallback for scenarios\\.calculated_schedule, projectId=${projectId}, rowId=${created.id}`),
    );
  });

  it("persists optional scenario planning constraint on create/get/clone", () => {
    const projectId = "qa-json-scenario-planning-constraint";
    saveProjectState(createProjectState("Scenario Planning Constraint"), projectId);
    const planningConstraint = {
      mode: "budget_deadline",
      cycleBudget: 120000,
      targetDeadline: "2026-04-01",
      cycleSource: "project_reporting_periods",
      includeServices: true,
    };
    const created = createScenario(
      "Scenario with planning",
      [
        {
          id: "line-planning",
          taskTypeId: "task-type-1",
          roleId: "role-methodist",
          units: 1,
          dependencies: [],
        },
      ],
      "2026-03-10T00:00:00.000Z",
      null,
      projectId,
      null,
      planningConstraint,
    );

    const loaded = getScenario(created.id, projectId);
    assert.deepEqual(loaded.planningConstraint, planningConstraint);
    assert.equal(loaded.lines[0].roleId, "role-methodist");

    const cloned = cloneScenario(created.id, undefined, projectId);
    assert.deepEqual(cloned.planningConstraint, planningConstraint);
    assert.equal(cloned.lines[0].roleId, "role-methodist");
  });

  it("fails fast on malformed legacy and principal-scoped project view state JSON", () => {
    const projectId = "qa-json-view-state";
    const principal = "qa-json-user";
    const viewState = createWorkspaceViewState();
    saveProjectState(
      {
        state: createProjectState("View State JSON"),
        viewState,
      },
      projectId,
      principal,
    );

    overwriteJsonField(
      "UPDATE projects SET view_state = ? WHERE id = ?",
      "{broken-view-state",
      projectId,
    );

    assert.throws(
      () => loadProjectViewState(projectId, "qa-unseen-user"),
      /Corrupted JSON in projects\.view_state, projectId=qa-json-view-state, rowId=qa-json-view-state/,
    );

    overwriteJsonField(
      "UPDATE projects SET view_state = ? WHERE id = ?",
      JSON.stringify(viewState),
      projectId,
    );
    overwriteJsonField(
      "UPDATE project_user_views SET view_state = ? WHERE project_id = ? AND principal_key = ?",
      "{broken-user-view-state",
      projectId,
      `user:${principal}`,
    );

    assert.throws(
      () => loadProjectViewState(projectId, principal),
      /Corrupted JSON in project_user_views\.view_state, projectId=qa-json-view-state, rowId=qa-json-view-state:user:qa-json-user/,
    );
  });

  it("restores full workspace document with view state and project artifacts", () => {
    const projectId = "qa-workspace-roundtrip";
    const initialState = createProjectState("Workspace Roundtrip");
    const planningPolicy = {
      activeBlockLimitPerResource: 5,
      deadlineBufferMode: "days",
      deadlineBufferValue: 3,
      source: "project_default",
      sourceScenarioId: null,
    };
    initialState.planningPolicy = planningPolicy;
    const viewState = createWorkspaceViewState();
    saveProjectState({ state: initialState, viewState }, projectId);

    const scenario = createScenario(
      "Scenario workspace",
      [
        {
          id: "line-workspace",
          taskTypeId: "task-type-1",
          units: 2,
          dependencies: [],
        },
      ],
      "2026-03-10T00:00:00.000Z",
      null,
      projectId,
      null,
      {
        mode: "deadline",
        targetDeadline: "2026-04-01",
        cycleSource: "project_reporting_periods",
        includeServices: true,
      },
    );
    const baseline = createPlanBaseline("Baseline workspace", initialState, projectId);
    const periodPlanVersion = createPeriodPlanVersion(createPeriodPlanPayload(baseline.id), projectId);
    const pmVersion = createPmPlanDraft({
      scopeKind: "project",
      scopeKey: "project",
      name: "B1 workspace",
      snapshot: initialState,
      manifest: {
        schemaVersion: "pm-plan-manifest/v1",
        tasks: [{ id: "task-1", name: "Task 1", plannedHours: 8 }],
        plannedHours: 8,
        plannedLaborCost: 800,
        plannedServiceCost: 0,
      },
    }, projectId);
    approvePmPlanVersion(pmVersion.id, { reason: "Workspace approval" }, projectId);
    assignCorrectPmPlanVersion(pmVersion.id, { reason: "Workspace correct plan" }, projectId);
    const disposablePmVersion = createPmPlanDraft({
      scopeKind: "project",
      scopeKey: "project",
      name: "Disposable workspace draft",
      snapshot: initialState,
      manifest: { tasks: [], plannedHours: 0, plannedLaborCost: 0, plannedServiceCost: 0 },
    }, projectId);
    deleteOrArchivePmPlanVersion(disposablePmVersion.id, {
      confirmed: true,
      confirmationName: "Disposable workspace draft",
    }, projectId);
    const completedState = createProjectState("Workspace Roundtrip");
    completedState.planningPolicy = planningPolicy;
    completedState.tasksData[0] = {
      ...completedState.tasksData[0],
      status: "done",
      progress: 100,
      actualFinish: "2026-03-11T12:00:00.000Z",
    };
    saveProjectState({ state: completedState, viewState }, projectId);
    const saved = saveNamedState("Workspace snapshot", completedState, projectId);
    const workspacePayload = loadSavedState(saved.id, projectId);
    const invalidAssignmentScopePayload = structuredClone(workspacePayload);
    invalidAssignmentScopePayload.pmPlanCorrectAssignments[0].scopeKey = "wrong-scope";
    assert.throws(
      () => restoreProjectWorkspace(invalidAssignmentScopePayload, projectId),
      /Invalid PM correct assignment payload/,
    );

    saveProjectState(createProjectState("Workspace changed"), projectId);
    const extraPmVersion = createPmPlanDraft({
      scopeKind: "project",
      scopeKey: "project",
      name: "Created after save",
      snapshot: initialState,
      manifest: { tasks: [], plannedHours: 0, plannedLaborCost: 0, plannedServiceCost: 0 },
    }, projectId);

    const restoredWorkspace = restoreProjectWorkspace(workspacePayload, projectId);
    const restoredState = loadProjectState(projectId);
    const restoredViewState = loadProjectViewState(projectId);

    assert.ok(restoredWorkspace);
    assert.ok(restoredState);
    assert.ok(restoredViewState);
    assert.equal(workspacePayload.version, 3);
    assert.equal(workspacePayload.pmPlanVersions.length, 1);
    assert.equal(workspacePayload.pmPlanCorrectAssignments.length, 1);
    assert.equal(workspacePayload.pmPlanDeletionBackups.length, 1);
    assert.equal(workspacePayload.taskCompletionEvents.length, 1);
    assert.equal(restoredState.projectName, "Workspace changed");
    assert.deepEqual(restoredState.planningPolicy, planningPolicy);
    assert.equal(restoredViewState.showCriticalPathVisuals, false);
    assert.equal(restoredViewState.activeTab, "analytics");
    assert.deepEqual(getScenario(scenario.id, projectId).planningConstraint, {
      mode: "deadline",
      targetDeadline: "2026-04-01",
      cycleSource: "project_reporting_periods",
      includeServices: true,
    });
    assert.ok(loadPlanBaseline(baseline.id, projectId));
    assert.ok(loadPeriodPlanVersion(periodPlanVersion.id, projectId));
    assert.ok(loadPmPlanVersion(pmVersion.id, projectId));
    assert.equal(loadPmPlanVersion(extraPmVersion.id, projectId), null);
    assert.equal(resolveCorrectPmPlanVersion(projectId, "project", "project")?.id, pmVersion.id);
    assert.equal(listPmPlanVersions(projectId, "project", "project").length, 1);
    assert.equal(listTaskCompletionEvents(projectId).length, 1);
    assert.equal(withDb((db) => db.prepare(
      "SELECT COUNT(*) AS count FROM pm_plan_deletion_backups WHERE project_id = ?"
    ).get(projectId).count), 1);
  });

  it("restores workspace into another project without colliding plan baseline ids", () => {
    const sourceProjectId = "qa-workspace-source";
    const targetProjectId = "qa-workspace-target";
    const sourceState = createProjectState("Workspace Source");
    const targetState = createProjectState("Workspace Target");

    saveProjectState({ state: sourceState, viewState: createWorkspaceViewState() }, sourceProjectId);
    saveProjectState(targetState, targetProjectId);

    const scenario = createScenario(
      "Cross-project scenario",
      [
        {
          id: "line-cross-project",
          taskTypeId: "task-type-1",
          units: 3,
          dependencies: [],
        },
      ],
      "2026-03-11T00:00:00.000Z",
      null,
      sourceProjectId,
      null,
    );
    const baseline = createPlanBaseline("Cross-project baseline", sourceState, sourceProjectId);
    const periodPlanVersion = createPeriodPlanVersion(createPeriodPlanPayload(baseline.id), sourceProjectId);
    const saved = saveNamedState("Cross-project snapshot", undefined, sourceProjectId);
    const workspacePayload = loadSavedState(saved.id, sourceProjectId);

    const restoredWorkspace = restoreProjectWorkspace(workspacePayload, targetProjectId);
    const restoredState = loadProjectState(targetProjectId);
    const restoredScenario = getScenario(scenario.id, targetProjectId);
    const restoredBaseline = loadPlanBaseline(baseline.id, targetProjectId);
    const restoredPeriodPlan = loadPeriodPlanVersion(periodPlanVersion.id, targetProjectId);

    assert.ok(restoredWorkspace);
    assert.ok(restoredState);
    assert.equal(restoredState.projectName, targetState.projectName);
    assert.ok(restoredScenario);
    assert.ok(restoredBaseline);
    assert.ok(restoredPeriodPlan);
    assert.equal(restoredPeriodPlan?.baselineId, baseline.id);
  });

  it("keeps scenarios and plan artifacts when restoring legacy workspace payload", () => {
    const projectId = "qa-workspace-legacy";
    const initialState = createProjectState("Legacy Workspace");
    saveProjectState(initialState, projectId);

    const baseline = createPlanBaseline("Legacy baseline", initialState, projectId);
    const periodPlanVersion = createPeriodPlanVersion(createPeriodPlanPayload(baseline.id), projectId);
    const scenario = createScenario(
      "Legacy scenario",
      [
        {
          id: "line-legacy",
          taskTypeId: "task-type-1",
          units: 1,
          dependencies: [],
        },
      ],
      "2026-03-10T00:00:00.000Z",
      null,
      projectId,
      null,
    );

    restoreProjectWorkspace(
      {
        state: createProjectState("Legacy restore target"),
        viewState: {
          ...createWorkspaceViewState(),
          activeTab: "gantt",
        },
      },
      projectId,
    );

    const restoredState = loadProjectState(projectId);
    const restoredViewState = loadProjectViewState(projectId);
    assert.ok(restoredState);
    assert.ok(restoredViewState);
    assert.equal(restoredState.projectName, initialState.projectName);
    assert.equal(restoredViewState.activeTab, "gantt");
    assert.ok(getScenario(scenario.id, projectId));
    assert.ok(loadPlanBaseline(baseline.id, projectId));
    assert.ok(loadPeriodPlanVersion(periodPlanVersion.id, projectId));
  });

  it("removes PM governance and completion history when the whole project is deleted", () => {
    const projectId = "qa-pm-project-delete";
    const initialState = createProjectState("PM project delete");
    saveProjectState(initialState, projectId);
    const correctVersion = createPmPlanDraft({
      scopeKind: "project",
      scopeKey: "project",
      name: "Delete project B1",
      snapshot: initialState,
      manifest: { tasks: [], plannedHours: 0, plannedLaborCost: 0, plannedServiceCost: 0 },
    }, projectId);
    approvePmPlanVersion(correctVersion.id, { reason: "Delete project approval" }, projectId);
    assignCorrectPmPlanVersion(correctVersion.id, { reason: "Delete project correct plan" }, projectId);
    const disposable = createPmPlanDraft({
      scopeKind: "project",
      scopeKey: "project",
      name: "Delete project disposable",
      snapshot: initialState,
      manifest: { tasks: [], plannedHours: 0, plannedLaborCost: 0, plannedServiceCost: 0 },
    }, projectId);
    deleteOrArchivePmPlanVersion(disposable.id, {
      confirmed: true,
      confirmationName: "Delete project disposable",
    }, projectId);
    const completedState = createProjectState("PM project delete");
    completedState.tasksData[0] = {
      ...completedState.tasksData[0],
      status: "done",
      progress: 100,
      actualFinish: "2026-03-11T12:00:00.000Z",
    };
    saveProjectState(completedState, projectId);

    assert.equal(deleteProject(projectId), true);
    const counts = withDb((db) => Object.fromEntries([
      "pm_plan_versions",
      "pm_plan_correct_assignments",
      "pm_plan_deletion_backups",
      "task_completion_events",
    ].map((table) => [table, db.prepare(`SELECT COUNT(*) AS count FROM ${table} WHERE project_id = ?`).get(projectId).count])));
    assert.deepEqual(counts, {
      pm_plan_versions: 0,
      pm_plan_correct_assignments: 0,
      pm_plan_deletion_backups: 0,
      task_completion_events: 0,
    });
  });
});
