const fs = require("fs");
const path = require("path");
const { createHash } = require("crypto");
const Database = require("better-sqlite3");
const { resolveDbPath, runIntegrityCheckForPath } = require("./db-maintenance");

const MANIFEST_SCHEMA = "saved-state-retention/v1";
const ORDINARY_LIMIT = 20;
const PINNED_LIMIT = 10;

const sha256 = (value) => createHash("sha256").update(value).digest("hex");

const createOperatorError = (code, message) => {
  const error = new Error(message);
  error.code = code;
  return error;
};

const assertRetentionSchema = (database) => {
  const savedStateColumns = database.prepare("PRAGMA table_info(saved_states)").all();
  const projectColumns = database.prepare("PRAGMA table_info(projects)").all();
  const savedStateNames = new Set(savedStateColumns.map((column) => column.name));
  const projectNames = new Set(projectColumns.map((column) => column.name));
  ["id", "project_id", "name", "created_at", "payload", "is_pinned", "pinned_at"].forEach((name) => {
    if (!savedStateNames.has(name)) {
      throw createOperatorError(
        "RETENTION_SCHEMA_NOT_READY",
        `Missing saved_states.${name}. Apply the DDL migration first.`,
      );
    }
  });
  if (!projectNames.has("saved_state_retention_enabled_at")) {
    throw createOperatorError(
      "RETENTION_SCHEMA_NOT_READY",
      "Missing projects.saved_state_retention_enabled_at. Apply the DDL migration first.",
    );
  }
};

const buildSavedStateRetentionPreviewFromHandle = (database, projectId) => {
  assertRetentionSchema(database);
  const normalizedProjectId = String(projectId || "").trim();
  if (!normalizedProjectId) {
    throw createOperatorError("RETENTION_PROJECT_REQUIRED", "Missing --project-id.");
  }

  const project = database.prepare(`
    SELECT id, name, archived_at, saved_state_retention_enabled_at
    FROM projects
    WHERE id = ?
  `).get(normalizedProjectId);
  if (!project) {
    throw createOperatorError("RETENTION_PROJECT_NOT_FOUND", "Project not found.");
  }

  const rows = database.prepare(`
    SELECT id, name, created_at, is_pinned, pinned_at
    FROM saved_states
    WHERE project_id = ?
    ORDER BY created_at DESC, id DESC
  `).all(normalizedProjectId);
  const readPayload = database.prepare(
    "SELECT payload FROM saved_states WHERE project_id = ? AND id = ?"
  );
  const inventory = rows.map((row) => {
    const payload = readPayload.get(normalizedProjectId, row.id)?.payload;
    if (typeof payload !== "string") {
      throw createOperatorError(
        "RETENTION_PAYLOAD_MISSING",
        `Saved-state payload is missing for id=${row.id}.`,
      );
    }
    return {
      id: row.id,
      name: row.name,
      createdAt: row.created_at,
      isPinned: Number(row.is_pinned) === 1,
      pinnedAt: row.pinned_at ?? null,
      payloadBytes: Buffer.byteLength(payload),
      payloadSha256: sha256(payload),
    };
  });

  const pinned = inventory.filter((item) => item.isPinned);
  if (pinned.length > PINNED_LIMIT) {
    throw createOperatorError(
      "RETENTION_PIN_LIMIT_EXCEEDED",
      `Project has ${pinned.length} pinned snapshots; the limit is ${PINNED_LIMIT}.`,
    );
  }
  const ordinary = inventory.filter((item) => !item.isPinned);
  const keptOrdinary = ordinary.slice(0, ORDINARY_LIMIT);
  const candidates = ordinary
    .slice(ORDINARY_LIMIT)
    .sort((left, right) => {
      const byDate = left.createdAt.localeCompare(right.createdAt);
      return byDate || left.id.localeCompare(right.id);
    });
  const kept = [...pinned, ...keptOrdinary].sort((left, right) => left.id.localeCompare(right.id));

  const canonical = {
    schema: MANIFEST_SCHEMA,
    project: {
      id: project.id,
      name: project.name,
      archivedAt: project.archived_at ?? null,
      retentionEnabledAt: project.saved_state_retention_enabled_at ?? null,
    },
    limits: {
      ordinary: ORDINARY_LIMIT,
      pinned: PINNED_LIMIT,
    },
    inventory,
    keptIds: kept.map((item) => item.id),
    candidateIds: candidates.map((item) => item.id),
  };
  const previewHash = sha256(JSON.stringify(canonical));
  return {
    ...canonical,
    previewHash,
    confirmationPhrase: `Подтверждаю очистку сохранений ${previewHash}`,
    summary: {
      totalBefore: inventory.length,
      ordinaryBefore: ordinary.length,
      pinnedBefore: pinned.length,
      keepCount: kept.length,
      candidateCount: candidates.length,
      candidatePayloadBytes: candidates.reduce((sum, item) => sum + item.payloadBytes, 0),
    },
    candidates,
  };
};

