import { describe, expect, it } from "vitest";
import {
  RELEASE_SCHEMA_VERSION,
  createRollbackConfirmation,
  sha256Value,
} from "./release-bundle.mjs";
import {
  applyRetentionPlan,
  createFrontendBootstrapPreview,
  createReleasePreview,
  createDeployReleaseController,
  executeFrontendBootstrap,
  executeRollback,
  parseReleaseArgs,
  prepareReleasePoint,
} from "./release-agent.mjs";

const makeInventory = (overrides: Record<string, unknown> = {}) => ({
  capturedAt: "2026-08-18T12:00:00.000Z",
  currentReleaseId: "legacy-dddddddddddd",
  gitSha: "d".repeat(40),
  backendImageRef: `ghcr.io/example/backend:${"d".repeat(40)}`,
  backendImageId: `sha256:${"e".repeat(64)}`,
  backendRevision: "d".repeat(40),
  frontendPath: "frontend/legacy-dddddddddddd",
  frontendTreeSha256: "f".repeat(64),
  frontendSizeBytes: 20_000_000,
  databaseSizeBytes: 280_000_000,
  databaseSha256: "1".repeat(64),
  databaseManifestSha256: "2".repeat(64),
  appliedMigrationsSha256: "3".repeat(64),
  pendingMigrations: [],
  composeProject: "gantt-bb",
  dataVolume: "gantt-bb_gantt-bb-backend-data",
  composeFileSha256: "4".repeat(64),
  freeBytes: 5 * 1024 ** 3,
  healthBaselineSha256: "5".repeat(64),
  ...overrides,
});

