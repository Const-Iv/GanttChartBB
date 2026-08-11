#!/usr/bin/env node

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const backendRequire = createRequire(new URL("../backend/package.json", import.meta.url));
const Database = backendRequire("better-sqlite3");

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const DATE_LIKE_RE = /^\d{4}-\d{2}-\d{2}(?:T.*)?$/;
const UTC3_MIDNIGHT_RE = /^\d{4}-\d{2}-\d{2}T21:00:00(?:\.000)?Z$/;
const CANONICAL_ANCHOR_RE = /^\d{4}-\d{2}-\d{2}T12:00:00(?:\.000)?Z$/;
const DATE_COLUMNS = Object.freeze({
  projects: ["start_date"],
  tasks: ["start_date", "constraint_date", "actual_start", "actual_finish", "early_start", "early_finish", "late_start", "late_finish"],
  resource_rates: ["effective_date"],
  resource_loads: ["effective_date"],
  resource_payments: ["payment_date", "date"],
  service_expenses: ["expense_date", "date"],
  reporting_periods: ["start_date", "end_date"],
  scenarios: ["start_date"],
  period_plan_versions: ["start_date", "end_date"],
  period_replans: ["start_date", "end_date", "freeze_boundary", "old_deadline", "new_deadline"],
  pm_plan_versions: ["range_start", "range_end", "effective_from"],
  pm_plan_correct_assignments: ["effective_from"],
});
const JSON_COLUMNS = Object.freeze({
  projects: ["weekly_profile", "weekly_report_history"],
  tasks: ["break_dates", "manual_working_dates", "planned_daily_hours", "segments"],
  assignments: ["actual_daily"],
  resource_calendars: ["exceptions"],
  scenarios: ["calculated_schedule", "planning_constraint"],
  saved_states: ["payload", "state"],
  plan_baselines: ["payload", "state"],
  period_plan_versions: ["payload"],
  pm_plan_versions: ["manifest_json"],
  period_replans: ["summary_json", "before_snapshot_json"],
});
const BUSINESS_JSON_KEYS = new Set([
  "actualFinish", "actualStart", "constraintDate", "date", "deadlineDate", "effectiveDate",
  "earlyFinish", "earlyStart", "endDate", "freezeBoundary", "kickoffDate", "lateFinish",
  "lateStart", "newDeadline", "oldDeadline", "projectStartDate", "rangeEndDate", "rangeStartDate",
  "startDate", "targetDeadline",
]);

const sha256File = (filePath) => crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
const quoteIdentifier = (value) => `"${String(value).replaceAll('"', '""')}"`;
const formatTimestamp = (date) => date.toISOString().replace(/[:.]/g, "-");

const toUtc3DateKey = (date) =>
  new Date(date.getTime() + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);

