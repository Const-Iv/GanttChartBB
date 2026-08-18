import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { afterEach, describe, expect, it } from "vitest";
import {
  RELEASE_SCHEMA_VERSION,
  buildFrontendTreeManifest,
  stageFrontendRelease,
  switchFrontendCurrent,
} from "./release-bundle.mjs";
import { createReleasePreview, executeRollback } from "./release-agent.mjs";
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
  it("round-trips versioned frontend through the controller while preserving file-backed SQLite", () => {
    const root = createTempRoot();
    const frontendSourceRoot = path.join(root, "frontend-sources");
    const frontendReleasesRoot = path.join(root, "frontend-releases");
    const currentFrontend = path.join(root, "frontend");
    const oldFrontendSource = path.join(frontendSourceRoot, "old");
    const targetFrontendSource = path.join(frontendSourceRoot, "target");
    const oldReleaseId = "20260817T120000Z-dddddddddddd";
    const targetReleaseId = "20260818T120000Z-aaaaaaaaaaaa";
    const oldGitSha = "d".repeat(40);
    const targetGitSha = "a".repeat(40);
    const oldImageId = `sha256:${"e".repeat(64)}`;
    const targetImageId = `sha256:${"9".repeat(64)}`;
    fs.mkdirSync(oldFrontendSource, { recursive: true });
    fs.mkdirSync(targetFrontendSource, { recursive: true });
    fs.writeFileSync(path.join(oldFrontendSource, "index.html"), "old-release");
    fs.writeFileSync(path.join(targetFrontendSource, "index.html"), "target-release");

    const oldFrontend = stageFrontendRelease({
      sourcePath: oldFrontendSource,
      releasesRoot: frontendReleasesRoot,
      releaseId: oldReleaseId,
      expectedTreeSha256: buildFrontendTreeManifest(oldFrontendSource).treeSha256,
    });
    const targetFrontend = stageFrontendRelease({
      sourcePath: targetFrontendSource,
      releasesRoot: frontendReleasesRoot,
      releaseId: targetReleaseId,
      expectedTreeSha256: buildFrontendTreeManifest(targetFrontendSource).treeSha256,
    });
    fs.symlinkSync(targetFrontend.releasePath, currentFrontend, "dir");

    const liveDb = path.join(root, "data", "gantt-bb.sqlite");
    fs.mkdirSync(path.dirname(liveDb), { recursive: true });
    createDb(liveDb, "post-deploy-write");
    const databaseSha256 = hashFileSha256(liveDb);
    const databaseManifestSha256 = hashDatabaseManifest(createDatabaseManifest(liveDb));
    const appliedMigrationsSha256 = "3".repeat(64);
    const manifest = {
      schemaVersion: RELEASE_SCHEMA_VERSION,
      managedBy: RELEASE_SCHEMA_VERSION,
      releaseId: targetReleaseId,
      createdAt: "2026-08-18T12:00:00.000Z",
      capturedAt: "2026-08-18T12:00:01.000Z",
      target: {
        gitSha: targetGitSha,
        backendImageRef: `ghcr.io/example/backend:${targetGitSha}`,
        backendImageId: targetImageId,
        backendArchiveSha256: "b".repeat(64),
        frontendTreeSha256: targetFrontend.treeSha256,
      },
      previous: {
        releaseId: oldReleaseId,
        gitSha: oldGitSha,
        backendImageRef: `ghcr.io/example/backend:${oldGitSha}`,
        backendImageId: oldImageId,
        backendRevision: oldGitSha,
        frontendPath: `frontend/${oldReleaseId}`,
        frontendTreeSha256: oldFrontend.treeSha256,
      },
      database: {
        backupPath: "db/gantt-bb.sqlite",
        sizeBytes: fs.statSync(liveDb).size,
        sha256: databaseSha256,
        integrity: "ok",
        logicalManifestSha256: databaseManifestSha256,
        appliedMigrationsSha256,
        pendingBefore: [],
        sidecars: [],
      },
      runtime: {
        composeProject: "gantt-bb",
        dataVolume: "gantt-bb_gantt-bb-backend-data",
        composeFileSha256: "4".repeat(64),
        publicBuildEnvSha256: null,
        healthBaselineSha256: "5".repeat(64),
      },
      retention: { class: "successful", protectedUntil: null, manualHold: false },
    };
    let state = "stable";
    let backendImageRef = manifest.target.backendImageRef;
    let backendImageId = manifest.target.backendImageId;
    let backendRevision = manifest.target.gitSha;
    const events: string[] = [];
    const inspectRuntime = () => {
      const activePath = fs.realpathSync(currentFrontend);
      const currentReleaseId = path.basename(activePath);
      if (![oldReleaseId, targetReleaseId].includes(currentReleaseId)) {
        throw new Error(`unexpected active frontend release: ${currentReleaseId}`);
      }
      const frontendPath = `frontend/${currentReleaseId}`;
      return {
        currentReleaseId,
        backendImageRef,
        backendImageId,
        backendRevision,
        frontendPath,
        frontendTreeSha256: buildFrontendTreeManifest(activePath).treeSha256,
        composeProject: manifest.runtime.composeProject,
        dataVolume: manifest.runtime.dataVolume,
        composeFileSha256: manifest.runtime.composeFileSha256,
        databaseSha256: hashFileSha256(liveDb),
        databaseManifestSha256: hashDatabaseManifest(createDatabaseManifest(liveDb)),
        appliedMigrationsSha256,
        healthStatus: "ok",
      };
    };
    const adapter = {
      acquireLock: () => ({ operationId: "isolated-round-trip" }),
      releaseLock: () => events.push("lock:release"),
      getState: () => state,
      inspectRuntime,
      transitionState: ({ expectedFrom, to }: { expectedFrom: string; to: string }) => {
        if (state !== expectedFrom) throw new Error(`state drift: expected ${expectedFrom}, actual ${state}`);
        state = to;
        events.push(`state:${to}`);
      },
      ensureRollbackTarget: () => ({ verified: true }),
      enableMaintenance: () => events.push("maintenance:on"),
      stopBackend: () => events.push("backend:stop"),
      activateBackend: ({ imageRef, imageId, revision }: {
        imageRef: string;
        imageId: string;
        revision: string;
      }) => {
        backendImageRef = imageRef;
        backendImageId = imageId;
        backendRevision = revision;
      },
      switchFrontend: ({ releaseId }: { releaseId: string }) => {
        const targetPath = releaseId === targetReleaseId ? targetFrontend.releasePath : oldFrontend.releasePath;
        switchFrontendCurrent({ currentPath: currentFrontend, targetPath });
      },
      readBack: inspectRuntime,
      disableMaintenance: () => events.push("maintenance:off"),
      writeReceipt: () => events.push("receipt:write"),
      recoverCurrent: () => ({ verified: false }),
    };

    const rollbackPreview = createReleasePreview({
      manifest,
      current: inspectRuntime(),
      state,
      mode: "code-only",
      now: new Date("2026-08-18T12:05:00.000Z"),
    });
    executeRollback({ adapter, manifest, preview: rollbackPreview, confirm: rollbackPreview.confirmation });
    expect(state).toBe("rolled_back");
    expect(fs.readFileSync(path.join(fs.realpathSync(currentFrontend), "index.html"), "utf8")).toBe("old-release");

    const returnPreview = createReleasePreview({
      manifest,
      current: inspectRuntime(),
      state,
      mode: "code-only",
      returnEvidence: {
        schemaVersion: "gantt-bb-code-return-evidence/v1",
        releaseId: manifest.releaseId,
        direction: "to-previous",
        mode: "code-only",
        result: "rolled_back",
        receiptSha256: "6".repeat(64),
        databaseSha256,
        databaseManifestSha256,
        appliedMigrationsSha256,
      },
      now: new Date("2026-08-18T12:06:00.000Z"),
    });
    executeRollback({ adapter, manifest, preview: returnPreview, confirm: returnPreview.confirmation });

    expect(state).toBe("stable");
    expect(fs.readFileSync(path.join(fs.realpathSync(currentFrontend), "index.html"), "utf8")).toBe("target-release");
    expect(hashFileSha256(liveDb)).toBe(databaseSha256);
    expect(hashDatabaseManifest(createDatabaseManifest(liveDb))).toBe(databaseManifestSha256);
    expect(readProbe(liveDb)).toBe("post-deploy-write");
    expect(events.some((event) => event.startsWith("db:"))).toBe(false);
  });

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
