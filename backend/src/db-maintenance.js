const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const Database = require("better-sqlite3");

const SQLITE_SIDECAR_SUFFIXES = ["-wal", "-shm"];

const resolveDbPath = (customPath) => {
  if (customPath && String(customPath).trim().length > 0) {
    return path.resolve(String(customPath).trim());
  }
  const dataDir = path.join(__dirname, "..", "data");
  return process.env.DB_PATH || path.join(dataDir, "gantt-bb.sqlite");
};

const ensureDirectory = (filePath) => {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
};

const hashFileSha256 = (filePath) => {
  const resolvedPath = path.resolve(filePath);
  if (!fs.existsSync(resolvedPath)) {
    throw new Error(`File not found for SHA-256: ${resolvedPath}`);
  }
  const stat = fs.lstatSync(resolvedPath);
  if (!stat.isFile() || stat.isSymbolicLink()) {
    throw new Error(`SHA-256 source must be a regular non-symlink file: ${resolvedPath}`);
  }
  const handle = fs.openSync(resolvedPath, "r");
  const hash = crypto.createHash("sha256");
  const buffer = Buffer.allocUnsafe(1024 * 1024);
  try {
    while (true) {
      const bytesRead = fs.readSync(handle, buffer, 0, buffer.length, null);
      if (bytesRead === 0) break;
      hash.update(buffer.subarray(0, bytesRead));
    }
  } finally {
    fs.closeSync(handle);
  }
  return hash.digest("hex");
};

const copySidecars = ({ fromBasePath, toBasePath }) => {
  const copied = [];
  SQLITE_SIDECAR_SUFFIXES.forEach((suffix) => {
    const source = `${fromBasePath}${suffix}`;
    const target = `${toBasePath}${suffix}`;
    if (fs.existsSync(source)) {
      fs.copyFileSync(source, target);
      copied.push(suffix);
    } else if (fs.existsSync(target)) {
      fs.rmSync(target, { force: true });
    }
  });
  return copied;
};

const runIntegrityCheckForPath = (dbPath) => {
  const resolvedPath = resolveDbPath(dbPath);
  if (!fs.existsSync(resolvedPath)) {
    throw new Error(`DB file not found: ${resolvedPath}`);
  }

  const handle = new Database(resolvedPath, { fileMustExist: true });
  try {
    const rows = handle.prepare("PRAGMA integrity_check").all();
    const values = rows
      .map((row) => {
        const first = Object.values(row)[0];
        return typeof first === "string" ? first : String(first);
      })
      .filter((entry) => entry.length > 0);
    const ok = values.length === 1 && values[0] === "ok";
    if (!ok) {
      throw new Error(`PRAGMA integrity_check failed: ${values.join("; ") || "unknown_error"}`);
    }
    return {
      dbPath: resolvedPath,
      status: "ok",
      message: "ok",
    };
  } finally {
    handle.close();
  }
};

const backupDatabaseFile = ({ dbPath, outPath, checkpointBusyTimeoutMs = 5000 }) => {
  const sourcePath = resolveDbPath(dbPath);
  const targetPath = path.resolve(outPath);
  if (!fs.existsSync(sourcePath)) {
    throw new Error(`Source DB file not found: ${sourcePath}`);
  }
  if (fs.existsSync(targetPath)) {
    throw new Error(`Backup target already exists: ${targetPath}`);
  }
  ensureDirectory(targetPath);
  if (!Number.isSafeInteger(checkpointBusyTimeoutMs) || checkpointBusyTimeoutMs < 0) {
    throw new Error("Checkpoint busy timeout must be a non-negative integer.");
  }

  const sourceHandle = new Database(sourcePath, { fileMustExist: true });
  let checkpoint = null;
  try {
    sourceHandle.exec("BEGIN IMMEDIATE");
    try {
      const checkpointHandle = new Database(sourcePath, { fileMustExist: true });
      try {
        checkpointHandle.pragma(`busy_timeout = ${checkpointBusyTimeoutMs}`);
        const checkpointRows = checkpointHandle.pragma("wal_checkpoint(FULL)");
        checkpoint = checkpointRows[0] || null;
        const logFrames = Number(checkpoint?.log);
        const checkpointedFrames = Number(checkpoint?.checkpointed);
        if (
          Number.isFinite(logFrames)
          && logFrames >= 0
          && (!Number.isFinite(checkpointedFrames) || checkpointedFrames !== logFrames)
        ) {
          throw new Error(
            `SQLite WAL checkpoint incomplete: ${checkpointedFrames}/${logFrames} frames.`,
          );
        }
      } finally {
        checkpointHandle.close();
      }
      fs.copyFileSync(sourcePath, targetPath);
      sourceHandle.exec("COMMIT");
    } catch (error) {
      if (sourceHandle.inTransaction) {
        sourceHandle.exec("ROLLBACK");
      }
      throw error;
    }
  } finally {
    sourceHandle.close();
  }

  runIntegrityCheckForPath(targetPath);
  fs.chmodSync(targetPath, 0o600);

  return {
    sourcePath,
    outPath: targetPath,
    copiedSidecars: [],
    checkpoint: checkpoint
      ? {
          busy: Number(checkpoint.busy),
          logFrames: Number(checkpoint.log),
          checkpointedFrames: Number(checkpoint.checkpointed),
        }
      : null,
  };
};

