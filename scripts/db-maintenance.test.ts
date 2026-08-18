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
  hashDatabaseManifest,
  hashFileSha256,
  inspectDatabaseSpace,
  prepareRestoreCandidate,
  removeVerifiedMaintenanceFile,
  restoreDatabaseFile,
  restoreReleaseDatabase,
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
    expect(backup.checkpoint).toEqual(
      expect.objectContaining({
        logFrames: expect.any(Number),
        checkpointedFrames: expect.any(Number),
      }),
    );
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

  it("fails closed when an old reader prevents a complete WAL checkpoint", () => {
    const dir = makeTempDir();
    const sourceDb = path.join(dir, "source.sqlite");
    const backupDb = path.join(dir, "backup.sqlite");
    const writer = new Database(sourceDb);
    writer.pragma("journal_mode = WAL");
    writer.pragma("wal_autocheckpoint = 0");
    writer.exec("CREATE TABLE t (id INTEGER PRIMARY KEY, v TEXT); INSERT INTO t(v) VALUES ('old');");
    writer.pragma("wal_checkpoint(TRUNCATE)");
    const oldReader = new Database(sourceDb, { readonly: true, fileMustExist: true });
    oldReader.exec("BEGIN");
    oldReader.prepare("SELECT COUNT(*) FROM t").pluck().get();
    writer.prepare("INSERT INTO t(v) VALUES (?)").run("new-wal-frame");

    try {
      expect(() =>
        backupDatabaseFile({
          dbPath: sourceDb,
          outPath: backupDb,
          checkpointBusyTimeoutMs: 0,
        }),
      ).toThrow(/WAL checkpoint incomplete/i);
      expect(fs.existsSync(backupDb)).toBe(false);
    } finally {
      oldReader.exec("ROLLBACK");
      oldReader.close();
      writer.close();
    }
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

  it("prepares a restore candidate from an exact backup without overwrite", () => {
    const dir = makeTempDir();
    const backupDb = path.join(dir, "backup.sqlite");
    const candidateDb = path.join(dir, "candidate.sqlite");
    const handle = new Database(backupDb);
    handle.exec("CREATE TABLE items (id INTEGER PRIMARY KEY, value TEXT); INSERT INTO items(value) VALUES ('old');");
    handle.close();
    const expectedSha256 = hashFileSha256(backupDb);
    const expectedManifestSha256 = hashDatabaseManifest(createDatabaseManifest(backupDb));

    const result = prepareRestoreCandidate({
      backupPath: backupDb,
      candidatePath: candidateDb,
      expectedSha256,
      expectedManifestSha256,
    });

    expect(result).toMatchObject({
      backupPath: backupDb,
      candidatePath: candidateDb,
      sha256: expectedSha256,
      manifestSha256: expectedManifestSha256,
      integrity: "ok",
    });
    expect(() =>
      prepareRestoreCandidate({
        backupPath: backupDb,
        candidatePath: candidateDb,
        expectedSha256,
        expectedManifestSha256,
      }),
    ).toThrow(/already exists/i);
  });

  it("rejects restore while writer is not proven stopped", () => {
    const dir = makeTempDir();
    const sourceDb = path.join(dir, "source.sqlite");
    const candidateDb = path.join(dir, "candidate.sqlite");
    const sourceHandle = new Database(sourceDb);
    sourceHandle.exec("CREATE TABLE items (id INTEGER PRIMARY KEY, value TEXT); INSERT INTO items(value) VALUES ('current');");
    sourceHandle.close();
    const candidateHandle = new Database(candidateDb);
    candidateHandle.exec("CREATE TABLE items (id INTEGER PRIMARY KEY, value TEXT); INSERT INTO items(value) VALUES ('old');");
    candidateHandle.close();

    expect(() =>
      restoreReleaseDatabase({
        dbPath: sourceDb,
        candidatePath: candidateDb,
        rollbackPath: path.join(dir, "pre-rollback.sqlite"),
        quarantinePath: path.join(dir, "quarantine.sqlite"),
        expectedSha256: hashFileSha256(candidateDb),
        expectedManifestSha256: hashDatabaseManifest(createDatabaseManifest(candidateDb)),
        writerStopped: false,
      }),
    ).toThrow(/writer.*stopped/i);
    expect(fs.existsSync(sourceDb)).toBe(true);
    expect(fs.existsSync(candidateDb)).toBe(true);
  });

  it("restores exact release DB atomically and retains verified quarantine", () => {
    const dir = makeTempDir();
    const sourceDb = path.join(dir, "source.sqlite");
    const backupDb = path.join(dir, "backup.sqlite");
    const candidateDb = path.join(dir, "candidate.sqlite");
    const rollbackDb = path.join(dir, "pre-rollback.sqlite");
    const quarantineDb = path.join(dir, "quarantine", "current.sqlite");
    const sourceHandle = new Database(sourceDb);
    sourceHandle.exec("CREATE TABLE items (id INTEGER PRIMARY KEY, value TEXT); INSERT INTO items(value) VALUES ('current-write');");
    sourceHandle.close();
    const backupHandle = new Database(backupDb);
    backupHandle.exec("CREATE TABLE items (id INTEGER PRIMARY KEY, value TEXT); INSERT INTO items(value) VALUES ('old-release');");
    backupHandle.close();
    const expectedSha256 = hashFileSha256(backupDb);
    const expectedManifestSha256 = hashDatabaseManifest(createDatabaseManifest(backupDb));
    prepareRestoreCandidate({
      backupPath: backupDb,
      candidatePath: candidateDb,
      expectedSha256,
      expectedManifestSha256,
    });
    backupDatabaseFile({ dbPath: sourceDb, outPath: quarantineDb });
    const expectedQuarantineSha256 = hashFileSha256(quarantineDb);
    const expectedQuarantineManifestSha256 = hashDatabaseManifest(createDatabaseManifest(quarantineDb));

    const result = restoreReleaseDatabase({
      dbPath: sourceDb,
      candidatePath: candidateDb,
      rollbackPath: rollbackDb,
      quarantinePath: quarantineDb,
      expectedSha256,
      expectedManifestSha256,
      expectedQuarantineSha256,
      expectedQuarantineManifestSha256,
      writerStopped: true,
    });

    expect(result).toMatchObject({
      dbPath: sourceDb,
      rollbackPath: rollbackDb,
      quarantinePath: quarantineDb,
      integrity: "ok",
      sha256: expectedSha256,
      manifestSha256: expectedManifestSha256,
    });
    const active = new Database(sourceDb, { readonly: true, fileMustExist: true });
    const activeValue = active.prepare("SELECT value FROM items").pluck().get();
    active.close();
    const quarantine = new Database(quarantineDb, { readonly: true, fileMustExist: true });
    const quarantineValue = quarantine.prepare("SELECT value FROM items").pluck().get();
    quarantine.close();
    expect(activeValue).toBe("old-release");
    expect(quarantineValue).toBe("current-write");
    expect(createDatabaseManifest(rollbackDb)).toEqual(createDatabaseManifest(quarantineDb));
  });

  it("rejects full restore when live DB drifted after the verified quarantine copy", () => {
    const dir = makeTempDir();
    const sourceDb = path.join(dir, "source.sqlite");
    const candidateDb = path.join(dir, "candidate.sqlite");
    const quarantineDb = path.join(dir, "quarantine.sqlite");
    const source = new Database(sourceDb);
    source.exec("CREATE TABLE items (value TEXT); INSERT INTO items VALUES ('current');");
    source.close();
    const candidate = new Database(candidateDb);
    candidate.exec("CREATE TABLE items (value TEXT); INSERT INTO items VALUES ('old');");
    candidate.close();
    backupDatabaseFile({ dbPath: sourceDb, outPath: quarantineDb });
    const expectedQuarantineSha256 = hashFileSha256(quarantineDb);
    const expectedQuarantineManifestSha256 = hashDatabaseManifest(createDatabaseManifest(quarantineDb));
    const lateWriter = new Database(sourceDb, { fileMustExist: true });
    lateWriter.prepare("INSERT INTO items VALUES (?)").run("late-write");
    lateWriter.close();

    expect(() =>
      restoreReleaseDatabase({
        dbPath: sourceDb,
        candidatePath: candidateDb,
        rollbackPath: path.join(dir, "release-maintenance", "operation.pre-rollback.sqlite"),
        quarantinePath: quarantineDb,
        expectedSha256: hashFileSha256(candidateDb),
        expectedManifestSha256: hashDatabaseManifest(createDatabaseManifest(candidateDb)),
        expectedQuarantineSha256,
        expectedQuarantineManifestSha256,
        writerStopped: true,
      }),
    ).toThrow(/live pre-rollback DB/i);
    expect(fs.existsSync(sourceDb)).toBe(true);
    expect(fs.existsSync(candidateDb)).toBe(true);
  });

  it("removes only an exact hash-verified release-maintenance file", () => {
    const dir = makeTempDir();
    const sourceDb = path.join(dir, "gantt-bb.sqlite");
    const handle = new Database(sourceDb);
    handle.exec("CREATE TABLE items (value TEXT);");
    handle.close();
    const maintenanceRoot = path.join(dir, "release-maintenance");
    fs.mkdirSync(maintenanceRoot);
    const temporaryDb = path.join(maintenanceRoot, "operation.pre-rollback.sqlite");
    fs.copyFileSync(sourceDb, temporaryDb);
    const expectedSha256 = hashFileSha256(temporaryDb);

    expect(() =>
      removeVerifiedMaintenanceFile({
        dbPath: sourceDb,
        filePath: path.join(dir, "outside.sqlite"),
        expectedSha256,
      }),
    ).toThrow(/release-maintenance/i);
    expect(() =>
      removeVerifiedMaintenanceFile({
        dbPath: sourceDb,
        filePath: temporaryDb,
        expectedSha256: "0".repeat(64),
      }),
    ).toThrow(/SHA-256 mismatch/i);
    expect(removeVerifiedMaintenanceFile({ dbPath: sourceDb, filePath: temporaryDb, expectedSha256 })).toEqual({
      filePath: temporaryDb,
      sha256: expectedSha256,
      removed: true,
    });
    expect(fs.existsSync(temporaryDb)).toBe(false);
  });

  it("restores original live DB when candidate rename fails", () => {
    const dir = makeTempDir();
    const sourceDb = path.join(dir, "source.sqlite");
    const candidateDb = path.join(dir, "candidate.sqlite");
    const rollbackDb = path.join(dir, "pre-rollback.sqlite");
    const quarantineDb = path.join(dir, "quarantine.sqlite");
    const sourceHandle = new Database(sourceDb);
    sourceHandle.exec("CREATE TABLE items (id INTEGER PRIMARY KEY, value TEXT); INSERT INTO items(value) VALUES ('current');");
    sourceHandle.close();
    const candidateHandle = new Database(candidateDb);
    candidateHandle.exec("CREATE TABLE items (id INTEGER PRIMARY KEY, value TEXT); INSERT INTO items(value) VALUES ('old');");
    candidateHandle.close();
    const expectedSha256 = hashFileSha256(candidateDb);
    const expectedManifestSha256 = hashDatabaseManifest(createDatabaseManifest(candidateDb));
    backupDatabaseFile({ dbPath: sourceDb, outPath: quarantineDb });
    const expectedQuarantineSha256 = hashFileSha256(quarantineDb);
    const expectedQuarantineManifestSha256 = hashDatabaseManifest(createDatabaseManifest(quarantineDb));
    const realRename = fs.renameSync;
    let renameCount = 0;

    expect(() =>
      restoreReleaseDatabase({
        dbPath: sourceDb,
        candidatePath: candidateDb,
        rollbackPath: rollbackDb,
        quarantinePath: quarantineDb,
        expectedSha256,
        expectedManifestSha256,
        expectedQuarantineSha256,
        expectedQuarantineManifestSha256,
        writerStopped: true,
        renameFile: (from: string, to: string) => {
          renameCount += 1;
          if (renameCount === 2) throw new Error("injected candidate rename failure");
          realRename(from, to);
        },
      }),
    ).toThrow(/injected candidate rename failure/i);

    const verify = new Database(sourceDb, { readonly: true, fileMustExist: true });
    expect(verify.prepare("SELECT value FROM items").pluck().get()).toBe("current");
    verify.close();
    expect(fs.existsSync(rollbackDb)).toBe(false);
    expect(fs.existsSync(quarantineDb)).toBe(true);
  });

  it("fails closed when live SQLite sidecars exist", () => {
    const dir = makeTempDir();
    const sourceDb = path.join(dir, "source.sqlite");
    const candidateDb = path.join(dir, "candidate.sqlite");
    const sourceHandle = new Database(sourceDb);
    sourceHandle.exec("CREATE TABLE items (id INTEGER PRIMARY KEY, value TEXT);");
    sourceHandle.close();
    const candidateHandle = new Database(candidateDb);
    candidateHandle.exec("CREATE TABLE items (id INTEGER PRIMARY KEY, value TEXT);");
    candidateHandle.close();
    const quarantineDb = path.join(dir, "quarantine.sqlite");
    backupDatabaseFile({ dbPath: sourceDb, outPath: quarantineDb });
    fs.writeFileSync(`${sourceDb}-wal`, "unexpected");

    expect(() =>
      restoreReleaseDatabase({
        dbPath: sourceDb,
        candidatePath: candidateDb,
        rollbackPath: path.join(dir, "pre-rollback.sqlite"),
        quarantinePath: quarantineDb,
        expectedSha256: hashFileSha256(candidateDb),
        expectedManifestSha256: hashDatabaseManifest(createDatabaseManifest(candidateDb)),
        expectedQuarantineSha256: hashFileSha256(quarantineDb),
        expectedQuarantineManifestSha256: hashDatabaseManifest(createDatabaseManifest(quarantineDb)),
        writerStopped: true,
      }),
    ).toThrow(/sidecars must be absent/i);
  });
});
