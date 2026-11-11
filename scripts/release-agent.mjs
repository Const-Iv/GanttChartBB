#!/usr/bin/env node

import { pathToFileURL } from "node:url";
import {
  RELEASE_SCHEMA_VERSION,
  assertReleaseId,
  buildRetentionPlan,
  createReleaseId,
  createRollbackConfirmation,
  createRetentionConfirmation,
  projectDiskBudget,
  redactSensitiveText,
  sha256Value,
  validateFrontendTreeManifest,
  validateReleaseManifest,
} from "./release-bundle.mjs";

const RELEASE_COMMANDS = new Set(["prepare", "status", "bootstrap", "rollback", "retention", "hold"]);

const parseReleaseArgs = (argv) => {
  const parsed = {
    command: /** @type {string | null} */ (null),
    releaseId: /** @type {string | null} */ (null),
    mode: /** @type {string | null} */ (null),
    confirm: /** @type {string | null} */ (null),
    label: /** @type {string | null} */ (null),
    targetSha: /** @type {string | null} */ (null),
    targetImageRef: /** @type {string | null} */ (null),
    backendArchiveSha256: /** @type {string | null} */ (null),
    frontendTreeSha256: /** @type {string | null} */ (null),
    publicBuildEnvSha256: /** @type {string | null} */ (null),
    apply: false,
    release: false,
    dryRun: false,
    json: false,
    help: false,
    previewOnly: true,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (!parsed.command && !arg.startsWith("-")) {
      parsed.command = arg;
      continue;
    }
    const valueFlags = new Map([
      ["--release-id", "releaseId"],
      ["--mode", "mode"],
      ["--confirm", "confirm"],
      ["--label", "label"],
      ["--target-sha", "targetSha"],
      ["--target-image-ref", "targetImageRef"],
      ["--backend-archive-sha256", "backendArchiveSha256"],
      ["--frontend-tree-sha256", "frontendTreeSha256"],
      ["--public-build-env-sha256", "publicBuildEnvSha256"],
    ]);
    const field = valueFlags.get(arg);
    if (field) {
      parsed[field] = argv[index + 1] ?? null;
      index += 1;
      continue;
    }
    if (arg === "--apply") parsed.apply = true;
    else if (arg === "--release") parsed.release = true;
    else if (arg === "--dry-run") parsed.dryRun = true;
    else if (arg === "--json") parsed.json = true;
    else if (arg === "--help" || arg === "-h") parsed.help = true;
    else throw new Error(`Unsupported release argument: ${arg}`);
  }
  if (parsed.command && !RELEASE_COMMANDS.has(parsed.command)) {
    throw new Error(`Unsupported release command: ${parsed.command}`);
  }
  if (parsed.mode && !["code-only", "full"].includes(parsed.mode)) {
    throw new Error("Rollback mode must be code-only or full.");
  }
  parsed.previewOnly = parsed.command === "rollback"
    ? !(parsed.mode && parsed.confirm)
    : parsed.command === "bootstrap"
      ? !parsed.confirm
    : parsed.command === "retention"
      ? !parsed.apply
      : false;
  return parsed;
};

const assertAdapterMethod = (adapter, method) => {
  if (!adapter || typeof adapter[method] !== "function") {
    throw new Error(`Release adapter must implement ${method}().`);
  }
};

const assertTargetInput = (target) => {
  if (!target || typeof target !== "object") throw new Error("Release target is required.");
  if (!/^[0-9a-f]{40}$/.test(target.gitSha)) {
    throw new Error("Release target gitSha must be a lowercase full 40-character SHA.");
  }
  if (typeof target.backendImageRef !== "string" || !target.backendImageRef.endsWith(`:${target.gitSha}`)) {
    throw new Error("Release target backend image must use the exact full Git SHA tag.");
  }
  for (const field of ["backendArchiveSha256", "frontendTreeSha256"]) {
    if (!/^[0-9a-f]{64}$/.test(target[field])) {
      throw new Error(`Release target ${field} must be a lowercase SHA-256 digest.`);
    }
  }
  if (!/^sha256:[0-9a-f]{64}$/.test(target.backendImageId ?? "")) {
    throw new Error("Release target backendImageId must be a content-addressed image ID.");
  }
  if (target.publicBuildEnvSha256 !== null && !/^[0-9a-f]{64}$/.test(target.publicBuildEnvSha256)) {
    throw new Error("Release target publicBuildEnvSha256 must be null or SHA-256.");
  }
  if (target.frontendSourceManifest === undefined) return target;
  const frontendSourceManifest = validateFrontendTreeManifest(
    target.frontendSourceManifest,
    "target.frontendSourceManifest",
  );
  if (frontendSourceManifest.treeSha256 !== target.frontendTreeSha256) {
    throw new Error("Release target source manifest digest drifted from frontendTreeSha256.");
  }
  return { ...target, frontendSourceManifest };
};

const prepareReleasePoint = ({
  adapter,
  target,
  now = new Date(),
  minimumFreeAfterBytes = /** @type {number | undefined} */ (undefined),
}) => {
  const exactTarget = assertTargetInput(target);
  for (const method of [
    "acquireLock",
    "releaseLock",
    "inspectRuntime",
    "captureDatabase",
    "captureFrontend",
    "sealBundle",
  ]) {
    assertAdapterMethod(adapter, method);
  }
  const releaseId = createReleaseId({ now, targetSha: target.gitSha });
  const lock = adapter.acquireLock({
    operationId: `prepare-${releaseId}`,
    command: "deploy:prepare",
    startedAt: now.toISOString(),
  });
  let sealed = false;
  try {
    const inventory = adapter.inspectRuntime({
      releaseId,
      maintenanceImageRef: exactTarget.backendImageRef,
      maintenanceImageId: exactTarget.backendImageId,
      maintenanceRevision: exactTarget.gitSha,
    });
    if (inventory.frontendLegacy === true) {
      throw new Error(
        "Legacy frontend bootstrap is required before deploy; no rollback bundle or runtime mutation was started.",
      );
    }
    const frontendPlan = exactTarget.frontendSourceManifest === undefined
      ? null
      : (() => {
          assertAdapterMethod(adapter, "prepareTargetFrontendPlan");
          const plan = adapter.prepareTargetFrontendPlan({
            releaseId,
            inventory,
            sourceManifest: exactTarget.frontendSourceManifest,
          });
          if (!plan?.finalManifest || !/^[0-9a-f]{64}$/.test(plan.finalManifest.treeSha256 ?? "")) {
            throw new Error("Frontend compatibility plan requires a final tree digest.");
          }
          if (!/^[0-9a-f]{64}$/.test(plan.planSha256 ?? "")) {
            throw new Error("Frontend compatibility plan requires a plan digest.");
          }
          return plan;
        })();
    const finalFrontendManifest = frontendPlan
      ? validateFrontendTreeManifest(frontendPlan.finalManifest, "frontendCompatibilityPlan.finalManifest")
      : null;
    const manifestTarget = {
      gitSha: exactTarget.gitSha,
      backendImageRef: exactTarget.backendImageRef,
      backendImageId: exactTarget.backendImageId,
      backendArchiveSha256: exactTarget.backendArchiveSha256,
      frontendTreeSha256: finalFrontendManifest?.treeSha256 ?? exactTarget.frontendTreeSha256,
      ...(frontendPlan
        ? {
            frontendSourceTreeSha256: exactTarget.frontendSourceManifest.treeSha256,
            frontendCompatibilityPlanSha256: frontendPlan.planSha256,
          }
        : {}),
    };
    const disk = projectDiskBudget({
      freeBytes: inventory.freeBytes,
      estimatedBundleBytes:
        inventory.databaseSizeBytes
        + (finalFrontendManifest
          ? finalFrontendManifest.files.reduce((total, file) => total + file.sizeBytes, 0)
          : inventory.frontendSizeBytes),
      ...(minimumFreeAfterBytes === undefined ? {} : { minimumFreeAfterBytes }),
    });
    if (!disk.allowed) {
      const error = new Error(
        `Insufficient disk for verified rollback point: projected=${disk.projectedFreeAfterBytes}, floor=${disk.minimumFreeAfterBytes}.`,
      );
      error.disk = disk;
      throw error;
    }
    const database = adapter.captureDatabase({ releaseId, inventory, disk, target: exactTarget });
    const frontend = adapter.captureFrontend({
      releaseId,
      previousReleaseId: inventory.currentReleaseId,
      inventory,
    });
    const manifest = validateReleaseManifest({
      schemaVersion: RELEASE_SCHEMA_VERSION,
      managedBy: RELEASE_SCHEMA_VERSION,
      releaseId,
      createdAt: now.toISOString(),
      capturedAt: database.capturedAt ?? inventory.capturedAt,
      target: {
        ...manifestTarget,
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
        publicBuildEnvSha256: exactTarget.publicBuildEnvSha256,
        healthBaselineSha256: inventory.healthBaselineSha256,
      },
      retention: {
        class: "prepared",
        protectedUntil: null,
        manualHold: false,
      },
    });
    const seal = adapter.sealBundle({ manifest, lock, disk });
    sealed = true;
    if (database.pendingBefore.length > 0 && typeof adapter.transitionState === "function") {
      adapter.transitionState({
        releaseId,
        expectedFrom: "prepared",
        to: "migration_required",
        evidence: { pending: database.pendingBefore },
      });
    }
    return {
      releaseId,
      manifest,
      manifestSha256: seal.manifestSha256,
      lock,
      disk,
      status: database.pendingBefore.length > 0 ? "migration_required" : "prepared",
    };
  } catch (error) {
    try {
      if (!sealed && typeof adapter.markPrepareFailed === "function") {
        adapter.markPrepareFailed({ releaseId, error });
      }
    } catch (evidenceError) {
      if (error && typeof error === "object") {
        error.prepareEvidenceError = redactSensitiveText(
          evidenceError instanceof Error ? evidenceError.message : String(evidenceError),
        );
      }
    } finally {
      adapter.releaseLock(lock);
    }
    throw error;
  }
};