const restoreDatabaseFile = ({ dbPath, fromPath }) => {
  const targetPath = resolveDbPath(dbPath);
  const sourcePath = path.resolve(fromPath);
  if (!fs.existsSync(sourcePath)) {
    throw new Error(`Backup file not found: ${sourcePath}`);
  }

  runIntegrityCheckForPath(sourcePath);
  ensureDirectory(targetPath);
  fs.copyFileSync(sourcePath, targetPath);
  const copiedSidecars = copySidecars({
    fromBasePath: sourcePath,
    toBasePath: targetPath,
  });
  runIntegrityCheckForPath(targetPath);

  return {
    sourcePath,
    targetPath,
    copiedSidecars,
  };
};

const readPragmaInteger = (handle, pragmaName) => {
  const row = handle.prepare(`PRAGMA ${pragmaName}`).get();
  const value = Number(Object.values(row || {})[0]);
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`Invalid PRAGMA ${pragmaName} value.`);
  }
  return value;
};

const inspectDatabaseSpace = (dbPath) => {
  const resolvedPath = resolveDbPath(dbPath);
  if (!fs.existsSync(resolvedPath)) {
    throw new Error(`DB file not found: ${resolvedPath}`);
  }
  const handle = new Database(resolvedPath, { readonly: true, fileMustExist: true });
  try {
    const pageSizeBytes = readPragmaInteger(handle, "page_size");
    const pageCount = readPragmaInteger(handle, "page_count");
    const freePageCount = readPragmaInteger(handle, "freelist_count");
    const fileSizeBytes = fs.statSync(resolvedPath).size;
    const reclaimableBytes = freePageCount * pageSizeBytes;
    const logicalPageBytes = Math.max(0, pageCount - freePageCount) * pageSizeBytes;
    return {
      dbPath: resolvedPath,
      fileSizeBytes,
      pageSizeBytes,
      pageCount,
      freePageCount,
      reclaimableBytes,
      logicalPageBytes,
      freeRatio: pageCount === 0 ? 0 : freePageCount / pageCount,
    };
  } finally {
    handle.close();
  }
};

const quoteIdentifier = (value) => `"${String(value).replace(/"/g, '""')}"`;

const updateHashPart = (hash, value) => {
  let type = "unknown";
  let payload;
  if (value === null || value === undefined) {
    type = "null";
    payload = Buffer.alloc(0);
  } else if (Buffer.isBuffer(value)) {
    type = "blob";
    payload = value;
  } else if (typeof value === "bigint") {
    type = "bigint";
    payload = Buffer.from(value.toString(), "utf8");
  } else if (typeof value === "number") {
    type = "number";
    payload = Buffer.from(Object.is(value, -0) ? "-0" : String(value), "utf8");
  } else {
    type = typeof value;
    payload = Buffer.from(String(value), "utf8");
  }
  hash.update(`${type}:${payload.length}:`, "utf8");
  hash.update(payload);
  hash.update(";", "utf8");
};