const buildSavedStateRetentionPreview = ({ dbPath, projectId }) => {
  const resolvedPath = resolveDbPath(dbPath);
  if (!fs.existsSync(resolvedPath)) {
    throw createOperatorError("RETENTION_DB_NOT_FOUND", `DB file not found: ${resolvedPath}`);
  }
  const database = new Database(resolvedPath, { readonly: true, fileMustExist: true });
  try {
    return buildSavedStateRetentionPreviewFromHandle(database, projectId);
  } finally {
    database.close();
  }
};

const sanitizeFilePart = (value) => {
  const normalized = String(value || "snapshot")
    .normalize("NFKD")
    .replace(/[^a-zA-Z0-9._-]+/gu, "-")
    .replace(/^-+|-+$/gu, "")
    .slice(0, 96);
  return normalized || "snapshot";
};

const exportSavedStateRetentionCandidates = ({
  dbPath,
  projectId,
  outDir,
  expectedPreviewHash,
}) => {
  const resolvedDbPath = resolveDbPath(dbPath);
  const resolvedOutDir = path.resolve(String(outDir || ""));
  const expectedHash = String(expectedPreviewHash || "").trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/u.test(expectedHash)) {
    throw createOperatorError("RETENTION_HASH_REQUIRED", "Missing or invalid --expected-hash.");
  }
  if (!outDir) {
    throw createOperatorError("RETENTION_OUT_DIR_REQUIRED", "Missing --out-dir.");
  }
  if (fs.existsSync(resolvedOutDir)) {
    throw createOperatorError(
      "RETENTION_EXPORT_EXISTS",
      `Export directory already exists: ${resolvedOutDir}`,
    );
  }
  const parentDir = path.dirname(resolvedOutDir);
  if (!fs.existsSync(parentDir) || !fs.statSync(parentDir).isDirectory()) {
    throw createOperatorError(
      "RETENTION_EXPORT_PARENT_MISSING",
      `Export parent directory not found: ${parentDir}`,
    );
  }

  const database = new Database(resolvedDbPath, { readonly: true, fileMustExist: true });
  try {
    const preview = buildSavedStateRetentionPreviewFromHandle(database, projectId);
    if (preview.previewHash !== expectedHash) {
      throw createOperatorError(
        "RETENTION_PREVIEW_DRIFT",
        `Preview hash changed: expected ${expectedHash}, current ${preview.previewHash}.`,
      );
    }

    fs.mkdirSync(resolvedOutDir);
    const readPayload = database.prepare(
      "SELECT payload FROM saved_states WHERE project_id = ? AND id = ?"
    );
    const exportedCandidates = preview.candidates.map((candidate, index) => {
      const payload = readPayload.get(preview.project.id, candidate.id)?.payload;
      if (typeof payload !== "string") {
        throw createOperatorError(
          "RETENTION_PAYLOAD_MISSING",
          `Saved-state payload is missing for id=${candidate.id}.`,
        );
      }
      const fileName = `${String(index + 1).padStart(3, "0")}-${sanitizeFilePart(candidate.id)}.json`;
      const filePath = path.join(resolvedOutDir, fileName);
      fs.writeFileSync(filePath, payload, { encoding: "utf8", flag: "wx" });
      const persisted = fs.readFileSync(filePath);
      const persistedHash = sha256(persisted);
      const persistedBytes = persisted.byteLength;
      if (
        persistedHash !== candidate.payloadSha256 ||
        persistedBytes !== candidate.payloadBytes
      ) {
        throw createOperatorError(
          "RETENTION_EXPORT_VERIFY_FAILED",
          `Export verification failed for id=${candidate.id}.`,
        );
      }
      return {
        id: candidate.id,
        fileName,
        bytes: persistedBytes,
        sha256: persistedHash,
      };
    });

    const exportManifest = {
      ...preview,
      exportedAt: new Date().toISOString(),
      sourceDbPath: resolvedDbPath,
      exportDirectory: resolvedOutDir,
      exportedCandidates,
    };
    fs.writeFileSync(
      path.join(resolvedOutDir, "manifest.json"),
      `${JSON.stringify(exportManifest, null, 2)}\n`,
      { encoding: "utf8", flag: "wx" },
    );
    return {
      previewHash: preview.previewHash,
      projectId: preview.project.id,
      candidateCount: preview.summary.candidateCount,
      exportedCount: exportedCandidates.length,
      exportedBytes: exportedCandidates.reduce((sum, item) => sum + item.bytes, 0),
      outDir: resolvedOutDir,
      manifestPath: path.join(resolvedOutDir, "manifest.json"),
    };
  } finally {
    database.close();
  }
};

