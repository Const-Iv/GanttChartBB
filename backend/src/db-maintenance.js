const fs = require("fs");
const path = require("path");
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
  try {
    sourceHandle.pragma("wal_checkpoint(FULL)");
  } finally {
    sourceHandle.close();
  }

  fs.copyFileSync(sourcePath, targetPath);
  const copiedSidecars = copySidecars({
    fromBasePath: sourcePath,
    toBasePath: targetPath,
  });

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

module.exports = {
  SQLITE_SIDECAR_SUFFIXES,
  resolveDbPath,
  runIntegrityCheckForPath,
  backupDatabaseFile,
  restoreDatabaseFile,
};
