import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { afterEach, describe, expect, it } from "vitest";

const requireFromBackend = createRequire(path.resolve(process.cwd(), "backend/package.json"));
const Database = requireFromBackend("better-sqlite3");
const {
  backupDatabaseFile,
  restoreDatabaseFile,
  runIntegrityCheckForPath,
} = requireFromBackend("./src/db-maintenance.js");

const tempDirs: string[] = [];

const makeTempDir = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "db-maintenance-test-"));
  tempDirs.push(dir);
  return dir;
};

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("db-maintenance helpers", () => {
  it("backs up and restores sqlite file", () => {
    const dir = makeTempDir();
    const sourceDb = path.join(dir, "source.sqlite");
    const backupDb = path.join(dir, "backup.sqlite");
    const targetDb = path.join(dir, "target.sqlite");

    const sourceHandle = new Database(sourceDb);
    sourceHandle.exec("CREATE TABLE t (id INTEGER PRIMARY KEY, v TEXT); INSERT INTO t(v) VALUES ('alpha');");
    sourceHandle.close();

    const backup = backupDatabaseFile({
      dbPath: sourceDb,
      outPath: backupDb,
    });
    expect(backup.outPath).toBe(backupDb);
    expect(runIntegrityCheckForPath(backupDb).status).toBe("ok");

    const targetHandle = new Database(targetDb);
    targetHandle.exec("CREATE TABLE t (id INTEGER PRIMARY KEY, v TEXT); INSERT INTO t(v) VALUES ('beta');");
    targetHandle.close();

    restoreDatabaseFile({
      dbPath: targetDb,
      fromPath: backupDb,
    });
    expect(runIntegrityCheckForPath(targetDb).status).toBe("ok");

    const verifyHandle = new Database(targetDb, { fileMustExist: true });
    const row = verifyHandle.prepare("SELECT v FROM t ORDER BY id LIMIT 1").get() as { v: string };
    verifyHandle.close();
    expect(row.v).toBe("alpha");
  });
});