const applySavedStateRetentionPreview = ({
  dbPath,
  projectId,
  expectedPreviewHash,
  confirmation,
  backupReceipt,
}) => {
  const resolvedDbPath = resolveDbPath(dbPath);
  const resolvedBackupPath = path.resolve(String(backupReceipt || ""));
  const expectedHash = String(expectedPreviewHash || "").trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/u.test(expectedHash)) {
    throw createOperatorError("RETENTION_HASH_REQUIRED", "Missing or invalid --expected-hash.");
  }
  const expectedConfirmation = `Подтверждаю очистку сохранений ${expectedHash}`;
  if (confirmation !== expectedConfirmation) {
    throw createOperatorError(
      "RETENTION_CONFIRMATION_MISMATCH",
      "Exact retention confirmation phrase does not match the preview hash.",
    );
  }
  if (!backupReceipt || !fs.existsSync(resolvedBackupPath) || !fs.statSync(resolvedBackupPath).isFile()) {
    throw createOperatorError(
      "RETENTION_BACKUP_REQUIRED",
      "A readable backup file is required before apply.",
    );
  }
  if (path.resolve(resolvedDbPath) === resolvedBackupPath) {
    throw createOperatorError(
      "RETENTION_BACKUP_REQUIRED",
      "The backup file must be different from the live DB file.",
    );
  }
  runIntegrityCheckForPath(resolvedBackupPath);

  const database = new Database(resolvedDbPath, { fileMustExist: true });
  database.pragma("busy_timeout = 10000");
  database.exec("BEGIN IMMEDIATE");
  try {
    const preview = buildSavedStateRetentionPreviewFromHandle(database, projectId);
    if (preview.previewHash !== expectedHash) {
      throw createOperatorError(
        "RETENTION_PREVIEW_DRIFT",
        `Preview hash changed: expected ${expectedHash}, current ${preview.previewHash}.`,
      );
    }

    const deleteCandidate = database.prepare(`
      DELETE FROM saved_states
      WHERE project_id = ? AND id = ? AND is_pinned = 0
    `);
    preview.candidates.forEach((candidate) => {
      const result = deleteCandidate.run(preview.project.id, candidate.id);
      if (result.changes !== 1) {
        throw createOperatorError(
          "RETENTION_APPLY_CONFLICT",
          `Candidate changed during apply: id=${candidate.id}.`,
        );
      }
    });

    const enabledAt = new Date().toISOString();
    const activation = database.prepare(`
      UPDATE projects
      SET saved_state_retention_enabled_at = COALESCE(saved_state_retention_enabled_at, ?)
      WHERE id = ?
    `).run(enabledAt, preview.project.id);
    if (activation.changes !== 1) {
      throw createOperatorError("RETENTION_APPLY_CONFLICT", "Project activation failed.");
    }

    const counts = database.prepare(`
      SELECT
        COUNT(*) AS total_count,
        SUM(CASE WHEN is_pinned = 1 THEN 1 ELSE 0 END) AS pinned_count,
        SUM(CASE WHEN is_pinned = 0 THEN 1 ELSE 0 END) AS ordinary_count
      FROM saved_states
      WHERE project_id = ?
    `).get(preview.project.id);
    const receipt = {
      schema: MANIFEST_SCHEMA,
      previewHash: preview.previewHash,
      projectId: preview.project.id,
      appliedAt: enabledAt,
      backupReceipt: resolvedBackupPath,
      deletedCount: preview.candidates.length,
      deletedIds: preview.candidates.map((candidate) => candidate.id),
      totalAfter: Number(counts.total_count ?? 0),
      ordinaryAfter: Number(counts.ordinary_count ?? 0),
      pinnedAfter: Number(counts.pinned_count ?? 0),
    };
    if (
      receipt.ordinaryAfter > ORDINARY_LIMIT ||
      receipt.pinnedAfter > PINNED_LIMIT ||
      receipt.totalAfter > ORDINARY_LIMIT + PINNED_LIMIT
    ) {
      throw createOperatorError(
        "RETENTION_APPLY_INVARIANT",
        "Retention limits are not satisfied after apply; transaction rolled back.",
      );
    }
    database.exec("COMMIT");
    return receipt;
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  } finally {
    database.close();
  }
};

module.exports = {
  MANIFEST_SCHEMA,
  ORDINARY_LIMIT,
  PINNED_LIMIT,
  buildSavedStateRetentionPreview,
  exportSavedStateRetentionCandidates,
  applySavedStateRetentionPreview,
};
