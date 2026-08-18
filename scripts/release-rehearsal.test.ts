import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { afterEach, describe, expect, it } from "vitest";
import {
  buildFrontendTreeManifest,
  stageFrontendRelease,
  switchFrontendCurrent,
} from "./release-bundle.mjs";
import { buildRemoteDbCliCommand } from "./release-production-adapter.mjs";

const requireFromBackend = createRequire(path.resolve(process.cwd(), "backend/package.json"));
const Database = requireFromBackend("better-sqlite3");
const {
  backupDatabaseFile,
  createDatabaseManifest,
  hashDatabaseManifest,
  hashFileSha256,
  prepareRestoreCandidate,
  restoreReleaseDatabase,
  runIntegrityCheckForPath,
} = requireFromBackend("./src/db-maintenance.js");

const tempRoots: string[] = [];

const createTempRoot = () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "gantt-release-rehearsal-"));
  tempRoots.push(root);
  return root;
};

const createDb = (dbPath: string, value: string) => {
  const db = new Database(dbPath);
  try {
    db.exec("CREATE TABLE release_probe (id INTEGER PRIMARY KEY, value TEXT NOT NULL);");
    db.prepare("INSERT INTO release_probe(value) VALUES (?)").run(value);
  } finally {
    db.close();
  }
};

const readProbe = (dbPath: string) => {
  const db = new Database(dbPath, { readonly: true, fileMustExist: true });
  try {
    return db.prepare("SELECT value FROM release_probe ORDER BY id DESC LIMIT 1").pluck().get();
  } finally {
    db.close();
  }
};

afterEach(() => {
  while (tempRoots.length > 0) {
    fs.rmSync(tempRoots.pop()!, { recursive: true, force: true });
  }
});