const createFrontendBootstrapPreview = ({
  current,
  frontendPlan,
  releaseId = /** @type {string | null} */ (null),
  now = new Date(),
  minimumFreeAfterBytes = /** @type {number | undefined} */ (undefined),
}) => {
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) {
    throw new Error("Frontend bootstrap preview now must be a valid Date.");
  }
  if (current.frontendLegacy !== true) {
    throw new Error("Frontend bootstrap is allowed only for the exact legacy active directory.");
  }
  const exactReleaseId = releaseId
    ? assertReleaseId(releaseId)
    : createReleaseId({ now, targetSha: current.backendRevision });
  if (!frontendPlan || frontendPlan.releaseId !== exactReleaseId) {
    throw new Error("Frontend bootstrap plan must match the exact release id.");
  }
  const disk = projectDiskBudget({
    freeBytes: current.freeBytes,
    estimatedBundleBytes: current.frontendSizeBytes,
    ...(minimumFreeAfterBytes === undefined ? {} : { minimumFreeAfterBytes }),
  });
  if (!disk.allowed) {
    throw new Error(
      `Insufficient disk for frontend bootstrap: projected=${disk.projectedFreeAfterBytes}, ` +
        `floor=${disk.minimumFreeAfterBytes}.`,
    );
  }
  const body = {
    schemaVersion: "gantt-bb-frontend-bootstrap-preview/v1",
    generatedAt: now.toISOString(),
    releaseId: exactReleaseId,
    current: {
      currentReleaseId: current.currentReleaseId,
      backendImageRef: current.backendImageRef,
      backendImageId: current.backendImageId,
      backendRevision: current.backendRevision,
      frontendResolvedPath: current.frontendResolvedPath,
      frontendTreeSha256: current.frontendTreeSha256,
      frontendSizeBytes: current.frontendSizeBytes,
      databaseSha256: current.databaseSha256,
      databaseManifestSha256: current.databaseManifestSha256,
      appliedMigrationsSha256: current.appliedMigrationsSha256,
    },
    frontendPlan,
    disk,
  };
  const previewSha256 = sha256Value({
    schemaVersion: body.schemaVersion,
    releaseId: body.releaseId,
    current: body.current,
    frontendPlan: body.frontendPlan,
    diskPolicy: {
      estimatedBundleBytes: body.disk.estimatedBundleBytes,
      minimumFreeAfterBytes: body.disk.minimumFreeAfterBytes,
    },
  });
  return {
    ...body,
    previewSha256,
    confirmation: `bootstrap:${exactReleaseId}:${previewSha256}`,
  };
};

const assertBootstrapCurrentMatchesPreview = (preview, current) => {
  const fields = [
    ["currentReleaseId", "currentReleaseId"],
    ["backendImageRef", "backendImageRef"],
    ["backendImageId", "backendImageId"],
    ["backendRevision", "backendRevision"],
    ["frontendResolvedPath", "frontendResolvedPath"],
    ["frontendTreeSha256", "frontendTreeSha256"],
    ["frontendSizeBytes", "frontendSizeBytes"],
    ["databaseSha256", "databaseSha256"],
    ["databaseManifestSha256", "databaseManifestSha256"],
    ["appliedMigrationsSha256", "appliedMigrationsSha256"],
  ];
  const drifted = fields.filter(([previewField, currentField]) => (
    preview.current[previewField] !== current[currentField]
  ));
  if (current.frontendLegacy !== true || drifted.length > 0) {
    throw new Error(
      `Frontend bootstrap preview drift detected: ${[
        ...(current.frontendLegacy === true ? [] : ["frontendLegacy"]),
        ...drifted.map(([field]) => field),
      ].join(", ")}.`,
    );
  }
};

const executeFrontendBootstrap = ({ adapter, preview, confirm }) => {
  const expected = `bootstrap:${preview.releaseId}:${preview.previewSha256}`;
  if (confirm !== expected || confirm !== preview.confirmation) {
    throw new Error(`Frontend bootstrap confirmation mismatch. Expected exact: ${expected}`);
  }
  for (const method of [
    "acquireLock",
    "releaseLock",
    "inspectRuntime",
    "getFrontendBootstrapPlan",
    "bootstrapFrontend",
    "writeBootstrapReceipt",
  ]) {
    assertAdapterMethod(adapter, method);
  }
  const lock = adapter.acquireLock({
    operationId: `bootstrap-${preview.releaseId}`,
    command: "deploy:bootstrap",
    startedAt: new Date().toISOString(),
  });
  let before = null;
  try {
    before = adapter.inspectRuntime({ releaseId: preview.releaseId });
    assertBootstrapCurrentMatchesPreview(preview, before);
    const disk = projectDiskBudget({
      freeBytes: before.freeBytes,
      estimatedBundleBytes: before.frontendSizeBytes,
      minimumFreeAfterBytes: preview.disk.minimumFreeAfterBytes,
    });
    if (!disk.allowed) {
      throw new Error(
        `Insufficient disk for frontend bootstrap under lock: projected=${disk.projectedFreeAfterBytes}, ` +
          `floor=${disk.minimumFreeAfterBytes}.`,
      );
    }
    const freshPlan = adapter.getFrontendBootstrapPlan({
      releaseId: preview.releaseId,
      inventory: before,
    });
    if (sha256Value(freshPlan) !== sha256Value(preview.frontendPlan)) {
      throw new Error("Frontend bootstrap filesystem plan drifted after preview.");
    }
    const result = adapter.bootstrapFrontend({ preview, before });
    const after = result.after;
    const mismatches = [];
    if (after.frontendLegacy !== false) mismatches.push("frontendLegacy");
    if (after.currentReleaseId !== preview.releaseId) mismatches.push("currentReleaseId");
    if (after.frontendTreeSha256 !== before.frontendTreeSha256) mismatches.push("frontendTreeSha256");
    for (const field of [
      "backendImageRef",
      "backendImageId",
      "backendRevision",
      "databaseSha256",
      "databaseManifestSha256",
      "appliedMigrationsSha256",
    ]) {
      if (after[field] !== before[field]) mismatches.push(field);
    }
    if (mismatches.length > 0 || result.healthStatus !== "ok") {
      throw new Error(`Frontend bootstrap authoritative read-back failed: ${mismatches.join(", ") || "health"}.`);
    }
    const receipt = {
      schemaVersion: "gantt-bb-frontend-bootstrap-receipt/v1",
      releaseId: preview.releaseId,
      previewSha256: preview.previewSha256,
      result: "bootstrapped",
      before,
      after,
      legacyRollbackPath: result.legacyRollbackPath,
      completedAt: new Date().toISOString(),
    };
    adapter.writeBootstrapReceipt(receipt);
    return { status: "bootstrapped", receipt };
  } catch (error) {
    try {
      adapter.writeBootstrapReceipt({
        schemaVersion: "gantt-bb-frontend-bootstrap-receipt/v1",
        releaseId: preview.releaseId,
        previewSha256: preview.previewSha256,
        result: "bootstrap_failed",
        before,
        reason: redactSensitiveText(error instanceof Error ? error.message : String(error)),
        completedAt: new Date().toISOString(),
      });
    } catch (receiptError) {
      if (error && typeof error === "object") {
        error.bootstrapReceiptError = redactSensitiveText(
          receiptError instanceof Error ? receiptError.message : String(receiptError),
        );
      }
    }
    throw error;
  } finally {
    adapter.releaseLock(lock);
  }
};

