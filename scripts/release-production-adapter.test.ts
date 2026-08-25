import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { describe, expect, it, vi } from "vitest";
import {
  buildAtomicFrontendSwitchCommand,
  buildBundleInventoryCommand,
  buildExactManagedDeleteCommand,
  buildExactManagedDeletePreflightCommand,
  buildProductionLockAcquireCommand,
  buildProductionLockReleaseCommand,
  buildRemoteDbCliCommand,
  buildRemoteFrontendDigestCommand,
  createProductionReleaseAdapter,
  parseBundleInventoryOutput,
  parseFrontendDigestOutput,
} from "./release-production-adapter.mjs";
import {
  RELEASE_SCHEMA_VERSION,
  buildFrontendCompatibilityPlan,
  canonicalJson,
  sha256Value,
} from "./release-bundle.mjs";

const releaseId = "20260818T120000Z-aaaaaaaaaaaa";
const currentReleaseId = "20260817T120000Z-dddddddddddd";
const currentSha = "d".repeat(40);
const currentImageId = `sha256:${"e".repeat(64)}`;
const dbEvidence = {
  command: "evidence",
  dbPath: "/data/gantt-bb.sqlite",
  sizeBytes: 280_000_000,
  sha256: "1".repeat(64),
  integrity: "ok",
  logicalManifestSha256: "2".repeat(64),
  appliedMigrationsSha256: "3".repeat(64),
  appliedMigrations: ["20260801_example"],
  pendingMigrations: [],
};

const runtimeInventoryOutput = [
  `backendImageRef\tghcr.io/example/backend:${currentSha}`,
  `backendImageId\t${currentImageId}`,
  `backendRevision\t${currentSha}`,
  "composeProject\tgantt-bb",
  "dataVolume\tgantt-bb_gantt-bb-backend-data",
  `frontendResolvedPath\t/srv/gant/releases/frontend/${currentReleaseId}`,
  "frontendLegacy\t0",
  "composeFileSha256\t4" + "4".repeat(63),
  "freeBytes\t5368709120",
].join("\n");

const frontendDigestOutput = [
  `${"7".repeat(64)}\t8\t_next/static/chunks/old.js`,
  `${"6".repeat(64)}\t12\tindex.html`,
].join("\0") + "\0";

const adapterConfig = {
  rollbackRoot: "/srv/gant/rollback",
  frontendRoot: "/srv/gant/frontend/",
  frontendReleasesRoot: "/srv/gant/releases/frontend",
  backendRoot: "/srv/gant/backend",
  backendSubdir: "backend",
  backendComposeFile: "docker-compose.prod.yml",
};

const makeReleaseManifest = () => ({
  schemaVersion: RELEASE_SCHEMA_VERSION,
  managedBy: RELEASE_SCHEMA_VERSION,
  releaseId,
  createdAt: "2026-08-18T12:00:00.000Z",
  capturedAt: "2026-08-18T12:00:01.000Z",
  target: {
    gitSha: "a".repeat(40),
    backendImageRef: `ghcr.io/example/backend:${"a".repeat(40)}`,
    backendImageId: `sha256:${"b".repeat(64)}`,
    backendArchiveSha256: "b".repeat(64),
    frontendTreeSha256: "c".repeat(64),
  },
  previous: {
    releaseId: currentReleaseId,
    gitSha: currentSha,
    backendImageRef: `ghcr.io/example/backend:${currentSha}`,
    backendImageId: currentImageId,
    backendRevision: currentSha,
    frontendPath: `frontend/${currentReleaseId}`,
    frontendTreeSha256: parseBundleSafeFrontendDigest(),
  },
  database: {
    backupPath: "db/gantt-bb.sqlite",
    sizeBytes: dbEvidence.sizeBytes,
    sha256: dbEvidence.sha256,
    integrity: "ok",
    logicalManifestSha256: dbEvidence.logicalManifestSha256,
    appliedMigrationsSha256: dbEvidence.appliedMigrationsSha256,
    pendingBefore: [],
    sidecars: [],
  },
  runtime: {
    composeProject: "gantt-bb",
    dataVolume: "gantt-bb_gantt-bb-backend-data",
    composeFileSha256: "4".repeat(64),
    publicBuildEnvSha256: null,
  },
  retention: { class: "successful", protectedUntil: null, manualHold: false },
});

function parseBundleSafeFrontendDigest() {
  return parseFrontendDigestOutput(frontendDigestOutput).treeSha256;
}

const makeBootstrapReceipt = () => {
  const receipt = {
    schemaVersion: "gantt-bb-frontend-bootstrap-receipt/v1",
    releaseId: currentReleaseId,
    previewSha256: "8".repeat(64),
    result: "bootstrapped",
    before: {},
    after: {
      currentReleaseId,
      backendImageRef: `ghcr.io/example/backend:${currentSha}`,
      backendImageId: currentImageId,
      backendRevision: currentSha,
      frontendResolvedPath: `/srv/gant/releases/frontend/${currentReleaseId}`,
      frontendLegacy: false,
      frontendTreeSha256: parseBundleSafeFrontendDigest(),
      databaseSha256: dbEvidence.sha256,
      databaseManifestSha256: dbEvidence.logicalManifestSha256,
      appliedMigrationsSha256: dbEvidence.appliedMigrationsSha256,
    },
    legacyRollbackPath: `/srv/gant/releases/frontend/${currentReleaseId}.legacy-active`,
    completedAt: "2026-08-17T12:05:00.000Z",
  };
  return { ...receipt, receiptSha256: sha256Value(receipt) };
};

const makeRuntime = (options: {
  previousReleaseManifest?: ReturnType<typeof makeReleaseManifest>;
  previousReleaseMissing?: boolean;
  previousSourceManifest?: ReturnType<typeof parseFrontendDigestOutput>;
  previousSourceStatus?: number;
  bootstrapReceipt?: ReturnType<typeof makeBootstrapReceipt>;
} = {}) => {
  const commands: Array<{ remoteCommand: string; mutating?: boolean }> = [];
  const localCommands: Array<{ command: string; commandArgs: string[] }> = [];
  const runRemote = vi.fn((input: { remoteCommand: string; mutating?: boolean }) => {
    commands.push(input);
    if (input.remoteCommand.includes("RELEASE_RUNTIME_INVENTORY")) {
      return { status: 0, stdout: runtimeInventoryOutput, stderr: "" };
    }
    if (input.remoteCommand.includes("task_image=") && input.remoteCommand.includes("imageId")) {
      return {
        status: 0,
        stdout: `imageId\tsha256:${"b".repeat(64)}\nrevision\t${"a".repeat(40)}\n`,
        stderr: "",
      };
    }
    if (input.remoteCommand.includes("sort -z")) {
      return { status: 0, stdout: frontendDigestOutput, stderr: "" };
    }
    if (input.remoteCommand.includes("target-source-tree-manifest.json")) {
      if (options.previousSourceStatus !== undefined) {
        return { status: options.previousSourceStatus, stdout: "", stderr: "read failed" };
      }
      if (options.previousSourceManifest) {
        return { status: 0, stdout: `${canonicalJson(options.previousSourceManifest)}\n`, stderr: "" };
      }
      return { status: 0, stdout: "GANTT_BB_SOURCE_MANIFEST_MISSING\n", stderr: "" };
    }
    if (input.remoteCommand.includes("/rollback/bootstrap/receipts")) {
      return options.bootstrapReceipt
        ? { status: 0, stdout: `${canonicalJson(options.bootstrapReceipt)}\n`, stderr: "" }
        : { status: 0, stdout: "GANTT_BB_BOOTSTRAP_RECEIPTS_MISSING\n", stderr: "" };
    }
    if (input.remoteCommand.includes(`/rollback/releases/${currentReleaseId}`)
      && input.remoteCommand.includes("manifest.json")) {
      if (options.previousReleaseMissing) {
        return { status: 0, stdout: "GANTT_BB_RELEASE_MANIFEST_MISSING\n", stderr: "" };
      }
      const previousReleaseManifest = options.previousReleaseManifest ?? {
        ...makeReleaseManifest(),
        releaseId: currentReleaseId,
        target: {
          ...makeReleaseManifest().target,
          frontendTreeSha256: parseBundleSafeFrontendDigest(),
        },
      };
      return {
        status: 0,
        stdout: `${canonicalJson(previousReleaseManifest)}\n${sha256Value(previousReleaseManifest)}\n`,
        stderr: "",
      };
    }
    if (input.remoteCommand.includes("'evidence'")) {
      return { status: 0, stdout: `${JSON.stringify(dbEvidence)}\n`, stderr: "" };
    }
    return { status: 0, stdout: "", stderr: "" };
  });
  const runLocal = vi.fn((input: { command: string; commandArgs: string[] }) => {
    localCommands.push(input);
    return { status: 0, stdout: "", stderr: "" };
  });
  return { runtime: { runRemote, runLocal, fileExists: () => false }, commands, localCommands };
};