export const classifyBusinessDateValue = (rawValue) => {
  const value = typeof rawValue === "string" ? rawValue.trim() : "";
  if (!value) return { classification: "empty", candidateDateKey: null };
  if (DATE_KEY_RE.test(value)) {
    const parsed = new Date(`${value}T12:00:00.000Z`);
    const valid = !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
    return { classification: valid ? "date-key" : "invalid", candidateDateKey: valid ? value : null };
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return { classification: "invalid", candidateDateKey: null };
  const candidateDateKey = toUtc3DateKey(parsed);
  if (CANONICAL_ANCHOR_RE.test(value)) return { classification: "canonical-anchor", candidateDateKey };
  if (UTC3_MIDNIGHT_RE.test(value)) return { classification: "legacy-utc3-midnight", candidateDateKey };
  return { classification: "ambiguous-instant", candidateDateKey };
};

const collectJsonBusinessDates = (value, jsonPath = "$", records = []) => {
  if (Array.isArray(value)) {
    value.forEach((item, index) => {
      if (typeof item === "string" && DATE_LIKE_RE.test(item.trim())) {
        records.push({ jsonPath: `${jsonPath}[${index}]`, value: item });
        return;
      }
      collectJsonBusinessDates(item, `${jsonPath}[${index}]`, records);
    });
    return records;
  }
  if (!value || typeof value !== "object") return records;
  Object.entries(value).forEach(([key, child]) => {
    const childPath = `${jsonPath}.${key}`;
    if (DATE_KEY_RE.test(key)) {
      records.push({ jsonPath: `${jsonPath}[${JSON.stringify(key)}]`, value: key });
    }
    if (BUSINESS_JSON_KEYS.has(key) && typeof child === "string") {
      records.push({ jsonPath: childPath, value: child });
      return;
    }
    collectJsonBusinessDates(child, childPath, records);
  });
  return records;
};

const listTableColumns = (db, table) =>
  db.prepare(`PRAGMA table_info(${quoteIdentifier(table)})`).all().map((column) => String(column.name));

const tableExists = (db, table) => Boolean(db.prepare(
  "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?"
).get(table));

const readRows = (db, table, selectedColumns) => {
  const columns = listTableColumns(db, table);
  const available = selectedColumns.filter((column) => columns.includes(column));
  if (available.length === 0) return [];
  const idExpression = columns.includes("id") ? `${quoteIdentifier("id")} AS __row_key` : "rowid AS __row_key";
  const selectList = [idExpression, ...available.map(quoteIdentifier)].join(", ");
  return db.prepare(`SELECT ${selectList} FROM ${quoteIdentifier(table)}`).all();
};

export const auditBusinessDates = async ({ sourcePath, backupDir, reportPath, now = new Date() }) => {
  const resolvedSource = path.resolve(String(sourcePath || ""));
  const resolvedBackupDir = path.resolve(String(backupDir || ""));
  const resolvedReport = path.resolve(String(reportPath || ""));
  if (!fs.existsSync(resolvedSource)) throw new Error(`SQLite source not found: ${resolvedSource}`);
  fs.mkdirSync(resolvedBackupDir, { recursive: true });
  fs.mkdirSync(path.dirname(resolvedReport), { recursive: true });
  const backupPath = path.join(
    resolvedBackupDir,
    `${path.basename(resolvedSource, path.extname(resolvedSource))}.${formatTimestamp(now)}.dry-run.sqlite`
  );
  if (path.resolve(backupPath) === resolvedSource) throw new Error("Backup path must differ from source path.");

  const sourceHash = sha256File(resolvedSource);
  const sourceDb = new Database(resolvedSource, { readonly: true, fileMustExist: true });
  try {
    await sourceDb.backup(backupPath);
  } finally {
    sourceDb.close();
  }
  const backupHash = sha256File(backupPath);

  const db = new Database(backupPath, { readonly: true, fileMustExist: true });
  const records = [];
  let backupIntegrity = "unknown";
  try {
    backupIntegrity = db.pragma("quick_check", { simple: true });
    if (backupIntegrity !== "ok") throw new Error(`SQLite backup integrity check failed: ${backupIntegrity}`);
    for (const [table, columns] of Object.entries(DATE_COLUMNS)) {
      if (!tableExists(db, table)) continue;
      for (const row of readRows(db, table, columns)) {
        for (const column of columns) {
          if (!(column in row) || row[column] === null || row[column] === "") continue;
          const classified = classifyBusinessDateValue(row[column]);
          records.push({
            table,
            rowKey: String(row.__row_key),
            column,
            jsonPath: null,
            originalValue: String(row[column]),
            ...classified,
          });
        }
      }
    }

    for (const [table, columns] of Object.entries(JSON_COLUMNS)) {
      if (!tableExists(db, table)) continue;
      for (const row of readRows(db, table, columns)) {
        for (const column of columns) {
          if (!(column in row) || typeof row[column] !== "string" || !row[column].trim()) continue;
          let parsed;
          try {
            parsed = JSON.parse(row[column]);
          } catch {
            records.push({
              table,
              rowKey: String(row.__row_key),
              column,
              jsonPath: "$",
              originalValue: "[invalid JSON]",
              classification: "invalid-json",
              candidateDateKey: null,
            });
            continue;
          }
          for (const candidate of collectJsonBusinessDates(parsed)) {
            records.push({
              table,
              rowKey: String(row.__row_key),
              column,
              jsonPath: candidate.jsonPath,
              originalValue: candidate.value,
              ...classifyBusinessDateValue(candidate.value),
            });
          }
        }
      }
    }
  } finally {
    db.close();
  }

  const ambiguousValues = records.filter((record) =>
    record.classification === "ambiguous-instant" ||
    record.classification === "invalid" ||
    record.classification === "invalid-json"
  ).length;
  const manifest = {
    schemaVersion: 1,
    mode: "backup-first-readonly-dry-run",
    createdAt: now.toISOString(),
    sourcePath: resolvedSource,
    backupPath,
    reportPath: resolvedReport,
    sourceSha256: sourceHash,
    backupSha256: backupHash,
    backupIntegrity,
    summary: {
      scannedValues: records.length,
      ambiguousValues,
      proposedAutomaticChanges: 0,
    },
    records,
  };
  fs.writeFileSync(resolvedReport, `${JSON.stringify(manifest, null, 2)}\n`, { flag: "wx" });
  return manifest;
};

const parseCliArgs = (argv) => {
  const result = {};
  for (let index = 0; index < argv.length; index += 1) {
    const key = argv[index];
    if (!["--source", "--backup-dir", "--report"].includes(key)) {
      throw new Error(`Unknown argument: ${key}`);
    }
    result[key.slice(2)] = argv[index + 1];
    index += 1;
  }
  if (!result.source || !result["backup-dir"] || !result.report) {
    throw new Error("Usage: node scripts/audit-business-dates.mjs --source <sqlite> --backup-dir <dir> --report <json>");
  }
  return result;
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = parseCliArgs(process.argv.slice(2));
    const manifest = await auditBusinessDates({
      sourcePath: args.source,
      backupDir: args["backup-dir"],
      reportPath: args.report,
    });
    process.stdout.write(`${JSON.stringify(manifest.summary)}\n`);
  } catch (error) {
    process.stderr.write(`[business-date-audit] ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