const createDatabaseManifest = (dbPath) => {
  const resolvedPath = resolveDbPath(dbPath);
  if (!fs.existsSync(resolvedPath)) {
    throw new Error(`DB file not found: ${resolvedPath}`);
  }
  const handle = new Database(resolvedPath, { readonly: true, fileMustExist: true });
  try {
    const schemaRows = handle
      .prepare(
        "SELECT type, name, tbl_name, sql FROM sqlite_schema " +
          "WHERE sql IS NOT NULL ORDER BY type, name, tbl_name",
      )
      .all();
    const schemaHash = crypto.createHash("sha256");
    schemaRows.forEach((row) => {
      updateHashPart(schemaHash, row.type);
      updateHashPart(schemaHash, row.name);
      updateHashPart(schemaHash, row.tbl_name);
      updateHashPart(schemaHash, row.sql);
    });

    const tableNames = handle
      .prepare(
        "SELECT name FROM sqlite_schema " +
          "WHERE type = 'table' AND (name NOT LIKE 'sqlite_%' OR name = 'sqlite_sequence') " +
          "ORDER BY name",
      )
      .all()
      .map((row) => row.name);

    const tables = tableNames.map((tableName) => {
      const columns = handle
        .prepare(`PRAGMA table_info(${quoteIdentifier(tableName)})`)
        .all()
        .map((row) => row.name);
      const hash = crypto.createHash("sha256");
      let rowCount = 0;
      updateHashPart(hash, tableName);
      columns.forEach((column) => updateHashPart(hash, column));
      if (columns.length > 0) {
        const selectedColumns = columns.map(quoteIdentifier).join(", ");
        const orderBy = columns.map(quoteIdentifier).join(", ");
        const statement = handle.prepare(
          `SELECT ${selectedColumns} FROM ${quoteIdentifier(tableName)} ORDER BY ${orderBy}`,
        );
        for (const row of statement.iterate()) {
          rowCount += 1;
          columns.forEach((column) => updateHashPart(hash, row[column]));
        }
      }
      return {
        name: tableName,
        rowCount,
        contentSha256: hash.digest("hex"),
      };
    });

    return {
      version: 1,
      userVersion: readPragmaInteger(handle, "user_version"),
      schemaSha256: schemaHash.digest("hex"),
      tables,
    };
  } finally {
    handle.close();
  }
};

const assertDatabaseManifestParity = (sourceManifest, candidateManifest) => {
  if (JSON.stringify(sourceManifest) !== JSON.stringify(candidateManifest)) {
    throw new Error("Database manifest mismatch between source and candidate.");
  }
};

const hashDatabaseManifest = (manifest) => {
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) {
    throw new Error("Database manifest must be an object before hashing.");
  }
  return crypto.createHash("sha256").update(JSON.stringify(manifest), "utf8").digest("hex");
};

const resolveAvailableDiskBytes = (directoryPath) => {
  if (typeof fs.statfsSync !== "function") {
    return null;
  }
  const stats = fs.statfsSync(directoryPath);
  return Number(stats.bavail) * Number(stats.bsize);
};

