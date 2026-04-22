import { after, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const Database = require("better-sqlite3");

const dbPath = path.resolve(process.cwd(), "tmp", `qa-scenario-planning-migration-${Date.now()}.sqlite`);
process.env.DB_PATH = dbPath;

const createLegacyAppliedDatabase = () => {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const setupDb = new Database(dbPath);
  setupDb.exec(`
    CREATE TABLE scenarios (
      id TEXT NOT NULL,
      project_id TEXT NOT NULL,
      name TEXT NOT NULL,
      start_date TEXT,
      catalog TEXT,
      lines TEXT NOT NULL,
      created_at TEXT NOT NULL,
      calculated_schedule TEXT,
      PRIMARY KEY (project_id, id)
    );
  `);
  setupDb.close();
};

const columnNames = () => {
  const checkDb = new Database(dbPath, { fileMustExist: true });
  try {
    return checkDb.prepare("PRAGMA table_info(scenarios)").all().map((column) => column.name);
  } finally {
    checkDb.close();
  }
};

after(() => {
  [dbPath, `${dbPath}-wal`, `${dbPath}-shm`].forEach((filePath) => {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  });
});

describe("Scenario planning constraint migration", () => {
  it("repairs an already-migrated database that lacks scenarios.planning_constraint", () => {
    createLegacyAppliedDatabase();

    const { getMigrationStatus, initDb } = require("../../src/db");
    const status = getMigrationStatus();
    const markerDb = new Database(dbPath, { fileMustExist: true });
    try {
      const insertMarker = markerDb.prepare(
        "INSERT INTO schema_migrations (id, description, applied_at) VALUES (?, ?, ?)"
      );
      status.all
        .filter((migration) => migration.id !== "20260422_scenarios_planning_constraint")
        .forEach((migration) => {
          insertMarker.run(migration.id, migration.description, "2026-04-22T00:00:00.000Z");
        });
    } finally {
      markerDb.close();
    }

    assert.equal(columnNames().includes("planning_constraint"), false);

    initDb();

    assert.equal(columnNames().includes("planning_constraint"), true);
  });
});