const buildCodeSwitchTarget = (manifest, direction) => {
  if (direction === "to-previous") {
    return {
      releaseId: manifest.previous.releaseId,
      backendImageRef: manifest.previous.backendImageRef,
      backendImageId: manifest.previous.backendImageId,
      backendRevision: manifest.previous.backendRevision,
      frontendPath: manifest.previous.frontendPath,
      frontendTreeSha256: manifest.previous.frontendTreeSha256,
    };
  }
  if (direction === "to-target") {
    return {
      releaseId: manifest.releaseId,
      backendImageRef: manifest.target.backendImageRef,
      backendImageId: manifest.target.backendImageId,
      backendRevision: manifest.target.gitSha,
      frontendPath: `frontend/${manifest.releaseId}`,
      frontendTreeSha256: manifest.target.frontendTreeSha256,
    };
  }
  throw new Error("Rollback direction must be to-previous or to-target.");
};

const buildRollbackPreviewIdentity = (preview) => ({
  schemaVersion: preview.schemaVersion,
  releaseId: preview.releaseId,
  direction: preview.direction,
  mode: preview.mode,
  current: preview.current,
  target: preview.target,
  capturedAt: preview.capturedAt,
  databaseBytesEqual: preview.databaseBytesEqual,
  databaseManifestEqual: preview.databaseManifestEqual,
  schemaCompatible: preview.schemaCompatible,
  postDeployWritesDetected: preview.postDeployWritesDetected,
  quarantineRequired: preview.quarantineRequired,
  snapshotSizeBytes: preview.snapshotSizeBytes,
  estimatedDurationMs: preview.estimatedDurationMs,
  targetEvidence: preview.targetEvidence,
  returnEvidence: preview.returnEvidence,
});

const createReleasePreview = ({
  manifest,
  current,
  state,
  mode = /** @type {string | null} */ (null),
  targetEvidence = /** @type {unknown} */ (null),
  returnEvidence = /** @type {unknown} */ (null),
  now = new Date(),
}) => {
  validateReleaseManifest(manifest);
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) throw new Error("Rollback preview now must be a valid Date.");
  const direction = ["stable", "active_observing"].includes(state)
    ? "to-previous"
    : state === "rolled_back"
      ? "to-target"
      : null;
  if (!direction) {
    throw new Error(`Release state ${state ?? "missing"} is not eligible for a code switch preview.`);
  }
  if (direction === "to-target" && !/^sha256:[0-9a-f]{64}$/.test(manifest.target.backendImageId ?? "")) {
    throw new Error("Return to target is blocked because the sealed target backend image ID is absent.");
  }
  if (direction === "to-target" && manifest.database.pendingBefore.length > 0) {
    throw new Error("Return to target is blocked because target-compatible migrations are not proven.");
  }
  if (direction === "to-target") {
    const returnEvidenceDrift = [];
    if (returnEvidence?.schemaVersion !== "gantt-bb-code-return-evidence/v1") returnEvidenceDrift.push("schemaVersion");
    if (returnEvidence?.releaseId !== manifest.releaseId) returnEvidenceDrift.push("releaseId");
    if (returnEvidence?.direction !== "to-previous") returnEvidenceDrift.push("direction");
    if (returnEvidence?.mode !== "code-only") returnEvidenceDrift.push("mode");
    if (returnEvidence?.result !== "rolled_back") returnEvidenceDrift.push("result");
    if (!/^[0-9a-f]{64}$/.test(returnEvidence?.receiptSha256 ?? "")) returnEvidenceDrift.push("receiptSha256");
    for (const field of ["databaseSha256", "databaseManifestSha256", "appliedMigrationsSha256"]) {
      if (returnEvidence?.[field] !== current[field]) returnEvidenceDrift.push(field);
    }
    if (returnEvidenceDrift.length > 0) {
      throw new Error(`Return to target lacks exact prior code-only rollback evidence: ${returnEvidenceDrift.join(", ")}.`);
    }
  }
  const schemaCompatible = current.appliedMigrationsSha256 === manifest.database.appliedMigrationsSha256;
  const selectedMode = mode ?? (schemaCompatible ? "code-only" : "full");
  if (!new Set(["code-only", "full"]).has(selectedMode)) {
    throw new Error("Rollback mode must be code-only or full.");
  }
  if (selectedMode === "code-only" && !schemaCompatible) {
    throw new Error("Code-only rollback is blocked because current DB migration digest is incompatible.");
  }
  if (direction === "to-target" && selectedMode !== "code-only") {
    throw new Error("Return to target supports code-only mode only.");
  }
  const expectedCurrent = {
    ...(direction === "to-previous"
    ? {
        releaseId: manifest.releaseId,
        backendImageRef: manifest.target.backendImageRef,
        backendImageId: manifest.target.backendImageId,
        backendRevision: manifest.target.gitSha,
        frontendPath: `frontend/${manifest.releaseId}`,
        frontendTreeSha256: manifest.target.frontendTreeSha256,
      }
    : {
        releaseId: manifest.previous.releaseId,
        backendImageRef: manifest.previous.backendImageRef,
        backendImageId: manifest.previous.backendImageId,
        backendRevision: manifest.previous.backendRevision,
        frontendPath: manifest.previous.frontendPath,
        frontendTreeSha256: manifest.previous.frontendTreeSha256,
      }),
    composeProject: manifest.runtime.composeProject,
    dataVolume: manifest.runtime.dataVolume,
    composeFileSha256: manifest.runtime.composeFileSha256,
  };
  const currentRuntime = {
    releaseId: current.currentReleaseId,
    backendImageRef: current.backendImageRef,
    backendImageId: current.backendImageId,
    backendRevision: current.backendRevision,
    frontendPath: current.frontendPath,
    frontendTreeSha256: current.frontendTreeSha256,
    composeProject: current.composeProject,
    dataVolume: current.dataVolume,
    composeFileSha256: current.composeFileSha256,
  };
  const runtimeDrift = Object.entries(expectedCurrent)
    .filter(([, expected]) => expected !== undefined)
    .filter(([field, expected]) => currentRuntime[field] !== expected)
    .map(([field]) => field);
  if (runtimeDrift.length > 0) {
    throw new Error(`Release state/runtime mismatch for ${direction}: ${runtimeDrift.join(", ")}.`);
  }
  const codeTarget = buildCodeSwitchTarget(manifest, direction);
  const databaseBytesEqual = current.databaseSha256 === manifest.database.sha256;
  const databaseManifestEqual =
    current.databaseManifestSha256 === manifest.database.logicalManifestSha256;
  const previewBody = {
    schemaVersion: "gantt-bb-rollback-preview/v1",
    generatedAt: now.toISOString(),
    releaseId: manifest.releaseId,
    direction,
    mode: selectedMode,
    current: {
      releaseId: current.currentReleaseId,
      backendImageRef: current.backendImageRef,
      backendImageId: current.backendImageId,
      backendRevision: current.backendRevision,
      frontendPath: current.frontendPath,
      frontendTreeSha256: current.frontendTreeSha256,
      composeProject: current.composeProject,
      dataVolume: current.dataVolume,
      composeFileSha256: current.composeFileSha256,
      databaseSha256: current.databaseSha256,
      databaseManifestSha256: current.databaseManifestSha256,
      appliedMigrationsSha256: current.appliedMigrationsSha256,
    },
    target: {
      ...codeTarget,
      databaseSha256: selectedMode === "full" ? manifest.database.sha256 : current.databaseSha256,
      databaseManifestSha256: selectedMode === "full"
        ? manifest.database.logicalManifestSha256
        : current.databaseManifestSha256,
      appliedMigrationsSha256: selectedMode === "full"
        ? manifest.database.appliedMigrationsSha256
        : current.appliedMigrationsSha256,
    },
    capturedAt: manifest.capturedAt,
    dataLossWindowMs: Math.max(0, now.getTime() - Date.parse(manifest.capturedAt)),
    databaseBytesEqual,
    databaseManifestEqual,
    schemaCompatible,
    postDeployWritesDetected: !databaseBytesEqual || !databaseManifestEqual,
    quarantineRequired: selectedMode === "full",
    snapshotSizeBytes: manifest.database.sizeBytes,
    estimatedDurationMs: selectedMode === "full"
      ? Math.max(60_000, Math.ceil(manifest.database.sizeBytes / (20 * 1024 ** 2)) * 1000 + 60_000)
      : 60_000,
    targetEvidence,
    returnEvidence,
  };
  const previewSha256 = sha256Value(buildRollbackPreviewIdentity(previewBody));
  return {
    ...previewBody,
    previewSha256,
    confirmation: createRollbackConfirmation(selectedMode, manifest.releaseId, previewSha256, direction),
  };
};