const vacuumDatabaseInto = ({ dbPath, outPath, availableDiskBytes = null }) => {
  const sourcePath = resolveDbPath(dbPath);
  const candidatePath = path.resolve(outPath);
  if (sourcePath === candidatePath) {
    throw new Error("VACUUM INTO requires a different path from the source database.");
  }
  if (!fs.existsSync(sourcePath)) {
    throw new Error(`Source DB file not found: ${sourcePath}`);
  }
  if (fs.existsSync(candidatePath)) {
    throw new Error(`VACUUM INTO candidate already exists: ${candidatePath}`);
  }
  ensureDirectory(candidatePath);

  const sourceSpace = inspectDatabaseSpace(sourcePath);
  const safetyMarginBytes = Math.max(64 * 1024 * 1024, Math.ceil(sourceSpace.logicalPageBytes * 0.1));
  const requiredFreeBytes = sourceSpace.logicalPageBytes + safetyMarginBytes;
  const resolvedAvailableDiskBytes =
    availableDiskBytes === null
      ? resolveAvailableDiskBytes(path.dirname(candidatePath))
      : Number(availableDiskBytes);
  if (
    resolvedAvailableDiskBytes !== null &&
    (!Number.isFinite(resolvedAvailableDiskBytes) || resolvedAvailableDiskBytes < requiredFreeBytes)
  ) {
    throw new Error(
      `Insufficient free disk for VACUUM INTO: required=${requiredFreeBytes}, available=${resolvedAvailableDiskBytes}.`,
    );
  }

  const sourceManifest = createDatabaseManifest(sourcePath);
  const handle = new Database(sourcePath, { fileMustExist: true });
  try {
    handle.pragma("wal_checkpoint(FULL)");
    const escapedCandidatePath = candidatePath.replace(/'/g, "''");
    handle.exec(`VACUUM INTO '${escapedCandidatePath}'`);
  } catch (error) {
    if (fs.existsSync(candidatePath)) {
      fs.rmSync(candidatePath, { force: true });
    }
    throw error;
  } finally {
    handle.close();
  }

  try {
    const integrity = runIntegrityCheckForPath(candidatePath);
    const candidateManifest = createDatabaseManifest(candidatePath);
    assertDatabaseManifestParity(sourceManifest, candidateManifest);
    return {
      sourcePath,
      outPath: candidatePath,
      requiredFreeBytes,
      availableDiskBytes: resolvedAvailableDiskBytes,
      sourceSpace,
      candidateSpace: inspectDatabaseSpace(candidatePath),
      sourceManifest,
      candidateManifest,
      integrity,
    };
  } catch (error) {
    if (fs.existsSync(candidatePath)) {
      fs.rmSync(candidatePath, { force: true });
    }
    throw error;
  }
};

const assertNoSqliteSidecars = (dbPath) => {
  const found = SQLITE_SIDECAR_SUFFIXES.filter((suffix) => fs.existsSync(`${dbPath}${suffix}`));
  if (found.length > 0) {
    throw new Error(`SQLite sidecars must be absent before swap: ${found.join(", ")}.`);
  }
};

const assertExpectedSha256 = (actual, expected, field) => {
  if (typeof expected !== "string" || !/^[0-9a-f]{64}$/.test(expected)) {
    throw new Error(`${field} must be a lowercase SHA-256 digest.`);
  }
  if (actual !== expected) {
    throw new Error(`${field} mismatch: expected=${expected}, actual=${actual}.`);
  }
};

const prepareRestoreCandidate = ({
  backupPath,
  candidatePath,
  expectedSha256,
  expectedManifestSha256,
}) => {
  const resolvedBackupPath = path.resolve(backupPath);
  const resolvedCandidatePath = path.resolve(candidatePath);
  if (resolvedBackupPath === resolvedCandidatePath) {
    throw new Error("Restore candidate path must differ from backup path.");
  }
  if (!fs.existsSync(resolvedBackupPath)) {
    throw new Error(`Release backup file not found: ${resolvedBackupPath}`);
  }
  if (fs.existsSync(resolvedCandidatePath)) {
    throw new Error(`Restore candidate already exists: ${resolvedCandidatePath}`);
  }
  assertNoSqliteSidecars(resolvedBackupPath);
  runIntegrityCheckForPath(resolvedBackupPath);
  const backupSha256 = hashFileSha256(resolvedBackupPath);
  assertExpectedSha256(backupSha256, expectedSha256, "Release backup SHA-256");
  const backupManifestSha256 = hashDatabaseManifest(createDatabaseManifest(resolvedBackupPath));
  assertExpectedSha256(
    backupManifestSha256,
    expectedManifestSha256,
    "Release backup logical manifest SHA-256",
  );

  ensureDirectory(resolvedCandidatePath);
  fs.copyFileSync(resolvedBackupPath, resolvedCandidatePath, fs.constants.COPYFILE_EXCL);
  fs.chmodSync(resolvedCandidatePath, 0o600);
  try {
    runIntegrityCheckForPath(resolvedCandidatePath);
    const candidateSha256 = hashFileSha256(resolvedCandidatePath);
    assertExpectedSha256(candidateSha256, expectedSha256, "Restore candidate SHA-256");
    const candidateManifestSha256 = hashDatabaseManifest(
      createDatabaseManifest(resolvedCandidatePath),
    );
    assertExpectedSha256(
      candidateManifestSha256,
      expectedManifestSha256,
      "Restore candidate logical manifest SHA-256",
    );
    return {
      backupPath: resolvedBackupPath,
      candidatePath: resolvedCandidatePath,
      sha256: candidateSha256,
      manifestSha256: candidateManifestSha256,
      integrity: "ok",
    };
  } catch (error) {
    fs.rmSync(resolvedCandidatePath, { force: true });
    throw error;
  }
};

const restoreReleaseDatabase = ({
  dbPath,
  candidatePath,
  rollbackPath,
  quarantinePath,
  expectedSha256,
  expectedManifestSha256,
  expectedQuarantineSha256,
  expectedQuarantineManifestSha256,
  writerStopped,
  renameFile = fs.renameSync,
}) => {
  if (writerStopped !== true) {
    throw new Error("Release restore requires proof that the SQLite writer is stopped.");
  }
  const sourcePath = resolveDbPath(dbPath);
  const resolvedCandidatePath = path.resolve(candidatePath);
  const resolvedRollbackPath = path.resolve(rollbackPath);
  const resolvedQuarantinePath = path.resolve(quarantinePath);
  if (
    new Set([
      sourcePath,
      resolvedCandidatePath,
      resolvedRollbackPath,
      resolvedQuarantinePath,
    ]).size !== 4
  ) {
    throw new Error("Live, candidate, rollback and quarantine DB paths must be different.");
  }
  if (!fs.existsSync(sourcePath) || !fs.existsSync(resolvedCandidatePath)) {
    throw new Error("Live database and verified restore candidate must both exist.");
  }
  if (fs.existsSync(resolvedRollbackPath)) {
    throw new Error(`Pre-rollback DB path already exists: ${resolvedRollbackPath}`);
  }
  if (!fs.existsSync(resolvedQuarantinePath)) {
    throw new Error(`Verified quarantine DB is required before restore: ${resolvedQuarantinePath}`);
  }
  assertNoSqliteSidecars(sourcePath);
  assertNoSqliteSidecars(resolvedCandidatePath);
  runIntegrityCheckForPath(sourcePath);
  runIntegrityCheckForPath(resolvedCandidatePath);
  assertExpectedSha256(
    hashFileSha256(resolvedCandidatePath),
    expectedSha256,
    "Restore candidate SHA-256",
  );
  assertExpectedSha256(
    hashDatabaseManifest(createDatabaseManifest(resolvedCandidatePath)),
    expectedManifestSha256,
    "Restore candidate logical manifest SHA-256",
  );
  assertNoSqliteSidecars(resolvedQuarantinePath);
  runIntegrityCheckForPath(resolvedQuarantinePath);
  const quarantineSha256 = hashFileSha256(resolvedQuarantinePath);
  assertExpectedSha256(
    quarantineSha256,
    expectedQuarantineSha256,
    "Pre-rollback quarantine SHA-256",
  );
  const quarantineManifestSha256 = hashDatabaseManifest(
    createDatabaseManifest(resolvedQuarantinePath),
  );
  assertExpectedSha256(
    quarantineManifestSha256,
    expectedQuarantineManifestSha256,
    "Pre-rollback quarantine logical manifest SHA-256",
  );
  assertExpectedSha256(
    hashFileSha256(sourcePath),
    expectedQuarantineSha256,
    "Live pre-rollback DB SHA-256",
  );
  assertExpectedSha256(
    hashDatabaseManifest(createDatabaseManifest(sourcePath)),
    expectedQuarantineManifestSha256,
    "Live pre-rollback DB logical manifest SHA-256",
  );

  const sourceStat = fs.statSync(sourcePath);
  const candidateStat = fs.statSync(resolvedCandidatePath);
  if (sourceStat.dev !== candidateStat.dev) {
    throw new Error("Live database and restore candidate must be on the same filesystem.");
  }

  fs.chmodSync(resolvedCandidatePath, sourceStat.mode & 0o777);
  ensureDirectory(resolvedRollbackPath);

  renameFile(sourcePath, resolvedRollbackPath);
  try {
    renameFile(resolvedCandidatePath, sourcePath);
  } catch (error) {
    renameFile(resolvedRollbackPath, sourcePath);
    throw error;
  }

  try {
    runIntegrityCheckForPath(sourcePath);
    assertExpectedSha256(hashFileSha256(sourcePath), expectedSha256, "Active restored DB SHA-256");
    assertExpectedSha256(
      hashDatabaseManifest(createDatabaseManifest(sourcePath)),
      expectedManifestSha256,
      "Active restored DB logical manifest SHA-256",
    );
  } catch (error) {
    try {
      renameFile(sourcePath, resolvedCandidatePath);
      renameFile(resolvedRollbackPath, sourcePath);
      runIntegrityCheckForPath(sourcePath);
    } catch (recoveryError) {
      throw new Error(
        `Release restore verification failed and current DB recovery also failed: ${
          recoveryError instanceof Error ? recoveryError.message : String(recoveryError)
        }. Original verification error: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    throw error;
  }

  return {
    dbPath: sourcePath,
    rollbackPath: resolvedRollbackPath,
    quarantinePath: resolvedQuarantinePath,
    quarantineSha256,
    quarantineManifestSha256,
    sha256: expectedSha256,
    manifestSha256: expectedManifestSha256,
    integrity: "ok",
  };
};

const removeVerifiedMaintenanceFile = ({ dbPath, filePath, expectedSha256 }) => {
  const dataRoot = path.dirname(resolveDbPath(dbPath));
  const maintenanceRoot = path.join(dataRoot, "release-maintenance");
  const resolvedPath = path.resolve(filePath);
  if (!resolvedPath.startsWith(`${maintenanceRoot}${path.sep}`)) {
    throw new Error("Maintenance cleanup path must stay inside the release-maintenance directory.");
  }
  const relativePath = path.relative(maintenanceRoot, resolvedPath);
  if (!relativePath || relativePath.includes(path.sep) || !/^[0-9A-Za-z._-]+$/.test(relativePath)) {
    throw new Error("Maintenance cleanup requires one exact safe file name.");
  }
  if (!fs.existsSync(resolvedPath)) {
    throw new Error(`Maintenance cleanup file not found: ${resolvedPath}`);
  }
  const stat = fs.lstatSync(resolvedPath);
  if (!stat.isFile() || stat.isSymbolicLink()) {
    throw new Error("Maintenance cleanup target must be a regular non-symlink file.");
  }
  assertExpectedSha256(
    hashFileSha256(resolvedPath),
    expectedSha256,
    "Maintenance cleanup SHA-256",
  );
  fs.rmSync(resolvedPath);
  if (fs.existsSync(resolvedPath)) {
    throw new Error("Maintenance cleanup absence read-back failed.");
  }
  return { filePath: resolvedPath, sha256: expectedSha256, removed: true };
};

const swapCompactedDatabase = ({ dbPath, candidatePath, rollbackPath }) => {
  const sourcePath = resolveDbPath(dbPath);
  const resolvedCandidatePath = path.resolve(candidatePath);
  const resolvedRollbackPath = path.resolve(rollbackPath);
  if (new Set([sourcePath, resolvedCandidatePath, resolvedRollbackPath]).size !== 3) {
    throw new Error("Database, candidate and rollback paths must be different.");
  }
  if (!fs.existsSync(sourcePath) || !fs.existsSync(resolvedCandidatePath)) {
    throw new Error("Database source and verified candidate must both exist before swap.");
  }
  if (fs.existsSync(resolvedRollbackPath)) {
    throw new Error(`Rollback path already exists: ${resolvedRollbackPath}`);
  }
  assertNoSqliteSidecars(sourcePath);
  assertNoSqliteSidecars(resolvedCandidatePath);
  ensureDirectory(resolvedRollbackPath);

  const sourceStat = fs.statSync(sourcePath);
  const candidateStat = fs.statSync(resolvedCandidatePath);
  if (sourceStat.dev !== candidateStat.dev) {
    throw new Error("Database and candidate must be on the same filesystem for rename-based swap.");
  }
  runIntegrityCheckForPath(sourcePath);
  runIntegrityCheckForPath(resolvedCandidatePath);
  assertDatabaseManifestParity(
    createDatabaseManifest(sourcePath),
    createDatabaseManifest(resolvedCandidatePath),
  );
  fs.chmodSync(resolvedCandidatePath, sourceStat.mode & 0o777);

  fs.renameSync(sourcePath, resolvedRollbackPath);
  try {
    fs.renameSync(resolvedCandidatePath, sourcePath);
  } catch (error) {
    fs.renameSync(resolvedRollbackPath, sourcePath);
    throw error;
  }

  runIntegrityCheckForPath(sourcePath);
  return {
    dbPath: sourcePath,
    rollbackPath: resolvedRollbackPath,
    integrity: "ok",
  };
};

module.exports = {
  SQLITE_SIDECAR_SUFFIXES,
  resolveDbPath,
  runIntegrityCheckForPath,
  backupDatabaseFile,
  restoreDatabaseFile,
  inspectDatabaseSpace,
  createDatabaseManifest,
  assertDatabaseManifestParity,
  hashDatabaseManifest,
  hashFileSha256,
  prepareRestoreCandidate,
  removeVerifiedMaintenanceFile,
  restoreReleaseDatabase,
  vacuumDatabaseInto,
  swapCompactedDatabase,
};
