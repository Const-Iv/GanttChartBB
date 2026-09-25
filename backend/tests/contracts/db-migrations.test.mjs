import { after, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const require = createRequire(import.meta.url);
const Database = require("better-sqlite3");

const LEGACY_MIGRATION_ID = "20260226_legacy_schema_bootstrap";
const PLANNED_DAILY_HOURS_MIGRATION_ID = "20260225_tasks_planned_daily_hours";
const LEGACY_REPAIR_MIGRATION_ID = "20260302_legacy_schema_repair_pass";
const TASKS_IS_MILESTONE_MIGRATION_ID = "20260304_tasks_is_milestone";
const PERIOD_PLAN_VERSIONS_MIGRATION_ID = "20260312_period_plan_versions";
const PLAN_BASELINES_SCOPE_REPAIR_MIGRATION_ID = "20260324_plan_baselines_project_scope_repair";
const PROJECTS_WEEKLY_FIELDS_MIGRATION_ID = "20260313_projects_weekly_fields";
const PROJECTS_VIEW_STATE_MIGRATION_ID = "20260313_projects_view_state";
const PROJECT_USER_VIEWS_MIGRATION_ID = "20260805_project_user_views";
const RESOURCES_TELEGRAM_TAG_REPAIR_MIGRATION_ID = "20260316_resources_telegram_tag_repair";
const PROJECTS_REPORTING_TIMEZONE_MIGRATION_ID = "20260518_projects_reporting_timezone";
const ASSIGNMENTS_ACTUAL_PROVENANCE_MIGRATION_ID = "20260723_assignments_actual_provenance";
const FACT_NATURAL_KEY_GUARDS_MIGRATION_ID = "20260723_fact_natural_key_guards";
const TIME_DOCTOR_CONNECTIONS_MIGRATION_ID = "20260729_time_doctor_connections";
const SAVED_STATE_RETENTION_MIGRATION_ID = "20260730_saved_state_retention_20_10";
const PROJECTS_ADMINISTRATIVE_WORKLOAD_MIGRATION_ID = "20260818_projects_administrative_workload";
const PRE_RETENTION_MIGRATION_IDS = [
  LEGACY_MIGRATION_ID,
  PLANNED_DAILY_HOURS_MIGRATION_ID,
  LEGACY_REPAIR_MIGRATION_ID,
  TASKS_IS_MILESTONE_MIGRATION_ID,
  PERIOD_PLAN_VERSIONS_MIGRATION_ID,
  PLAN_BASELINES_SCOPE_REPAIR_MIGRATION_ID,
  PROJECTS_WEEKLY_FIELDS_MIGRATION_ID,
  PROJECTS_VIEW_STATE_MIGRATION_ID,
  RESOURCES_TELEGRAM_TAG_REPAIR_MIGRATION_ID,
  "20260422_scenarios_planning_constraint",
  "20260518_period_replans",
  PROJECTS_REPORTING_TIMEZONE_MIGRATION_ID,
  "20260723_project_write_revisions",
  ASSIGNMENTS_ACTUAL_PROVENANCE_MIGRATION_ID,
  FACT_NATURAL_KEY_GUARDS_MIGRATION_ID,
  TIME_DOCTOR_CONNECTIONS_MIGRATION_ID,
];
const PROJECT_IMPORT_HISTORY_MIGRATION_ID = "20260729_project_import_history";
const PROJECT_IMPORT_ROLLBACK_MIGRATION_ID = "20260731_project_import_rollbacks";
const RESOURCES_ALIASES_MIGRATION_ID = "20260804_resources_aliases";
const tmpDir = path.resolve(process.cwd(), "tmp");
const dbPath = path.join(tmpDir, `qa-db-migration-${Date.now()}.sqlite`);

const createLegacyAppliedDb = () => {
  if (fs.existsSync(dbPath)) {
    fs.unlinkSync(dbPath);
  }
  fs.mkdirSync(tmpDir, { recursive: true });
  const db = new Database(dbPath);
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id TEXT PRIMARY KEY,
      description TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tasks (
      project_id TEXT NOT NULL,
      id TEXT NOT NULL,
      name TEXT NOT NULL,
      manual_working_dates TEXT NOT NULL DEFAULT '[]',
      segments TEXT NOT NULL DEFAULT '[]',
      PRIMARY KEY (project_id, id)
    );

    CREATE TABLE IF NOT EXISTS resources (
      project_id TEXT NOT NULL,
      id TEXT NOT NULL,
      first_name TEXT NOT NULL,
      last_name TEXT NOT NULL,
      nickname TEXT,
      role_id TEXT,
      color TEXT NOT NULL DEFAULT '#000000',
      max_units REAL NOT NULL DEFAULT 40,
      hourly_rate REAL NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      PRIMARY KEY (project_id, id)
    );

    CREATE TABLE IF NOT EXISTS assignments (
      project_id TEXT NOT NULL,
      task_id TEXT NOT NULL,
      resource_id TEXT NOT NULL,
      units REAL NOT NULL,
      actual_hours REAL NOT NULL DEFAULT 0,
      actual_daily TEXT,
      PRIMARY KEY (project_id, task_id, resource_id)
    );
  `);
  db.prepare(
    "INSERT INTO schema_migrations (id, description, applied_at) VALUES (?, ?, ?)"
  ).run(
    LEGACY_MIGRATION_ID,
    "Legacy schema bootstrap and compatibility columns",
    "2026-02-25T14:27:26.528Z"
  );
  db.close();
};

const createEmptyDb = () => {
  if (fs.existsSync(dbPath)) {
    fs.unlinkSync(dbPath);
  }
  fs.mkdirSync(tmpDir, { recursive: true });
};

const createLegacyAndPlannedAppliedDbMissingPlannedDailyHours = () => {
  createLegacyAppliedDb();
  const db = new Database(dbPath, { fileMustExist: true });
  db.prepare(
    "INSERT INTO schema_migrations (id, description, applied_at) VALUES (?, ?, ?)"
  ).run(
    PLANNED_DAILY_HOURS_MIGRATION_ID,
    "Ensure tasks.planned_daily_hours column exists for scenario transfer load profile",
    "2026-02-25T14:29:26.528Z"
  );
  db.close();
};

const createLegacyAppliedDbWithGlobalPlanBaselinesKey = () => {
  createLegacyAppliedDb();
  const db = new Database(dbPath, { fileMustExist: true });
  db.exec(`
    CREATE TABLE IF NOT EXISTS plan_baselines (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      name TEXT NOT NULL,
      created_at TEXT NOT NULL,
      payload TEXT NOT NULL
    );
  `);
  db.prepare(
    "INSERT INTO plan_baselines (id, project_id, name, created_at, payload) VALUES (?, ?, ?, ?, ?)"
  ).run(
    "plan-legacy-1",
    "legacy-project",
    "Legacy baseline",
    "2026-03-24T08:00:00.000Z",
    JSON.stringify({ projectName: "Legacy baseline" })
  );
  db.close();
};

const createPreRetentionDbWithSavedStates = () => {
  if (fs.existsSync(dbPath)) {
    fs.unlinkSync(dbPath);
  }
  fs.mkdirSync(tmpDir, { recursive: true });
  const db = new Database(dbPath);
  db.exec(`
    CREATE TABLE schema_migrations (
      id TEXT PRIMARY KEY,
      description TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
    CREATE TABLE projects (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      start_date TEXT,
      archived_at TEXT,
      updated_at TEXT
    );
    CREATE TABLE tasks (
      project_id TEXT NOT NULL,
      id TEXT NOT NULL,
      PRIMARY KEY (project_id, id)
    );
    CREATE TABLE saved_states (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      name TEXT NOT NULL,
      created_at TEXT NOT NULL,
      payload TEXT NOT NULL
    );
  `);
  const insertMigration = db.prepare(
    "INSERT INTO schema_migrations (id, description, applied_at) VALUES (?, ?, ?)"
  );
  PRE_RETENTION_MIGRATION_IDS.forEach((id) => {
    insertMigration.run(id, id, "2026-07-29T00:00:00.000Z");
  });
  db.prepare(
    "INSERT INTO projects (id, name, start_date, archived_at, updated_at) VALUES (?, ?, ?, NULL, ?)"
  ).run("legacy-retention-project", "Legacy retention", "2026-01-01", "2026-07-29T00:00:00.000Z");
  const insertSavedState = db.prepare(
    "INSERT INTO saved_states (id, project_id, name, created_at, payload) VALUES (?, ?, ?, ?, ?)"
  );
  insertSavedState.run(
    "legacy-save-1",
    "legacy-retention-project",
    "Legacy 1",
    "2026-01-01T00:00:00.000Z",
    JSON.stringify({ marker: "preserve-1" }),
  );
  insertSavedState.run(
    "legacy-save-2",
    "legacy-retention-project",
    "Legacy 2",
    "2026-01-02T00:00:00.000Z",
    JSON.stringify({ marker: "preserve-2" }),
  );
  db.close();
};

const runInitDb = () => {
  const script = `
    const { initDb } = require(${JSON.stringify(path.resolve(process.cwd(), "backend/src/db.js"))});
    const status = initDb();
    process.stdout.write(JSON.stringify(status));
  `;
  return spawnSync(process.execPath, ["-e", script], {
    env: {
      ...process.env,
      DB_PATH: dbPath,
      NODE_ENV: "development",
    },
    encoding: "utf8",
  });
};

after(() => {
  if (fs.existsSync(dbPath)) {
    fs.unlinkSync(dbPath);
  }
});

describe("DB migrations", () => {
  it("applies planned_daily_hours migration even when legacy migration was already applied", () => {
    createLegacyAppliedDb();

    const run = runInitDb();

    assert.equal(
      run.status,
      0,
      `Migration process failed: ${run.stderr || run.stdout || "unknown error"}`
    );

    const db = new Database(dbPath, { fileMustExist: true });
    try {
      const taskColumns = db.prepare("PRAGMA table_info(tasks)").all();
      const hasPlannedDailyHours = taskColumns.some((column) => column.name === "planned_daily_hours");
      assert.equal(hasPlannedDailyHours, true, "tasks.planned_daily_hours column should exist after initDb");
      const hasIsMilestone = taskColumns.some((column) => column.name === "is_milestone");
      assert.equal(hasIsMilestone, true, "tasks.is_milestone column should exist after initDb");
      const periodPlanVersionsColumns = db.prepare("PRAGMA table_info(period_plan_versions)").all();
      assert.ok(periodPlanVersionsColumns.length > 0, "period_plan_versions table should exist after initDb");
      const projectColumns = db.prepare("PRAGMA table_info(projects)").all();
      const hasWeeklyProfile = projectColumns.some((column) => column.name === "weekly_profile");
      const hasWeeklyHistory = projectColumns.some((column) => column.name === "weekly_report_history");
      const hasWeeklyLineConfig = projectColumns.some((column) => column.name === "weekly_report_line_config");
      const hasViewState = projectColumns.some((column) => column.name === "view_state");
      const hasReportingTimezone = projectColumns.some((column) => column.name === "reporting_timezone");
      const hasAdministrativeWorkloadNorms = projectColumns.some(
        (column) => column.name === "administrative_workload_norms"
      );
      const hasAdministrativeWorkloadFacts = projectColumns.some(
        (column) => column.name === "administrative_workload_facts"
      );
      assert.equal(hasWeeklyProfile, true, "projects.weekly_profile column should exist after initDb");
      assert.equal(hasWeeklyHistory, true, "projects.weekly_report_history column should exist after initDb");
      assert.equal(hasWeeklyLineConfig, true, "projects.weekly_report_line_config column should exist after initDb");
      assert.equal(hasViewState, true, "projects.view_state column should exist after initDb");
      assert.equal(hasReportingTimezone, true, "projects.reporting_timezone column should exist after initDb");
      assert.equal(
        hasAdministrativeWorkloadNorms,
        true,
        "projects.administrative_workload_norms column should exist after initDb"
      );
      assert.equal(
        hasAdministrativeWorkloadFacts,
        true,
        "projects.administrative_workload_facts column should exist after initDb"
      );
      const administrativeWorkloadMigrationRow = db
        .prepare("SELECT id FROM schema_migrations WHERE id = ?")
        .get(PROJECTS_ADMINISTRATIVE_WORKLOAD_MIGRATION_ID);
      assert.ok(
        administrativeWorkloadMigrationRow,
        "projects administrative workload migration should be marked as applied"
      );

      const migrationRow = db
        .prepare("SELECT id FROM schema_migrations WHERE id = ?")
        .get(PLANNED_DAILY_HOURS_MIGRATION_ID);
      assert.ok(migrationRow, "planned_daily_hours migration should be marked as applied");

      const repairMigrationRow = db
        .prepare("SELECT id FROM schema_migrations WHERE id = ?")
        .get(LEGACY_REPAIR_MIGRATION_ID);
      assert.ok(repairMigrationRow, "legacy repair migration should be marked as applied");

      const milestoneMigrationRow = db
        .prepare("SELECT id FROM schema_migrations WHERE id = ?")
        .get(TASKS_IS_MILESTONE_MIGRATION_ID);
      assert.ok(milestoneMigrationRow, "tasks_is_milestone migration should be marked as applied");

      const resourceColumns = db.prepare("PRAGMA table_info(resources)").all();
      const hasTelegramTag = resourceColumns.some((column) => column.name === "telegram_tag");
      const hasAliases = resourceColumns.some((column) => column.name === "aliases");
      assert.equal(hasTelegramTag, true, "resources.telegram_tag column should exist after initDb");
      assert.equal(hasAliases, true, "resources.aliases column should exist after initDb");

      const assignmentColumns = db.prepare("PRAGMA table_info(assignments)").all();
      const hasActualProvenance = assignmentColumns.some((column) => column.name === "actual_provenance");
      assert.equal(hasActualProvenance, true, "assignments.actual_provenance column should exist after initDb");

      const periodPlanVersionsMigrationRow = db
        .prepare("SELECT id FROM schema_migrations WHERE id = ?")
        .get(PERIOD_PLAN_VERSIONS_MIGRATION_ID);
      assert.ok(periodPlanVersionsMigrationRow, "period_plan_versions migration should be marked as applied");

      const planBaselinesScopeRepairMigrationRow = db
        .prepare("SELECT id FROM schema_migrations WHERE id = ?")
        .get(PLAN_BASELINES_SCOPE_REPAIR_MIGRATION_ID);
      assert.ok(
        planBaselinesScopeRepairMigrationRow,
        "plan_baselines project-scope repair migration should be marked as applied"
      );

      const projectsWeeklyFieldsMigrationRow = db
        .prepare("SELECT id FROM schema_migrations WHERE id = ?")
        .get(PROJECTS_WEEKLY_FIELDS_MIGRATION_ID);
      assert.ok(projectsWeeklyFieldsMigrationRow, "projects_weekly_fields migration should be marked as applied");

      const projectsViewStateMigrationRow = db
        .prepare("SELECT id FROM schema_migrations WHERE id = ?")
        .get(PROJECTS_VIEW_STATE_MIGRATION_ID);
      assert.ok(projectsViewStateMigrationRow, "projects_view_state migration should be marked as applied");

      const projectUserViewsMigrationRow = db
        .prepare("SELECT id FROM schema_migrations WHERE id = ?")
        .get(PROJECT_USER_VIEWS_MIGRATION_ID);
      assert.ok(projectUserViewsMigrationRow, "project_user_views migration should be marked as applied");
      const projectUserViewColumns = db.prepare("PRAGMA table_info(project_user_views)").all();
      assert.deepEqual(
        projectUserViewColumns.map((column) => column.name),
        ["project_id", "principal_key", "view_state", "view_revision", "updated_at"],
      );
      assert.deepEqual(
        projectUserViewColumns
          .filter((column) => Number(column.pk) > 0)
          .sort((left, right) => Number(left.pk) - Number(right.pk))
          .map((column) => column.name),
        ["project_id", "principal_key"],
      );
      const receiptColumns = db.prepare("PRAGMA table_info(project_write_receipts)").all();
      assert.ok(receiptColumns.some((column) => column.name === "principal_key"));
      assert.deepEqual(
        receiptColumns
          .filter((column) => Number(column.pk) > 0)
          .sort((left, right) => Number(left.pk) - Number(right.pk))
          .map((column) => column.name),
        ["project_id", "principal_key", "change_id"],
      );

      const resourcesTelegramTagRepairMigrationRow = db
        .prepare("SELECT id FROM schema_migrations WHERE id = ?")
        .get(RESOURCES_TELEGRAM_TAG_REPAIR_MIGRATION_ID);
      assert.ok(
        resourcesTelegramTagRepairMigrationRow,
        "resources_telegram_tag_repair migration should be marked as applied"
      );

      const projectsReportingTimezoneMigrationRow = db
        .prepare("SELECT id FROM schema_migrations WHERE id = ?")
        .get(PROJECTS_REPORTING_TIMEZONE_MIGRATION_ID);
      assert.ok(
        projectsReportingTimezoneMigrationRow,
        "projects_reporting_timezone migration should be marked as applied"
      );

      const assignmentsActualProvenanceMigrationRow = db
        .prepare("SELECT id FROM schema_migrations WHERE id = ?")
        .get(ASSIGNMENTS_ACTUAL_PROVENANCE_MIGRATION_ID);
      assert.ok(
        assignmentsActualProvenanceMigrationRow,
        "assignments_actual_provenance migration should be marked as applied"
      );

      const factNaturalKeyGuardsMigrationRow = db
        .prepare("SELECT id FROM schema_migrations WHERE id = ?")
        .get(FACT_NATURAL_KEY_GUARDS_MIGRATION_ID);
      assert.ok(
        factNaturalKeyGuardsMigrationRow,
        "fact_natural_key_guards migration should be marked as applied"
      );

      const timeDoctorConnectionsMigrationRow = db
        .prepare("SELECT id FROM schema_migrations WHERE id = ?")
        .get(TIME_DOCTOR_CONNECTIONS_MIGRATION_ID);
      assert.ok(
        timeDoctorConnectionsMigrationRow,
        "time_doctor_connections migration should be marked as applied"
      );
      const timeDoctorConnectionColumns = db.prepare("PRAGMA table_info(time_doctor_connections)").all();
      assert.deepEqual(
        timeDoctorConnectionColumns.map((column) => column.name),
        [
          "username_key",
          "envelope_json",
          "auth_type",
          "account_label",
          "created_at",
          "updated_at",
          "last_verified_at",
          "reconnect_required",
        ],
      );

      const savedStateColumns = db.prepare("PRAGMA table_info(saved_states)").all();
      assert.ok(savedStateColumns.some((column) => column.name === "is_pinned"));
      assert.ok(savedStateColumns.some((column) => column.name === "pinned_at"));
      const savedStateIndexes = db.prepare("PRAGMA index_list(saved_states)").all();
      assert.ok(savedStateIndexes.some((index) => index.name === "idx_saved_states_project_created"));
      assert.ok(savedStateIndexes.some((index) => index.name === "idx_saved_states_project_pinned_created"));
      const listQueryPlan = db.prepare(`
        EXPLAIN QUERY PLAN
        SELECT id, name, created_at, is_pinned, pinned_at
        FROM saved_states
        WHERE project_id = ?
        ORDER BY created_at DESC, id DESC
      `).all("default").map((row) => row.detail).join("\n");
      assert.match(listQueryPlan, /idx_saved_states_project_created/u);
      const oldestQueryPlan = db.prepare(`
        EXPLAIN QUERY PLAN
        SELECT id, name, created_at, is_pinned, pinned_at
        FROM saved_states
        WHERE project_id = ? AND is_pinned = 0
        ORDER BY created_at ASC, id ASC
        LIMIT 1
      `).all("default").map((row) => row.detail).join("\n");
      assert.match(oldestQueryPlan, /idx_saved_states_project_pinned_created/u);
      const savedStateRetentionMigrationRow = db
        .prepare("SELECT id FROM schema_migrations WHERE id = ?")
        .get(SAVED_STATE_RETENTION_MIGRATION_ID);
      assert.ok(savedStateRetentionMigrationRow);

      const importHistoryMigrationRow = db
        .prepare("SELECT id FROM schema_migrations WHERE id = ?")
        .get(PROJECT_IMPORT_HISTORY_MIGRATION_ID);
      assert.ok(importHistoryMigrationRow, "project import history migration should be marked as applied");
      const importHistoryColumns = db.prepare("PRAGMA table_info(project_import_history)").all();
      assert.ok(importHistoryColumns.some((column) => column.name === "actual_paid_amount"));
      const importHistoryIndexes = db.prepare("PRAGMA index_list(project_import_history)").all();
      assert.ok(importHistoryIndexes.some((index) => index.name === "idx_project_import_history_latest"));
      const importHistoryTable = db
        .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'project_import_history'")
        .get();
      assert.match(importHistoryTable.sql, /kind = 'time-doctor'/);
      assert.match(importHistoryTable.sql, /kind = 'payment-csv'/);
      const importRollbackMigrationRow = db
        .prepare("SELECT id FROM schema_migrations WHERE id = ?")
        .get(PROJECT_IMPORT_ROLLBACK_MIGRATION_ID);
      assert.ok(importRollbackMigrationRow, "project import rollback migration should be marked as applied");
      const resourceAliasesMigrationRow = db
        .prepare("SELECT id FROM schema_migrations WHERE id = ?")
        .get(RESOURCES_ALIASES_MIGRATION_ID);
      assert.ok(resourceAliasesMigrationRow, "resources aliases migration should be marked as applied");
      assert.ok(importHistoryColumns.some((column) => column.name === "applied_revision"));
      const importRollbackColumns = db.prepare("PRAGMA table_info(project_import_rollbacks)").all();
      assert.ok(importRollbackColumns.some((column) => column.name === "manifest_json"));
      assert.ok(importRollbackColumns.some((column) => column.name === "checksum"));
      const rollbackForeignKeys = db.prepare("PRAGMA foreign_key_list(project_import_rollbacks)").all();
      assert.ok(rollbackForeignKeys.some((foreignKey) => foreignKey.table === "project_import_history"));

    } finally {
      db.close();
    }
  });

  it("creates natural-key indexes and nonnegative fact guards on the full schema", () => {
    createEmptyDb();

    const run = runInitDb();

    assert.equal(
      run.status,
      0,
      `Migration process failed: ${run.stderr || run.stdout || "unknown error"}`
    );

    const db = new Database(dbPath, { fileMustExist: true });
    try {
      const rateIndexes = db.prepare("PRAGMA index_list(resource_rates)").all();
      const loadIndexes = db.prepare("PRAGMA index_list(resource_loads)").all();
      assert.ok(
        rateIndexes.some((index) => index.name === "uq_resource_rates_natural" && Number(index.unique) === 1),
        "resource_rates natural key should be unique"
      );
      assert.ok(
        loadIndexes.some((index) => index.name === "uq_resource_loads_natural" && Number(index.unique) === 1),
        "resource_loads natural key should be unique"
      );

      db.prepare(
        "INSERT INTO resource_rates (id, project_id, resource_id, effective_date, hourly_rate) VALUES (?, ?, ?, ?, ?)"
      ).run("rate-1", "guard-project", "resource-1", "2026-07-01", 100);
      assert.throws(
        () => db.prepare(
          "INSERT INTO resource_rates (id, project_id, resource_id, effective_date, hourly_rate) VALUES (?, ?, ?, ?, ?)"
        ).run("rate-2", "guard-project", "resource-1", "2026-07-01", 200),
        /UNIQUE constraint failed/
      );
      assert.throws(
        () => db.prepare(
          "INSERT INTO resource_loads (id, project_id, resource_id, effective_date, max_units) VALUES (?, ?, ?, ?, ?)"
        ).run("load-negative", "guard-project", "resource-1", "2026-07-01", -1),
        /resource load must be nonnegative/
      );
      assert.throws(
        () => db.prepare(
          "INSERT INTO assignments (project_id, task_id, resource_id, units, actual_hours) VALUES (?, ?, ?, ?, ?)"
        ).run("guard-project", "task-1", "resource-1", 1, -0.5),
        /assignments units\/actual_hours must be nonnegative/
      );
    } finally {
      db.close();
    }
  });

  it("applies repair migration when planned_daily_hours migration is already marked as applied", () => {
    createLegacyAndPlannedAppliedDbMissingPlannedDailyHours();

    const run = runInitDb();

    assert.equal(
      run.status,
      0,
      `Migration process failed: ${run.stderr || run.stdout || "unknown error"}`
    );

    const db = new Database(dbPath, { fileMustExist: true });
    try {
      const taskColumns = db.prepare("PRAGMA table_info(tasks)").all();
      const hasPlannedDailyHours = taskColumns.some((column) => column.name === "planned_daily_hours");
      assert.equal(
        hasPlannedDailyHours,
        true,
        "tasks.planned_daily_hours column should be restored even with applied migration marker"
      );
      const hasIsMilestone = taskColumns.some((column) => column.name === "is_milestone");
      assert.equal(hasIsMilestone, true, "tasks.is_milestone column should be restored by migration");
      const periodPlanVersionsColumns = db.prepare("PRAGMA table_info(period_plan_versions)").all();
      assert.ok(periodPlanVersionsColumns.length > 0, "period_plan_versions table should be restored by migration");
      const projectColumns = db.prepare("PRAGMA table_info(projects)").all();
      const hasWeeklyProfile = projectColumns.some((column) => column.name === "weekly_profile");
      const hasWeeklyHistory = projectColumns.some((column) => column.name === "weekly_report_history");
      const hasWeeklyLineConfig = projectColumns.some((column) => column.name === "weekly_report_line_config");
      const hasViewState = projectColumns.some((column) => column.name === "view_state");
      assert.equal(hasWeeklyProfile, true, "projects.weekly_profile column should be restored by migration");
      assert.equal(hasWeeklyHistory, true, "projects.weekly_report_history column should be restored by migration");
      assert.equal(hasWeeklyLineConfig, true, "projects.weekly_report_line_config column should be restored by migration");
      assert.equal(hasViewState, true, "projects.view_state column should be restored by migration");

      const repairMigrationRow = db
        .prepare("SELECT id FROM schema_migrations WHERE id = ?")
        .get(LEGACY_REPAIR_MIGRATION_ID);
      assert.ok(repairMigrationRow, "legacy repair migration should be marked as applied");

      const milestoneMigrationRow = db
        .prepare("SELECT id FROM schema_migrations WHERE id = ?")
        .get(TASKS_IS_MILESTONE_MIGRATION_ID);
      assert.ok(milestoneMigrationRow, "tasks_is_milestone migration should be marked as applied");

      const resourceColumns = db.prepare("PRAGMA table_info(resources)").all();
      const hasTelegramTag = resourceColumns.some((column) => column.name === "telegram_tag");
      const hasAliases = resourceColumns.some((column) => column.name === "aliases");
      assert.equal(hasTelegramTag, true, "resources.telegram_tag column should be restored by migration");
      assert.equal(hasAliases, true, "resources.aliases column should be restored by migration");

      const periodPlanVersionsMigrationRow = db
        .prepare("SELECT id FROM schema_migrations WHERE id = ?")
        .get(PERIOD_PLAN_VERSIONS_MIGRATION_ID);
      assert.ok(periodPlanVersionsMigrationRow, "period_plan_versions migration should be marked as applied");

      const planBaselinesScopeRepairMigrationRow = db
        .prepare("SELECT id FROM schema_migrations WHERE id = ?")
        .get(PLAN_BASELINES_SCOPE_REPAIR_MIGRATION_ID);
      assert.ok(
        planBaselinesScopeRepairMigrationRow,
        "plan_baselines project-scope repair migration should be marked as applied"
      );

      const projectsWeeklyFieldsMigrationRow = db
        .prepare("SELECT id FROM schema_migrations WHERE id = ?")
        .get(PROJECTS_WEEKLY_FIELDS_MIGRATION_ID);
      assert.ok(projectsWeeklyFieldsMigrationRow, "projects_weekly_fields migration should be marked as applied");

      const projectsViewStateMigrationRow = db
        .prepare("SELECT id FROM schema_migrations WHERE id = ?")
        .get(PROJECTS_VIEW_STATE_MIGRATION_ID);
      assert.ok(projectsViewStateMigrationRow, "projects_view_state migration should be marked as applied");

      const resourcesTelegramTagRepairMigrationRow = db
        .prepare("SELECT id FROM schema_migrations WHERE id = ?")
        .get(RESOURCES_TELEGRAM_TAG_REPAIR_MIGRATION_ID);
      assert.ok(
        resourcesTelegramTagRepairMigrationRow,
        "resources_telegram_tag_repair migration should be marked as applied"
      );
    } finally {
      db.close();
    }
  });

  it("repairs legacy plan_baselines primary key and preserves existing rows", () => {
    createLegacyAppliedDbWithGlobalPlanBaselinesKey();

    const run = runInitDb();

    assert.equal(
      run.status,
      0,
      `Migration process failed: ${run.stderr || run.stdout || "unknown error"}`
    );

    const db = new Database(dbPath, { fileMustExist: true });
    try {
      const primaryKeyColumns = db
        .prepare("PRAGMA table_info(plan_baselines)")
        .all()
        .filter((column) => Number(column.pk) > 0)
        .sort((left, right) => Number(left.pk) - Number(right.pk))
        .map((column) => column.name);
      assert.deepEqual(
        primaryKeyColumns,
        ["project_id", "id"],
        "plan_baselines should use project-scoped composite primary key after initDb"
      );

      const repairedRow = db
        .prepare("SELECT project_id, name, payload FROM plan_baselines WHERE project_id = ? AND id = ?")
        .get("legacy-project", "plan-legacy-1");
      assert.ok(repairedRow, "existing plan baseline row should survive repair migration");
      assert.equal(repairedRow.project_id, "legacy-project");
      assert.equal(repairedRow.name, "Legacy baseline");
      assert.equal(JSON.parse(repairedRow.payload).projectName, "Legacy baseline");

      const planBaselinesScopeRepairMigrationRow = db
        .prepare("SELECT id FROM schema_migrations WHERE id = ?")
        .get(PLAN_BASELINES_SCOPE_REPAIR_MIGRATION_ID);
      assert.ok(
        planBaselinesScopeRepairMigrationRow,
        "plan_baselines project-scope repair migration should be marked as applied"
      );
    } finally {
      db.close();
    }
  });

  it("adds retention metadata without deleting or activating existing saved states", () => {
    createPreRetentionDbWithSavedStates();

    const before = new Database(dbPath, { fileMustExist: true });
    const beforeRows = before
      .prepare("SELECT id, project_id, name, created_at, payload FROM saved_states ORDER BY id")
      .all();
    before.close();

    const run = runInitDb();
    assert.equal(
      run.status,
      0,
      `Migration process failed: ${run.stderr || run.stdout || "unknown error"}`
    );

    const db = new Database(dbPath, { fileMustExist: true });
    try {
      const afterRows = db
        .prepare("SELECT id, project_id, name, created_at, payload FROM saved_states ORDER BY id")
        .all();
      assert.deepEqual(afterRows, beforeRows);
      const flags = db
        .prepare("SELECT id, is_pinned, pinned_at FROM saved_states ORDER BY id")
        .all();
      assert.deepEqual(flags, [
        { id: "legacy-save-1", is_pinned: 0, pinned_at: null },
        { id: "legacy-save-2", is_pinned: 0, pinned_at: null },
      ]);
      const project = db
        .prepare("SELECT saved_state_retention_enabled_at FROM projects WHERE id = ?")
        .get("legacy-retention-project");
      assert.equal(project.saved_state_retention_enabled_at, null);
    } finally {
      db.close();
    }
  });
});
