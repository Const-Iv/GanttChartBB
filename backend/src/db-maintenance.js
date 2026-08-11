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

const backupDatabaseFile = ({ dbPath, outPath }) => {
  const sourcePath = resolveDbPath(dbPath);
  const targetPath = path.resolve(outPath);
  if (!fs.existsSync(sourcePath)) {
    throw new Error(`Source DB file not found: ${sourcePath}`);
  }
  ensureDirectory(targetPath);

  const sourceHandle = new Database(sourcePath, { fileMustExist: true });
  let copiedSidecars = [];
  try {
    sourceHandle.pragma("wal_checkpoint(FULL)");
    sourceHandle.exec("BEGIN IMMEDIATE");
    try {
      fs.copyFileSync(sourcePath, targetPath);
      copiedSidecars = copySidecars({
        fromBasePath: sourcePath,
        toBasePath: targetPath,
      });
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

  return {
    sourcePath,
    outPath: targetPath,
    copiedSidecars,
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
  vacuumDatabaseInto,
  swapCompactedDatabase,
};