describe("isolated release rollback rehearsal", () => {
  it("preserves DB on code-only rollback and restores exact DB with quarantine on full rollback", () => {
    const startedAt = Date.now();
    const root = createTempRoot();
    const frontendSourceRoot = path.join(root, "frontend-sources");
    const frontendReleasesRoot = path.join(root, "frontend-releases");
    const currentFrontend = path.join(root, "frontend");
    const oldFrontendSource = path.join(frontendSourceRoot, "old");
    const newFrontendSource = path.join(frontendSourceRoot, "new");
    const oldReleaseId = "20260817T120000Z-dddddddddddd";
    const newReleaseId = "20260818T120000Z-aaaaaaaaaaaa";
    fs.mkdirSync(oldFrontendSource, { recursive: true });
    fs.mkdirSync(newFrontendSource, { recursive: true });
    fs.writeFileSync(path.join(oldFrontendSource, "index.html"), "old-release");
    fs.writeFileSync(path.join(newFrontendSource, "index.html"), "new-release");

    const oldFrontend = stageFrontendRelease({
      sourcePath: oldFrontendSource,
      releasesRoot: frontendReleasesRoot,
      releaseId: oldReleaseId,
      expectedTreeSha256: buildFrontendTreeManifest(oldFrontendSource).treeSha256,
    });
    fs.symlinkSync(oldFrontend.releasePath, currentFrontend, "dir");
    const newFrontend = stageFrontendRelease({
      sourcePath: newFrontendSource,
      releasesRoot: frontendReleasesRoot,
      releaseId: newReleaseId,
      expectedTreeSha256: buildFrontendTreeManifest(newFrontendSource).treeSha256,
    });
    switchFrontendCurrent({ currentPath: currentFrontend, targetPath: newFrontend.releasePath });

    const liveDb = path.join(root, "data", "gantt-bb.sqlite");
    const oldBackup = path.join(root, "rollback", oldReleaseId, "db", "gantt-bb.sqlite");
    fs.mkdirSync(path.dirname(liveDb), { recursive: true });
    createDb(liveDb, "old-release-data");
    backupDatabaseFile({ dbPath: liveDb, outPath: oldBackup });
    const oldDbSha256 = hashFileSha256(oldBackup);
    const oldDbManifestSha256 = hashDatabaseManifest(createDatabaseManifest(oldBackup));

    const liveWriter = new Database(liveDb, { fileMustExist: true });
    liveWriter.prepare("INSERT INTO release_probe(value) VALUES (?)").run("post-deploy-write");
    liveWriter.close();
    const postDeploySha256 = hashFileSha256(liveDb);
    const postDeployManifestSha256 = hashDatabaseManifest(createDatabaseManifest(liveDb));

    switchFrontendCurrent({ currentPath: currentFrontend, targetPath: oldFrontend.releasePath });
    expect(hashFileSha256(liveDb)).toBe(postDeploySha256);
    expect(hashDatabaseManifest(createDatabaseManifest(liveDb))).toBe(postDeployManifestSha256);
    expect(readProbe(liveDb)).toBe("post-deploy-write");
    expect(fs.readFileSync(path.join(fs.realpathSync(currentFrontend), "index.html"), "utf8")).toBe(
      "old-release",
    );

    const candidateDb = path.join(root, "data", "maintenance", "candidate.sqlite");
    const rollbackDb = path.join(root, "data", "maintenance", "pre-rollback.sqlite");
    const quarantineDb = path.join(root, "rollback", "quarantine", "operation-1", "current.sqlite");
    prepareRestoreCandidate({
      backupPath: oldBackup,
      candidatePath: candidateDb,
      expectedSha256: oldDbSha256,
      expectedManifestSha256: oldDbManifestSha256,
    });
    backupDatabaseFile({ dbPath: liveDb, outPath: quarantineDb });
    const quarantineSha256 = hashFileSha256(quarantineDb);
    const quarantineManifestSha256 = hashDatabaseManifest(createDatabaseManifest(quarantineDb));

    const restored = restoreReleaseDatabase({
      dbPath: liveDb,
      candidatePath: candidateDb,
      rollbackPath: rollbackDb,
      quarantinePath: quarantineDb,
      expectedSha256: oldDbSha256,
      expectedManifestSha256: oldDbManifestSha256,
      expectedQuarantineSha256: quarantineSha256,
      expectedQuarantineManifestSha256: quarantineManifestSha256,
      writerStopped: true,
    });

    expect(restored).toMatchObject({
      integrity: "ok",
      sha256: oldDbSha256,
      manifestSha256: oldDbManifestSha256,
    });
    expect(runIntegrityCheckForPath(liveDb).status).toBe("ok");
    expect(hashFileSha256(liveDb)).toBe(oldDbSha256);
    expect(hashDatabaseManifest(createDatabaseManifest(liveDb))).toBe(oldDbManifestSha256);
    expect(readProbe(liveDb)).toBe("old-release-data");
    expect(hashFileSha256(quarantineDb)).toBe(postDeploySha256);
    expect(hashDatabaseManifest(createDatabaseManifest(quarantineDb))).toBe(postDeployManifestSha256);
    expect(readProbe(quarantineDb)).toBe("post-deploy-write");
    expect(Date.now() - startedAt).toBeLessThan(5 * 60 * 1000);
  });

  it("renders maintenance with the existing production volume and no build path", () => {
    const compose = fs.readFileSync(
      path.resolve(process.cwd(), "backend/docker-compose.prod.yml"),
      "utf8",
    );
    const imageRef = `ghcr.io/example/gantt-bb-backend:${"a".repeat(40)}`;
    const volumeName = "gantt-bb_gantt-bb-backend-data";
    const command = buildRemoteDbCliCommand({
      imageRef,
      dataVolume: volumeName,
      command: "evidence",
      commandArgs: ["--db-path", "/data/gantt-bb.sqlite"],
    });

    expect(compose).toContain("gantt-bb-backend-data:/data");
    expect(compose).toContain('DB_AUTO_MIGRATE: "0"');
    expect(command).toContain(`${volumeName}:/data:rw`);
    expect(command).toContain(imageRef);
    expect(command).not.toMatch(/docker\s+(?:compose\s+)?build|--build|:latest/i);
    expect(command).not.toContain("volume create");
  });
});
