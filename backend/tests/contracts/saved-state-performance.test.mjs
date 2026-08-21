import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const Database = require("better-sqlite3");
const dbPath = path.resolve(process.cwd(), "tmp", `qa-saved-state-performance-${Date.now()}.sqlite`);
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
process.env.DB_PATH = dbPath;

const {
  initDb,
  saveProjectState,
  exportProjectWorkspace,
  createScenario,
  getScenario,
  createPlanBaseline,
  loadPlanBaselineRecord,
  createPeriodPlanVersion,
  getProjectStateMetadata,
  listPeriodPlanVersions,
  loadPeriodPlanVersion,
  captureNamedStateAtRevision,
  listSavedStates,
  loadSavedStatePayloadText,
} = require("../../src/db");

const projectState = {
  projectName: "Saved-state query budget",
  projectStartDate: "2026-08-10T00:00:00.000Z",
  groups: [],
  roles: [],
  tasksData: [],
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

const percentile95 = (samples) => {
  const ordered = [...samples].sort((left, right) => left - right);
  return ordered[Math.ceil(ordered.length * 0.95) - 1] ?? Number.POSITIVE_INFINITY;
};

const captureThrownError = (operation) => {
  try {
    operation();
  } catch (error) {
    return error;
  }
  assert.fail("expected operation to throw");
};

const buildProductionShapeState = () => ({
  ...projectState,
  projectName: "Saved-state production-shape benchmark",
  weeklyReportHistory: Array.from({ length: 45 }, (_, index) => ({
    id: `qa-weekly-report-${index + 1}`,
    periodId: `qa-period-${index + 1}`,
    periodLabel: `QA period ${index + 1}`,
    rangeStartDate: "2026-01-05T00:00:00.000Z",
    rangeEndDate: "2026-01-11T00:00:00.000Z",
    source: "generated",
    generatedAt: "2026-01-11T12:00:00.000Z",
    updatedAt: "2026-01-11T12:00:00.000Z",
    snapshot: null,
    recommendations: { goodNews: "", challenges: "", nextGoals: "", conclusions: "" },
    narrative: { goodNews: "", challenges: "", nextGoals: "", conclusions: "" },
    markdown: `QA saved-state production-shape evidence\n${"x".repeat(100_000)}`,
  })),
});

before(() => {
  initDb();
});

after(() => {
  [dbPath, `${dbPath}-wal`, `${dbPath}-shm`].forEach((filePath) => {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  });
});

describe("saved-state workspace export performance", () => {
  it("keeps bulk artifact export data, order, empty cases, and JSON safety equivalent", () => {
    const projectId = "qa-saved-state-bulk-equivalence";
    saveProjectState(projectState, projectId);
    const scenarioIds = [
      createScenario(
        "Scenario older",
        [{ id: "line-older", units: 1, dependencies: [] }],
        "2026-08-10T00:00:00.000Z",
        null,
        projectId,
        { tasks: [{ id: "schedule-older" }] },
        { mode: "deadline", targetDeadline: "2026-08-20" },
      ).id,
      createScenario(
        "Scenario newer",
        [{ id: "line-newer", units: 2, dependencies: ["line-older"] }],
        "2026-08-11T00:00:00.000Z",
        null,
        projectId,
        null,
        { mode: "budget", cycleBudget: 500_000 },
      ).id,
    ];
    const baselineIds = [
      createPlanBaseline("Baseline older", projectState, projectId).id,
      createPlanBaseline("Baseline newer", { ...projectState, projectName: "Baseline newer" }, projectId).id,
    ];
    const periodIds = [
      createPeriodPlanVersion({
        kind: "cycle",
        rangeId: "cycle-older",
        label: "Cycle older",
        status: "draft",
        baselineId: baselineIds[0],
        source: "generated",
        startDate: "2026-08-10T00:00:00.000Z",
        endDate: "2026-08-20T00:00:00.000Z",
        payload: { marker: "older" },
        markdown: "# Older",
      }, projectId).id,
      createPeriodPlanVersion({
        kind: "cycle",
        rangeId: "cycle-newer",
        label: "Cycle newer",
        status: "published",
        baselineId: baselineIds[1],
        source: "manual",
        startDate: "2026-08-21T00:00:00.000Z",
        endDate: "2026-08-31T00:00:00.000Z",
        payload: { marker: "newer", nested: { safe: true } },
        markdown: "# Newer",
      }, projectId).id,
    ];

    const database = new Database(dbPath, { fileMustExist: true });
    try {
      [scenarioIds, baselineIds, periodIds].forEach((ids, collectionIndex) => {
        const table = ["scenarios", "plan_baselines", "period_plan_versions"][collectionIndex];
        database.prepare(`UPDATE ${table} SET created_at = ? WHERE id = ?`).run(
          "2026-08-10T10:00:00.000Z",
          ids[0],
        );
        database.prepare(`UPDATE ${table} SET created_at = ? WHERE id = ?`).run(
          "2026-08-10T11:00:00.000Z",
          ids[1],
        );
      });
    } finally {
      database.close();
    }

    const expectedScenarios = [...scenarioIds].reverse().map(id => getScenario(id, projectId));
    const expectedBaselines = [...baselineIds].reverse().map(id => loadPlanBaselineRecord(id, projectId));
    const expectedPeriodPlans = listPeriodPlanVersions(projectId)
      .map(item => loadPeriodPlanVersion(item.id, projectId));
    const workspace = exportProjectWorkspace(projectId);
    assert.deepEqual(workspace.scenarios, expectedScenarios);
    assert.deepEqual(workspace.planBaselines, expectedBaselines);
    assert.deepEqual(workspace.periodPlanVersions, expectedPeriodPlans);

    const emptyProjectId = "qa-saved-state-bulk-empty";
    saveProjectState(projectState, emptyProjectId);
    const emptyWorkspace = exportProjectWorkspace(emptyProjectId);
    assert.deepEqual(emptyWorkspace.scenarios, []);
    assert.deepEqual(emptyWorkspace.planBaselines, []);
    assert.deepEqual(emptyWorkspace.periodPlanVersions, []);

    const malformedCases = [
      {
        table: "scenarios",
        field: "lines",
        id: scenarioIds[0],
        readOne: () => getScenario(scenarioIds[0], projectId),
      },
      {
        table: "plan_baselines",
        field: "payload",
        id: baselineIds[0],
        readOne: () => loadPlanBaselineRecord(baselineIds[0], projectId),
      },
      {
        table: "period_plan_versions",
        field: "payload",
        id: periodIds[0],
        readOne: () => loadPeriodPlanVersion(periodIds[0], projectId),
      },
    ];
    for (const malformed of malformedCases) {
      const activeDatabase = new Database(dbPath, { fileMustExist: true });
      let originalValue;
      try {
        originalValue = activeDatabase.prepare(
          `SELECT ${malformed.field} AS value FROM ${malformed.table} WHERE id = ?`,
        ).get(malformed.id).value;
        activeDatabase.prepare(
          `UPDATE ${malformed.table} SET ${malformed.field} = ? WHERE id = ?`,
        ).run("{broken-json", malformed.id);
      } finally {
        activeDatabase.close();
      }
      try {
        const legacyError = captureThrownError(malformed.readOne);
        const bulkError = captureThrownError(() => exportProjectWorkspace(projectId));
        assert.equal(bulkError.name, legacyError.name);
        assert.equal(bulkError.message, legacyError.message);
      } finally {
        const restoreDatabase = new Database(dbPath, { fileMustExist: true });
        try {
          restoreDatabase.prepare(
            `UPDATE ${malformed.table} SET ${malformed.field} = ? WHERE id = ?`,
          ).run(originalValue, malformed.id);
        } finally {
          restoreDatabase.close();
        }
      }
    }
  });

  it("loads artifact collections with a fixed query budget", () => {
    const projectId = "qa-saved-state-query-budget";
    saveProjectState(projectState, projectId);
    for (let index = 0; index < 4; index += 1) {
      createScenario(`Scenario ${index}`, [], null, null, projectId, null, null);
    }
    const baselines = [];
    for (let index = 0; index < 3; index += 1) {
      baselines.push(createPlanBaseline(`Baseline ${index}`, projectState, projectId));
    }
    for (let index = 0; index < 2; index += 1) {
      createPeriodPlanVersion({
        kind: "cycle",
        rangeId: `cycle-${index}`,
        label: `Cycle ${index}`,
        status: "draft",
        baselineId: baselines[0].id,
        source: "generated",
        startDate: "2026-08-10T00:00:00.000Z",
        endDate: "2026-08-20T00:00:00.000Z",
        payload: { index },
        markdown: `# Cycle ${index}`,
      }, projectId);
    }

    const originalPrepare = Database.prototype.prepare;
    let queryCount = 0;
    Database.prototype.prepare = function countedPrepare(...args) {
      queryCount += 1;
      return originalPrepare.apply(this, args);
    };
    let workspace;
    try {
      workspace = exportProjectWorkspace(projectId, { state: projectState, viewState: null });
    } finally {
      Database.prototype.prepare = originalPrepare;
    }

    assert.equal(workspace.scenarios.length, 4);
    assert.equal(workspace.planBaselines.length, 3);
    assert.equal(workspace.periodPlanVersions.length, 2);
    assert.ok(queryCount <= 7, `expected at most 7 artifact queries, received ${queryCount}`);
  });

  it("keeps atomic server-current capture and raw load within the local Save budget", () => {
    const projectId = "qa-saved-state-full-cycle";
    const productionShapeState = buildProductionShapeState();
    saveProjectState(productionShapeState, projectId);
    createPlanBaseline("QA Baseline 1", productionShapeState, projectId);
    createPlanBaseline("QA Baseline 2", productionShapeState, projectId);

    const durationsMs = [];
    let lastPayloadBytes = 0;
    let lastCapture = null;
    for (let index = 0; index < 5; index += 1) {
      const startedAt = performance.now();
      lastCapture = captureNamedStateAtRevision({
        name: `QA atomic capture ${index + 1}`,
        projectId,
        captureId: `10000000-0000-4000-8000-00000000000${index}`,
        expectedProjectRevision: getProjectStateMetadata(projectId).projectRevision,
      });
      const loaded = loadSavedStatePayloadText(lastCapture.item.id, projectId);
      durationsMs.push(performance.now() - startedAt);
      assert.ok(loaded?.payloadText.startsWith('{"version":3'));
      lastPayloadBytes = Buffer.byteLength(loaded.payloadText);
    }

    const originalPrepare = Database.prototype.prepare;
    let replayQueryCount = 0;
    Database.prototype.prepare = function countedReplayPrepare(...args) {
      replayQueryCount += 1;
      return originalPrepare.apply(this, args);
    };
    let replay;
    try {
      replay = captureNamedStateAtRevision({
        name: lastCapture.item.name,
        projectId,
        captureId: lastCapture.capture.id,
        expectedProjectRevision: lastCapture.capture.projectRevision,
      });
    } finally {
      Database.prototype.prepare = originalPrepare;
    }

    const p95Ms = percentile95(durationsMs);
    console.info(
      `[saved-state-backend-perf] payloadBytes=${lastPayloadBytes} p95Ms=${p95Ms.toFixed(3)} replayQueries=${replayQueryCount} samplesMs=${durationsMs.map(value => value.toFixed(3)).join(",")}`,
    );
    assert.equal(replay.capture.replayed, true);
    assert.equal(replay.item.id, lastCapture.item.id);
    assert.equal(listSavedStates(projectId).length, 5);
    assert.ok(replayQueryCount <= 3, `expected replay without workspace export, received ${replayQueryCount} queries`);
    assert.ok(lastPayloadBytes >= 12 * 1024 * 1024, `expected at least 12 MiB, received ${lastPayloadBytes}`);
    assert.ok(p95Ms <= 1_500, `expected p95 <= 1500ms, received ${p95Ms.toFixed(3)}ms`);
  });
});