const assertCurrentMatchesPreview = (preview, current) => {
  const expected = preview.current;
  const fields = [
    ["releaseId", "currentReleaseId"],
    ["backendImageRef", "backendImageRef"],
    ["backendImageId", "backendImageId"],
    ["backendRevision", "backendRevision"],
    ["frontendPath", "frontendPath"],
    ["frontendTreeSha256", "frontendTreeSha256"],
    ["composeProject", "composeProject"],
    ["dataVolume", "dataVolume"],
    ["composeFileSha256", "composeFileSha256"],
    ["databaseSha256", "databaseSha256"],
    ["databaseManifestSha256", "databaseManifestSha256"],
    ["appliedMigrationsSha256", "appliedMigrationsSha256"],
  ];
  const drifted = fields.filter(([previewField, currentField]) => expected[previewField] !== current[currentField]);
  if (drifted.length > 0) {
    throw new Error(`Rollback preview drift detected: ${drifted.map(([field]) => field).join(", ")}.`);
  }
};

const assertRollbackReadBack = ({ preview, before, after }) => {
  const target = preview.target;
  const mismatches = [];
  const expectedRuntime = [
    ["currentReleaseId", target.releaseId],
    ["backendImageRef", target.backendImageRef],
    ["backendImageId", target.backendImageId],
    ["backendRevision", target.backendRevision],
    ["frontendPath", target.frontendPath],
    ["frontendTreeSha256", target.frontendTreeSha256],
    ["composeProject", preview.current.composeProject],
    ["dataVolume", preview.current.dataVolume],
    ["composeFileSha256", preview.current.composeFileSha256],
  ];
  for (const [field, expected] of expectedRuntime) {
    if (after[field] !== expected) mismatches.push(field);
  }
  if (preview.mode === "code-only") {
    for (const field of ["databaseSha256", "databaseManifestSha256", "appliedMigrationsSha256"]) {
      if (after[field] !== before[field]) mismatches.push(`code-only:${field}`);
    }
  } else {
    const expectedDatabase = [
      ["databaseSha256", target.databaseSha256],
      ["databaseManifestSha256", target.databaseManifestSha256],
      ["appliedMigrationsSha256", target.appliedMigrationsSha256],
    ];
    for (const [field, expected] of expectedDatabase) {
      if (after[field] !== expected) mismatches.push(`full:${field}`);
    }
  }
  if (after.healthStatus && after.healthStatus !== "ok") mismatches.push("healthStatus");
  if (mismatches.length > 0) {
    throw new Error(`Rollback authoritative read-back failed: ${mismatches.join(", ")}.`);
  }
};

const createDeployRecoveryPreview = ({ manifest, current, now }) => {
  validateReleaseManifest(manifest);
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) {
    throw new Error("Deploy recovery preview now must be a valid Date.");
  }
  const runtimeDrift = ["composeProject", "dataVolume", "composeFileSha256"]
    .filter((field) => current[field] !== manifest.runtime[field]);
  if (runtimeDrift.length > 0) {
    throw new Error(`Deploy recovery runtime drift detected: ${runtimeDrift.join(", ")}.`);
  }
  if (current.appliedMigrationsSha256 !== manifest.database.appliedMigrationsSha256) {
    throw new Error("Deploy code recovery is blocked because current DB migrations are incompatible with previous code.");
  }
  const currentIdentity = {
    releaseId: current.currentReleaseId,
    backendImageRef: current.backendImageRef,
    backendImageId: current.backendImageId,
    backendRevision: current.backendRevision,
    frontendPath: current.frontendPath,
    frontendTreeSha256: current.frontendTreeSha256,
    composeProject: current.composeProject,
    dataVolume: current.dataVolume,
    composeFileSha256: current.composeFileSha256,
    databaseSha256: current.databaseSha256,
    databaseManifestSha256: current.databaseManifestSha256,
    appliedMigrationsSha256: current.appliedMigrationsSha256,
  };
  const target = {
    releaseId: manifest.previous.releaseId,
    backendImageRef: manifest.previous.backendImageRef,
    backendImageId: manifest.previous.backendImageId,
    backendRevision: manifest.previous.backendRevision,
    frontendPath: manifest.previous.frontendPath,
    frontendTreeSha256: manifest.previous.frontendTreeSha256,
    databaseSha256: current.databaseSha256,
    databaseManifestSha256: current.databaseManifestSha256,
    appliedMigrationsSha256: current.appliedMigrationsSha256,
  };
  const identity = {
    schemaVersion: "gantt-bb-deploy-recovery-preview/v1",
    releaseId: manifest.releaseId,
    direction: "to-previous",
    mode: "code-only",
    current: currentIdentity,
    target,
  };
  const previewSha256 = sha256Value(identity);
  return {
    ...identity,
    generatedAt: now.toISOString(),
    previewSha256,
    confirmation: createRollbackConfirmation("code-only", manifest.releaseId, previewSha256, "to-previous"),
    dataLossWindowMs: Math.max(0, now.getTime() - Date.parse(manifest.capturedAt)),
  };
};

