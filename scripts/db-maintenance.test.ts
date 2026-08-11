import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { afterEach, describe, expect, it } from "vitest";

const requireFromBackend = createRequire(path.resolve(process.cwd(), "backend/package.json"));
const Database = requireFromBackend("better-sqlite3");
const {
  backupDatabaseFile,
  createDatabaseManifest,
  inspectDatabaseSpace,
  restoreDatabaseFile,
  runIntegrityCheckForPath,
  swapCompactedDatabase,
  vacuumDatabaseInto,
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

  it("holds a SQLite write lock while copying a backup", () => {
    const dir = makeTempDir();
    const sourceDb = path.join(dir, "source.sqlite");
    const backupDb = path.join(dir, "backup.sqlite");
    const sourceHandle = new Database(sourceDb);
    sourceHandle.exec("CREATE TABLE t (id INTEGER PRIMARY KEY, v TEXT); INSERT INTO t(v) VALUES ('alpha');");
    sourceHandle.close();
    const competingHandle = new Database(sourceDb, { fileMustExist: true });
    competingHandle.pragma("busy_timeout = 0");
    const originalCopyFileSync = fs.copyFileSync;
    let writeWasBlocked = false;
    fs.copyFileSync = ((source: fs.PathLike, target: fs.PathLike) => {
      try {
        competingHandle.prepare("INSERT INTO t(v) VALUES ('late-write')").run();
      } catch (error) {
        writeWasBlocked = /locked/i.test(error instanceof Error ? error.message : String(error));
      }
      return originalCopyFileSync(source, target);
    }) as typeof fs.copyFileSync;

    try {
      backupDatabaseFile({ dbPath: sourceDb, outPath: backupDb });
    } finally {
      fs.copyFileSync = originalCopyFileSync;
      competingHandle.close();
    }

    expect(writeWasBlocked).toBe(true);
    const backupHandle = new Database(backupDb, { readonly: true, fileMustExist: true });
    const count = backupHandle.prepare("SELECT COUNT(*) AS count FROM t").get() as { count: number };
    backupHandle.close();
    expect(count.count).toBe(1);
  });

  it("reports SQLite physical space without exposing row payloads", () => {
    const dir = makeTempDir();
    const dbPath = path.join(dir, "space.sqlite");
    const handle = new Database(dbPath);
    handle.exec("CREATE TABLE items (id INTEGER PRIMARY KEY, value TEXT);");
    const insert = handle.prepare("INSERT INTO items(value) VALUES (?)");
    const insertMany = handle.transaction(() => {
      for (let index = 0; index < 800; index += 1) insert.run("x".repeat(2048));
    });
    insertMany();
    handle.exec("DELETE FROM items WHERE id <= 700;");
    handle.close();

    const space = inspectDatabaseSpace(dbPath);
    expect(space.fileSizeBytes).toBeGreaterThan(0);
    expect(space.pageSizeBytes).toBeGreaterThan(0);
    expect(space.pageCount).toBeGreaterThan(0);
    expect(space.freePageCount).toBeGreaterThan(0);
    expect(space.reclaimableBytes).toBe(space.freePageCount * space.pageSizeBytes);
    expect(JSON.stringify(space)).not.toContain("xxxx");
  });

  it("vacuum-into creates a smaller logically equivalent candidate", () => {
    const dir = makeTempDir();
    const sourceDb = path.join(dir, "source.sqlite");
    const candidateDb = path.join(dir, "candidate.sqlite");
    const handle = new Database(sourceDb);
    handle.exec("CREATE TABLE items (id INTEGER PRIMARY KEY, value TEXT); PRAGMA user_version = 7;");
    const insert = handle.prepare("INSERT INTO items(value) VALUES (?)");
    const insertMany = handle.transaction(() => {
      for (let index = 0; index < 1000; index += 1) insert.run(`${index}-${"x".repeat(2048)}`);
    });
    insertMany();
    handle.exec("DELETE FROM items WHERE id <= 900;");
    handle.close();

    const before = createDatabaseManifest(sourceDb);
    const result = vacuumDatabaseInto({
      dbPath: sourceDb,
      outPath: candidateDb,
      availableDiskBytes: Number.MAX_SAFE_INTEGER,
    });
    const after = createDatabaseManifest(candidateDb);

    expect(result.integrity.status).toBe("ok");
    expect(after).toEqual(before);
    expect(fs.statSync(candidateDb).size).toBeLessThan(fs.statSync(sourceDb).size);
  });

  it("refuses unsafe vacuum-into targets and insufficient disk", () => {
    const dir = makeTempDir();
    const sourceDb = path.join(dir, "source.sqlite");
    const existingDb = path.join(dir, "existing.sqlite");
    const handle = new Database(sourceDb);
    handle.exec("CREATE TABLE items (id INTEGER PRIMARY KEY, value TEXT);");
    handle.close();
    fs.writeFileSync(existingDb, "occupied");

    expect(() => vacuumDatabaseInto({ dbPath: sourceDb, outPath: sourceDb })).toThrow(/different path/i);
    expect(() => vacuumDatabaseInto({ dbPath: sourceDb, outPath: existingDb })).toThrow(/already exists/i);
    expect(() =>
      vacuumDatabaseInto({ dbPath: sourceDb, outPath: path.join(dir, "candidate.sqlite"), availableDiskBytes: 0 }),
    ).toThrow(/insufficient free disk/i);
  });

  it("atomically swaps a verified candidate and preserves the previous database", () => {
    const dir = makeTempDir();
    const sourceDb = path.join(dir, "source.sqlite");
    const candidateDb = path.join(dir, "candidate.sqlite");
    const rollbackDb = path.join(dir, "rollback.sqlite");
    const sourceHandle = new Database(sourceDb);
    sourceHandle.exec("CREATE TABLE items (id INTEGER PRIMARY KEY, value TEXT); INSERT INTO items(value) VALUES ('alpha');");
    sourceHandle.close();
    vacuumDatabaseInto({
      dbPath: sourceDb,
      outPath: candidateDb,
      availableDiskBytes: Number.MAX_SAFE_INTEGER,
    });

    const result = swapCompactedDatabase({
      dbPath: sourceDb,
      candidatePath: candidateDb,
      rollbackPath: rollbackDb,
    });

    expect(result.dbPath).toBe(sourceDb);
    expect(result.rollbackPath).toBe(rollbackDb);
    expect(fs.existsSync(candidateDb)).toBe(false);
    expect(createDatabaseManifest(sourceDb)).toEqual(createDatabaseManifest(rollbackDb));
  });
});
