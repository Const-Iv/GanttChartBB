import fs from "node:fs";
import crypto from "node:crypto";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { afterEach, describe, expect, it } from "vitest";

const tempDirs: string[] = [];
const backendRoot = path.resolve(process.cwd(), "backend");

const makeTempDb = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "db-cli-maintenance-test-"));
  tempDirs.push(dir);
  const dbPath = path.join(dir, "source.sqlite");
  const fixtureResult = spawnSync(
    process.execPath,
    [
      "-e",
      "const Database = require('better-sqlite3'); const db = new Database(process.argv[1]); " +
        "db.exec(\"CREATE TABLE items (id INTEGER PRIMARY KEY, value TEXT); INSERT INTO items(value) VALUES ('alpha');\"); db.close();",
      dbPath,
    ],
    { cwd: backendRoot, encoding: "utf8" },
  );
  expect(fixtureResult.status, fixtureResult.stderr).toBe(0);
  return { dir, dbPath };
};

const runDbCli = (args: string[]) =>
  spawnSync(process.execPath, ["src/db-cli.js", ...args], {
    cwd: backendRoot,
    encoding: "utf8",
    env: {
      ...process.env,
      DB_AUTO_MIGRATE: "0",
      DB_STRICT_SCHEMA: "0",
      ...(args.includes("--db-path") ? { DB_PATH: args[args.indexOf("--db-path") + 1] } : {}),
    },
  });

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("db-cli maintenance commands", () => {
  it("reports space and a payload-free logical manifest", () => {
    const { dbPath } = makeTempDb();

    const spaceResult = runDbCli(["space-status", "--db-path", dbPath, "--json"]);
    expect(spaceResult.status, spaceResult.stderr).toBe(0);
    const space = JSON.parse(spaceResult.stdout);
    expect(space.command).toBe("space-status");
    expect(space.pageCount).toBeGreaterThan(0);

    const manifestResult = runDbCli(["manifest", "--db-path", dbPath, "--json"]);
    expect(manifestResult.status, manifestResult.stderr).toBe(0);
    const manifest = JSON.parse(manifestResult.stdout);
    expect(manifest.command).toBe("manifest");
    expect(manifest.manifest.tables).toEqual([
      expect.objectContaining({ name: "items", rowCount: 1, contentSha256: expect.any(String) }),
    ]);
    expect(manifestResult.stdout).not.toContain("alpha");

    const evidenceResult = runDbCli(["evidence", "--db-path", dbPath, "--json"]);
    expect(evidenceResult.status, evidenceResult.stderr).toBe(0);
    const evidence = JSON.parse(evidenceResult.stdout);
    expect(evidence).toMatchObject({
      command: "evidence",
      dbPath,
      sizeBytes: expect.any(Number),
      sha256: expect.stringMatching(/^[0-9a-f]{64}$/),
      integrity: "ok",
      logicalManifestSha256: expect.stringMatching(/^[0-9a-f]{64}$/),
      appliedMigrationsSha256: expect.stringMatching(/^[0-9a-f]{64}$/),
      appliedMigrations: expect.any(Array),
      pendingMigrations: expect.any(Array),
    });
    expect(evidenceResult.stdout).not.toContain("alpha");
  });

  it("reads migration evidence from the requested snapshot instead of the live DB_PATH", () => {
    const { dbPath: snapshotPath } = makeTempDb();
    const { dbPath: livePath } = makeTempDb();
    const targetMigration = "20260226_legacy_schema_bootstrap";
    const liveMigration = "20260225_tasks_planned_daily_hours";
    for (const [databasePath, migrationId] of [
      [snapshotPath, targetMigration],
      [livePath, liveMigration],
    ]) {
      const result = spawnSync(
        process.execPath,
        [
          "-e",
          "const Database = require('better-sqlite3'); const db = new Database(process.argv[1]); " +
            "db.exec('CREATE TABLE schema_migrations (id TEXT PRIMARY KEY, description TEXT NOT NULL, applied_at TEXT NOT NULL)'); " +
            "db.prepare('INSERT INTO schema_migrations(id, description, applied_at) VALUES (?, ?, ?)')" +
            ".run(process.argv[2], 'fixture', '2026-08-18T12:00:00.000Z'); db.close();",
          databasePath,
          migrationId,
        ],
        { cwd: backendRoot, encoding: "utf8" },
      );
      expect(result.status, result.stderr).toBe(0);
    }

    const evidenceResult = spawnSync(
      process.execPath,
      ["src/db-cli.js", "evidence", "--db-path", snapshotPath, "--json"],
      {
        cwd: backendRoot,
        encoding: "utf8",
        env: {
          ...process.env,
          DB_PATH: livePath,
          DB_AUTO_MIGRATE: "0",
          DB_STRICT_SCHEMA: "0",
        },
      },
    );

    expect(evidenceResult.status, evidenceResult.stderr).toBe(0);
    const evidence = JSON.parse(evidenceResult.stdout);
    expect(evidence.appliedMigrations).toContain(targetMigration);
    expect(evidence.appliedMigrations).not.toContain(liveMigration);
  });

  it("creates and swaps a compacted candidate while retaining rollback", () => {
    const { dir, dbPath } = makeTempDb();
    const candidatePath = path.join(dir, "candidate.sqlite");
    const rollbackPath = path.join(dir, "rollback.sqlite");

    const compactResult = runDbCli([
      "compact-into",
      "--db-path",
      dbPath,
      "--out",
      candidatePath,
      "--json",
    ]);
    expect(compactResult.status, compactResult.stderr).toBe(0);
    expect(JSON.parse(compactResult.stdout).command).toBe("compact-into");

    const swapResult = runDbCli([
      "swap-compacted",
      "--db-path",
      dbPath,
      "--from",
      candidatePath,
      "--rollback",
      rollbackPath,
      "--json",
    ]);
    expect(swapResult.status, swapResult.stderr).toBe(0);
    expect(JSON.parse(swapResult.stdout)).toMatchObject({
      command: "swap-compacted",
      dbPath,
      rollbackPath,
      integrity: "ok",
    });
    expect(fs.existsSync(rollbackPath)).toBe(true);
  });

  it("prepares and restores an exact release candidate only with stopped-writer proof", () => {
    const { dir, dbPath } = makeTempDb();
    const backupPath = path.join(dir, "release-backup.sqlite");
    const candidatePath = path.join(dir, "release-candidate.sqlite");
    const rollbackPath = path.join(dir, "pre-rollback.sqlite");
    const quarantinePath = path.join(dir, "quarantine.sqlite");
    fs.copyFileSync(dbPath, backupPath);
    const mutateResult = spawnSync(
      process.execPath,
      [
        "-e",
        "const Database = require('better-sqlite3'); const db = new Database(process.argv[1]); " +
          "db.prepare('INSERT INTO items(value) VALUES (?)').run('post-deploy'); db.close();",
        dbPath,
      ],
      { cwd: backendRoot, encoding: "utf8" },
    );
    expect(mutateResult.status, mutateResult.stderr).toBe(0);
    const expectedSha256 = crypto.createHash("sha256").update(fs.readFileSync(backupPath)).digest("hex");
    const manifestResult = runDbCli(["manifest", "--db-path", backupPath, "--json"]);
    expect(manifestResult.status, manifestResult.stderr).toBe(0);
    const expectedManifestSha256 = crypto
      .createHash("sha256")
      .update(JSON.stringify(JSON.parse(manifestResult.stdout).manifest))
      .digest("hex");
    fs.copyFileSync(dbPath, quarantinePath);
    const expectedQuarantineSha256 = crypto
      .createHash("sha256")
      .update(fs.readFileSync(quarantinePath))
      .digest("hex");
    const quarantineManifestResult = runDbCli(["manifest", "--db-path", quarantinePath, "--json"]);
    expect(quarantineManifestResult.status, quarantineManifestResult.stderr).toBe(0);
    const expectedQuarantineManifestSha256 = crypto
      .createHash("sha256")
      .update(JSON.stringify(JSON.parse(quarantineManifestResult.stdout).manifest))
      .digest("hex");

    const prepareResult = runDbCli([
      "prepare-restore",
      "--from",
      backupPath,
      "--out",
      candidatePath,
      "--expected-sha256",
      expectedSha256,
      "--expected-manifest-sha256",
      expectedManifestSha256,
      "--json",
    ]);
    expect(prepareResult.status, prepareResult.stderr).toBe(0);
    expect(JSON.parse(prepareResult.stdout)).toMatchObject({
      command: "prepare-restore",
      candidatePath,
      integrity: "ok",
    });

    const unsafeResult = runDbCli([
      "restore-release",
      "--db-path",
      dbPath,
      "--from",
      candidatePath,
      "--rollback",
      rollbackPath,
      "--quarantine",
      quarantinePath,
      "--expected-sha256",
      expectedSha256,
      "--expected-manifest-sha256",
      expectedManifestSha256,
      "--expected-quarantine-sha256",
      expectedQuarantineSha256,
      "--expected-quarantine-manifest-sha256",
      expectedQuarantineManifestSha256,
      "--json",
    ]);
    expect(unsafeResult.status).toBe(1);
    expect(unsafeResult.stderr).toMatch(/writer.*stopped/i);

    const restoreResult = runDbCli([
      "restore-release",
      "--db-path",
      dbPath,
      "--from",
      candidatePath,
      "--rollback",
      rollbackPath,
      "--quarantine",
      quarantinePath,
      "--expected-sha256",
      expectedSha256,
      "--expected-manifest-sha256",
      expectedManifestSha256,
      "--expected-quarantine-sha256",
      expectedQuarantineSha256,
      "--expected-quarantine-manifest-sha256",
      expectedQuarantineManifestSha256,
      "--writer-stopped",
      "--json",
    ]);
    expect(restoreResult.status, restoreResult.stderr).toBe(0);
    expect(JSON.parse(restoreResult.stdout)).toMatchObject({
      command: "restore-release",
      dbPath,
      rollbackPath,
      quarantinePath,
      integrity: "ok",
    });
  });

  it("removes an exact verified release-maintenance temporary through the CLI", () => {
    const { dir, dbPath } = makeTempDb();
    const maintenanceRoot = path.join(dir, "release-maintenance");
    fs.mkdirSync(maintenanceRoot);
    const temporaryPath = path.join(maintenanceRoot, "operation.pre-rollback.sqlite");
    fs.copyFileSync(dbPath, temporaryPath);
    const expectedSha256 = crypto.createHash("sha256").update(fs.readFileSync(temporaryPath)).digest("hex");

    const result = runDbCli([
      "remove-maintenance-file",
      "--db-path",
      dbPath,
      "--from",
      temporaryPath,
      "--expected-sha256",
      expectedSha256,
      "--json",
    ]);

    expect(result.status, result.stderr).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({
      command: "remove-maintenance-file",
      filePath: temporaryPath,
      sha256: expectedSha256,
      removed: true,
    });
    expect(fs.existsSync(temporaryPath)).toBe(false);
  });
});