const executeRollback = ({ adapter, manifest, preview, confirm }) => {
  const rollbackStartedAtMs = Date.now();
  const rollbackStartedAt = new Date(rollbackStartedAtMs).toISOString();
  validateReleaseManifest(manifest);
  if (preview.releaseId !== manifest.releaseId) throw new Error("Rollback preview release id mismatch.");
  if (!new Set(["to-previous", "to-target"]).has(preview.direction)) {
    throw new Error("Rollback preview direction is invalid.");
  }
  if (preview.direction === "to-target" && preview.mode !== "code-only") {
    throw new Error("Return to target supports code-only mode only.");
  }
  if (preview.direction === "to-target" && manifest.database.pendingBefore.length > 0) {
    throw new Error("Return to target is blocked because target-compatible migrations are not proven.");
  }
  const expectedCodeTarget = buildCodeSwitchTarget(manifest, preview.direction);
  const expectedDatabaseTarget = preview.mode === "full"
    ? {
        databaseSha256: manifest.database.sha256,
        databaseManifestSha256: manifest.database.logicalManifestSha256,
        appliedMigrationsSha256: manifest.database.appliedMigrationsSha256,
      }
    : {
        databaseSha256: preview.current.databaseSha256,
        databaseManifestSha256: preview.current.databaseManifestSha256,
        appliedMigrationsSha256: preview.current.appliedMigrationsSha256,
      };
  const targetDrift = Object.entries({ ...expectedCodeTarget, ...expectedDatabaseTarget })
    .filter(([field, expected]) => preview.target?.[field] !== expected)
    .map(([field]) => field);
  if (targetDrift.length > 0) {
    throw new Error(`Rollback preview target drifted from the sealed manifest: ${targetDrift.join(", ")}.`);
  }
  if (sha256Value(buildRollbackPreviewIdentity(preview)) !== preview.previewSha256) {
    throw new Error("Rollback preview body drifted from its immutable digest.");
  }
  const expectedConfirmation = createRollbackConfirmation(
    preview.mode,
    preview.releaseId,
    preview.previewSha256,
    preview.direction,
  );
  if (confirm !== expectedConfirmation || confirm !== preview.confirmation) {
    throw new Error(`Rollback confirmation mismatch. Expected exact: ${expectedConfirmation}`);
  }
  for (const method of [
    "acquireLock",
    "releaseLock",
    "getState",
    "inspectRuntime",
    "transitionState",
    "enableMaintenance",
    "stopBackend",
    "activateBackend",
    "switchFrontend",
    "readBack",
    "disableMaintenance",
    "writeReceipt",
    "recoverCurrent",
    "ensureRollbackTarget",
  ]) {
    assertAdapterMethod(adapter, method);
  }
  if (preview.mode === "full") {
    for (const method of [
      "prepareRestoreCandidate",
      "assertWriterStopped",
      "createQuarantine",
      "finalizeRestoreStorage",
      "restoreDatabase",
    ]) {
      assertAdapterMethod(adapter, method);
    }
  }

  const lock = adapter.acquireLock({
    operationId: `rollback-${manifest.releaseId}-${preview.previewSha256.slice(0, 12)}`,
    command: `deploy:rollback:${preview.mode}`,
    startedAt: new Date().toISOString(),
  });
  let before = null;
  let maintenanceEnabled = false;
  let rollbackStarted = false;
  let runtimeMutationStarted = false;
  try {
    before = adapter.inspectRuntime({ releaseId: manifest.releaseId });
    assertCurrentMatchesPreview(preview, before);
    const currentState = adapter.getState?.(manifest.releaseId);
    const expectedState = preview.direction === "to-target" ? "rolled_back" : new Set(["stable", "active_observing"]);
    if (
      (typeof expectedState === "string" && currentState !== expectedState)
      || (expectedState instanceof Set && !expectedState.has(currentState))
    ) {
      throw new Error(`Rollback state drift detected: preview=${preview.direction}, current=${currentState ?? "missing"}.`);
    }
    adapter.ensureRollbackTarget({ manifest, preview });
    adapter.transitionState({
      releaseId: manifest.releaseId,
      expectedFrom: currentState,
      to: "rollback_previewed",
      evidence: { previewSha256: preview.previewSha256, direction: preview.direction },
    });
    adapter.transitionState({
      releaseId: manifest.releaseId,
      expectedFrom: "rollback_previewed",
      to: "rollback_in_progress",
      evidence: { mode: preview.mode, direction: preview.direction },
    });
    rollbackStarted = true;

    if (preview.mode === "full") {
      adapter.prepareRestoreCandidate({ manifest, preview });
    }
    adapter.enableMaintenance({ manifest, preview });
    maintenanceEnabled = true;
    runtimeMutationStarted = true;
    adapter.stopBackend({ manifest, preview });
    const stoppedBefore = adapter.inspectRuntime({ releaseId: manifest.releaseId });
    assertCurrentMatchesPreview(preview, stoppedBefore);
    before = stoppedBefore;
    if (preview.mode === "full") {
      adapter.assertWriterStopped({ manifest, preview });
      adapter.createQuarantine({ manifest, preview, before });
      adapter.restoreDatabase({ manifest, preview });
    }
    adapter.activateBackend({
      imageRef: preview.target.backendImageRef,
      imageId: preview.target.backendImageId,
      revision: preview.target.backendRevision,
      runtime: manifest.runtime,
      releaseId: manifest.releaseId,
    });
    adapter.switchFrontend({
      releaseId: preview.target.releaseId,
      frontendPath: preview.target.frontendPath,
      frontendTreeSha256: preview.target.frontendTreeSha256,
    });
    const after = adapter.readBack({ manifest, preview });
    assertRollbackReadBack({ preview, before, after });
    if (preview.mode === "full") {
      adapter.finalizeRestoreStorage({ manifest, preview, after });
    }
    adapter.disableMaintenance({ manifest, preview });
    maintenanceEnabled = false;
    const receipt = {
      schemaVersion: "gantt-bb-rollback-receipt/v1",
      releaseId: manifest.releaseId,
      direction: preview.direction,
      mode: preview.mode,
      previewSha256: preview.previewSha256,
      before,
      after,
      result: preview.direction === "to-target" ? "returned_to_target" : "rolled_back",
      startedAt: rollbackStartedAt,
      completedAt: new Date().toISOString(),
      durationMs: Date.now() - rollbackStartedAtMs,
      dataLossWindowMs: preview.dataLossWindowMs,
    };
    adapter.writeReceipt(receipt);
    adapter.transitionState({
      releaseId: manifest.releaseId,
      expectedFrom: "rollback_in_progress",
      to: preview.direction === "to-target" ? "stable" : "rolled_back",
      evidence: {
        receiptSha256: sha256Value(receipt),
        direction: preview.direction,
        mode: preview.mode,
        databaseSha256: after.databaseSha256,
        databaseManifestSha256: after.databaseManifestSha256,
        appliedMigrationsSha256: after.appliedMigrationsSha256,
      },
    });
    return { status: preview.direction === "to-target" ? "stable" : "rolled_back", receipt };
  } catch (error) {
    if (!rollbackStarted) throw error;
    let recovery = { verified: false };
    if (!runtimeMutationStarted) {
      try {
        const unchanged = adapter.inspectRuntime({ releaseId: manifest.releaseId });
        assertCurrentMatchesPreview(preview, unchanged);
        recovery = { verified: true, reason: "runtime_not_mutated", after: unchanged };
      } catch (readBackError) {
        recovery = {
          verified: false,
          error: redactSensitiveText(
            readBackError instanceof Error ? readBackError.message : String(readBackError),
          ),
        };
      }
    } else {
      try {
        recovery = adapter.recoverCurrent({ manifest, preview, before, error });
      } catch (recoveryError) {
        recovery = {
          verified: false,
          error: redactSensitiveText(recoveryError instanceof Error ? recoveryError.message : String(recoveryError)),
        };
      }
    }
    if (maintenanceEnabled && recovery.verified === true) {
      try {
        adapter.disableMaintenance({ manifest, preview, recovery });
        maintenanceEnabled = false;
      } catch (maintenanceError) {
        recovery.maintenanceReleaseError = redactSensitiveText(
          maintenanceError instanceof Error ? maintenanceError.message : String(maintenanceError),
        );
      }
    }
    const failureReceipt = {
      schemaVersion: "gantt-bb-rollback-receipt/v1",
      releaseId: manifest.releaseId,
      direction: preview.direction,
      mode: preview.mode,
      previewSha256: preview.previewSha256,
      before,
      result: "rollback_failed",
      recovery,
      maintenanceHeld: maintenanceEnabled,
      reason: redactSensitiveText(error instanceof Error ? error.message : String(error)),
      startedAt: rollbackStartedAt,
      completedAt: new Date().toISOString(),
      durationMs: Date.now() - rollbackStartedAtMs,
    };
    const evidenceErrors = [];
    try {
      adapter.writeReceipt(failureReceipt);
    } catch (receiptError) {
      evidenceErrors.push(
        `failure receipt: ${redactSensitiveText(receiptError instanceof Error ? receiptError.message : String(receiptError))}`,
      );
    }
    try {
      adapter.transitionState({
        releaseId: manifest.releaseId,
        expectedFrom: "rollback_in_progress",
        to: "rollback_failed",
        evidence: {
          receiptSha256: sha256Value(failureReceipt),
          recoveryVerified: recovery.verified === true,
          maintenanceHeld: maintenanceEnabled,
        },
      });
    } catch (transitionError) {
      evidenceErrors.push(
        `rollback_failed transition: ${redactSensitiveText(transitionError instanceof Error ? transitionError.message : String(transitionError))}`,
      );
    }
    if (evidenceErrors.length > 0 && error && typeof error === "object") {
      error.releaseEvidenceErrors = evidenceErrors;
    }
    throw error;
  } finally {
    adapter.releaseLock(lock);
  }
};

