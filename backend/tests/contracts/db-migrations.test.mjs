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
const tmpDir = path.resolve(process.cwd(), "tmp");
const dbPath = path.join(tmpDir, `qa-db-migration-${Date.now()}.sqlite`);

const createLegacyAppliedDb = () => {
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

after(() => {
  if (fs.existsSync(dbPath)) {
    fs.unlinkSync(dbPath);
  }
});

describe("DB migrations", () => {
  it("applies planned_daily_hours migration even when legacy migration was already applied", () => {
    createLegacyAppliedDb();

    const script = `
      const { initDb } = require(${JSON.stringify(path.resolve(process.cwd(), "backend/src/db.js"))});
      const status = initDb();
      process.stdout.write(JSON.stringify(status));
    `;
    const run = spawnSync(process.execPath, ["-e", script], {
      env: {
        ...process.env,
        DB_PATH: dbPath,
        NODE_ENV: "development",
      },
      encoding: "utf8",
    });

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

      const migrationRow = db
        .prepare("SELECT id FROM schema_migrations WHERE id = ?")
        .get(PLANNED_DAILY_HOURS_MIGRATION_ID);
      assert.ok(migrationRow, "planned_daily_hours migration should be marked as applied");
    } finally {
      db.close();
    }
  });
});
