import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  auditBusinessDates,
  classifyBusinessDateValue,
} from "./audit-business-dates.mjs";

const backendRequire = createRequire(new URL("../backend/package.json", import.meta.url));
const Database = backendRequire("better-sqlite3") as new (filePath: string) => {
  pragma: (sql: string) => unknown;
  exec: (sql: string) => void;
  prepare: (sql: string) => {
    run: (...values: unknown[]) => void;
    get: (...values: unknown[]) => Record<string, unknown>;
  };
  close: () => void;
};

describe("business date audit", () => {
  it("classifies canonical, recoverable and ambiguous business dates", () => {
    expect(classifyBusinessDateValue("2026-08-05")).toMatchObject({
      classification: "date-key",
      candidateDateKey: "2026-08-05",
    });
    expect(classifyBusinessDateValue("2026-08-05T12:00:00.000Z")).toMatchObject({
      classification: "canonical-anchor",
      candidateDateKey: "2026-08-05",
    });
    expect(classifyBusinessDateValue("2026-08-04T21:00:00.000Z")).toMatchObject({
      classification: "legacy-utc3-midnight",
      candidateDateKey: "2026-08-05",
    });
    expect(classifyBusinessDateValue("2026-08-05T09:17:00.000Z")).toMatchObject({
      classification: "ambiguous-instant",
      candidateDateKey: "2026-08-05",
    });
  });

  it("creates a SQLite-consistent backup including WAL and inventories structured date keys", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "gantt-bb-date-audit-"));
    const sourcePath = path.join(root, "source.sqlite");
    const backupDir = path.join(root, "backups");
    const reportPath = path.join(root, "report.json");
    const db = new Database(sourcePath);
    db.pragma("journal_mode = WAL");
    db.exec(`
      CREATE TABLE projects (id TEXT PRIMARY KEY, start_date TEXT, weekly_profile TEXT);
      CREATE TABLE tasks (
        id TEXT PRIMARY KEY,
        start_date TEXT,
        actual_finish TEXT,
        break_dates TEXT,
        manual_working_dates TEXT,
        planned_daily_hours TEXT,
        segments TEXT
      );
      CREATE TABLE assignments (id TEXT PRIMARY KEY, actual_daily TEXT);
    `);
    db.prepare("INSERT INTO projects (id, start_date) VALUES (?, ?)").run("project-1", "2026-08-04T21:00:00.000Z");
    db.prepare(`INSERT INTO tasks (
      id, start_date, actual_finish, break_dates, manual_working_dates, planned_daily_hours, segments
    ) VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .run(
        "task-1",
        "2026-08-05",
        "2026-08-05T09:17:00.000Z",
        JSON.stringify(["2026-08-06"]),
        JSON.stringify(["2026-08-08"]),
        JSON.stringify({ "2026-08-05": 4 }),
        JSON.stringify([{ startDate: "2026-08-05" }])
      );
    db.prepare("INSERT INTO assignments (id, actual_daily) VALUES (?, ?)")
      .run("assignment-1", JSON.stringify({ "2026-08-05": 3 }));
    const manifest = await auditBusinessDates({ sourcePath, backupDir, reportPath, now: new Date("2026-08-10T12:00:00.000Z") });
    expect(db.prepare("SELECT COUNT(*) AS count FROM tasks").get()).toEqual({ count: 1 });
    db.close();

    expect(manifest.mode).toBe("backup-first-readonly-dry-run");
    expect(manifest.sourcePath).toBe(path.resolve(sourcePath));
    expect(manifest.backupPath).not.toBe(manifest.sourcePath);
    expect(fs.existsSync(manifest.backupPath)).toBe(true);
    expect(manifest.summary).toMatchObject({
      scannedValues: 8,
      ambiguousValues: 1,
      proposedAutomaticChanges: 0,
    });
    expect(manifest.records).toEqual(expect.arrayContaining([
      expect.objectContaining({ table: "tasks", rowKey: "task-1", column: "actual_finish", classification: "ambiguous-instant" }),
      expect.objectContaining({ table: "tasks", column: "break_dates", originalValue: "2026-08-06" }),
      expect.objectContaining({ table: "tasks", column: "planned_daily_hours", originalValue: "2026-08-05" }),
      expect.objectContaining({ table: "assignments", column: "actual_daily", originalValue: "2026-08-05" }),
    ]));
    expect(JSON.parse(fs.readFileSync(reportPath, "utf8"))).toEqual(manifest);

    fs.rmSync(root, { recursive: true, force: true });
  });
});
