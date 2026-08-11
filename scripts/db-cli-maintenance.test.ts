import fs from "node:fs";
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
    env: { ...process.env, DB_AUTO_MIGRATE: "0", DB_STRICT_SCHEMA: "0" },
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
});
