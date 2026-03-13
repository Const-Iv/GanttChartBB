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
  saveNamedState,
  loadSavedState,
  createPlanBaseline,
  loadPlanBaseline,
  createScenario,
  getScenario,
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
      actualHours: 0,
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
});