const makeManifest = () => ({
  schemaVersion: RELEASE_SCHEMA_VERSION,
  managedBy: RELEASE_SCHEMA_VERSION,
  releaseId: "20260818T120000Z-aaaaaaaaaaaa",
  createdAt: "2026-08-18T12:00:00.000Z",
  capturedAt: "2026-08-18T12:00:01.000Z",
  target: {
    gitSha: "a".repeat(40),
    backendImageRef: `ghcr.io/example/backend:${"a".repeat(40)}`,
    backendImageId: `sha256:${"9".repeat(64)}`,
    backendArchiveSha256: "b".repeat(64),
    frontendTreeSha256: "c".repeat(64),
  },
  previous: {
    releaseId: "legacy-dddddddddddd",
    gitSha: "d".repeat(40),
    backendImageRef: `ghcr.io/example/backend:${"d".repeat(40)}`,
    backendImageId: `sha256:${"e".repeat(64)}`,
    backendRevision: "d".repeat(40),
    frontendPath: "frontend/legacy-dddddddddddd",
    frontendTreeSha256: "f".repeat(64),
  },
  database: {
    backupPath: "db/gantt-bb.sqlite",
    sizeBytes: 280_000_000,
    sha256: "1".repeat(64),
    integrity: "ok",
    logicalManifestSha256: "2".repeat(64),
    appliedMigrationsSha256: "3".repeat(64),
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
  retention: { class: "prepared", protectedUntil: null, manualHold: false },
});

const makeTargetInventory = (
  manifest = makeManifest(),
  overrides: Record<string, unknown> = {},
) => makeInventory({
  currentReleaseId: manifest.releaseId,
  gitSha: manifest.target.gitSha,
  backendImageRef: manifest.target.backendImageRef,
  backendImageId: manifest.target.backendImageId,
  backendRevision: manifest.target.gitSha,
  frontendPath: `frontend/${manifest.releaseId}`,
  frontendTreeSha256: manifest.target.frontendTreeSha256,
  ...overrides,
});

const makeReturnEvidence = (
  manifest = makeManifest(),
  current = makeInventory(),
) => ({
  schemaVersion: "gantt-bb-code-return-evidence/v1",
  releaseId: manifest.releaseId,
  direction: "to-previous",
  mode: "code-only",
  result: "rolled_back",
  receiptSha256: "6".repeat(64),
  databaseSha256: current.databaseSha256,
  databaseManifestSha256: current.databaseManifestSha256,
  appliedMigrationsSha256: current.appliedMigrationsSha256,
});

const createAdapter = (options: {
  inventory?: ReturnType<typeof makeInventory>;
  readBack?: ReturnType<typeof makeInventory>;
  failReadBack?: boolean;
  recoveryVerified?: boolean;
  stoppedInventory?: ReturnType<typeof makeInventory>;
  initialState?: string;
} = {}) => {
  const events: string[] = [];
  const receipts: unknown[] = [];
  let inventory = options.inventory ?? makeInventory();
  let state = options.initialState ?? "prepared";
  const manifest = makeManifest();
  let inspectCount = 0;
  const adapter = {
    events,
    receipts,
    setInventory: (nextInventory: ReturnType<typeof makeInventory>) => {
      inventory = nextInventory;
    },
    acquireLock: () => {
      events.push("lock:acquire");
      return { operationId: "operation-1" };
    },
    releaseLock: () => events.push("lock:release"),
    inspectRuntime: () => {
      events.push("runtime:inspect");
      inspectCount += 1;
      return inspectCount === 2 && options.stoppedInventory ? options.stoppedInventory : inventory;
    },
    ensureRollbackTarget: () => {
      events.push("target:ensure");
      return { verified: true };
    },
    captureDatabase: () => {
      events.push("db:capture");
      return {
        backupPath: "db/gantt-bb.sqlite",
        sizeBytes: inventory.databaseSizeBytes,
        sha256: inventory.databaseSha256,
        integrity: "ok",
        logicalManifestSha256: inventory.databaseManifestSha256,
        appliedMigrationsSha256: inventory.appliedMigrationsSha256,
        pendingBefore: inventory.pendingMigrations,
        sidecars: [],
      };
    },
    captureFrontend: () => {
      events.push("frontend:capture");
      return {
        releaseId: inventory.currentReleaseId,
        frontendPath: inventory.frontendPath,
        frontendTreeSha256: inventory.frontendTreeSha256,
      };
    },
    sealBundle: ({ manifest: sealedManifest }: { manifest: unknown }) => {
      events.push("bundle:seal");
      return { manifestSha256: sha256Value(sealedManifest) };
    },
    getManifest: () => manifest,
    getState: () => state,
    transitionState: ({ to }: { to: string }) => {
      state = to;
      events.push(`state:${to}`);
    },
    writeReceipt: (receipt: unknown) => {
      events.push("receipt:write");
      receipts.push(receipt);
    },
    prepareRestoreCandidate: () => events.push("db:candidate"),
    enableMaintenance: () => events.push("maintenance:on"),
    stopBackend: () => events.push("backend:stop"),
    assertWriterStopped: () => events.push("db:writer-stopped"),
    createQuarantine: () => events.push("db:quarantine"),
    restoreDatabase: () => {
      events.push("db:restore");
      inventory = {
        ...inventory,
        databaseSha256: manifest.database.sha256,
        databaseManifestSha256: manifest.database.logicalManifestSha256,
        appliedMigrationsSha256: manifest.database.appliedMigrationsSha256,
      };
    },
    finalizeRestoreStorage: () => events.push("db:temporary-cleanup"),
    activateBackend: () => events.push("backend:activate-target"),
    switchFrontend: () => events.push("frontend:switch-target"),
    stageTargetFrontend: () => {
      events.push("frontend:stage-target");
      return { releaseId: manifest.releaseId };
    },
    verifyDeployment: () => {
      events.push("runtime:verify-deploy");
      return { healthStatus: "ok" };
    },
    disableMaintenance: () => events.push("maintenance:off"),
    readBack: () => {
      events.push("runtime:read-back");
      if (options.failReadBack) throw new Error("health unavailable");
      return options.readBack ?? {
        ...inventory,
        currentReleaseId: manifest.previous.releaseId,
        gitSha: manifest.previous.gitSha,
        backendImageRef: manifest.previous.backendImageRef,
        backendImageId: manifest.previous.backendImageId,
        backendRevision: manifest.previous.backendRevision,
        frontendPath: manifest.previous.frontendPath,
        frontendTreeSha256: manifest.previous.frontendTreeSha256,
      };
    },
    recoverCurrent: () => {
      events.push("runtime:recover-current");
      return { verified: options.recoveryVerified ?? true };
    },
    listRetentionBundles: (): unknown[] => [],
    getStatus: () => ({
      currentReleaseId: "current",
      previousReleaseId: "previous",
      bundles: adapter.listRetentionBundles(),
    }),
    deleteExactPaths: () => events.push("retention:delete"),
    preflightRetentionDelete: () => events.push("retention:preflight"),
    readBackRetention: (): {
      absentReleaseIds: string[];
      protectedReleaseIds: string[];
      freeBytes?: number;
    } => ({ absentReleaseIds: [], protectedReleaseIds: [] }),
    writeRetentionReceipt: () => events.push("retention:receipt"),
  };
  return adapter;
};

describe("release-agent orchestration", () => {
  it("parses rollback without mode/confirm as read-only preview", () => {
    expect(parseReleaseArgs(["rollback", "--release-id", "previous"])).toMatchObject({
      command: "rollback",
      releaseId: "previous",
      mode: null,
      confirm: null,
      previewOnly: true,
    });
    expect(
      parseReleaseArgs([
        "rollback",
        "--release-id",
        "20260818T120000Z-aaaaaaaaaaaa",
        "--mode",
        "full",
        "--confirm",
        `rollback:20260818T120000Z-aaaaaaaaaaaa:${"a".repeat(64)}`,
      ]).previewOnly,
    ).toBe(false);
  });

  it("previews and executes legacy frontend bootstrap only with exact confirmation", () => {
    const now = new Date("2026-08-18T12:00:00.000Z");
    const current = makeInventory({
      frontendLegacy: true,
      frontendResolvedPath: "/srv/gant/frontend",
    });
    const bootstrapReleaseId = `20260818T120000Z-${"d".repeat(12)}`;
    const frontendPlan = {
      schemaVersion: "gantt-bb-frontend-bootstrap-plan/v1",
      releaseId: bootstrapReleaseId,
      currentPath: "/srv/gant/frontend",
      stagingPath: `/srv/gant/releases/frontend/${bootstrapReleaseId}.staging`,
      targetPath: `/srv/gant/releases/frontend/${bootstrapReleaseId}`,
      temporaryLinkPath: `/srv/gant/frontend.next-${bootstrapReleaseId}`,
      legacyRollbackPath: `/srv/gant/releases/frontend/${bootstrapReleaseId}.legacy-active`,
      frontendTreeSha256: current.frontendTreeSha256,
      frontendSizeBytes: current.frontendSizeBytes,
    };
    const preview = createFrontendBootstrapPreview({ current, frontendPlan, now });
    const events: string[] = [];
    const receipts: unknown[] = [];
    const after = {
      ...current,
      frontendLegacy: false,
      currentReleaseId: bootstrapReleaseId,
      frontendResolvedPath: frontendPlan.targetPath,
      frontendPath: `frontend/${bootstrapReleaseId}`,
    };
    const adapter = {
      acquireLock: () => {
        events.push("lock:acquire");
        return { operationId: "bootstrap" };
      },
      releaseLock: () => events.push("lock:release"),
      inspectRuntime: () => {
        events.push("runtime:inspect");
        return current;
      },
      getFrontendBootstrapPlan: () => frontendPlan,
      bootstrapFrontend: () => {
        events.push("frontend:bootstrap");
        return { after, healthStatus: "ok", legacyRollbackPath: frontendPlan.legacyRollbackPath };
      },
      writeBootstrapReceipt: (receipt: unknown) => receipts.push(receipt),
    };

    expect(preview).toMatchObject({
      releaseId: bootstrapReleaseId,
      confirmation: expect.stringMatching(new RegExp(`^bootstrap:${bootstrapReleaseId}:[0-9a-f]{64}$`)),
      disk: { allowed: true },
    });
    expect(() =>
      executeFrontendBootstrap({ adapter, preview, confirm: `bootstrap:${bootstrapReleaseId}:${"0".repeat(64)}` }),
    ).toThrow(/confirmation mismatch/i);
    expect(events).toEqual([]);

    const result = executeFrontendBootstrap({ adapter, preview, confirm: preview.confirmation });
    expect(result.status).toBe("bootstrapped");
    expect(events).toEqual(["lock:acquire", "runtime:inspect", "frontend:bootstrap", "lock:release"]);
    expect(receipts).toEqual([expect.objectContaining({ result: "bootstrapped", before: current, after })]);
  });

  it("blocks frontend bootstrap before mutation when the disk floor would be crossed", () => {
    const current = makeInventory({
      frontendLegacy: true,
      frontendResolvedPath: "/srv/gant/frontend",
      freeBytes: 2 * 1024 ** 3,
      frontendSizeBytes: 1,
    });
    const bootstrapReleaseId = `20260818T120000Z-${"d".repeat(12)}`;
    expect(() =>
      createFrontendBootstrapPreview({
        current,
        releaseId: bootstrapReleaseId,
        frontendPlan: { releaseId: bootstrapReleaseId },
        now: new Date("2026-08-18T12:00:00.000Z"),
      }),
    ).toThrow(/insufficient disk/i);
  });

  it("keeps bootstrap confirmation stable across safe free-space changes and rechecks the floor under lock", () => {
    const now = new Date("2026-08-18T12:00:00.000Z");
    const releaseId = `20260818T120000Z-${"d".repeat(12)}`;
    const current = makeInventory({
      frontendLegacy: true,
      frontendResolvedPath: "/srv/gant/frontend",
      freeBytes: 5 * 1024 ** 3,
    });
    const frontendPlan = {
      releaseId,
      frontendTreeSha256: current.frontendTreeSha256,
      frontendSizeBytes: current.frontendSizeBytes,
    };
    const preview = createFrontendBootstrapPreview({ current, frontendPlan, releaseId, now });
    const changedFreeSpacePreview = createFrontendBootstrapPreview({
      current: { ...current, freeBytes: current.freeBytes - 1024 },
      frontendPlan,
      releaseId,
      now: new Date("2026-08-18T12:01:00.000Z"),
    });
    expect(changedFreeSpacePreview.previewSha256).toBe(preview.previewSha256);

    let mutationAttempted = false;
    const adapter = {
      acquireLock: () => ({ operationId: "bootstrap" }),
      releaseLock: () => undefined,
      inspectRuntime: () => ({ ...current, freeBytes: 2 * 1024 ** 3 }),
      getFrontendBootstrapPlan: () => frontendPlan,
      bootstrapFrontend: () => {
        mutationAttempted = true;
        throw new Error("must not run");
      },
      writeBootstrapReceipt: () => undefined,
    };
    expect(() => executeFrontendBootstrap({ adapter, preview, confirm: preview.confirmation })).toThrow(
      /insufficient disk.*under lock/i,
    );
    expect(mutationAttempted).toBe(false);
  });

  it("prepares and seals rollback point before any runtime activation", () => {
    const adapter = createAdapter();
    const result = prepareReleasePoint({
      adapter,
      now: new Date("2026-08-18T12:00:00.000Z"),
      target: {
        gitSha: "a".repeat(40),
        backendImageRef: `ghcr.io/example/backend:${"a".repeat(40)}`,
        backendImageId: `sha256:${"9".repeat(64)}`,
        backendArchiveSha256: "b".repeat(64),
        frontendTreeSha256: "c".repeat(64),
        publicBuildEnvSha256: null,
      },
    });

    expect(result.releaseId).toBe("20260818T120000Z-aaaaaaaaaaaa");
    expect(adapter.events).toEqual([
      "lock:acquire",
      "runtime:inspect",
      "db:capture",
      "frontend:capture",
      "bundle:seal",
    ]);
    expect(adapter.events.some((event) => event.includes("activate"))).toBe(false);
  });

  it("seals the source build digest separately from the planned compatibility tree", () => {
    const adapter = createAdapter();
    const sourceManifest = {
      schemaVersion: "gantt-bb-frontend-tree/v1",
      files: [{ path: "_next/static/chunks/current.js", sizeBytes: 7, sha256: "7".repeat(64) }],
      treeSha256: "",
    };
    sourceManifest.treeSha256 = sha256Value(sourceManifest.files);
    const finalFiles = [
      ...sourceManifest.files,
      { path: "_next/static/chunks/previous.js", sizeBytes: 11, sha256: "8".repeat(64) },
    ];
    const finalManifest = {
      schemaVersion: "gantt-bb-frontend-tree/v1",
      files: finalFiles,
      treeSha256: sha256Value(finalFiles),
    };
    let sealedManifest: ReturnType<typeof makeManifest> | null = null;
    const compatibilityAdapter = {
      ...adapter,
      prepareTargetFrontendPlan: () => {
        adapter.events.push("frontend:compatibility-plan");
        return { finalManifest, planSha256: "9".repeat(64) };
      },
      sealBundle: ({ manifest }: { manifest: ReturnType<typeof makeManifest> }) => {
        adapter.events.push("bundle:seal");
        sealedManifest = manifest;
        return { manifestSha256: sha256Value(manifest) };
      },
    };

    const result = prepareReleasePoint({
      adapter: compatibilityAdapter,
      now: new Date("2026-08-18T12:00:00.000Z"),
      target: {
        gitSha: "a".repeat(40),
        backendImageRef: `ghcr.io/example/backend:${"a".repeat(40)}`,
        backendImageId: `sha256:${"9".repeat(64)}`,
        backendArchiveSha256: "b".repeat(64),
        frontendTreeSha256: sourceManifest.treeSha256,
        frontendSourceManifest: sourceManifest,
        publicBuildEnvSha256: null,
      },
    });

    expect(result.manifest.target).toMatchObject({
      frontendSourceTreeSha256: sourceManifest.treeSha256,
      frontendTreeSha256: finalManifest.treeSha256,
      frontendCompatibilityPlanSha256: "9".repeat(64),
    });
    expect(result.disk.estimatedBundleBytes).toBe(280_000_000 + 18);
    expect((sealedManifest as unknown as ReturnType<typeof makeManifest>).target)
      .toEqual(result.manifest.target);
    expect(adapter.events).toEqual([
      "lock:acquire",
      "runtime:inspect",
      "frontend:compatibility-plan",
      "db:capture",
      "frontend:capture",
      "bundle:seal",
    ]);
  });

  it("stops on disk gate before DB/frontend capture and releases lock", () => {
    const adapter = createAdapter({ inventory: makeInventory({ freeBytes: Math.floor(2.1 * 1024 ** 3) }) });
    expect(() =>
      prepareReleasePoint({
        adapter,
        now: new Date("2026-08-18T12:00:00.000Z"),
        target: {
          gitSha: "a".repeat(40),
          backendImageRef: `ghcr.io/example/backend:${"a".repeat(40)}`,
          backendImageId: `sha256:${"9".repeat(64)}`,
          backendArchiveSha256: "b".repeat(64),
          frontendTreeSha256: "c".repeat(64),
          publicBuildEnvSha256: null,
        },
      }),
    ).toThrow(/insufficient disk/i);
    expect(adapter.events).toEqual(["lock:acquire", "runtime:inspect", "lock:release"]);
  });

  it("blocks legacy frontend before DB capture or deploy mutation", () => {
    const adapter = createAdapter({ inventory: makeInventory({ frontendLegacy: true }) });
    expect(() =>
      prepareReleasePoint({
        adapter,
        now: new Date("2026-08-18T12:00:00.000Z"),
        target: {
          gitSha: "a".repeat(40),
          backendImageRef: `ghcr.io/example/backend:${"a".repeat(40)}`,
          backendImageId: `sha256:${"9".repeat(64)}`,
          backendArchiveSha256: "b".repeat(64),
          frontendTreeSha256: "c".repeat(64),
          publicBuildEnvSha256: null,
        },
      }),
    ).toThrow(/legacy frontend bootstrap/i);
    expect(adapter.events).toEqual(["lock:acquire", "runtime:inspect", "lock:release"]);
  });

  it("releases the shared lock even when prepare failure evidence cannot be written", () => {
    const adapter = createAdapter();
    const failingAdapter = {
      ...adapter,
      captureDatabase: () => {
        adapter.events.push("db:capture-failed");
        throw new Error("capture failed");
      },
      markPrepareFailed: () => {
        adapter.events.push("prepare:evidence-failed");
        throw new Error("evidence unavailable");
      },
    };

    expect(() =>
      prepareReleasePoint({
        adapter: failingAdapter,
        now: new Date("2026-08-18T12:00:00.000Z"),
        target: {
          gitSha: "a".repeat(40),
          backendImageRef: `ghcr.io/example/backend:${"a".repeat(40)}`,
          backendImageId: `sha256:${"9".repeat(64)}`,
          backendArchiveSha256: "b".repeat(64),
          frontendTreeSha256: "c".repeat(64),
          publicBuildEnvSha256: null,
        },
      }),
    ).toThrow(/capture failed/i);
    expect(adapter.events.at(-1)).toBe("lock:release");
  });

  it("builds immutable preview with RPO window and exact confirmation", () => {
    const manifest = makeManifest();
    const preview = createReleasePreview({
      manifest,
      current: makeTargetInventory(manifest, { databaseSha256: "9".repeat(64) }),
      state: "stable",
      mode: "full",
      now: new Date("2026-08-18T12:10:01.000Z"),
    });
    expect(preview).toMatchObject({
      releaseId: manifest.releaseId,
      mode: "full",
      postDeployWritesDetected: true,
      dataLossWindowMs: 600_000,
    });
    expect(preview.previewSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(preview.confirmation).toBe(
      createRollbackConfirmation("full", manifest.releaseId, preview.previewSha256),
    );
    const laterPreview = createReleasePreview({
      manifest,
      current: makeTargetInventory(manifest, { databaseSha256: "9".repeat(64) }),
      state: "stable",
      mode: "full",
      now: new Date("2026-08-18T12:20:01.000Z"),
    });
    expect(laterPreview.dataLossWindowMs).toBeGreaterThan(preview.dataLossWindowMs);
    expect(laterPreview.previewSha256).toBe(preview.previewSha256);
  });

  it("executes code-only rollback without DB mutation and proves DB invariance", () => {
    const manifest = makeManifest();
    const adapter = createAdapter({ inventory: makeTargetInventory(manifest), initialState: "stable" });
    const preview = createReleasePreview({
      manifest,
      current: makeTargetInventory(manifest),
      state: "stable",
      mode: "code-only",
      now: new Date("2026-08-18T12:05:00.000Z"),
    });
    const result = executeRollback({
      adapter,
      manifest,
      preview,
      confirm: preview.confirmation,
    });

    expect(result.status).toBe("rolled_back");
    expect(adapter.events).toEqual([
      "lock:acquire",
      "runtime:inspect",
      "target:ensure",
      "state:rollback_previewed",
      "state:rollback_in_progress",
      "maintenance:on",
      "backend:stop",
      "runtime:inspect",
      "backend:activate-target",
      "frontend:switch-target",
      "runtime:read-back",
      "maintenance:off",
      "receipt:write",
      "state:rolled_back",
      "lock:release",
    ]);
    expect(adapter.events.some((event) => event.startsWith("db:"))).toBe(false);
  });

  it("round-trips stable target to previous and back to stable target without DB mutation", () => {
    const manifest = makeManifest();
    manifest.target.backendImageId = `sha256:${"9".repeat(64)}`;
    const unchangedDatabase = {
      databaseSha256: "8".repeat(64),
      databaseManifestSha256: "7".repeat(64),
      appliedMigrationsSha256: manifest.database.appliedMigrationsSha256,
    };
    const targetRuntime = makeInventory({
      ...unchangedDatabase,
      currentReleaseId: manifest.releaseId,
      gitSha: manifest.target.gitSha,
      backendImageRef: manifest.target.backendImageRef,
      backendImageId: manifest.target.backendImageId,
      backendRevision: manifest.target.gitSha,
      frontendPath: `frontend/${manifest.releaseId}`,
      frontendTreeSha256: manifest.target.frontendTreeSha256,
    });
    let current = targetRuntime;
    let state = "stable";
    const events: string[] = [];
    const adapter = {
      acquireLock: () => ({ operationId: "round-trip" }),
      releaseLock: () => events.push("lock:release"),
      inspectRuntime: () => current,
      getState: () => state,
      transitionState: ({ to }: { to: string }) => {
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
        current = { ...current, gitSha: revision, backendImageRef: imageRef, backendImageId: imageId, backendRevision: revision };
      },
      switchFrontend: ({ releaseId: nextReleaseId, frontendPath, frontendTreeSha256 }: {
        releaseId: string;
        frontendPath: string;
        frontendTreeSha256: string;
      }) => {
        current = { ...current, currentReleaseId: nextReleaseId, frontendPath, frontendTreeSha256 };
      },
      readBack: () => ({ ...current, healthStatus: "ok" }),
      disableMaintenance: () => events.push("maintenance:off"),
      writeReceipt: () => events.push("receipt:write"),
      recoverCurrent: () => ({ verified: true }),
    };

    const rollbackPreview = createReleasePreview({
      manifest,
      current,
      state,
      mode: "code-only",
      now: new Date("2026-08-18T12:05:00.000Z"),
    });
    expect(rollbackPreview.direction).toBe("to-previous");
    expect(executeRollback({ adapter, manifest, preview: rollbackPreview, confirm: rollbackPreview.confirmation }).status)
      .toBe("rolled_back");
    expect(state).toBe("rolled_back");

    const returnPreview = createReleasePreview({
      manifest,
      current,
      state,
      mode: "code-only",
      returnEvidence: makeReturnEvidence(manifest, current),
      now: new Date("2026-08-18T12:06:00.000Z"),
    });
    expect(returnPreview.direction).toBe("to-target");
    expect(returnPreview.confirmation).toBe(
      `code-return:${manifest.releaseId}:${returnPreview.previewSha256}`,
    );
    expect(executeRollback({ adapter, manifest, preview: returnPreview, confirm: returnPreview.confirmation }).status)
      .toBe("stable");
    expect(state).toBe("stable");
    expect(current).toMatchObject(targetRuntime);
    expect(current).toMatchObject(unchangedDatabase);
    expect(events.some((event) => event.startsWith("db:"))).toBe(false);
  });

  it("blocks return before mutation for legacy manifests, invalid state/runtime pairs, and full mode", () => {
    const manifest = makeManifest();
    const previousRuntime = makeInventory();
    const { backendImageId: removedTargetImageId, ...legacyTarget } = makeManifest().target;
    const legacyManifest = { ...makeManifest(), target: legacyTarget };
    expect(removedTargetImageId).toMatch(/^sha256:/);

    expect(() => createReleasePreview({
      manifest: legacyManifest,
      current: previousRuntime,
      state: "rolled_back",
      mode: "code-only",
    })).toThrow(/sealed target backend image ID is absent/i);
    expect(() => createReleasePreview({
      manifest,
      current: previousRuntime,
      state: "rolled_back",
      mode: "code-only",
    })).toThrow(/lacks exact prior code-only rollback evidence/i);
    expect(() => createReleasePreview({
      manifest,
      current: previousRuntime,
      state: "stable",
      mode: "code-only",
    })).toThrow(/state\/runtime mismatch/i);
    expect(() => createReleasePreview({
      manifest,
      current: previousRuntime,
      state: "rolled_back",
      mode: "full",
      returnEvidence: makeReturnEvidence(manifest, previousRuntime),
    })).toThrow(/code-only mode only/i);
    expect(() => createReleasePreview({
      manifest: {
        ...manifest,
        database: { ...manifest.database, pendingBefore: ["20260818_target_migration"] },
      },
      current: previousRuntime,
      state: "rolled_back",
      mode: "code-only",
    })).toThrow(/target-compatible migrations are not proven/i);
    expect(() => createReleasePreview({
      manifest,
      current: { ...previousRuntime, dataVolume: "another-volume" },
      state: "rolled_back",
      mode: "code-only",
      returnEvidence: makeReturnEvidence(manifest, { ...previousRuntime, dataVolume: "another-volume" }),
    })).toThrow(/state\/runtime mismatch.*dataVolume/i);
  });

  it("binds return confirmation and execution to the fresh to-target direction and rolled-back state", () => {
    const manifest = makeManifest();
    const current = makeInventory();
    const preview = createReleasePreview({
      manifest,
      current,
      state: "rolled_back",
      mode: "code-only",
      returnEvidence: makeReturnEvidence(manifest, current),
      now: new Date("2026-08-18T12:06:00.000Z"),
    });
    const wrongDirectionConfirmation = createRollbackConfirmation(
      "code-only",
      manifest.releaseId,
      preview.previewSha256,
      "to-previous",
    );
    const adapter = createAdapter({ inventory: current, initialState: "rolled_back" });

    expect(() => executeRollback({
      adapter,
      manifest,
      preview,
      confirm: wrongDirectionConfirmation,
    })).toThrow(/confirmation mismatch/i);
    expect(adapter.events).toEqual([]);

    const driftedPreviewAdapter = createAdapter({ inventory: current, initialState: "rolled_back" });
    const driftedPreview = {
      ...preview,
      target: {
        ...preview.target,
        backendImageRef: `ghcr.io/example/backend:${"f".repeat(40)}`,
      },
    };
    expect(() => executeRollback({
      adapter: driftedPreviewAdapter,
      manifest,
      preview: driftedPreview,
      confirm: preview.confirmation,
    })).toThrow(/target drifted from the sealed manifest/i);
    expect(driftedPreviewAdapter.events).toEqual([]);

    const driftedStateAdapter = createAdapter({ inventory: current, initialState: "stable" });
    expect(() => executeRollback({
      adapter: driftedStateAdapter,
      manifest,
      preview,
      confirm: preview.confirmation,
    })).toThrow(/state drift/i);
    expect(driftedStateAdapter.events).toEqual(["lock:acquire", "runtime:inspect", "lock:release"]);
  });

  it("never marks a failed target return stable and releases maintenance only after verified recovery", () => {
    const manifest = makeManifest();
    const current = makeInventory();
    const adapter = createAdapter({
      inventory: current,
      initialState: "rolled_back",
      failReadBack: true,
      recoveryVerified: true,
    });
    const preview = createReleasePreview({
      manifest,
      current,
      state: "rolled_back",
      mode: "code-only",
      returnEvidence: makeReturnEvidence(manifest, current),
      now: new Date("2026-08-18T12:06:00.000Z"),
    });

    expect(() => executeRollback({ adapter, manifest, preview, confirm: preview.confirmation })).toThrow(
      /health unavailable/i,
    );
    expect(adapter.events).toContain("runtime:recover-current");
    expect(adapter.events).toContain("maintenance:off");
    expect(adapter.events).toContain("state:rollback_failed");
    expect(adapter.events).not.toContain("state:stable");
    expect(adapter.receipts.at(-1)).toMatchObject({
      direction: "to-target",
      result: "rollback_failed",
      recovery: { verified: true },
      maintenanceHeld: false,
    });
  });

  it("requires exact full confirmation and performs quarantine before DB swap", () => {
    const manifest = makeManifest();
    const current = makeTargetInventory(manifest, { databaseSha256: "9".repeat(64) });
    const adapter = createAdapter({ inventory: current, initialState: "stable" });
    const preview = createReleasePreview({
      manifest,
      current,
      state: "stable",
      mode: "full",
      now: new Date("2026-08-18T12:05:00.000Z"),
    });
    expect(() => executeRollback({ adapter, manifest, preview, confirm: "rollback:wrong" })).toThrow(
      /confirmation/i,
    );
    expect(adapter.events).toEqual([]);

    executeRollback({ adapter, manifest, preview, confirm: preview.confirmation });
    const sequence = adapter.events;
    expect(sequence.indexOf("db:candidate")).toBeLessThan(sequence.indexOf("backend:stop"));
    expect(sequence.indexOf("db:candidate")).toBeLessThan(sequence.indexOf("maintenance:on"));
    expect(sequence.indexOf("db:writer-stopped")).toBeLessThan(sequence.indexOf("db:quarantine"));
    expect(sequence.indexOf("db:quarantine")).toBeLessThan(sequence.indexOf("db:restore"));
    expect(sequence.indexOf("db:restore")).toBeLessThan(sequence.indexOf("backend:activate-target"));
    expect(sequence.indexOf("runtime:read-back")).toBeLessThan(sequence.indexOf("db:temporary-cleanup"));
    expect(sequence.indexOf("db:temporary-cleanup")).toBeLessThan(sequence.indexOf("maintenance:off"));
    expect(sequence).toContain("state:rolled_back");
  });

  it("never reports success when runtime read-back fails", () => {
    const manifest = makeManifest();
    const current = makeTargetInventory(manifest);
    const adapter = createAdapter({ inventory: current, initialState: "stable", failReadBack: true });
    const preview = createReleasePreview({
      manifest,
      current,
      state: "stable",
      mode: "code-only",
      now: new Date("2026-08-18T12:05:00.000Z"),
    });
    expect(() => executeRollback({ adapter, manifest, preview, confirm: preview.confirmation })).toThrow(
      /health unavailable/i,
    );
    expect(adapter.events).toContain("runtime:recover-current");
    expect(adapter.events).toContain("state:rollback_failed");
    expect(adapter.events).not.toContain("state:rolled_back");
    expect(adapter.events.at(-1)).toBe("lock:release");
  });

  it("stops on preview drift before rollback state or recovery mutation", () => {
    const manifest = makeManifest();
    const current = makeTargetInventory(manifest);
    const adapter = createAdapter({
      inventory: makeTargetInventory(manifest, { backendImageId: `sha256:${"8".repeat(64)}` }),
      initialState: "stable",
    });
    const preview = createReleasePreview({
      manifest,
      current,
      state: "stable",
      mode: "code-only",
      now: new Date("2026-08-18T12:05:00.000Z"),
    });

    expect(() => executeRollback({ adapter, manifest, preview, confirm: preview.confirmation })).toThrow(
      /preview drift/i,
    );
    expect(adapter.events).toEqual(["lock:acquire", "runtime:inspect", "lock:release"]);
  });

  it("keeps maintenance enabled when current-state recovery is unverified", () => {
    const manifest = makeManifest();
    const current = makeTargetInventory(manifest);
    const adapter = createAdapter({
      inventory: current,
      initialState: "stable",
      failReadBack: true,
      recoveryVerified: false,
    });
    const preview = createReleasePreview({
      manifest,
      current,
      state: "stable",
      mode: "code-only",
      now: new Date("2026-08-18T12:05:00.000Z"),
    });

    expect(() => executeRollback({ adapter, manifest, preview, confirm: preview.confirmation })).toThrow(
      /health unavailable/i,
    );
    expect(adapter.events).not.toContain("maintenance:off");
    expect(adapter.receipts.at(-1)).toMatchObject({
      result: "rollback_failed",
      maintenanceHeld: true,
      recovery: { verified: false },
    });
  });

  it("aborts when DB drifts between confirmation and stopped-writer evidence", () => {
    const manifest = makeManifest();
    const current = makeTargetInventory(manifest);
    const adapter = createAdapter({
      inventory: current,
      stoppedInventory: makeTargetInventory(manifest, { databaseSha256: "8".repeat(64) }),
      initialState: "stable",
    });
    const preview = createReleasePreview({
      manifest,
      current,
      state: "stable",
      mode: "full",
      now: new Date("2026-08-18T12:05:00.000Z"),
    });

    expect(() => executeRollback({ adapter, manifest, preview, confirm: preview.confirmation })).toThrow(
      /preview drift.*databaseSha256/i,
    );
    expect(adapter.events).toContain("runtime:recover-current");
    expect(adapter.events).not.toContain("db:quarantine");
    expect(adapter.events).not.toContain("db:restore");
    expect(adapter.events).not.toContain("backend:activate-target");
  });

  it("does not mutate current runtime when full restore candidate preparation fails", () => {
    const manifest = makeManifest();
    const current = makeTargetInventory(manifest);
    const adapter = createAdapter({ inventory: current, initialState: "stable" });
    const failingAdapter = {
      ...adapter,
      prepareRestoreCandidate: () => {
        adapter.events.push("db:candidate-failed");
        throw new Error("candidate drift");
      },
    };
    const preview = createReleasePreview({
      manifest,
      current,
      state: "stable",
      mode: "full",
      now: new Date("2026-08-18T12:05:00.000Z"),
    });

    expect(() => executeRollback({ adapter: failingAdapter, manifest, preview, confirm: preview.confirmation })).toThrow(
      /candidate drift/i,
    );
    expect(adapter.events).not.toContain("runtime:recover-current");
    expect(adapter.events).not.toContain("maintenance:on");
    expect(adapter.events).not.toContain("backend:stop");
    expect(adapter.events).toContain("state:rollback_failed");
    expect(adapter.events.at(-1)).toBe("lock:release");
  });

  it("retention apply rejects plan drift before any delete", () => {
    const adapter = createAdapter();
    const preview = {
      schemaVersion: "gantt-bb-retention-plan/v1",
      generatedAt: "2026-08-18T12:00:00.000Z",
      currentReleaseId: "current",
      previousReleaseId: "previous",
      deleteSet: [{ releaseId: "old", exactPaths: ["releases/old"], sizeBytes: 100, reason: "ttl" }],
      protectedSet: [] as Array<{ releaseId: string; reason: string }>,
      deleteBytes: 100,
    };
    const plan = { ...preview, planSha256: sha256Value(preview) };
    adapter.listRetentionBundles = () => [{ drift: true }];

    expect(() =>
      applyRetentionPlan({
        adapter,
        plan,
        confirm: `prune:${plan.planSha256}`,
        rebuildPlan: () => ({ ...plan, planSha256: "f".repeat(64) }),
      }),
    ).toThrow(/retention plan drift/i);
    expect(adapter.events).not.toContain("retention:delete");
  });

  it("applies only an unchanged exact retention set and writes absence receipt", () => {
    const adapter = createAdapter();
    const preview = {
      schemaVersion: "gantt-bb-retention-plan/v1",
      generatedAt: "2026-08-18T12:00:00.000Z",
      currentReleaseId: "current",
      previousReleaseId: "current",
      deleteSet: [{ releaseId: "old", exactPaths: ["releases/old"], sizeBytes: 100, reason: "ttl" }],
      protectedSet: [] as Array<{ releaseId: string; reason: string }>,
      deleteBytes: 100,
    };
    const plan = { ...preview, planSha256: sha256Value(preview) };
    adapter.listRetentionBundles = () => [];
    adapter.readBackRetention = () => ({
      absentReleaseIds: ["old"],
      protectedReleaseIds: [],
      freeBytes: 3 * 1024 ** 3,
    });

    const result = applyRetentionPlan({
      adapter,
      plan,
      confirm: `prune:${plan.planSha256}`,
      rebuildPlan: () => plan,
    });

    expect(result).toMatchObject({ status: "pruned", deletedReleaseIds: ["old"] });
    expect(adapter.events.indexOf("retention:preflight")).toBeLessThan(
      adapter.events.indexOf("retention:delete"),
    );
    expect(adapter.events).toContain("retention:delete");
    expect(adapter.events).toContain("retention:receipt");
    expect(adapter.events.at(-1)).toBe("lock:release");
  });

  it("drives prepared deploy through exact states and releases the shared lock only after read-back", () => {
    const adapter = createAdapter();
    const controller = createDeployReleaseController({
      adapter,
      now: () => new Date("2026-08-18T12:00:00.000Z"),
    });
    const prepared = controller.prepare({
      target: {
        gitSha: "a".repeat(40),
        backendImageRef: `ghcr.io/example/backend:${"a".repeat(40)}`,
        backendImageId: `sha256:${"9".repeat(64)}`,
        backendArchiveSha256: "b".repeat(64),
        frontendTreeSha256: "c".repeat(64),
        publicBuildEnvSha256: null,
      },
    });
    controller.backendActivated({ imageId: `sha256:${"9".repeat(64)}` });
    controller.stageTargetFrontend({
      releaseId: prepared.releaseId,
      sourcePath: "/tmp/out",
      expectedTreeSha256: "c".repeat(64),
    });
    controller.frontendActivated();
    const result = controller.finalize();

    expect(result).toMatchObject({ releaseId: prepared.releaseId, status: "stable" });
    expect(adapter.events).toEqual([
      "lock:acquire",
      "runtime:inspect",
      "db:capture",
      "frontend:capture",
      "bundle:seal",
      "state:backend_active",
      "frontend:stage-target",
      "state:frontend_active",
      "state:active_observing",
      "runtime:verify-deploy",
      "receipt:write",
      "state:stable",
      "lock:release",
    ]);
  });

  it("recovers a partial deploy to previous code under the same shared lock", () => {
    const adapter = createAdapter();
    const controller = createDeployReleaseController({
      adapter,
      now: () => new Date("2026-08-18T12:00:00.000Z"),
    });
    controller.prepare({
      target: {
        gitSha: "a".repeat(40),
        backendImageRef: `ghcr.io/example/backend:${"a".repeat(40)}`,
        backendImageId: `sha256:${"9".repeat(64)}`,
        backendArchiveSha256: "b".repeat(64),
        frontendTreeSha256: "c".repeat(64),
        publicBuildEnvSha256: null,
      },
    });
    controller.backendActivated({ imageId: `sha256:${"9".repeat(64)}` });
    adapter.setInventory(makeInventory({
      currentReleaseId: "20260818T120000Z-aaaaaaaaaaaa",
      gitSha: "a".repeat(40),
      backendImageRef: `ghcr.io/example/backend:${"a".repeat(40)}`,
      backendImageId: `sha256:${"9".repeat(64)}`,
      backendRevision: "a".repeat(40),
      frontendPath: "frontend/20260818T120000Z-aaaaaaaaaaaa",
      frontendTreeSha256: "c".repeat(64),
    }));

    const result = controller.recoverAfterFailure({ error: new Error("frontend upload failed") });

    expect(result.status).toBe("failed_recovered");
    expect(adapter.events.filter((event) => event === "lock:acquire")).toHaveLength(1);
    expect(adapter.events).toEqual(expect.arrayContaining([
      "target:ensure",
      "maintenance:on",
      "backend:stop",
      "backend:activate-target",
      "frontend:switch-target",
      "runtime:read-back",
      "maintenance:off",
      "state:failed_recovered",
    ]));
    expect(adapter.events.at(-1)).toBe("lock:release");
  });

  it("blocks automatic deploy code recovery when manual migrations changed the DB contract", () => {
    const adapter = createAdapter();
    const controller = createDeployReleaseController({
      adapter,
      now: () => new Date("2026-08-18T12:00:00.000Z"),
    });
    controller.prepare({
      target: {
        gitSha: "a".repeat(40),
        backendImageRef: `ghcr.io/example/backend:${"a".repeat(40)}`,
        backendImageId: `sha256:${"9".repeat(64)}`,
        backendArchiveSha256: "b".repeat(64),
        frontendTreeSha256: "c".repeat(64),
        publicBuildEnvSha256: null,
      },
    });
    controller.backendActivated({ imageId: `sha256:${"9".repeat(64)}` });
    adapter.setInventory(makeTargetInventory(makeManifest(), {
      appliedMigrationsSha256: "8".repeat(64),
    }));

    expect(() => controller.recoverAfterFailure({ error: new Error("frontend upload failed") })).toThrow(
      /DB migrations are incompatible with previous code/i,
    );
    expect(adapter.events).not.toContain("backend:stop");
    expect(adapter.events).not.toContain("backend:activate-target");
    expect(adapter.events).toContain("state:changed_unverified");
    expect(adapter.events.at(-1)).toBe("lock:release");
  });

  it("blocks backend-active resume when runtime image ID differs from the sealed manifest", () => {
    const manifest = makeManifest();
    const adapter = createAdapter({
      inventory: makeTargetInventory(manifest, { backendImageId: `sha256:${"8".repeat(64)}` }),
      initialState: "backend_active",
    });
    const controller = createDeployReleaseController({ adapter });

    expect(() => controller.resume({
      releaseId: manifest.releaseId,
      targetSha: manifest.target.gitSha,
      frontendTreeSha256: manifest.target.frontendTreeSha256,
    })).toThrow(/backend runtime drifted from the sealed target release/i);
    expect(adapter.events).toEqual(["lock:acquire", "runtime:inspect", "lock:release"]);
  });

  it("resumes a compatibility release by source digest while retaining the sealed final digest", () => {
    const manifest = makeManifest();
    const sourceTreeSha256 = "7".repeat(64);
    const compatibilityManifest = {
      ...manifest,
      target: {
        ...manifest.target,
        frontendSourceTreeSha256: sourceTreeSha256,
        frontendCompatibilityPlanSha256: "8".repeat(64),
      },
    };
    const adapter = createAdapter({ initialState: "prepared" });
    adapter.getManifest = () => compatibilityManifest;
    const controller = createDeployReleaseController({ adapter });

    expect(() => controller.resume({
      releaseId: compatibilityManifest.releaseId,
      targetSha: compatibilityManifest.target.gitSha,
      frontendTreeSha256: compatibilityManifest.target.frontendTreeSha256,
    })).toThrow(/source tree digest drifted/i);

    const resumed = controller.resume({
      releaseId: compatibilityManifest.releaseId,
      targetSha: compatibilityManifest.target.gitSha,
      frontendTreeSha256: sourceTreeSha256,
    });
    expect(resumed.target).toMatchObject({
      frontendSourceTreeSha256: sourceTreeSha256,
      frontendTreeSha256: manifest.target.frontendTreeSha256,
    });
  });
});