const applyRetentionPlan = ({ adapter, plan, confirm, rebuildPlan }) => {
  const expectedConfirmation = createRetentionConfirmation(plan.planSha256);
  if (confirm !== expectedConfirmation) {
    throw new Error(`Retention confirmation mismatch. Expected exact: ${expectedConfirmation}`);
  }
  for (const method of [
    "acquireLock",
    "releaseLock",
    "getStatus",
    "preflightRetentionDelete",
    "deleteExactPaths",
    "readBackRetention",
    "writeRetentionReceipt",
  ]) {
    assertAdapterMethod(adapter, method);
  }
  const lock = adapter.acquireLock({
    operationId: `retention-${plan.planSha256.slice(0, 12)}`,
    command: "deploy:retention:apply",
    startedAt: new Date().toISOString(),
  });
  try {
    const freshStatus = adapter.getStatus();
    const freshPlan = rebuildPlan(freshStatus.bundles, freshStatus);
    if (freshPlan.planSha256 !== plan.planSha256) {
      throw new Error("Retention plan drift detected; generate a new preview before apply.");
    }
    if (plan.deleteSet.length > 0) {
      adapter.preflightRetentionDelete({ deleteSet: plan.deleteSet });
    }
    for (const entry of plan.deleteSet) {
      adapter.deleteExactPaths(entry);
    }
    const readBack = adapter.readBackRetention({ plan });
    const absent = new Set(readBack.absentReleaseIds ?? []);
    const missingAbsenceProof = plan.deleteSet.filter((entry) => !absent.has(entry.releaseId));
    if (missingAbsenceProof.length > 0) {
      throw new Error(
        `Retention absence read-back failed: ${missingAbsenceProof.map((entry) => entry.releaseId).join(", ")}.`,
      );
    }
    const preserved = new Set(readBack.protectedReleaseIds ?? []);
    const missingProtected = plan.protectedSet.filter((entry) => !preserved.has(entry.releaseId));
    if (missingProtected.length > 0) {
      throw new Error(
        `Retention protected read-back failed: ${missingProtected.map((entry) => entry.releaseId).join(", ")}.`,
      );
    }
    const result = {
      status: "pruned",
      planSha256: plan.planSha256,
      deletedReleaseIds: plan.deleteSet.map((entry) => entry.releaseId),
      readBack,
    };
    adapter.writeRetentionReceipt({
      schemaVersion: "gantt-bb-retention-receipt/v1",
      result: "pruned",
      planSha256: plan.planSha256,
      deleteSet: plan.deleteSet,
      protectedSet: plan.protectedSet,
      readBack,
      completedAt: new Date().toISOString(),
    });
    return result;
  } finally {
    adapter.releaseLock(lock);
  }
};

const previewRetention = ({ bundles, now, currentReleaseId, previousReleaseId }) => {
  const plan = buildRetentionPlan({ bundles, now, currentReleaseId, previousReleaseId });
  return { ...plan, confirmation: createRetentionConfirmation(plan.planSha256) };
};

const printReleaseUsage = () => {
  console.log("Usage:");
  console.log("  npm run deploy:status");
  console.log("  npm run deploy:bootstrap");
  console.log("  npm run deploy:bootstrap -- --release-id <id> --confirm bootstrap:<id>:<sha256>");
  console.log("  npm run deploy:rollback -- --release-id previous");
  console.log("  npm run deploy:rollback -- --release-id <id> --mode code-only --confirm code-rollback:<id>:<sha256>");
  console.log("  npm run deploy:rollback -- --release-id <id> --mode full --confirm rollback:<id>:<sha256>");
  console.log("  npm run deploy:retention -- --dry-run");
  console.log("  npm run deploy:retention -- --apply --confirm prune:<sha256>");
  console.log("  npm run deploy:hold -- --release-id <id> --confirm hold:<id>");
  console.log("  npm run deploy:hold -- --release-id <id> --release --confirm unhold:<id>");
};

const assertMainSource = (runtime) => {
  const branch = runtime.runLocal({
    command: "git",
    commandArgs: ["branch", "--show-current"],
    mutating: false,
    executeInDryRun: true,
  }).stdout.trim();
  if (branch !== "main") {
    throw new Error(`Production release commands are allowed only from main; current branch=${branch || "empty"}.`);
  }
  const dirty = runtime.runLocal({
    command: "git",
    commandArgs: ["status", "--porcelain"],
    mutating: false,
    executeInDryRun: true,
  }).stdout.trim();
  if (dirty) throw new Error("Production release commands require a clean main working tree.");
  runtime.runLocal({
    command: "git",
    commandArgs: ["fetch", "origin", "main"],
    mutating: false,
    executeInDryRun: true,
  });
  const head = runtime.runLocal({
    command: "git",
    commandArgs: ["rev-parse", "HEAD"],
    mutating: false,
    executeInDryRun: true,
  }).stdout.trim();
  const originMain = runtime.runLocal({
    command: "git",
    commandArgs: ["rev-parse", "origin/main"],
    mutating: false,
    executeInDryRun: true,
  }).stdout.trim();
  if (!/^[0-9a-f]{40}$/.test(head) || head !== originMain) {
    throw new Error("Production release commands require exact synchronized main.");
  }
  return head;
};

const emitResult = (result, json) => {
  const output = JSON.stringify(result, null, json ? 0 : 2);
  process.stdout.write(`${output}\n`);
};

