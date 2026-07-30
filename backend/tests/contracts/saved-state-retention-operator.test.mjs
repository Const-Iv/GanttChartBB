import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const Database = require("better-sqlite3");
const {
  buildSavedStateRetentionPreview,
  exportSavedStateRetentionCandidates,
  applySavedStateRetentionPreview,
} = require("../../src/savedStateRetentionOperator");

const tmpRoot = path.resolve(process.cwd(), "tmp", `qa-retention-operator-${Date.now()}`);
const dbPath = path.join(tmpRoot, "live.sqlite");
const backupPath = path.join(tmpRoot, "backup.sqlite");
const exportPath = path.join(tmpRoot, "export");
const projectId = "operator-project";

const openDb = () => new Database(dbPath, { fileMustExist: true });

before(() => {
  fs.mkdirSync(tmpRoot, { recursive: true });
  const database = new Database(dbPath);
  database.pragma("journal_mode = DELETE");
  database.exec(`
    CREATE TABLE projects (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      archived_at TEXT,
      saved_state_retention_enabled_at TEXT
    );
    CREATE TABLE saved_states (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      name TEXT NOT NULL,
      created_at TEXT NOT NULL,
      payload TEXT NOT NULL,
      is_pinned INTEGER NOT NULL DEFAULT 0 CHECK (is_pinned IN (0, 1)),
      pinned_at TEXT
    );
  `);
  database.prepare(
    "INSERT INTO projects (id, name, archived_at, saved_state_retention_enabled_at) VALUES (?, ?, NULL, NULL)"
  ).run(projectId, "Operator project");
  const insert = database.prepare(`
    INSERT INTO saved_states (
      id, project_id, name, created_at, payload, is_pinned, pinned_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  for (let index = 1; index <= 23; index += 1) {
    const suffix = String(index).padStart(2, "0");
    insert.run(
      `ordinary-${suffix}`,
      projectId,
      `Ordinary ${suffix}`,
      `2026-01-${suffix}T00:00:00.000Z`,
      JSON.stringify({ id: `ordinary-${suffix}`, marker: "operator-export" }),
      0,
      null,
    );
  }
  for (let index = 1; index <= 2; index += 1) {
    const suffix = String(index).padStart(2, "0");
    insert.run(
      `pinned-${suffix}`,
      projectId,
      `Pinned ${suffix}`,
      `2026-02-${suffix}T00:00:00.000Z`,
      JSON.stringify({ id: `pinned-${suffix}`, marker: "operator-export" }),
      1,
      `2026-03-${suffix}T00:00:00.000Z`,
    );
  }
  database.close();
});

after(() => {
  if (fs.existsSync(tmpRoot)) {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

describe("saved-state retention operator", () => {
  it("builds a deterministic preview and exports every candidate with read-back hashes", () => {
    const preview = buildSavedStateRetentionPreview({ dbPath, projectId });

    assert.equal(preview.summary.totalBefore, 25);
    assert.equal(preview.summary.ordinaryBefore, 23);
    assert.equal(preview.summary.pinnedBefore, 2);
    assert.equal(preview.summary.candidateCount, 3);
    assert.deepEqual(preview.candidateIds, ["ordinary-01", "ordinary-02", "ordinary-03"]);
    assert.match(preview.previewHash, /^[a-f0-9]{64}$/u);
    assert.equal(
      preview.confirmationPhrase,
      `Подтверждаю очистку сохранений ${preview.previewHash}`,
    );

    const exported = exportSavedStateRetentionCandidates({
      dbPath,
      projectId,
      outDir: exportPath,
      expectedPreviewHash: preview.previewHash,
    });
    assert.equal(exported.exportedCount, 3);
    const manifest = JSON.parse(fs.readFileSync(exported.manifestPath, "utf8"));
    assert.equal(manifest.previewHash, preview.previewHash);
    assert.equal(manifest.exportedCandidates.length, 3);
    manifest.exportedCandidates.forEach((item) => {
      const payload = fs.readFileSync(path.join(exportPath, item.fileName));
      assert.equal(payload.byteLength, item.bytes);
      assert.match(item.sha256, /^[a-f0-9]{64}$/u);
    });
    assert.throws(
      () => exportSavedStateRetentionCandidates({
        dbPath,
        projectId,
        outDir: exportPath,
        expectedPreviewHash: preview.previewHash,
      }),
      (error) => error.code === "RETENTION_EXPORT_EXISTS",
    );
  });

  it("rolls back on drift and applies only an exact hash with an independent backup", () => {
    const stalePreview = buildSavedStateRetentionPreview({ dbPath, projectId });
    fs.copyFileSync(dbPath, backupPath);

    const database = openDb();
    database.prepare(
      "UPDATE saved_states SET name = ? WHERE project_id = ? AND id = ?"
    ).run("Changed after preview", projectId, "ordinary-01");
    database.close();

    assert.throws(
      () => applySavedStateRetentionPreview({
        dbPath,
        projectId,
        expectedPreviewHash: stalePreview.previewHash,
        confirmation: stalePreview.confirmationPhrase,
        backupReceipt: backupPath,
      }),
      (error) => error.code === "RETENTION_PREVIEW_DRIFT",
    );
    const afterDrift = openDb();
    assert.equal(
      afterDrift.prepare("SELECT COUNT(*) AS count FROM saved_states WHERE project_id = ?").get(projectId).count,
      25,
    );
    afterDrift.close();

    const freshPreview = buildSavedStateRetentionPreview({ dbPath, projectId });
    fs.copyFileSync(dbPath, backupPath);
    assert.throws(
      () => applySavedStateRetentionPreview({
        dbPath,
        projectId,
        expectedPreviewHash: freshPreview.previewHash,
        confirmation: "Подтверждаю очистку сохранений неверный-хэш",
        backupReceipt: backupPath,
      }),
      (error) => error.code === "RETENTION_CONFIRMATION_MISMATCH",
    );

    const receipt = applySavedStateRetentionPreview({
      dbPath,
      projectId,
      expectedPreviewHash: freshPreview.previewHash,
      confirmation: freshPreview.confirmationPhrase,
      backupReceipt: backupPath,
    });
    assert.equal(receipt.deletedCount, 3);
    assert.equal(receipt.totalAfter, 22);
    assert.equal(receipt.ordinaryAfter, 20);
    assert.equal(receipt.pinnedAfter, 2);

    const afterApply = openDb();
    try {
      const remaining = afterApply
        .prepare("SELECT id FROM saved_states WHERE project_id = ? ORDER BY id")
        .all(projectId)
        .map((row) => row.id);
      assert.equal(remaining.includes("ordinary-01"), false);
      assert.equal(remaining.includes("ordinary-02"), false);
      assert.equal(remaining.includes("ordinary-03"), false);
      assert.ok(
        afterApply.prepare(
          "SELECT saved_state_retention_enabled_at AS enabled_at FROM projects WHERE id = ?"
        ).get(projectId).enabled_at,
      );
    } finally {
      afterApply.close();
    }
  });
});