describe("release production adapter command safety", () => {
  it("executes generated nested Bash inventory and returns deterministic records", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "gantt-release-inventory-"));
    try {
      const absentRoot = path.join(root, "absent");

      const execution = spawnSync("bash", ["-c", buildBundleInventoryCommand(absentRoot)], {
        encoding: "utf8",
      });

      expect(execution.status, execution.stderr).toBe(0);
      expect(execution.stderr).toBe("");
      expect(parseBundleInventoryOutput(execution.stdout)).toEqual([]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("executes populated nested Bash inventory and parses managed records deterministically", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "gantt-release-inventory-populated-"));
    try {
      const bin = path.join(root, "bin");
      const releaseDir = path.join(root, "inventory", "releases", releaseId);
      const quarantineDir = path.join(root, "inventory", "quarantine", "operation-1");
      fs.mkdirSync(bin, { recursive: true });
      fs.mkdirSync(releaseDir, { recursive: true });
      fs.mkdirSync(quarantineDir, { recursive: true });
      const writeShim = (name: string, body: string) => {
        const shimPath = path.join(bin, name);
        fs.writeFileSync(shimPath, `#!/bin/sh\n${body}\n`);
        fs.chmodSync(shimPath, 0o755);
      };
      writeShim("du", "printf '42\\t%s\\n' \"$3\"");
      writeShim("base64", "test \"$1\" = '-w0'; /usr/bin/base64 < \"$2\" | tr -d '\\n'");
      writeShim("sort", "test \"$1\" = '-z'; /bin/cat");
      const manifest = { releaseId, managedBy: RELEASE_SCHEMA_VERSION };
      const state = { releaseId, status: "stable" };
      const preparing = { operationId: "operation-1", status: "quarantine" };
      fs.writeFileSync(path.join(releaseDir, "manifest.json"), `${JSON.stringify(manifest)}\n`);
      fs.writeFileSync(path.join(releaseDir, "state.json"), `${JSON.stringify(state)}\n`);
      fs.writeFileSync(path.join(releaseDir, "manifest.sha256"), `${"a".repeat(64)}\n`);
      fs.writeFileSync(path.join(quarantineDir, "preparing.json"), `${JSON.stringify(preparing)}\n`);

      const execution = spawnSync(
        "bash",
        ["-c", buildBundleInventoryCommand(path.join(root, "inventory"))],
        {
          encoding: "utf8",
          env: { ...process.env, PATH: `${bin}:${process.env.PATH ?? ""}` },
        },
      );

      expect(execution.status, execution.stderr).toBe(0);
      expect(execution.stderr).toBe("");
      expect(parseBundleInventoryOutput(execution.stdout)).toEqual([
        {
          kind: "releases",
          name: releaseId,
          sizeBytes: 42,
          manifestDigest: "a".repeat(64),
          manifest,
          state,
          preparing: null,
        },
        {
          kind: "quarantine",
          name: "operation-1",
          sizeBytes: 42,
          manifestDigest: null,
          manifest: null,
          state: null,
          preparing,
        },
      ]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }, 20_000);

  it("acquires and releases one exact production lock without broad cleanup", () => {
    const lock = {
      operationId: "prepare-20260818T120000Z-aaaaaaaaaaaa",
      command: "deploy:prepare",
      startedAt: "2026-08-18T12:00:00.000Z",
      pid: 123,
    };
    const acquire = buildProductionLockAcquireCommand({
      rollbackRoot: "/srv/gant/rollback",
      lock,
    });
    const release = buildProductionLockReleaseCommand({
      rollbackRoot: "/srv/gant/rollback",
      lock,
    });

    expect(acquire).toContain("mkdir '/srv/gant/rollback/locks/production.lock'");
    expect(acquire).toContain("metadata.json");
    expect(release).toContain("rmdir '/srv/gant/rollback/locks/production.lock'");
    expect(`${acquire}\n${release}`).not.toMatch(/rm\s+-rf|docker\s+(?:system|volume)\s+prune/i);
  });

  it("reads one exact managed runtime inventory without mutation", () => {
    const { runtime, commands } = makeRuntime();
    const adapter = createProductionReleaseAdapter({ runtime, config: adapterConfig });

    const inventory = adapter.inspectRuntime({ releaseId });

    expect(inventory).toMatchObject({
      currentReleaseId,
      gitSha: currentSha,
      backendImageRef: `ghcr.io/example/backend:${currentSha}`,
      backendImageId: currentImageId,
      backendRevision: currentSha,
      frontendPath: `frontend/${currentReleaseId}`,
      frontendSizeBytes: 20,
      databaseSizeBytes: 280_000_000,
      databaseSha256: dbEvidence.sha256,
      databaseManifestSha256: dbEvidence.logicalManifestSha256,
      appliedMigrationsSha256: dbEvidence.appliedMigrationsSha256,
      pendingMigrations: [],
      composeProject: "gantt-bb",
      dataVolume: "gantt-bb_gantt-bb-backend-data",
      freeBytes: 5 * 1024 ** 3,
    });
    expect(inventory.frontendTreeSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(inventory.healthBaselineSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(commands.every((entry) => entry.mutating !== true)).toBe(true);
  });

  it("captures DB/frontend into preparing paths and seals immutable metadata", () => {
    const { runtime, commands } = makeRuntime();
    const adapter = createProductionReleaseAdapter({ runtime, config: adapterConfig });
    const inventory = adapter.inspectRuntime({ releaseId });
    const database = adapter.captureDatabase({
      releaseId,
      inventory,
      target: {
        gitSha: "a".repeat(40),
        backendImageRef: `ghcr.io/example/backend:${"a".repeat(40)}`,
        backendImageId: `sha256:${"b".repeat(64)}`,
      },
    });
    const frontend = adapter.captureFrontend({ releaseId, inventory });
    const manifest = {
      schemaVersion: RELEASE_SCHEMA_VERSION,
      managedBy: RELEASE_SCHEMA_VERSION,
      releaseId,
      createdAt: "2026-08-18T12:00:00.000Z",
      capturedAt: database.capturedAt,
      target: {
        gitSha: "a".repeat(40),
        backendImageRef: `ghcr.io/example/backend:${"a".repeat(40)}`,
        backendImageId: `sha256:${"b".repeat(64)}`,
        backendArchiveSha256: "b".repeat(64),
        frontendTreeSha256: "c".repeat(64),
      },
      previous: {
        releaseId: frontend.releaseId,
        gitSha: inventory.gitSha,
        backendImageRef: inventory.backendImageRef,
        backendImageId: inventory.backendImageId,
        backendRevision: inventory.backendRevision,
        frontendPath: frontend.frontendPath,
        frontendTreeSha256: frontend.frontendTreeSha256,
      },
      database: {
        backupPath: database.backupPath,
        sizeBytes: database.sizeBytes,
        sha256: database.sha256,
        integrity: database.integrity,
        logicalManifestSha256: database.logicalManifestSha256,
        appliedMigrationsSha256: database.appliedMigrationsSha256,
        pendingBefore: database.pendingBefore,
        sidecars: database.sidecars,
      },
      runtime: {
        composeProject: inventory.composeProject,
        dataVolume: inventory.dataVolume,
        composeFileSha256: inventory.composeFileSha256,
        publicBuildEnvSha256: null,
        healthBaselineSha256: inventory.healthBaselineSha256,
      },
      retention: { class: "prepared", protectedUntil: null, manualHold: false },
    };
    const seal = adapter.sealBundle({ manifest });

    expect(database).toMatchObject({
      backupPath: "db/gantt-bb.sqlite",
      integrity: "ok",
      sidecars: [],
    });
    expect(frontend).toMatchObject({
      releaseId: currentReleaseId,
      frontendPath: `frontend/${currentReleaseId}`,
      frontendTreeSha256: inventory.frontendTreeSha256,
    });
    expect(seal.manifestSha256).toMatch(/^[0-9a-f]{64}$/);
    const rendered = commands.map((entry) => entry.remoteCommand).join("\n");
    expect(rendered).toContain(`/releases/${releaseId}.preparing`);
    expect(rendered).toContain(`gantt-bb_gantt-bb-backend-data:/data:rw`);
    expect(rendered).toContain("runtime/docker-compose.prod.yml");
    expect(rendered).toContain("sha256sum");
    expect(rendered).toContain(`mv '/srv/gant/rollback/releases/${releaseId}.preparing' '/srv/gant/rollback/releases/${releaseId}'`);
    expect(rendered).not.toMatch(/docker\s+(?:compose\s+)?build|--build|:latest/i);
  });

  it("blocks database capture when the staged target image ID drifted before sealing", () => {
    const { runtime } = makeRuntime();
    const adapter = createProductionReleaseAdapter({ runtime, config: adapterConfig });
    const inventory = adapter.inspectRuntime({ releaseId });

    expect(() => adapter.captureDatabase({
      releaseId,
      inventory,
      target: {
        gitSha: "a".repeat(40),
        backendImageRef: `ghcr.io/example/backend:${"a".repeat(40)}`,
        backendImageId: `sha256:${"c".repeat(64)}`,
      },
    })).toThrow(/maintenance image ID or OCI revision drifted/i);
  });

  it("blocks deployment verification when resume evidence differs from the sealed target image ID", () => {
    const runtime = { runRemote: vi.fn() };
    const adapter = createProductionReleaseAdapter({ runtime, config: adapterConfig });
    const manifest = makeReleaseManifest();

    expect(() => adapter.verifyDeployment({
      manifest,
      targetImageId: `sha256:${"c".repeat(64)}`,
    })).toThrow(/target image ID drifted from the sealed release manifest/i);
    expect(runtime.runRemote).not.toHaveBeenCalled();
  });

  it("derives code-return eligibility only from an immutable matching code-only rollback receipt", () => {
    const manifest = makeReleaseManifest();
    const current = {
      currentReleaseId: manifest.previous.releaseId,
      backendImageRef: manifest.previous.backendImageRef,
      backendImageId: manifest.previous.backendImageId,
      backendRevision: manifest.previous.backendRevision,
      frontendPath: manifest.previous.frontendPath,
      frontendTreeSha256: manifest.previous.frontendTreeSha256,
      databaseSha256: dbEvidence.sha256,
      databaseManifestSha256: dbEvidence.logicalManifestSha256,
      appliedMigrationsSha256: dbEvidence.appliedMigrationsSha256,
    };
    const receipt = {
      schemaVersion: "gantt-bb-rollback-receipt/v1",
      releaseId: manifest.releaseId,
      direction: "to-previous",
      mode: "code-only",
      previewSha256: "5".repeat(64),
      before: {},
      after: current,
      result: "rolled_back",
      startedAt: "2026-08-18T12:05:00.000Z",
      completedAt: "2026-08-18T12:05:30.000Z",
      durationMs: 30_000,
      dataLossWindowMs: 0,
    };
    const storedReceipt = { ...receipt, receiptSha256: sha256Value(receipt) };
    const runtime = {
      runRemote: vi.fn((_input: { remoteCommand: string }) => ({
        status: 0,
        stdout: `${JSON.stringify(storedReceipt)}\n`,
        stderr: "",
      })),
    };
    const adapter = createProductionReleaseAdapter({ runtime, config: adapterConfig });

    expect(adapter.getReturnEvidence({ manifest, current })).toEqual({
      schemaVersion: "gantt-bb-code-return-evidence/v1",
      releaseId: manifest.releaseId,
      direction: "to-previous",
      mode: "code-only",
      result: "rolled_back",
      receiptSha256: storedReceipt.receiptSha256,
      databaseSha256: current.databaseSha256,
      databaseManifestSha256: current.databaseManifestSha256,
      appliedMigrationsSha256: current.appliedMigrationsSha256,
    });
    expect(runtime.runRemote.mock.calls[0][0].remoteCommand).toContain("*-rolled_back-*.json");

    const fullReceipt = { ...receipt, mode: "full" };
    const storedFullReceipt = { ...fullReceipt, receiptSha256: sha256Value(fullReceipt) };
    const fullRuntime = {
      runRemote: vi.fn(() => ({ status: 0, stdout: `${JSON.stringify(storedFullReceipt)}\n`, stderr: "" })),
    };
    const fullAdapter = createProductionReleaseAdapter({ runtime: fullRuntime, config: adapterConfig });
    expect(() => fullAdapter.getReturnEvidence({ manifest, current })).toThrow(
      /exact successful prior code-only rollback receipt/i,
    );
  });

  it("uploads frontend only to staging, verifies it, and atomically switches current", () => {
    const { runtime, commands, localCommands } = makeRuntime();
    const adapter = createProductionReleaseAdapter({
      runtime,
      config: { ...adapterConfig, sshKey: "/private/key", sshUser: "ubuntu", sshHost: "server" },
    });
    const expectedTreeSha256 = adapter.inspectRuntime({ releaseId }).frontendTreeSha256;
    adapter.stageTargetFrontend({
      releaseId,
      sourcePath: "/local/out",
      expectedTreeSha256,
    });

    expect(localCommands).toHaveLength(1);
    const rsync = localCommands[0];
    expect(rsync.command).toBe("rsync");
    expect(rsync.commandArgs).toContain("--delete");
    expect(rsync.commandArgs.at(-1)).toBe(`ubuntu@server:/srv/gant/releases/frontend/${releaseId}.staging/`);
    expect(rsync.commandArgs.at(-1)).not.toBe("ubuntu@server:/srv/gant/frontend/");
    const rendered = commands.map((entry) => entry.remoteCommand).join("\n");
    expect(rendered).toContain(`mv '/srv/gant/releases/frontend/${releaseId}.staging' '/srv/gant/releases/frontend/${releaseId}'`);
    expect(rendered).toContain("mv -Tf");
    expect(rendered).not.toMatch(/rsync[^\n]*\/srv\/gant\/frontend\/?(?:'|$)/);
  });

  it("plans a bounded compatibility tree and persists the source manifest before sealing", () => {
    const { runtime, commands } = makeRuntime();
    const adapter = createProductionReleaseAdapter({ runtime, config: adapterConfig });
    const inventory = adapter.inspectRuntime({ releaseId });
    const sourceManifest = {
      schemaVersion: "gantt-bb-frontend-tree/v1",
      files: [
        { path: "_next/static/chunks/current.js", sizeBytes: 5, sha256: "5".repeat(64) },
        { path: "index.html", sizeBytes: 6, sha256: "6".repeat(64) },
      ],
      treeSha256: "",
    };
    sourceManifest.treeSha256 = sha256Value(sourceManifest.files);

    const commandCountBeforePlan = commands.length;
    const plan = adapter.prepareTargetFrontendPlan({ releaseId, inventory, sourceManifest });

    expect(plan.compatibilityFiles).toEqual([
      { path: "_next/static/chunks/old.js", sizeBytes: 8, sha256: "7".repeat(64) },
    ]);
    expect(plan.finalManifest.files.map((file: { path: string }) => file.path)).toEqual([
      "_next/static/chunks/current.js",
      "_next/static/chunks/old.js",
      "index.html",
    ]);
    expect(commands.slice(commandCountBeforePlan).every((entry) => entry.mutating !== true)).toBe(true);
    adapter.captureDatabase({
      releaseId,
      inventory,
      target: {
        gitSha: "a".repeat(40),
        backendImageRef: `ghcr.io/example/backend:${"a".repeat(40)}`,
        backendImageId: `sha256:${"b".repeat(64)}`,
      },
    });
    adapter.captureFrontend({ releaseId, inventory });
    const rendered = commands.map((entry) => entry.remoteCommand).join("\n");
    expect(rendered).toContain("target-source-tree-manifest.json");
    expect(rendered).toContain("target-compatibility-plan.json");
    const bundleCreateIndex = commands.findIndex(
      (entry) => entry.mutating === true && entry.remoteCommand.includes(`test ! -e '/srv/gant/rollback/releases/${releaseId}.preparing'`),
    );
    const sourcePersistIndex = commands.findIndex(
      (entry) => entry.mutating === true && entry.remoteCommand.includes("target-source-tree-manifest.json"),
    );
    expect(bundleCreateIndex).toBeGreaterThanOrEqual(0);
    expect(sourcePersistIndex).toBeGreaterThan(bundleCreateIndex);
  });

  it("binds the previous source manifest to its sealed release and fails closed on drift", () => {
    const previousSourceManifest = parseFrontendDigestOutput(frontendDigestOutput);
    const previousReleaseManifest = {
      ...makeReleaseManifest(),
      releaseId: currentReleaseId,
      target: {
        ...makeReleaseManifest().target,
        frontendTreeSha256: previousSourceManifest.treeSha256,
        frontendSourceTreeSha256: previousSourceManifest.treeSha256,
        frontendCompatibilityPlanSha256: "9".repeat(64),
      },
    };
    const sourceManifest = {
      schemaVersion: "gantt-bb-frontend-tree/v1",
      files: [{ path: "_next/static/chunks/current.js", sizeBytes: 5, sha256: "5".repeat(64) }],
      treeSha256: "",
    };
    sourceManifest.treeSha256 = sha256Value(sourceManifest.files);
    const exact = makeRuntime({ previousReleaseManifest, previousSourceManifest });
    const exactAdapter = createProductionReleaseAdapter({ runtime: exact.runtime, config: adapterConfig });
    const exactInventory = exactAdapter.inspectRuntime({ releaseId });

    expect(exactAdapter.prepareTargetFrontendPlan({
      releaseId,
      inventory: exactInventory,
      sourceManifest,
    }).previousSourceTreeSha256).toBe(previousSourceManifest.treeSha256);

    const driftedPrevious = {
      ...previousSourceManifest,
      files: previousSourceManifest.files.map((file, index) => index === 0
        ? { ...file, sha256: "8".repeat(64) }
        : file),
      treeSha256: "",
    };
    driftedPrevious.treeSha256 = sha256Value(driftedPrevious.files);
    const drifted = makeRuntime({
      previousReleaseManifest,
      previousSourceManifest: driftedPrevious,
    });
    const driftedAdapter = createProductionReleaseAdapter({ runtime: drifted.runtime, config: adapterConfig });
    const driftedInventory = driftedAdapter.inspectRuntime({ releaseId });
    expect(() => driftedAdapter.prepareTargetFrontendPlan({
      releaseId,
      inventory: driftedInventory,
      sourceManifest,
    })).toThrow(/source manifest drifted from the sealed release/i);
  });

  it("does not treat an unreadable or missing sealed previous source manifest as first deploy", () => {
    const previousSourceManifest = parseFrontendDigestOutput(frontendDigestOutput);
    const previousReleaseManifest = {
      ...makeReleaseManifest(),
      releaseId: currentReleaseId,
      target: {
        ...makeReleaseManifest().target,
        frontendTreeSha256: previousSourceManifest.treeSha256,
        frontendSourceTreeSha256: previousSourceManifest.treeSha256,
        frontendCompatibilityPlanSha256: "9".repeat(64),
      },
    };
    const sourceManifest = previousSourceManifest;

    const unreadable = makeRuntime({ previousReleaseManifest, previousSourceStatus: 41 });
    const unreadableAdapter = createProductionReleaseAdapter({ runtime: unreadable.runtime, config: adapterConfig });
    const unreadableInventory = unreadableAdapter.inspectRuntime({ releaseId });
    expect(() => unreadableAdapter.prepareTargetFrontendPlan({
      releaseId,
      inventory: unreadableInventory,
      sourceManifest,
    })).toThrow(/source manifest read failed/i);

    const missing = makeRuntime({ previousReleaseManifest });
    const missingAdapter = createProductionReleaseAdapter({ runtime: missing.runtime, config: adapterConfig });
    const missingInventory = missingAdapter.inspectRuntime({ releaseId });
    expect(() => missingAdapter.prepareTargetFrontendPlan({
      releaseId,
      inventory: missingInventory,
      sourceManifest,
    })).toThrow(/sealed previous frontend source manifest is missing/i);

    const missingBundle = makeRuntime({ previousReleaseMissing: true });
    const missingBundleAdapter = createProductionReleaseAdapter({
      runtime: missingBundle.runtime,
      config: adapterConfig,
    });
    const missingBundleInventory = missingBundleAdapter.inspectRuntime({ releaseId });
    expect(() => missingBundleAdapter.prepareTargetFrontendPlan({
      releaseId,
      inventory: missingBundleInventory,
      sourceManifest,
    })).toThrow(/sealed previous release manifest or exact successful bootstrap receipt is required/i);

    const driftedActiveManifest = {
      ...makeReleaseManifest(),
      releaseId: currentReleaseId,
    };
    const driftedActive = makeRuntime({ previousReleaseManifest: driftedActiveManifest });
    const driftedActiveAdapter = createProductionReleaseAdapter({
      runtime: driftedActive.runtime,
      config: adapterConfig,
    });
    const driftedActiveInventory = driftedActiveAdapter.inspectRuntime({ releaseId });
    expect(() => driftedActiveAdapter.prepareTargetFrontendPlan({
      releaseId,
      inventory: driftedActiveInventory,
      sourceManifest,
    })).toThrow(/active frontend tree drifted from the sealed previous release/i);
  });

  it("continues the first ordinary deploy from an exact successful frontend bootstrap receipt", () => {
    const sourceManifest = {
      schemaVersion: "gantt-bb-frontend-tree/v1",
      files: [{ path: "_next/static/chunks/current.js", sizeBytes: 5, sha256: "5".repeat(64) }],
      treeSha256: "",
    };
    sourceManifest.treeSha256 = sha256Value(sourceManifest.files);
    const { runtime, commands } = makeRuntime({
      previousReleaseMissing: true,
      bootstrapReceipt: makeBootstrapReceipt(),
    });
    const adapter = createProductionReleaseAdapter({ runtime, config: adapterConfig });
    const inventory = adapter.inspectRuntime({ releaseId });

    const plan = adapter.prepareTargetFrontendPlan({ releaseId, inventory, sourceManifest });

    expect(plan.previousSourceTreeSha256).toBe(inventory.frontendTreeSha256);
    expect(commands.some((entry) => entry.remoteCommand.includes("/rollback/bootstrap/receipts")))
      .toBe(true);
    expect(commands.every((entry) => entry.mutating !== true)).toBe(true);
  });

  it("copies only planned previous static assets before verifying and switching the final tree", () => {
    const commands: Array<{ remoteCommand: string; mutating?: boolean }> = [];
    const localCommands: Array<{ command: string; commandArgs: string[] }> = [];
    let digestReads = 0;
    const sourceManifest = {
      schemaVersion: "gantt-bb-frontend-tree/v1",
      files: [
        { path: "_next/static/chunks/current.js", sizeBytes: 5, sha256: "5".repeat(64) },
        { path: "index.html", sizeBytes: 6, sha256: "6".repeat(64) },
      ],
      treeSha256: "",
    };
    sourceManifest.treeSha256 = sha256Value(sourceManifest.files);
    const previousManifest = parseFrontendDigestOutput(frontendDigestOutput);
    const expectedPlan = buildFrontendCompatibilityPlan({
      sourceManifest,
      previousSourceManifest: previousManifest,
    });
    const sealedTargetManifest = {
      ...makeReleaseManifest(),
      target: {
        ...makeReleaseManifest().target,
        frontendTreeSha256: expectedPlan.finalManifest.treeSha256,
        frontendSourceTreeSha256: sourceManifest.treeSha256,
        frontendCompatibilityPlanSha256: expectedPlan.planSha256,
      },
    };
    const legacyPreviousReleaseManifest = {
      ...makeReleaseManifest(),
      releaseId: currentReleaseId,
      target: {
        ...makeReleaseManifest().target,
        frontendTreeSha256: previousManifest.treeSha256,
      },
    };
    const finalFiles = [...sourceManifest.files, previousManifest.files[0]].sort((left, right) =>
      left.path.localeCompare(right.path),
    );
    const finalDigestOutput = finalFiles
      .map((file) => `${file.sha256}\t${file.sizeBytes}\t${file.path}`)
      .join("\0") + "\0";
    const runtime = {
      fileExists: () => false,
      runLocal: vi.fn((input: { command: string; commandArgs: string[] }) => {
        localCommands.push(input);
        return { status: 0, stdout: "", stderr: "" };
      }),
      runRemote: vi.fn((input: { remoteCommand: string; mutating?: boolean }) => {
        commands.push(input);
        if (input.remoteCommand.includes("RELEASE_RUNTIME_INVENTORY")) {
          return { status: 0, stdout: runtimeInventoryOutput, stderr: "" };
        }
        if (input.remoteCommand.includes("task_image=") && input.remoteCommand.includes("imageId")) {
          return {
            status: 0,
            stdout: `imageId\tsha256:${"b".repeat(64)}\nrevision\t${"a".repeat(40)}\n`,
            stderr: "",
          };
        }
        if (input.remoteCommand.includes("sort -z")) {
          digestReads += 1;
          return {
            status: 0,
            stdout: digestReads === 1 ? frontendDigestOutput : finalDigestOutput,
            stderr: "",
          };
        }
        if (input.remoteCommand.includes(`/rollback/releases/${releaseId}/frontend/target-source-tree-manifest.json`)) {
          return { status: 0, stdout: `${canonicalJson(sourceManifest)}\n`, stderr: "" };
        }
        if (input.remoteCommand.includes("target-source-tree-manifest.json")) {
          return { status: 0, stdout: "GANTT_BB_SOURCE_MANIFEST_MISSING\n", stderr: "" };
        }
        if (input.remoteCommand.includes(`/rollback/releases/${releaseId}/frontend/target-compatibility-plan.json`)) {
          return { status: 0, stdout: `${canonicalJson(expectedPlan)}\n`, stderr: "" };
        }
        if (input.remoteCommand.includes(`/rollback/releases/${releaseId}/manifest.json`)) {
          return {
            status: 0,
            stdout: `${canonicalJson(sealedTargetManifest)}\n${sha256Value(sealedTargetManifest)}\n`,
            stderr: "",
          };
        }
        if (input.remoteCommand.includes(`/rollback/releases/${currentReleaseId}`)
          && input.remoteCommand.includes("manifest.json")) {
          return {
            status: 0,
            stdout: `${canonicalJson(legacyPreviousReleaseManifest)}\n${sha256Value(legacyPreviousReleaseManifest)}\n`,
            stderr: "",
          };
        }
        if (input.remoteCommand.includes("'evidence'")) {
          return { status: 0, stdout: `${JSON.stringify(dbEvidence)}\n`, stderr: "" };
        }
        return { status: 0, stdout: "", stderr: "" };
      }),
    };
    const adapter = createProductionReleaseAdapter({
      runtime,
      config: { ...adapterConfig, sshKey: "/private/key", sshUser: "ubuntu", sshHost: "server" },
    });
    const inventory = adapter.inspectRuntime({ releaseId });
    const plan = adapter.prepareTargetFrontendPlan({ releaseId, inventory, sourceManifest });
    expect(plan).toEqual(expectedPlan);

    const staged = adapter.stageTargetFrontend({
      releaseId,
      sourcePath: "/local/out",
      sourceManifest,
      expectedTreeSha256: plan.finalManifest.treeSha256,
    });

    expect(staged.frontendTreeSha256).toBe(plan.finalManifest.treeSha256);
    expect(localCommands).toHaveLength(1);
    const rendered = commands.map((entry) => entry.remoteCommand).join("\n");
    expect(rendered).toContain(
      `/srv/gant/releases/frontend/${currentReleaseId}/_next/static/chunks/old.js`,
    );
    expect(rendered).toContain(
      `/srv/gant/releases/frontend/${releaseId}.staging/_next/static/chunks/old.js`,
    );
    expect(rendered).not.toContain(
      `/srv/gant/releases/frontend/${currentReleaseId}/index.html`,
    );
  });

  it("resumes a legacy sealed release without requiring compatibility metadata", () => {
    const commands: Array<{ remoteCommand: string; mutating?: boolean }> = [];
    const sourceManifest = parseFrontendDigestOutput(frontendDigestOutput);
    const manifest = {
      ...makeReleaseManifest(),
      target: {
        ...makeReleaseManifest().target,
        frontendTreeSha256: sourceManifest.treeSha256,
      },
    };
    const runtime = {
      fileExists: () => false,
      runLocal: vi.fn(() => ({ status: 0, stdout: "", stderr: "" })),
      runRemote: vi.fn((input: { remoteCommand: string; mutating?: boolean }) => {
        commands.push(input);
        if (input.remoteCommand.includes(`/rollback/releases/${releaseId}/manifest.json`)) {
          return {
            status: 0,
            stdout: `${canonicalJson(manifest)}\n${sha256Value(manifest)}\n`,
            stderr: "",
          };
        }
        if (input.remoteCommand.includes("sort -z")) {
          return { status: 0, stdout: frontendDigestOutput, stderr: "" };
        }
        return { status: 0, stdout: "", stderr: "" };
      }),
    };
    const adapter = createProductionReleaseAdapter({
      runtime,
      config: { ...adapterConfig, sshKey: "/private/key", sshUser: "ubuntu", sshHost: "server" },
    });

    expect(adapter.stageTargetFrontend({
      releaseId,
      sourcePath: "/local/out",
      sourceManifest,
      expectedTreeSha256: sourceManifest.treeSha256,
    }).frontendTreeSha256).toBe(sourceManifest.treeSha256);
    expect(commands.some((entry) => entry.remoteCommand.includes("target-compatibility-plan.json")))
      .toBe(false);
  });

  it("rejects a stored compatibility plan that differs from the sealed plan digest", () => {
    const sourceManifest = {
      schemaVersion: "gantt-bb-frontend-tree/v1",
      files: [{ path: "_next/static/chunks/current.js", sizeBytes: 5, sha256: "5".repeat(64) }],
      treeSha256: "",
    };
    sourceManifest.treeSha256 = sha256Value(sourceManifest.files);
    const plan = buildFrontendCompatibilityPlan({
      sourceManifest,
      previousSourceManifest: parseFrontendDigestOutput(frontendDigestOutput),
    });
    const manifest = {
      ...makeReleaseManifest(),
      target: {
        ...makeReleaseManifest().target,
        frontendTreeSha256: plan.finalManifest.treeSha256,
        frontendSourceTreeSha256: sourceManifest.treeSha256,
        frontendCompatibilityPlanSha256: "9".repeat(64),
      },
    };
    const runtime = {
      fileExists: () => false,
      runLocal: vi.fn(),
      runRemote: vi.fn((input: { remoteCommand: string; mutating?: boolean }) => {
        if (input.remoteCommand.includes(`/rollback/releases/${releaseId}/manifest.json`)) {
          return {
            status: 0,
            stdout: `${canonicalJson(manifest)}\n${sha256Value(manifest)}\n`,
            stderr: "",
          };
        }
        if (input.remoteCommand.includes("target-source-tree-manifest.json")) {
          return { status: 0, stdout: `${canonicalJson(sourceManifest)}\n`, stderr: "" };
        }
        if (input.remoteCommand.includes("target-compatibility-plan.json")) {
          return { status: 0, stdout: `${canonicalJson(plan)}\n`, stderr: "" };
        }
        return { status: 0, stdout: "", stderr: "" };
      }),
    };
    const adapter = createProductionReleaseAdapter({
      runtime,
      config: { ...adapterConfig, sshKey: "/private/key", sshUser: "ubuntu", sshHost: "server" },
    });

    expect(() => adapter.stageTargetFrontend({
      releaseId,
      sourcePath: "/local/out",
      sourceManifest,
      expectedTreeSha256: plan.finalManifest.treeSha256,
    })).toThrow(/source\/compatibility evidence drifted from the sealed release/i);
    expect(runtime.runLocal).not.toHaveBeenCalled();
    expect(runtime.runRemote.mock.calls.every(([input]) => input.mutating !== true)).toBe(true);
  });

  it("re-reads sealed frontend source evidence even when the compatibility plan is still in memory", () => {
    const sourceManifest = {
      schemaVersion: "gantt-bb-frontend-tree/v1",
      files: [{ path: "_next/static/chunks/current.js", sizeBytes: 5, sha256: "5".repeat(64) }],
      treeSha256: "",
    };
    sourceManifest.treeSha256 = sha256Value(sourceManifest.files);
    const previousSourceManifest = parseFrontendDigestOutput(frontendDigestOutput);
    const plan = buildFrontendCompatibilityPlan({ sourceManifest, previousSourceManifest });
    const previousReleaseManifest = {
      ...makeReleaseManifest(),
      releaseId: currentReleaseId,
      target: {
        ...makeReleaseManifest().target,
        frontendTreeSha256: previousSourceManifest.treeSha256,
      },
    };
    const targetManifest = {
      ...makeReleaseManifest(),
      target: {
        ...makeReleaseManifest().target,
        frontendTreeSha256: plan.finalManifest.treeSha256,
        frontendSourceTreeSha256: sourceManifest.treeSha256,
        frontendCompatibilityPlanSha256: plan.planSha256,
      },
    };
    const driftedStoredSource = {
      ...sourceManifest,
      files: sourceManifest.files.map((file) => ({ ...file, sha256: "4".repeat(64) })),
      treeSha256: "",
    };
    driftedStoredSource.treeSha256 = sha256Value(driftedStoredSource.files);
    const runtime = {
      fileExists: () => false,
      runLocal: vi.fn(),
      runRemote: vi.fn((input: { remoteCommand: string; mutating?: boolean }) => {
        if (input.remoteCommand.includes("RELEASE_RUNTIME_INVENTORY")) {
          return { status: 0, stdout: runtimeInventoryOutput, stderr: "" };
        }
        if (input.remoteCommand.includes("sort -z")) {
          return { status: 0, stdout: frontendDigestOutput, stderr: "" };
        }
        if (input.remoteCommand.includes(`/rollback/releases/${releaseId}/frontend/target-source-tree-manifest.json`)) {
          return { status: 0, stdout: `${canonicalJson(driftedStoredSource)}\n`, stderr: "" };
        }
        if (input.remoteCommand.includes(`/rollback/releases/${currentReleaseId}/frontend/target-source-tree-manifest.json`)) {
          return { status: 0, stdout: "GANTT_BB_SOURCE_MANIFEST_MISSING\n", stderr: "" };
        }
        if (input.remoteCommand.includes(`/rollback/releases/${releaseId}/frontend/target-compatibility-plan.json`)) {
          return { status: 0, stdout: `${canonicalJson(plan)}\n`, stderr: "" };
        }
        if (input.remoteCommand.includes(`/rollback/releases/${releaseId}/manifest.json`)) {
          return {
            status: 0,
            stdout: `${canonicalJson(targetManifest)}\n${sha256Value(targetManifest)}\n`,
            stderr: "",
          };
        }
        if (input.remoteCommand.includes(`/rollback/releases/${currentReleaseId}/manifest.json`)) {
          return {
            status: 0,
            stdout: `${canonicalJson(previousReleaseManifest)}\n${sha256Value(previousReleaseManifest)}\n`,
            stderr: "",
          };
        }
        if (input.remoteCommand.includes("'evidence'")) {
          return { status: 0, stdout: `${JSON.stringify(dbEvidence)}\n`, stderr: "" };
        }
        return { status: 0, stdout: "", stderr: "" };
      }),
    };
    const adapter = createProductionReleaseAdapter({
      runtime,
      config: { ...adapterConfig, sshKey: "/private/key", sshUser: "ubuntu", sshHost: "server" },
    });
    const inventory = adapter.inspectRuntime({ releaseId });
    expect(adapter.prepareTargetFrontendPlan({ releaseId, inventory, sourceManifest })).toEqual(plan);

    expect(() => adapter.stageTargetFrontend({
      releaseId,
      sourcePath: "/local/out",
      sourceManifest,
      expectedTreeSha256: plan.finalManifest.treeSha256,
    })).toThrow(/source\/compatibility evidence drifted from the sealed release/i);
    expect(runtime.runLocal).not.toHaveBeenCalled();
  });

  it("removes only the failed frontend staging attempt so the same release can retry", () => {
    const commands: Array<{ remoteCommand: string; mutating?: boolean }> = [];
    let uploadAttempts = 0;
    const runtime = {
      fileExists: () => false,
      runLocal: vi.fn(() => {
        uploadAttempts += 1;
        if (uploadAttempts === 1) throw new Error("injected rsync failure");
        return { status: 0, stdout: "", stderr: "" };
      }),
      runRemote: vi.fn((input: { remoteCommand: string; mutating?: boolean }) => {
        commands.push(input);
        if (input.remoteCommand.includes("sort -z")) {
          return { status: 0, stdout: frontendDigestOutput, stderr: "" };
        }
        return { status: 0, stdout: "", stderr: "" };
      }),
    };
    const adapter = createProductionReleaseAdapter({
      runtime,
      config: { ...adapterConfig, sshKey: "/private/key", sshUser: "ubuntu", sshHost: "server" },
    });
    const expectedTreeSha256 = parseFrontendDigestOutput(frontendDigestOutput).treeSha256;

    expect(() => adapter.stageTargetFrontend({
      releaseId,
      sourcePath: "/local/out",
      expectedTreeSha256,
    })).toThrow(/injected rsync failure/i);
    const cleanup = commands.find((entry) => entry.remoteCommand.includes("rm -rf --"))?.remoteCommand ?? "";
    expect(cleanup).toContain(`rm -rf -- '/srv/gant/releases/frontend/${releaseId}.staging'`);
    expect(cleanup).toContain(
      `rm -f -- '/srv/gant/rollback/releases/${releaseId}/frontend/target-tree-manifest.json'`,
    );
    expect(cleanup).not.toContain("rm -rf -- '/srv/gant/releases/frontend'");
    expect(spawnSync("bash", ["-n"], { input: cleanup, encoding: "utf8" }).status).toBe(0);

    expect(adapter.stageTargetFrontend({
      releaseId,
      sourcePath: "/local/out",
      expectedTreeSha256,
    }).frontendTreeSha256).toBe(expectedTreeSha256);
    expect(uploadAttempts).toBe(2);
  });

  it("bootstraps a legacy frontend through verified staging and an atomic current symlink", () => {
    const commands: Array<{ remoteCommand: string; mutating?: boolean }> = [];
    let inventoryReads = 0;
    const runtime = {
      runRemote: vi.fn((input: { remoteCommand: string; mutating?: boolean }) => {
        commands.push(input);
        if (input.remoteCommand.includes("RELEASE_RUNTIME_INVENTORY")) {
          inventoryReads += 1;
          const frontendPath = inventoryReads === 1
            ? "/srv/gant/frontend"
            : `/srv/gant/releases/frontend/${releaseId}`;
          return {
            status: 0,
            stdout: runtimeInventoryOutput
              .replace(`/srv/gant/releases/frontend/${currentReleaseId}`, frontendPath)
              .replace("frontendLegacy\t0", `frontendLegacy\t${inventoryReads === 1 ? 1 : 0}`),
            stderr: "",
          };
        }
        if (input.remoteCommand.includes("sort -z")) {
          return { status: 0, stdout: frontendDigestOutput, stderr: "" };
        }
        if (input.remoteCommand.includes("'evidence'")) {
          return { status: 0, stdout: `${JSON.stringify(dbEvidence)}\n`, stderr: "" };
        }
        return { status: 0, stdout: "", stderr: "" };
      }),
    };
    const adapter = createProductionReleaseAdapter({
      runtime,
      config: { ...adapterConfig, frontendHealthUrl: "http://127.0.0.1/gant/" },
    });
    const before = adapter.inspectRuntime({ releaseId });
    const frontendPlan = adapter.getFrontendBootstrapPlan({ releaseId, inventory: before });
    const result = adapter.bootstrapFrontend({
      preview: { releaseId, frontendPlan },
      before,
    });

    expect(result.after).toMatchObject({
      currentReleaseId: releaseId,
      frontendLegacy: false,
      frontendTreeSha256: before.frontendTreeSha256,
    });
    expect(result.healthStatus).toBe("ok");
    const rendered = commands.map((entry) => entry.remoteCommand).join("\n");
    expect(rendered).toContain(`cp -a -- '/srv/gant/frontend' '/srv/gant/releases/frontend/${releaseId}.staging'`);
    expect(rendered).toContain(`mv '/srv/gant/releases/frontend/${releaseId}.staging' '/srv/gant/releases/frontend/${releaseId}'`);
    expect(rendered).toContain("task_legacy=");
    expect(rendered).toContain(`/srv/gant/releases/frontend/${releaseId}.legacy-active`);
    expect(rendered).toContain("mv -Tf \"$task_temp\" \"$task_current\"");
    expect(rendered).not.toMatch(/rsync[^\n]*\/srv\/gant\/frontend/);
  });

  it("restores the exact legacy directory when bootstrap health read-back fails", () => {
    const commands: string[] = [];
    let inventoryReads = 0;
    const runtime = {
      runRemote: (input: { remoteCommand: string }) => {
        commands.push(input.remoteCommand);
        if (input.remoteCommand.includes("RELEASE_RUNTIME_INVENTORY")) {
          inventoryReads += 1;
          return {
            status: 0,
            stdout: runtimeInventoryOutput
              .replace(
                `/srv/gant/releases/frontend/${currentReleaseId}`,
                inventoryReads === 1 ? "/srv/gant/frontend" : `/srv/gant/releases/frontend/${releaseId}`,
              )
              .replace("frontendLegacy\t0", `frontendLegacy\t${inventoryReads === 1 ? 1 : 0}`),
            stderr: "",
          };
        }
        if (input.remoteCommand.includes("sort -z")) {
          return { status: 0, stdout: frontendDigestOutput, stderr: "" };
        }
        if (input.remoteCommand.includes("'evidence'")) {
          return { status: 0, stdout: `${JSON.stringify(dbEvidence)}\n`, stderr: "" };
        }
        if (input.remoteCommand.includes("curl -fsSIL")) throw new Error("nginx symlink unavailable");
        return { status: 0, stdout: "", stderr: "" };
      },
    };
    const adapter = createProductionReleaseAdapter({
      runtime,
      config: { ...adapterConfig, frontendHealthUrl: "http://127.0.0.1/gant/" },
    });
    const before = adapter.inspectRuntime({ releaseId });
    const frontendPlan = adapter.getFrontendBootstrapPlan({ releaseId, inventory: before });

    expect(() => adapter.bootstrapFrontend({ preview: { releaseId, frontendPlan }, before })).toThrow(
      /nginx symlink unavailable/i,
    );
    const recovery = commands.find((command) => (
      command.includes(`if test -L '/srv/gant/frontend'`)
      && command.includes(`${releaseId}.legacy-active`)
    ));
    expect(recovery).toContain(`mv '/srv/gant/releases/frontend/${releaseId}.legacy-active' '/srv/gant/frontend'`);
  });

  it("renders DB maintenance only from immutable image and exact volume", () => {
    const command = buildRemoteDbCliCommand({
      imageRef: `ghcr.io/example/backend:${"a".repeat(40)}`,
      dataVolume: "gantt-bb_gantt-bb-backend-data",
      command: "prepare-restore",
      commandArgs: ["--from", "/bundle/db/gantt-bb.sqlite", "--out", "/data/maintenance/candidate.sqlite"],
      binds: [{ hostPath: "/srv/gant/rollback/releases/release", containerPath: "/bundle", readOnly: true }],
    });

    expect(command).toContain(`ghcr.io/example/backend:${"a".repeat(40)}`);
    expect(command).toContain("gantt-bb_gantt-bb-backend-data:/data:rw");
    expect(command).toContain("/srv/gant/rollback/releases/release:/bundle:ro");
    expect(command).not.toMatch(/docker\s+(?:compose\s+)?build|--build|:latest/i);
  });

  it("stops rollback backend through the hash-verified sealed compose snapshot", () => {
    const { runtime, commands } = makeRuntime();
    const adapter = createProductionReleaseAdapter({ runtime, config: adapterConfig });
    const manifest = makeReleaseManifest();

    adapter.stopBackend({ manifest });

    const command = commands.at(-1)?.remoteCommand ?? "";
    const snapshot = `/srv/gant/rollback/releases/${releaseId}/runtime/docker-compose.prod.yml`;
    expect(command).toContain(`test -f '${snapshot}'`);
    expect(command).toContain(`sha256sum '${snapshot}'`);
    expect(command).toContain("--project-directory '/srv/gant/backend/backend'");
    expect(command).toContain(`-f '${snapshot}' stop gantt-bb-backend`);
    expect(command).not.toContain("-f 'docker-compose.prod.yml' stop");
  });

  it("keeps sealed compose project-directory semantics when activating rollback code", () => {
    const { runtime, commands } = makeRuntime();
    const adapter = createProductionReleaseAdapter({ runtime, config: adapterConfig });
    const manifest = makeReleaseManifest();

    adapter.activateBackend({
      imageRef: manifest.previous.backendImageRef,
      imageId: manifest.previous.backendImageId,
      revision: manifest.previous.backendRevision,
      runtime: manifest.runtime,
      releaseId: manifest.releaseId,
    });

    const command = commands.at(-1)?.remoteCommand ?? "";
    expect(command).toContain("--project-directory '/srv/gant/backend/backend'");
    expect(command).toContain(`-f '/srv/gant/rollback/releases/${releaseId}/runtime/docker-compose.prod.yml' up -d --no-build`);
  });

  it("uses the sealed target tooling image for DB evidence after legacy code recovery", () => {
    const { runtime, commands } = makeRuntime();
    const adapter = createProductionReleaseAdapter({
      runtime,
      config: {
        ...adapterConfig,
        backendHealthUrl: "http://127.0.0.1:4000/api/health",
        frontendHealthUrl: "http://127.0.0.1/gant/",
      },
    });
    const manifest = makeReleaseManifest();

    adapter.readBack({ manifest, preview: { previewSha256: "5".repeat(64) } });

    const evidenceCommand = commands.find((entry) => entry.remoteCommand.includes("'evidence'"))?.remoteCommand ?? "";
    const identityCommand = commands.find((entry) => (
      entry.remoteCommand.includes("task_image=")
      && entry.remoteCommand.includes("imageId")
    ))?.remoteCommand ?? "";
    expect(identityCommand).toContain(manifest.target.backendImageRef);
    expect(identityCommand).toContain("org.opencontainers.image.revision");
    expect(evidenceCommand).toContain(manifest.target.backendImageId);
    expect(evidenceCommand).not.toContain(manifest.target.backendImageRef);
    expect(evidenceCommand).not.toContain(manifest.previous.backendImageRef);
    expect(evidenceCommand).toContain(`${manifest.runtime.dataVolume}:/data:rw`);
  });

  it("blocks DB evidence before execution when sealed target tooling identity drifts", () => {
    const commands: string[] = [];
    const runtime = {
      runRemote: vi.fn(({ remoteCommand }: { remoteCommand: string }) => {
        commands.push(remoteCommand);
        if (remoteCommand.includes("RELEASE_RUNTIME_INVENTORY")) {
          return { status: 0, stdout: runtimeInventoryOutput, stderr: "" };
        }
        if (remoteCommand.includes("sort -z")) {
          return { status: 0, stdout: frontendDigestOutput, stderr: "" };
        }
        if (remoteCommand.includes("task_image=") && remoteCommand.includes("imageId")) {
          return {
            status: 0,
            stdout: `imageId\tsha256:${"f".repeat(64)}\nrevision\t${"f".repeat(40)}\n`,
            stderr: "",
          };
        }
        if (remoteCommand.includes("'evidence'")) {
          return { status: 0, stdout: `${JSON.stringify(dbEvidence)}\n`, stderr: "" };
        }
        return { status: 0, stdout: "", stderr: "" };
      }),
    };
    const adapter = createProductionReleaseAdapter({
      runtime,
      config: {
        ...adapterConfig,
        backendHealthUrl: "http://127.0.0.1:4000/api/health",
        frontendHealthUrl: "http://127.0.0.1/gant/",
      },
    });
    const manifest = makeReleaseManifest();

    expect(() => adapter.readBack({
      manifest,
      preview: { previewSha256: "5".repeat(64) },
    })).toThrow(/tooling image identity drifted/i);
    expect(commands.some((command) => command.includes("'evidence'"))).toBe(false);
  });

  it("frontend digest rejects symlinks and hashes a sorted exact tree", () => {
    const command = buildRemoteFrontendDigestCommand("/srv/gant/frontend");
    expect(command).toContain("-type l");
    expect(command).toContain("sort -z");
    expect(command).toContain("sha256sum");
    expect(command).not.toContain("rm ");
  });

  it("accepts production UTF-8 bytewise order across BMP and supplementary paths", () => {
    const output = [
      `${"a".repeat(64)}\t8\t\uE000.html`,
      `${"b".repeat(64)}\t12\t\u{10000}.html`,
    ].join("\0") + "\0";

    expect(parseFrontendDigestOutput(output).files.map((entry) => entry.path)).toEqual([
      "\uE000.html",
      "\u{10000}.html",
    ]);
  });

  it("frontend switch uses a temporary symlink and atomic rename", () => {
    const command = buildAtomicFrontendSwitchCommand({
      currentPath: "/srv/gant/frontend",
      targetPath: "/srv/gant/releases/frontend/20260818T120000Z-aaaaaaaaaaaa",
      tempPath: "/srv/gant/frontend.next-operation",
    });
    expect(command).toContain("ln -s");
    expect(command).toContain("mv -Tf");
    expect(command).not.toContain("rsync");
  });

  it("exact delete stays under rollback root and rejects traversal", () => {
    expect(
      buildExactManagedDeleteCommand({
        rollbackRoot: "/srv/gant/rollback",
        relativePaths: ["releases/20260818T120000Z-aaaaaaaaaaaa"],
      }),
    ).toContain("rm -rf -- '/srv/gant/rollback/releases/20260818T120000Z-aaaaaaaaaaaa'");
    expect(() =>
      buildExactManagedDeleteCommand({
        rollbackRoot: "/srv/gant/rollback",
        relativePaths: ["../frontend"],
      }),
    ).toThrow(/managed relative path/i);
    const imageRef = `ghcr.io/example/backend:${"a".repeat(40)}`;
    const imageDelete = buildExactManagedDeleteCommand({
      rollbackRoot: "/srv/gant",
      relativePaths: ["rollback/releases/20260818T120000Z-aaaaaaaaaaaa"],
      exactImages: [{ imageRef, imageId: `sha256:${"b".repeat(64)}` }],
    });
    expect(imageDelete).toContain("docker image inspect");
    expect(imageDelete).toContain("docker ps -aq --filter ancestor=");
    expect(imageDelete).toContain("docker image rm --");
    expect(imageDelete).not.toContain("docker system prune");
    const preflight = buildExactManagedDeletePreflightCommand({
      rollbackRoot: "/srv/gant",
      entries: [{
        exactPaths: ["rollback/releases/20260818T120000Z-aaaaaaaaaaaa"],
        exactImages: [{ imageRef, imageId: `sha256:${"b".repeat(64)}` }],
      }],
    });
    expect(preflight).toContain("test -d '/srv/gant/rollback/releases/20260818T120000Z-aaaaaaaaaaaa'");
    expect(preflight).toContain("docker ps -aq --filter ancestor=");
    expect(preflight).not.toContain("docker image rm");
    expect(preflight).not.toContain("rm -rf");
  });

  it("lists exact managed bundles while preserving malformed inventory as unmanaged", () => {
    const manifest = makeReleaseManifest();
    const state = { releaseId, status: "stable", manualHold: false };
    let retentionEvidenceCommand = "";
    const encoded = (value: unknown) => Buffer.from(`${JSON.stringify(value)}\n`).toString("base64");
    const inventoryOutput = [
      ["releases", releaseId, "300000000", sha256Value(manifest), encoded(manifest), encoded(state)].join("\t"),
      ["releases", "legacy-copy", "12", "-", "-", "-"].join("\t"),
    ].join("\n");
    const runtime = {
      runRemote: vi.fn(({ remoteCommand }: { remoteCommand: string }) => {
        if (remoteCommand.includes("RELEASE_BUNDLE_INVENTORY")) {
          return { status: 0, stdout: inventoryOutput, stderr: "" };
        }
        if (remoteCommand.includes("RETENTION_RELEASE_ARTIFACT_EVIDENCE")) {
          retentionEvidenceCommand = remoteCommand;
          return {
            status: 0,
            stdout: `databaseSha256\t${manifest.database.sha256}\ncomposeFileSha256\t${manifest.runtime.composeFileSha256}\n`,
            stderr: "",
          };
        }
        if (remoteCommand.includes("sort -z")) {
          return { status: 0, stdout: frontendDigestOutput, stderr: "" };
        }
        if (remoteCommand.includes("task_image=")) {
          return {
            status: 0,
            stdout: `imageId\t${manifest.previous.backendImageId}\nrevision\t${manifest.previous.backendRevision}\n`,
            stderr: "",
          };
        }
        return { status: 0, stdout: "", stderr: "" };
      }),
    };
    const adapter = createProductionReleaseAdapter({ runtime, config: adapterConfig });
    const bundles = adapter.listRetentionBundles();

    expect(retentionEvidenceCommand).toContain(
      `sudo sha256sum '/srv/gant/rollback/releases/${releaseId}/db/gantt-bb.sqlite'`,
    );
    expect(retentionEvidenceCommand).toContain(
      `sha256sum '/srv/gant/rollback/releases/${releaseId}/runtime/docker-compose.prod.yml'`,
    );
    expect(retentionEvidenceCommand).not.toMatch(/sudo\s+(?:rm|chmod|chown|mv)\b/);
    expect(buildBundleInventoryCommand("/srv/gant/rollback")).toContain("RELEASE_BUNDLE_INVENTORY");
    expect(parseBundleInventoryOutput(inventoryOutput)).toHaveLength(2);
    expect(bundles[0]).toMatchObject({
      releaseId,
      exactPaths: [
        `rollback/releases/${releaseId}`,
        `releases/frontend/${currentReleaseId}`,
      ],
      managedBy: RELEASE_SCHEMA_VERSION,
      manifestDigestValid: true,
      status: "stable",
    });
    expect(bundles[1]).toMatchObject({
      releaseId: "legacy-copy",
      exactPaths: [],
      managedBy: null,
      manifestDigestValid: false,
      status: "unmanaged",
      manualHold: true,
    });
  });

  it("holds quarantine while its source rollback remains unresolved", () => {
    const manifest = makeReleaseManifest();
    const state = { releaseId, status: "rollback_failed", manualHold: false };
    const operationId = "rollback-operation-1";
    const quarantine = {
      schemaVersion: "gantt-bb-quarantine/v1",
      managedBy: RELEASE_SCHEMA_VERSION,
      operationId,
      releaseId,
      createdAt: "2026-08-18T12:05:00.000Z",
      status: "quarantine",
      retentionClass: "quarantine",
      sizeBytes: 280_000_000,
      sha256: "8".repeat(64),
      logicalManifestSha256: "9".repeat(64),
    };
    const encoded = (value: unknown) => Buffer.from(`${JSON.stringify(value)}\n`).toString("base64");
    const inventoryOutput = [
      ["releases", releaseId, "300000000", sha256Value(manifest), encoded(manifest), encoded(state)].join("\t"),
      ["quarantine", operationId, "280000000", sha256Value(quarantine), encoded(quarantine), "-"].join("\t"),
    ].join("\n");
    const runtime = {
      runRemote: vi.fn(({ remoteCommand }: { remoteCommand: string }) => {
        if (remoteCommand.includes("RELEASE_BUNDLE_INVENTORY")) {
          return { status: 0, stdout: inventoryOutput, stderr: "" };
        }
        if (remoteCommand.includes("RETENTION_RELEASE_ARTIFACT_EVIDENCE")) {
          return {
            status: 0,
            stdout: `databaseSha256\t${manifest.database.sha256}\ncomposeFileSha256\t${manifest.runtime.composeFileSha256}\n`,
            stderr: "",
          };
        }
        if (remoteCommand.includes("RETENTION_QUARANTINE_ARTIFACT_EVIDENCE")) {
          return { status: 0, stdout: `sha256\t${quarantine.sha256}\nsizeBytes\t${quarantine.sizeBytes}\n`, stderr: "" };
        }
        if (remoteCommand.includes("sort -z")) {
          return { status: 0, stdout: frontendDigestOutput, stderr: "" };
        }
        if (remoteCommand.includes("task_image=")) {
          return {
            status: 0,
            stdout: `imageId\t${manifest.previous.backendImageId}\nrevision\t${manifest.previous.backendRevision}\n`,
            stderr: "",
          };
        }
        return { status: 0, stdout: "", stderr: "" };
      }),
    };
    const adapter = createProductionReleaseAdapter({ runtime, config: adapterConfig });

    expect(adapter.listRetentionBundles()[1]).toMatchObject({
      sourceReleaseId: releaseId,
      status: "rollback_failed",
      retentionClass: "hold",
      manualHold: true,
    });
  });

  it("recognizes an interrupted managed preparing bundle for the 24 hour TTL", () => {
    const preparing = {
      schemaVersion: "gantt-bb-preparing/v1",
      managedBy: RELEASE_SCHEMA_VERSION,
      releaseId,
      createdAt: "2026-08-17T10:00:00.000Z",
      status: "prepared",
      retentionClass: "prepared",
    };
    const encodedPreparing = Buffer.from(`${JSON.stringify(preparing)}\n`).toString("base64");
    const inventoryOutput = [
      "releases",
      `${releaseId}.preparing`,
      "280000000",
      "-",
      "-",
      "-",
      encodedPreparing,
    ].join("\t");
    const runtime = {
      runRemote: vi.fn(({ remoteCommand }: { remoteCommand: string }) => ({
        status: 0,
        stdout: remoteCommand.includes("RELEASE_BUNDLE_INVENTORY") ? inventoryOutput : "",
        stderr: "",
      })),
    };
    const adapter = createProductionReleaseAdapter({ runtime, config: adapterConfig });

    expect(adapter.listRetentionBundles()[0]).toMatchObject({
      releaseId: `${releaseId}.preparing`,
      status: "prepared",
      retentionClass: "prepared",
      exactPaths: [`rollback/releases/${releaseId}.preparing`],
      managedBy: RELEASE_SCHEMA_VERSION,
      manifestDigestValid: true,
    });
  });

  it("rehydrates an absent previous image and proves exact ID before any container mutation", () => {
    const manifest = makeReleaseManifest();
    const remoteCommands: string[] = [];
    const localCommands: string[] = [];
    let availabilityChecks = 0;
    const archivePath = `/tmp/rollback/gantt-bb-backend-${currentSha}.tar.gz`;
    const runtime = {
      runRemote: vi.fn(({ remoteCommand }: { remoteCommand: string }) => {
        remoteCommands.push(remoteCommand);
        if (remoteCommand.includes("docker image inspect") && remoteCommand.includes(">/dev/null")) {
          availabilityChecks += 1;
          return { status: availabilityChecks === 1 ? 1 : 0, stdout: "", stderr: "missing" };
        }
        if (remoteCommand.includes("printf 'backendImageId")) {
          return {
            status: 0,
            stdout: `backendImageId\t${currentImageId}\nbackendRevision\t${currentSha}\n`,
            stderr: "",
          };
        }
        if (remoteCommand.includes("sort -z")) {
          return { status: 0, stdout: frontendDigestOutput, stderr: "" };
        }
        if (remoteCommand.includes("'evidence'")) {
          return { status: 0, stdout: `${JSON.stringify(dbEvidence)}\n`, stderr: "" };
        }
        return { status: 0, stdout: "", stderr: "" };
      }),
      runLocal: vi.fn(({ command, commandArgs }: { command: string; commandArgs: string[] }) => {
        localCommands.push(`${command} ${commandArgs.join(" ")}`);
        if (command === "gh" && commandArgs[1] === "list") {
          return {
            status: 0,
            stdout: `${JSON.stringify([{ databaseId: 42, headSha: currentSha, conclusion: "success" }])}\n`,
            stderr: "",
          };
        }
        if (command === "shasum") return { status: 0, stdout: `${"9".repeat(64)}  archive\n`, stderr: "" };
        return { status: 0, stdout: "", stderr: "" };
      }),
      makeTempDir: () => "/tmp/rollback",
      removeTempDir: vi.fn(),
      fileExists: (value: string) => value === archivePath,
    };
    const adapter = createProductionReleaseAdapter({
      runtime,
      config: { ...adapterConfig, sshKey: "/private/key", sshUser: "ubuntu", sshHost: "server" },
    });

    const evidence = adapter.ensureRollbackTarget({ manifest });

    expect(evidence.backend).toMatchObject({
      available: true,
      imageId: currentImageId,
      revision: currentSha,
    });
    expect(localCommands.some((entry) => entry.startsWith("gh run download"))).toBe(true);
    expect(localCommands.some((entry) => entry.startsWith("scp "))).toBe(true);
    const rendered = remoteCommands.join("\n");
    expect(rendered).toContain("docker load --input");
    expect(rendered).not.toMatch(/docker compose .*\b(?:stop|up)\b/);
  });

  it("rehydrates the exact sealed target for code return without any DB command", () => {
    const manifest = makeReleaseManifest();
    manifest.target.frontendTreeSha256 = parseBundleSafeFrontendDigest();
    const preview = {
      direction: "to-target",
      mode: "code-only",
      target: {
        releaseId: manifest.releaseId,
        backendImageRef: manifest.target.backendImageRef,
        backendImageId: manifest.target.backendImageId,
        backendRevision: manifest.target.gitSha,
        frontendPath: `frontend/${manifest.releaseId}`,
        frontendTreeSha256: manifest.target.frontendTreeSha256,
      },
    };
    const remoteCommands: string[] = [];
    const localCommands: string[] = [];
    const archivePath = `/tmp/return/gantt-bb-backend-${manifest.target.gitSha}.tar.gz`;
    const runtime = {
      runRemote: vi.fn(({ remoteCommand }: { remoteCommand: string }) => {
        remoteCommands.push(remoteCommand);
        if (remoteCommand.includes("docker image inspect") && remoteCommand.includes(">/dev/null")) {
          return { status: 1, stdout: "", stderr: "missing" };
        }
        if (remoteCommand.includes("printf 'backendImageId")) {
          return {
            status: 0,
            stdout: `backendImageId\t${manifest.target.backendImageId}\nbackendRevision\t${manifest.target.gitSha}\n`,
            stderr: "",
          };
        }
        if (remoteCommand.includes("sort -z")) {
          return { status: 0, stdout: frontendDigestOutput, stderr: "" };
        }
        return { status: 0, stdout: "", stderr: "" };
      }),
      runLocal: vi.fn(({ command, commandArgs }: { command: string; commandArgs: string[] }) => {
        localCommands.push(`${command} ${commandArgs.join(" ")}`);
        if (command === "gh" && commandArgs[1] === "list") {
          return {
            status: 0,
            stdout: `${JSON.stringify([{ databaseId: 43, headSha: manifest.target.gitSha, conclusion: "success" }])}\n`,
            stderr: "",
          };
        }
        if (command === "shasum") {
          return { status: 0, stdout: `${manifest.target.backendArchiveSha256}  archive\n`, stderr: "" };
        }
        return { status: 0, stdout: "", stderr: "" };
      }),
      makeTempDir: () => "/tmp/return",
      removeTempDir: vi.fn(),
      fileExists: (value: string) => value === archivePath,
    };
    const adapter = createProductionReleaseAdapter({
      runtime,
      config: { ...adapterConfig, sshKey: "/private/key", sshUser: "ubuntu", sshHost: "server" },
    });

    const evidence = adapter.ensureRollbackTarget({ manifest, preview });

    expect(evidence).toMatchObject({
      backend: {
        available: true,
        imageRef: manifest.target.backendImageRef,
        imageId: manifest.target.backendImageId,
        revision: manifest.target.gitSha,
      },
      frontend: {
        path: `frontend/${manifest.releaseId}`,
        treeSha256: manifest.target.frontendTreeSha256,
      },
      database: null,
    });
    expect(localCommands.some((entry) => entry.startsWith("gh run download"))).toBe(true);
    expect(localCommands.some((entry) => entry.startsWith("scp "))).toBe(true);
    expect(localCommands).toContain(
      `gh run list --workflow Backend Image --commit ${manifest.target.gitSha} --status success --limit 1 --json databaseId,headSha,status,conclusion`,
    );
    expect(localCommands).toContain(
      `gh run download 43 --name gantt-bb-backend-image-${manifest.target.gitSha} --dir /tmp/return`,
    );
    const rendered = remoteCommands.join("\n");
    expect(rendered).toContain("docker load --input");
    expect(rendered).toContain("trap 'rm -f -- \"$task_archive\"' EXIT");
    expect(rendered).not.toContain("'evidence'");
    expect(rendered).not.toMatch(/docker compose .*\b(?:stop|up)\b/);
  });

  it("proves sealed target image ID, revision, and frontend digest on the return fast path", () => {
    const manifest = makeReleaseManifest();
    manifest.target.frontendTreeSha256 = parseBundleSafeFrontendDigest();
    const preview = {
      direction: "to-target",
      mode: "code-only",
      target: {
        releaseId: manifest.releaseId,
        backendImageRef: manifest.target.backendImageRef,
        backendImageId: manifest.target.backendImageId,
        backendRevision: manifest.target.gitSha,
        frontendPath: `frontend/${manifest.releaseId}`,
        frontendTreeSha256: manifest.target.frontendTreeSha256,
      },
    };
    const remoteCommands: string[] = [];
    const runtime = {
      runRemote: vi.fn(({ remoteCommand }: { remoteCommand: string }) => {
        remoteCommands.push(remoteCommand);
        if (remoteCommand.includes("docker image inspect") && remoteCommand.includes(">/dev/null")) {
          return { status: 0, stdout: "", stderr: "" };
        }
        if (remoteCommand.includes("printf 'backendImageId")) {
          return {
            status: 0,
            stdout: `backendImageId\t${manifest.target.backendImageId}\nbackendRevision\t${manifest.target.gitSha}\n`,
            stderr: "",
          };
        }
        if (remoteCommand.includes("sort -z")) {
          return { status: 0, stdout: frontendDigestOutput, stderr: "" };
        }
        return { status: 0, stdout: "", stderr: "" };
      }),
    };
    const adapter = createProductionReleaseAdapter({ runtime, config: adapterConfig });

    expect(adapter.ensureRollbackTarget({ manifest, preview })).toMatchObject({
      backend: {
        available: true,
        imageId: manifest.target.backendImageId,
        revision: manifest.target.gitSha,
      },
      frontend: {
        path: `frontend/${manifest.releaseId}`,
        treeSha256: manifest.target.frontendTreeSha256,
      },
      database: null,
    });
    expect(remoteCommands.join("\n")).not.toContain("docker load --input");
    expect(remoteCommands.join("\n")).not.toContain("'evidence'");
  });

  it("blocks target return rehydration on sealed archive drift before upload or image load", () => {
    const manifest = makeReleaseManifest();
    manifest.target.frontendTreeSha256 = parseBundleSafeFrontendDigest();
    const preview = {
      direction: "to-target",
      mode: "code-only",
      target: {
        releaseId: manifest.releaseId,
        backendImageRef: manifest.target.backendImageRef,
        backendImageId: manifest.target.backendImageId,
        backendRevision: manifest.target.gitSha,
        frontendPath: `frontend/${manifest.releaseId}`,
        frontendTreeSha256: manifest.target.frontendTreeSha256,
      },
    };
    const remoteCommands: string[] = [];
    const localCommands: string[] = [];
    const archivePath = `/tmp/return-drift/gantt-bb-backend-${manifest.target.gitSha}.tar.gz`;
    const runtime = {
      runRemote: vi.fn(({ remoteCommand }: { remoteCommand: string }) => {
        remoteCommands.push(remoteCommand);
        return remoteCommand.includes("docker image inspect") && remoteCommand.includes(">/dev/null")
          ? { status: 1, stdout: "", stderr: "missing" }
          : { status: 0, stdout: "", stderr: "" };
      }),
      runLocal: vi.fn(({ command, commandArgs }: { command: string; commandArgs: string[] }) => {
        localCommands.push(`${command} ${commandArgs.join(" ")}`);
        if (command === "gh" && commandArgs[1] === "list") {
          return {
            status: 0,
            stdout: `${JSON.stringify([{ databaseId: 44, headSha: manifest.target.gitSha, conclusion: "success" }])}\n`,
            stderr: "",
          };
        }
        if (command === "shasum") return { status: 0, stdout: `${"f".repeat(64)}  archive\n`, stderr: "" };
        return { status: 0, stdout: "", stderr: "" };
      }),
      makeTempDir: () => "/tmp/return-drift",
      removeTempDir: vi.fn(),
      fileExists: (value: string) => value === archivePath,
    };
    const adapter = createProductionReleaseAdapter({
      runtime,
      config: { ...adapterConfig, sshKey: "/private/key", sshUser: "ubuntu", sshHost: "server" },
    });

    expect(() => adapter.ensureRollbackTarget({ manifest, preview })).toThrow(/archive digest drifted/i);
    expect(localCommands.some((entry) => entry.startsWith("scp "))).toBe(false);
    expect(remoteCommands.join("\n")).not.toContain("docker load --input");
  });
});