const runReleaseCli = async (argv = process.argv.slice(2)) => {
  const parsed = parseReleaseArgs(argv);
  if (parsed.help || !parsed.command) {
    printReleaseUsage();
    return null;
  }
  if (parsed.command === "prepare") {
    throw new Error("Use npm run deploy:prepare -- --label <safe-label> so build and artifact gates stay canonical.");
  }
  const [{ createRuntime, resolveConfig, resolveRepoRoot }, { createProductionReleaseAdapter }] = await Promise.all([
    import("./deploy-agent.mjs"),
    import("./release-production-adapter.mjs"),
  ]);
  const config = resolveConfig(process.env);
  const repoRoot = resolveRepoRoot();
  const runtime = createRuntime({
    args: { dryRun: parsed.dryRun, fromStep: 1, toStep: 2, releaseId: parsed.releaseId },
    repoRoot,
    config,
    logger: console.log,
  });
  const sourceSha = assertMainSource(runtime);
  config.maintenanceImageRef = `${config.backendImageRepository}:${sourceSha}`;
  const adapter = createProductionReleaseAdapter({ runtime, config });

  if (parsed.command === "status") {
    const result = adapter.getStatus();
    emitResult(result, parsed.json);
    return result;
  }

  if (parsed.command === "bootstrap") {
    if (parsed.confirm && !parsed.releaseId) {
      throw new Error("Frontend bootstrap execute requires the exact --release-id printed by preview.");
    }
    const probeReleaseId = parsed.releaseId ?? "20000101T000000Z-000000000000";
    const current = adapter.inspectRuntime({ releaseId: probeReleaseId });
    const previewReleaseId = parsed.releaseId
      ?? createReleaseId({ now: new Date(), targetSha: current.backendRevision });
    const frontendPlan = adapter.getFrontendBootstrapPlan({
      releaseId: previewReleaseId,
      inventory: current,
    });
    const preview = createFrontendBootstrapPreview({
      current,
      frontendPlan,
      releaseId: previewReleaseId,
      now: new Date(),
    });
    if (parsed.previewOnly) {
      emitResult(preview, parsed.json);
      return preview;
    }
    const result = executeFrontendBootstrap({ adapter, preview, confirm: parsed.confirm });
    emitResult(result, parsed.json);
    return result;
  }

  if (parsed.command === "rollback") {
    if (!parsed.releaseId) throw new Error("Rollback requires --release-id previous or an exact release id.");
    const status = adapter.getStatus();
    const releaseId = parsed.releaseId === "previous" ? status.currentReleaseId : parsed.releaseId;
    if (releaseId === "previous" || !releaseId) {
      throw new Error("Cannot resolve previous rollback point from current managed runtime.");
    }
    const manifest = adapter.getManifest(releaseId);
    const current = adapter.inspectRuntime({ releaseId });
    const state = adapter.getState(releaseId);
    const returnEvidence = state === "rolled_back"
      ? adapter.getReturnEvidence({ manifest, current })
      : null;
    const targetProbe = createReleasePreview({
      manifest,
      current,
      state,
      mode: parsed.mode,
      returnEvidence,
      now: new Date(),
    });
    const targetEvidence = adapter.inspectRollbackTarget({ manifest, preview: targetProbe });
    const preview = createReleasePreview({
      manifest,
      current,
      state,
      mode: parsed.mode,
      targetEvidence,
      returnEvidence,
      now: new Date(),
    });
    if (parsed.previewOnly) {
      emitResult(preview, parsed.json);
      return preview;
    }
    if (parsed.releaseId === "previous") {
      throw new Error("Rollback execute requires the exact release id printed by preview, not the alias previous.");
    }
    const result = executeRollback({ adapter, manifest, preview, confirm: parsed.confirm });
    emitResult(result, parsed.json);
    return result;
  }

  if (parsed.command === "retention") {
    const status = adapter.getStatus();
    const buildPlan = (bundles, context = status) => buildRetentionPlan({
      bundles,
      now: new Date(),
      currentReleaseId: context.currentReleaseId,
      previousReleaseId: context.previousReleaseId,
    });
    const plan = {
      ...buildPlan(status.bundles),
    };
    plan.confirmation = createRetentionConfirmation(plan.planSha256);
    if (!parsed.apply) {
      emitResult(plan, parsed.json);
      return plan;
    }
    const result = applyRetentionPlan({
      adapter,
      plan,
      confirm: parsed.confirm,
      rebuildPlan: buildPlan,
    });
    emitResult(result, parsed.json);
    return result;
  }

  if (parsed.command === "hold") {
    if (!parsed.releaseId) throw new Error("Hold requires an exact --release-id.");
    const expected = `${parsed.release ? "unhold" : "hold"}:${parsed.releaseId}`;
    if (parsed.confirm !== expected) throw new Error(`Hold confirmation mismatch. Expected exact: ${expected}`);
    const lock = adapter.acquireLock({
      operationId: `${parsed.release ? "unhold" : "hold"}-${parsed.releaseId}`,
      command: parsed.release ? "deploy:hold:release" : "deploy:hold",
      startedAt: new Date().toISOString(),
    });
    try {
      const result = adapter.setManualHold({ releaseId: parsed.releaseId, hold: !parsed.release });
      emitResult(result, parsed.json);
      return result;
    } finally {
      adapter.releaseLock(lock);
    }
  }

  throw new Error(`Unsupported release command: ${parsed.command}`);
};

const createDeployReleaseController = ({ adapter, dryRun = false, logger = () => {}, now = () => new Date(), minimumFreeAfterBytes = undefined }) => {
  let context = null;

  if (dryRun) {
    return {
      prepare: ({ target }) => {
        const releaseId = createReleaseId({ now: now(), targetSha: target.gitSha });
        context = { releaseId, status: "prepared", target };
        logger(`[release-agent] [DRY-RUN] prepare rollback point ${releaseId}.`);
        return context;
      },
      resume: ({ releaseId, targetSha, frontendTreeSha256 }) => {
        context = { releaseId, status: "backend_active", target: { gitSha: targetSha, frontendTreeSha256 } };
        logger(`[release-agent] [DRY-RUN] resume ${releaseId}.`);
        return context;
      },
      backendActivated: () => { context.status = "backend_active"; },
      stageTargetFrontend: () => ({ status: "staged" }),
      frontendActivated: () => { context.status = "frontend_active"; },
      finalize: () => ({ status: "stable", releaseId: context.releaseId, dryRun: true }),
      pause: () => {},
      recoverAfterFailure: () => ({ status: "dry_run_no_mutation" }),
    };
  }

  const requireContext = () => {
    if (!context) throw new Error("Deploy release controller has no prepared or resumed release context.");
    return context;
  };
  const releaseHeldLock = () => {
    if (context?.lock) {
      adapter.releaseLock(context.lock);
      context.lock = null;
    }
  };

  const prepare = ({ target }) => {
    const prepared = prepareReleasePoint({ adapter, target, now: now(), minimumFreeAfterBytes });
    context = { ...prepared, target: prepared.manifest.target };
    return { ...prepared, target: prepared.manifest.target };
  };

  const resume = ({ releaseId, targetSha, frontendTreeSha256 }) => {
    const manifest = adapter.getManifest(releaseId);
    if (manifest.target.gitSha !== targetSha) {
      throw new Error(`Resume target SHA drift: ${targetSha} != ${manifest.target.gitSha}.`);
    }
    const expectedSourceTreeSha256 = manifest.target.frontendSourceTreeSha256
      ?? manifest.target.frontendTreeSha256;
    if (expectedSourceTreeSha256 !== frontendTreeSha256) {
      throw new Error("Resume frontend source tree digest drifted from the sealed release manifest.");
    }
    const status = adapter.getState(releaseId);
    if (!new Set(["prepared", "migration_ready", "backend_active"]).has(status)) {
      throw new Error(`Release ${releaseId} cannot resume deploy from state ${status}.`);
    }
    const lock = adapter.acquireLock({
      operationId: `resume-${releaseId}`,
      command: "deploy:agent:resume",
      startedAt: now().toISOString(),
    });
    let targetImageId = null;
    if (status === "backend_active") {
      try {
        const runtime = adapter.inspectRuntime({ releaseId });
        if (
          runtime.backendImageRef !== manifest.target.backendImageRef
          || runtime.backendImageId !== manifest.target.backendImageId
          || runtime.backendRevision !== manifest.target.gitSha
        ) {
          throw new Error("Resume backend runtime drifted from the sealed target release.");
        }
        targetImageId = runtime.backendImageId;
      } catch (error) {
        adapter.releaseLock(lock);
        throw error;
      }
    }
    context = {
      releaseId,
      manifest,
      manifestSha256: sha256Value(manifest),
      status,
      lock,
      target: manifest.target,
      targetImageId,
    };
    return context;
  };

  const backendActivated = (evidence = {}) => {
    const active = requireContext();
    if (evidence.imageId !== undefined && !/^sha256:[0-9a-f]{64}$/.test(evidence.imageId)) {
      throw new Error("Backend activation evidence requires a content-addressed image ID.");
    }
    if (evidence.imageId && active.target.backendImageId && evidence.imageId !== active.target.backendImageId) {
      throw new Error("Backend activation image ID drifted from the sealed release manifest.");
    }
    if (evidence.imageId) active.targetImageId = evidence.imageId;
    if (active.status === "backend_active") {
      return { status: active.status, imageId: active.targetImageId ?? null };
    }
    const expectedFrom = active.status === "migration_ready" ? "migration_ready" : "prepared";
    adapter.transitionState({
      releaseId: active.releaseId,
      expectedFrom,
      to: "backend_active",
      evidence: {
        backendImageRef: active.target.backendImageRef,
        backendImageId: active.targetImageId ?? null,
      },
    });
    active.status = "backend_active";
    return { status: active.status };
  };

  const stageTargetFrontend = (input) => {
    const active = requireContext();
    if (input.releaseId !== active.releaseId) throw new Error("Frontend staging release id drifted.");
    if (input.expectedTreeSha256 !== active.target.frontendTreeSha256) {
      throw new Error("Frontend staging digest drifted from the sealed release manifest.");
    }
    if (active.target.frontendSourceTreeSha256) {
      const sourceManifest = validateFrontendTreeManifest(input.sourceManifest, "sourceManifest");
      if (sourceManifest.treeSha256 !== active.target.frontendSourceTreeSha256) {
        throw new Error("Frontend staging source digest drifted from the sealed release manifest.");
      }
    }
    return adapter.stageTargetFrontend(input);
  };

  const frontendActivated = () => {
    const active = requireContext();
    adapter.transitionState({
      releaseId: active.releaseId,
      expectedFrom: "backend_active",
      to: "frontend_active",
      evidence: { frontendTreeSha256: active.target.frontendTreeSha256 },
    });
    active.status = "frontend_active";
    return { status: active.status };
  };

  const finalize = () => {
    const active = requireContext();
    if (!active.targetImageId) {
      throw new Error("Deploy finalize requires the exact activated backend image ID.");
    }
    adapter.transitionState({
      releaseId: active.releaseId,
      expectedFrom: "frontend_active",
      to: "active_observing",
      evidence: { verificationStartedAt: now().toISOString() },
    });
    active.status = "active_observing";
    const readBack = adapter.verifyDeployment({
      manifest: active.manifest,
      targetImageId: active.targetImageId,
    });
    const receipt = {
      schemaVersion: "gantt-bb-deploy-receipt/v1",
      releaseId: active.releaseId,
      result: "stable",
      readBack,
      completedAt: now().toISOString(),
    };
    adapter.writeReceipt(receipt);
    adapter.transitionState({
      releaseId: active.releaseId,
      expectedFrom: "active_observing",
      to: "stable",
      evidence: { receiptSha256: sha256Value(receipt) },
    });
    active.status = "stable";
    releaseHeldLock();
    return { status: "stable", releaseId: active.releaseId, readBack };
  };

  const pause = ({ reason } = {}) => {
    const active = requireContext();
    releaseHeldLock();
    return { releaseId: active.releaseId, status: active.status, reason: reason ?? null };
  };

  const recoverAfterFailure = ({ error }) => {
    const active = requireContext();
    let maintenanceEnabled = false;
    try {
      const current = adapter.inspectRuntime({ releaseId: active.releaseId });
      const previous = active.manifest.previous;
      const preview = createDeployRecoveryPreview({ manifest: active.manifest, current, now: now() });
      const alreadyPrevious =
        current.backendImageRef === previous.backendImageRef
        && current.backendImageId === previous.backendImageId
        && current.backendRevision === previous.backendRevision
        && current.frontendTreeSha256 === previous.frontendTreeSha256;
      let after = current;
      if (!alreadyPrevious) {
        adapter.ensureRollbackTarget({ manifest: active.manifest, preview });
        adapter.enableMaintenance({ manifest: active.manifest, preview });
        maintenanceEnabled = true;
        adapter.stopBackend({ manifest: active.manifest, preview });
        const stoppedCurrent = adapter.inspectRuntime({ releaseId: active.releaseId });
        assertCurrentMatchesPreview(preview, stoppedCurrent);
        adapter.activateBackend({
          imageRef: previous.backendImageRef,
          imageId: previous.backendImageId,
          revision: previous.backendRevision,
          runtime: active.manifest.runtime,
          releaseId: active.manifest.releaseId,
        });
        adapter.switchFrontend({
          releaseId: previous.releaseId,
          frontendPath: previous.frontendPath,
          frontendTreeSha256: previous.frontendTreeSha256,
        });
        after = adapter.readBack({ manifest: active.manifest, preview });
        assertRollbackReadBack({ preview, before: stoppedCurrent, after });
        adapter.disableMaintenance({ manifest: active.manifest, preview });
        maintenanceEnabled = false;
      } else {
        after = adapter.readBack({ manifest: active.manifest, preview });
        assertRollbackReadBack({ preview, before: current, after });
      }
      const receipt = {
        schemaVersion: "gantt-bb-deploy-recovery-receipt/v1",
        releaseId: active.releaseId,
        result: "failed_recovered",
        reason: redactSensitiveText(error instanceof Error ? error.message : String(error)),
        before: current,
        after,
        completedAt: now().toISOString(),
      };
      adapter.writeReceipt(receipt);
      adapter.transitionState({
        releaseId: active.releaseId,
        expectedFrom: adapter.getState(active.releaseId),
        to: "failed_recovered",
        evidence: { receiptSha256: sha256Value(receipt) },
      });
      active.status = "failed_recovered";
      return { status: "failed_recovered", receipt };
    } catch (recoveryError) {
      const failureReceipt = {
        schemaVersion: "gantt-bb-deploy-recovery-receipt/v1",
        releaseId: active.releaseId,
        result: "changed_unverified",
        reason: redactSensitiveText(error instanceof Error ? error.message : String(error)),
        recoveryReason: redactSensitiveText(
          recoveryError instanceof Error ? recoveryError.message : String(recoveryError),
        ),
        maintenanceHeld: maintenanceEnabled,
        completedAt: now().toISOString(),
      };
      const evidenceErrors = [];
      try {
        adapter.writeReceipt(failureReceipt);
      } catch (receiptError) {
        evidenceErrors.push(
          redactSensitiveText(receiptError instanceof Error ? receiptError.message : String(receiptError)),
        );
      }
      try {
        adapter.transitionState({
          releaseId: active.releaseId,
          expectedFrom: adapter.getState(active.releaseId),
          to: "changed_unverified",
          evidence: {
            receiptSha256: sha256Value(failureReceipt),
            maintenanceHeld: maintenanceEnabled,
          },
        });
      } catch (transitionError) {
        evidenceErrors.push(
          redactSensitiveText(transitionError instanceof Error ? transitionError.message : String(transitionError)),
        );
      }
      if (evidenceErrors.length > 0 && recoveryError && typeof recoveryError === "object") {
        recoveryError.releaseEvidenceErrors = evidenceErrors;
      }
      active.status = "changed_unverified";
      throw recoveryError;
    } finally {
      releaseHeldLock();
    }
  };

  return {
    backendActivated,
    finalize,
    frontendActivated,
    pause,
    prepare,
    recoverAfterFailure,
    resume,
    stageTargetFrontend,
  };
};

export {
  applyRetentionPlan,
  createFrontendBootstrapPreview,
  createReleasePreview,
  createDeployReleaseController,
  executeFrontendBootstrap,
  executeRollback,
  parseReleaseArgs,
  prepareReleasePoint,
  previewRetention,
  runReleaseCli,
};

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  runReleaseCli().catch((error) => {
    console.error(
      `[release-agent] ${redactSensitiveText(error instanceof Error ? error.message : String(error))}`,
    );
    process.exitCode = 1;
  });
}
