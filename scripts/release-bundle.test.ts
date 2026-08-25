import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  DEFAULT_MINIMUM_FREE_AFTER_BYTES,
  RELEASE_SCHEMA_VERSION,
  appendReleaseEvent,
  assertManagedRelativePath,
  buildFrontendTreeManifest,
  buildRetentionPlan,
  canonicalJson,
  createReleaseId,
  createRollbackConfirmation,
  createRetentionConfirmation,
  bootstrapLegacyFrontend,
  buildFrontendCompatibilityPlan,
  projectDiskBudget,
  redactSensitiveText,
  sealReleaseBundle,
  sha256Value,
  stageFrontendRelease,
  switchFrontendCurrent,
  transitionReleaseState,
  validateReleaseManifest,
} from "./release-bundle.mjs";

const tempRoots: string[] = [];

const createTempRoot = () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "gantt-release-bundle-test-"));
  tempRoots.push(root);
  return root;
};

afterEach(() => {
  for (const root of tempRoots.splice(0)) {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

const makeManifest = (releaseId = "20260818T120000Z-aaaaaaaaaaaa") => ({
  schemaVersion: RELEASE_SCHEMA_VERSION,
  managedBy: RELEASE_SCHEMA_VERSION,
  releaseId,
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
    releaseId: "legacy-20260818T115500Z",
    gitSha: "d".repeat(40),
    backendImageRef: `ghcr.io/example/backend:${"d".repeat(40)}`,
    backendImageId: `sha256:${"e".repeat(64)}`,
    backendRevision: "d".repeat(40),
    frontendPath: "frontend/legacy-20260818T115500Z",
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
    dataVolume: "gantt-bb_gantt-bb-data",
    composeFileSha256: "4".repeat(64),
    publicBuildEnvSha256: null,
  },
  retention: {
    class: "prepared",
    protectedUntil: null,
    manualHold: false,
  },
});

describe("release-bundle core", () => {
  it("создаёт deterministic release id из UTC timestamp и full target SHA", () => {
    expect(
      createReleaseId({
        now: new Date("2026-08-18T12:34:56.987Z"),
        targetSha: "a".repeat(40),
      }),
    ).toBe("20260818T123456Z-aaaaaaaaaaaa");
    expect(() => createReleaseId({ now: new Date(), targetSha: "abc" })).toThrow(/40-character/i);
  });

  it("canonical JSON и digest не зависят от порядка object keys", () => {
    expect(canonicalJson({ b: 2, a: { d: 4, c: 3 } })).toBe(
      canonicalJson({ a: { c: 3, d: 4 }, b: 2 }),
    );
    expect(sha256Value({ b: 2, a: 1 })).toBe(sha256Value({ a: 1, b: 2 }));
  });

  it("запрещает absolute, traversal, backslash и пустые managed paths", () => {
    expect(assertManagedRelativePath("db/gantt-bb.sqlite")).toBe("db/gantt-bb.sqlite");
    for (const invalid of ["", "/tmp/db", "../db", "db/../../x", "db\\file", "db//file"] ) {
      expect(() => assertManagedRelativePath(invalid)).toThrow(/managed relative path/i);
    }
  });

  it("валидирует manifest schema, immutable refs, digests и managed paths", () => {
    expect(validateReleaseManifest(makeManifest()).releaseId).toBe("20260818T120000Z-aaaaaaaaaaaa");

    expect(() =>
      validateReleaseManifest({
        ...makeManifest(),
        target: { ...makeManifest().target, gitSha: "abc" },
      }),
    ).toThrow(/target.gitSha/i);
    expect(() =>
      validateReleaseManifest({
        ...makeManifest(),
        database: { ...makeManifest().database, backupPath: "../../live.sqlite" },
      }),
    ).toThrow(/managed relative path/i);
    expect(() =>
      validateReleaseManifest({
        ...makeManifest(),
        previous: { ...makeManifest().previous, frontendPath: "frontend/another-release" },
      }),
    ).toThrow(/exact previous release directory/i);
    const { backendImageId: removedTargetImageId, ...legacyTarget } = makeManifest().target;
    const legacyManifest = { ...makeManifest(), target: legacyTarget };
    expect(removedTargetImageId).toMatch(/^sha256:/);
    expect(validateReleaseManifest(legacyManifest).target.backendImageId).toBeUndefined();
    expect(() => validateReleaseManifest({
      ...makeManifest(),
      target: { ...makeManifest().target, backendImageId: "mutable" },
    })).toThrow(/target.backendImageId/i);
  });

  it("seal пишет immutable manifest/hash/state/events и не перезаписывает bundle", () => {
    const root = createTempRoot();
    const manifest = makeManifest();
    const result = sealReleaseBundle({ rollbackRoot: root, manifest });

    expect(result.bundleDir).toBe(path.join(root, "releases", manifest.releaseId));
    expect(fs.readFileSync(path.join(result.bundleDir, "manifest.sha256"), "utf8").trim()).toBe(
      sha256Value(manifest),
    );
    expect(JSON.parse(fs.readFileSync(path.join(result.bundleDir, "state.json"), "utf8"))).toMatchObject({
      releaseId: manifest.releaseId,
      status: "prepared",
    });
    expect(fs.readFileSync(path.join(result.bundleDir, "events.ndjson"), "utf8")).toContain(
      '"to":"prepared"',
    );
    expect(() => sealReleaseBundle({ rollbackRoot: root, manifest })).toThrow(/already exists/i);
  });

  it("state machine отклоняет invalid transition и сохраняет append-only evidence", () => {
    const root = createTempRoot();
    const { bundleDir } = sealReleaseBundle({ rollbackRoot: root, manifest: makeManifest() });

    transitionReleaseState({
      bundleDir,
      expectedFrom: "prepared",
      to: "backend_active",
      evidence: { imageId: `sha256:${"e".repeat(64)}` },
      at: "2026-08-18T12:01:00.000Z",
    });
    transitionReleaseState({
      bundleDir,
      expectedFrom: "backend_active",
      to: "frontend_active",
      at: "2026-08-18T12:02:00.000Z",
    });
    expect(() =>
      transitionReleaseState({
        bundleDir,
        expectedFrom: "frontend_active",
        to: "pruned",
        at: "2026-08-18T12:03:00.000Z",
      }),
    ).toThrow(/invalid release state transition/i);

    appendReleaseEvent({
      bundleDir,
      event: { type: "READ_BACK", status: "passed", at: "2026-08-18T12:03:00.000Z" },
    });
    const events = fs
      .readFileSync(path.join(bundleDir, "events.ndjson"), "utf8")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    expect(events.map((event) => event.type)).toEqual([
      "STATE_TRANSITION",
      "STATE_TRANSITION",
      "STATE_TRANSITION",
      "READ_BACK",
    ]);
  });

  it("строит streaming frontend tree manifest и отвергает symlink", () => {
    const root = createTempRoot();
    fs.mkdirSync(path.join(root, "assets"));
    fs.writeFileSync(path.join(root, "index.html"), "hello");
    fs.writeFileSync(path.join(root, "assets", "app.js"), "console.log('ok')");

    const first = buildFrontendTreeManifest(root);
    const second = buildFrontendTreeManifest(root);
    expect(first.files.map((entry) => entry.path)).toEqual(["assets/app.js", "index.html"]);
    expect(first.treeSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(second.treeSha256).toBe(first.treeSha256);

    fs.symlinkSync("index.html", path.join(root, "linked.html"));
    expect(() => buildFrontendTreeManifest(root)).toThrow(/symlink/i);
  });

  it("orders the full frontend path list exactly like the production global bytewise sort", () => {
    const root = createTempRoot();
    fs.mkdirSync(path.join(root, "404"));
    fs.writeFileSync(path.join(root, "404.html"), "root");
    fs.writeFileSync(path.join(root, "404", "index.html"), "nested");
    fs.writeFileSync(path.join(root, "\uE000.html"), "high-bmp");
    fs.writeFileSync(path.join(root, "\u{10000}.html"), "supplementary");

    const manifest = buildFrontendTreeManifest(root);

    expect(manifest.files.map((entry) => entry.path)).toEqual([
      "404.html",
      "404/index.html",
      "\uE000.html",
      "\u{10000}.html",
    ]);
    expect(manifest.treeSha256).toBe(sha256Value(manifest.files));
  });

  it("builds a bounded previous-release static compatibility plan with new files winning collisions", () => {
    const makeTree = (files: Array<{ path: string; sizeBytes: number; sha256: string }>) => ({
      schemaVersion: "gantt-bb-frontend-tree/v1",
      files,
      treeSha256: sha256Value(files),
    });
    const sourceManifest = makeTree([
      { path: "_next/static/chunks/current.js", sizeBytes: 11, sha256: "1".repeat(64) },
      { path: "_next/static/chunks/shared.js", sizeBytes: 12, sha256: "2".repeat(64) },
      { path: "index.html", sizeBytes: 13, sha256: "3".repeat(64) },
    ]);
    const previousSourceManifest = makeTree([
      { path: "_next/static/chunks/previous.js", sizeBytes: 21, sha256: "4".repeat(64) },
      { path: "_next/static/chunks/shared.js", sizeBytes: 22, sha256: "5".repeat(64) },
      { path: "index.html", sizeBytes: 23, sha256: "6".repeat(64) },
    ]);

    const plan = buildFrontendCompatibilityPlan({ sourceManifest, previousSourceManifest });

    expect(plan.compatibilityFiles).toEqual([
      { path: "_next/static/chunks/previous.js", sizeBytes: 21, sha256: "4".repeat(64) },
    ]);
    expect(plan.finalManifest.files).toEqual([
      { path: "_next/static/chunks/current.js", sizeBytes: 11, sha256: "1".repeat(64) },
      { path: "_next/static/chunks/previous.js", sizeBytes: 21, sha256: "4".repeat(64) },
      { path: "_next/static/chunks/shared.js", sizeBytes: 12, sha256: "2".repeat(64) },
      { path: "index.html", sizeBytes: 13, sha256: "3".repeat(64) },
    ]);
    expect(plan.finalManifest.treeSha256).toBe(sha256Value(plan.finalManifest.files));
    expect(plan.planSha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it("rejects file/directory path conflicts across source and previous static trees", () => {
    const makeTree = (files: Array<{ path: string; sizeBytes: number; sha256: string }>) => ({
      schemaVersion: "gantt-bb-frontend-tree/v1",
      files,
      treeSha256: sha256Value(files),
    });
    const previousFile = makeTree([
      { path: "_next/static/chunks/group", sizeBytes: 1, sha256: "1".repeat(64) },
    ]);
    const currentChild = makeTree([
      { path: "_next/static/chunks/group/current.js", sizeBytes: 1, sha256: "2".repeat(64) },
    ]);
    const currentFile = makeTree([
      { path: "_next/static/chunks/group", sizeBytes: 1, sha256: "3".repeat(64) },
    ]);
    const previousChild = makeTree([
      { path: "_next/static/chunks/group/previous.js", sizeBytes: 1, sha256: "4".repeat(64) },
    ]);

    expect(() => buildFrontendCompatibilityPlan({
      sourceManifest: currentChild,
      previousSourceManifest: previousFile,
    })).toThrow(/file\/directory path conflict/i);
    expect(() => buildFrontendCompatibilityPlan({
      sourceManifest: currentFile,
      previousSourceManifest: previousChild,
    })).toThrow(/file\/directory path conflict/i);
  });

  it("does not carry compatibility-only files forward when the previous source manifest is available", () => {
    const makeTree = (files: Array<{ path: string; sizeBytes: number; sha256: string }>) => ({
      schemaVersion: "gantt-bb-frontend-tree/v1",
      files,
      treeSha256: sha256Value(files),
    });
    const sourceA = makeTree([
      { path: "_next/static/chunks/a.js", sizeBytes: 1, sha256: "a".repeat(64) },
    ]);
    const sourceB = makeTree([
      { path: "_next/static/chunks/b.js", sizeBytes: 1, sha256: "b".repeat(64) },
    ]);
    const sourceC = makeTree([
      { path: "_next/static/chunks/c.js", sizeBytes: 1, sha256: "c".repeat(64) },
    ]);
    const planB = buildFrontendCompatibilityPlan({ sourceManifest: sourceB, previousSourceManifest: sourceA });

    const planC = buildFrontendCompatibilityPlan({
      sourceManifest: sourceC,
      previousSourceManifest: sourceB,
    });

    expect(planB.finalManifest.files.map((file: { path: string }) => file.path)).toEqual([
      "_next/static/chunks/a.js",
      "_next/static/chunks/b.js",
    ]);
    expect(planC.finalManifest.files.map((file: { path: string }) => file.path)).toEqual([
      "_next/static/chunks/b.js",
      "_next/static/chunks/c.js",
    ]);
    expect(planC.finalManifest.files.some((file: { path: string }) => file.path.endsWith("/a.js")))
      .toBe(false);
  });

  it("rejects malformed or digest-drifted frontend manifests before compatibility planning", () => {
    const sourceManifest = {
      schemaVersion: "gantt-bb-frontend-tree/v1",
      files: [{ path: "_next/static/chunks/current.js", sizeBytes: 1, sha256: "1".repeat(64) }],
      treeSha256: "0".repeat(64),
    };
    const previousSourceManifest = {
      schemaVersion: "gantt-bb-frontend-tree/v1",
      files: [{ path: "../escape.js", sizeBytes: 1, sha256: "2".repeat(64) }],
      treeSha256: "0".repeat(64),
    };

    expect(() => buildFrontendCompatibilityPlan({ sourceManifest, previousSourceManifest })).toThrow(
      /digest|path/i,
    );
  });

  it("stages frontend into an immutable versioned directory with tree parity", () => {
    const root = createTempRoot();
    const source = path.join(root, "out");
    const releasesRoot = path.join(root, "releases");
    fs.mkdirSync(path.join(source, "assets"), { recursive: true });
    fs.writeFileSync(path.join(source, "index.html"), "release");
    fs.writeFileSync(path.join(source, "assets", "app.js"), "asset");
    const sourceManifest = buildFrontendTreeManifest(source);
    const releaseId = "20260818T120000Z-aaaaaaaaaaaa";

    const result = stageFrontendRelease({
      sourcePath: source,
      releasesRoot,
      releaseId,
      expectedTreeSha256: sourceManifest.treeSha256,
    });

    expect(result.releasePath).toBe(path.join(releasesRoot, releaseId));
    expect(result.treeSha256).toBe(sourceManifest.treeSha256);
    expect(fs.existsSync(`${result.releasePath}.staging`)).toBe(false);
    expect(fs.readFileSync(path.join(result.releasePath, "index.html"), "utf8")).toBe("release");
    expect(() =>
      stageFrontendRelease({
        sourcePath: source,
        releasesRoot,
        releaseId,
        expectedTreeSha256: sourceManifest.treeSha256,
      }),
    ).toThrow(/already exists/i);
  });

  it("rehearses old worker chunk compatibility across two bounded release switches", () => {
    const root = createTempRoot();
    const sourcesRoot = path.join(root, "sources");
    const releasesRoot = path.join(root, "releases");
    const makeSource = (name: string, chunk: string) => {
      const source = path.join(sourcesRoot, name);
      fs.mkdirSync(path.join(source, "_next/static/chunks"), { recursive: true });
      fs.writeFileSync(path.join(source, "index.html"), `<html>${name}</html>`);
      fs.writeFileSync(path.join(source, `_next/static/chunks/${chunk}.js`), `self.${chunk}=true;`);
      return source;
    };
    const sourceA = makeSource("A", "worker-a");
    const sourceB = makeSource("B", "worker-b");
    const sourceC = makeSource("C", "worker-c");
    const manifestA = buildFrontendTreeManifest(sourceA);
    const manifestB = buildFrontendTreeManifest(sourceB);
    const manifestC = buildFrontendTreeManifest(sourceC);
    const releaseA = stageFrontendRelease({
      sourcePath: sourceA,
      releasesRoot,
      releaseId: "20260818T120000Z-aaaaaaaaaaaa",
      expectedTreeSha256: manifestA.treeSha256,
    });
    const planB = buildFrontendCompatibilityPlan({
      sourceManifest: manifestB,
      previousSourceManifest: manifestA,
    });
    const releaseB = stageFrontendRelease({
      sourcePath: sourceB,
      releasesRoot,
      releaseId: "20260818T120100Z-bbbbbbbbbbbb",
      expectedTreeSha256: planB.finalManifest.treeSha256,
      compatibilitySourcePath: releaseA.releasePath,
      compatibilityPlan: planB,
    });

    expect(fs.readFileSync(path.join(releaseB.releasePath, "_next/static/chunks/worker-a.js"), "utf8"))
      .toBe("self.worker-a=true;");
    expect(fs.readFileSync(path.join(releaseB.releasePath, "_next/static/chunks/worker-b.js"), "utf8"))
      .toBe("self.worker-b=true;");
    expect(fs.readFileSync(path.join(releaseB.releasePath, "index.html"), "utf8")).toBe("<html>B</html>");

    const planC = buildFrontendCompatibilityPlan({
      sourceManifest: manifestC,
      previousSourceManifest: manifestB,
    });
    const releaseC = stageFrontendRelease({
      sourcePath: sourceC,
      releasesRoot,
      releaseId: "20260818T120200Z-cccccccccccc",
      expectedTreeSha256: planC.finalManifest.treeSha256,
      compatibilitySourcePath: releaseB.releasePath,
      compatibilityPlan: planC,
    });

    expect(fs.existsSync(path.join(releaseC.releasePath, "_next/static/chunks/worker-a.js"))).toBe(false);
    expect(fs.existsSync(path.join(releaseC.releasePath, "_next/static/chunks/worker-b.js"))).toBe(true);
    expect(fs.existsSync(path.join(releaseC.releasePath, "_next/static/chunks/worker-c.js"))).toBe(true);
  });

  it("atomically switches current symlink and leaves it unchanged on rename failure", () => {
    const root = createTempRoot();
    const releasesRoot = path.join(root, "releases");
    const oldRelease = path.join(releasesRoot, "old");
    const newRelease = path.join(releasesRoot, "new");
    const currentPath = path.join(root, "frontend");
    fs.mkdirSync(oldRelease, { recursive: true });
    fs.mkdirSync(newRelease, { recursive: true });
    fs.symlinkSync(oldRelease, currentPath, "dir");

    const switched = switchFrontendCurrent({ currentPath, targetPath: newRelease });
    expect(switched.previousTarget).toBe(oldRelease);
    expect(fs.readlinkSync(currentPath)).toBe(newRelease);

    expect(() =>
      switchFrontendCurrent({
        currentPath,
        targetPath: oldRelease,
        renameFile: () => {
          throw new Error("injected frontend switch failure");
        },
      }),
    ).toThrow(/injected frontend switch failure/i);
    expect(fs.readlinkSync(currentPath)).toBe(newRelease);
    expect(fs.readdirSync(root).some((entry) => entry.includes("frontend.next-"))).toBe(false);
  });

  it("bootstraps a legacy active directory and restores it when symlink activation fails", () => {
    const successRoot = createTempRoot();
    const currentPath = path.join(successRoot, "frontend");
    const releasesRoot = path.join(successRoot, "releases");
    fs.mkdirSync(currentPath);
    fs.writeFileSync(path.join(currentPath, "index.html"), "legacy");
    const releaseId = "20260818T115500Z-dddddddddddd";

    const success = bootstrapLegacyFrontend({ currentPath, releasesRoot, releaseId });
    expect(fs.lstatSync(currentPath).isSymbolicLink()).toBe(true);
    expect(fs.readlinkSync(currentPath)).toBe(success.releasePath);
    expect(fs.existsSync(success.legacyRollbackPath)).toBe(true);
    expect(success.treeSha256).toBe(buildFrontendTreeManifest(success.releasePath).treeSha256);

    const failureRoot = createTempRoot();
    const failureCurrent = path.join(failureRoot, "frontend");
    const failureReleases = path.join(failureRoot, "releases");
    fs.mkdirSync(failureCurrent);
    fs.writeFileSync(path.join(failureCurrent, "index.html"), "legacy-current");
    let renameCount = 0;
    const realRename = fs.renameSync;
    expect(() =>
      bootstrapLegacyFrontend({
        currentPath: failureCurrent,
        releasesRoot: failureReleases,
        releaseId,
        renameFile: (from, to) => {
          renameCount += 1;
          if (renameCount === 3) throw new Error("injected bootstrap activation failure");
          realRename(from, to);
        },
      }),
    ).toThrow(/injected bootstrap activation failure/i);
    expect(fs.lstatSync(failureCurrent).isDirectory()).toBe(true);
    expect(fs.readFileSync(path.join(failureCurrent, "index.html"), "utf8")).toBe("legacy-current");
  });

  it("disk projection fail-closed сохраняет default 2 GiB floor", () => {
    expect(DEFAULT_MINIMUM_FREE_AFTER_BYTES).toBe(2 * 1024 ** 3);
    expect(
      projectDiskBudget({
        freeBytes: 3 * 1024 ** 3,
        estimatedBundleBytes: 512 * 1024 ** 2,
      }),
    ).toMatchObject({ allowed: true, projectedFreeAfterBytes: 2.5 * 1024 ** 3 });
    expect(
      projectDiskBudget({
        freeBytes: 2.25 * 1024 ** 3,
        estimatedBundleBytes: 512 * 1024 ** 2,
      }).allowed,
    ).toBe(false);
    expect(() =>
      projectDiskBudget({
        freeBytes: 10 * 1024 ** 3,
        estimatedBundleBytes: 1,
        minimumFreeAfterBytes: 1024,
      }),
    ).toThrow(/cannot be lower/i);
  });

  it("retention защищает current/previous/hold/unmanaged/failures и удаляет exact eligible set", () => {
    const now = new Date("2026-08-18T12:00:00.000Z");
    const bundle = (
      releaseId: string,
      status: string,
      ageHours: number,
      extra: Record<string, unknown> = {},
    ) => ({
      releaseId,
      status,
      retentionClass: status === "stable" ? "successful" : status,
      createdAt: new Date(now.getTime() - ageHours * 60 * 60 * 1000).toISOString(),
      sizeBytes: 100,
      managedBy: RELEASE_SCHEMA_VERSION,
      manifestDigestValid: true,
      exactPaths: [`releases/${releaseId}`],
      ...extra,
    });

    const bundles = [
        bundle("current", "stable", 1),
        bundle("previous", "stable", 400),
        bundle("recent-1", "stable", 2),
        bundle("recent-2", "stable", 3),
        bundle("overflow", "stable", 4),
        bundle("expired", "stable", 200),
        bundle("prepared-old", "prepared", 25),
        bundle("failed-old", "failed_recovered", 73),
        bundle("quarantine-old", "quarantine", 73),
        bundle("hold", "stable", 300, { manualHold: true }),
        bundle("unverified", "changed_unverified", 500),
        bundle("rollback-failed", "rollback_failed", 500),
        bundle("legacy", "stable", 500, { managedBy: "legacy", manifestDigestValid: false }),
      ];
    const plan = buildRetentionPlan({
      now,
      currentReleaseId: "current",
      previousReleaseId: "previous",
      bundles,
    });

    expect(plan.deleteSet.map((entry) => entry.releaseId).sort()).toEqual([
      "expired",
      "failed-old",
      "overflow",
      "prepared-old",
      "quarantine-old",
      "recent-2",
    ]);
    expect(plan.protectedSet.map((entry) => entry.releaseId)).toEqual(
      expect.arrayContaining([
        "current",
        "previous",
        "recent-1",
        "hold",
        "unverified",
        "rollback-failed",
        "legacy",
      ]),
    );
    expect(plan.planSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(plan.deleteBytes).toBe(600);
    expect(createRetentionConfirmation(plan.planSha256)).toBe(`prune:${plan.planSha256}`);

    const sameEligibilityLater = buildRetentionPlan({
      now: new Date("2026-08-18T12:01:00.000Z"),
      currentReleaseId: "current",
      previousReleaseId: "previous",
      bundles,
    });
    expect(sameEligibilityLater.generatedAt).not.toBe(plan.generatedAt);
    expect(sameEligibilityLater.planSha256).toBe(plan.planSha256);
  });

  it("retention never assigns a filesystem path or image owned by a protected release to delete", () => {
    const sharedImage = {
      imageRef: `ghcr.io/example/backend:${"d".repeat(40)}`,
      imageId: `sha256:${"e".repeat(64)}`,
    };
    const base = {
      status: "stable",
      retentionClass: "successful",
      sizeBytes: 100,
      managedBy: RELEASE_SCHEMA_VERSION,
      manifestDigestValid: true,
    };
    const plan = buildRetentionPlan({
      now: new Date("2026-08-18T12:00:00.000Z"),
      currentReleaseId: "current",
      previousReleaseId: "previous",
      bundles: [
        {
          ...base,
          releaseId: "current",
          createdAt: "2026-08-18T11:00:00.000Z",
          exactPaths: ["rollback/releases/current", "releases/frontend/shared"],
          exactImages: [sharedImage],
        },
        {
          ...base,
          releaseId: "previous",
          createdAt: "2026-08-17T11:00:00.000Z",
          exactPaths: ["rollback/releases/previous"],
          exactImages: [],
        },
        {
          ...base,
          releaseId: "expired",
          createdAt: "2026-08-01T11:00:00.000Z",
          exactPaths: ["rollback/releases/expired", "releases/frontend/shared"],
          exactImages: [sharedImage],
        },
      ],
    });

    expect(plan.deleteSet).toContainEqual(expect.objectContaining({
      releaseId: "expired",
      exactPaths: ["rollback/releases/expired"],
      exactImages: [],
    }));
  });

  it("retention keeps a rolled-back bundle protected until the code return completes", () => {
    const common = {
      retentionClass: "successful",
      sizeBytes: 100,
      managedBy: RELEASE_SCHEMA_VERSION,
      manifestDigestValid: true,
      exactImages: [],
    };
    const plan = buildRetentionPlan({
      now: new Date("2026-08-18T12:00:00.000Z"),
      currentReleaseId: "legacy-current",
      previousReleaseId: null,
      bundles: [
        {
          ...common,
          releaseId: "returned-later",
          status: "rolled_back",
          createdAt: "2026-07-01T00:00:00.000Z",
          exactPaths: ["releases/returned-later"],
        },
        {
          ...common,
          releaseId: "newer-stable",
          status: "stable",
          createdAt: "2026-08-18T11:00:00.000Z",
          exactPaths: ["releases/newer-stable"],
        },
      ],
    });

    expect(plan.deleteSet.map((entry) => entry.releaseId)).not.toContain("returned-later");
    expect(plan.protectedSet).toContainEqual({
      releaseId: "returned-later",
      reason: "pending_code_return",
    });
  });

  it("exact confirmations связывают mode, exact release id и preview digest", () => {
    const digest = "a".repeat(64);
    expect(createRollbackConfirmation("code-only", "20260818T120000Z-aaaaaaaaaaaa", digest)).toBe(
      `code-rollback:20260818T120000Z-aaaaaaaaaaaa:${digest}`,
    );
    expect(createRollbackConfirmation("full", "20260818T120000Z-aaaaaaaaaaaa", digest)).toBe(
      `rollback:20260818T120000Z-aaaaaaaaaaaa:${digest}`,
    );
    expect(
      createRollbackConfirmation("code-only", "20260818T120000Z-aaaaaaaaaaaa", digest, "to-target"),
    ).toBe(`code-return:20260818T120000Z-aaaaaaaaaaaa:${digest}`);
    expect(() =>
      createRollbackConfirmation("full", "20260818T120000Z-aaaaaaaaaaaa", digest, "to-target"),
    ).toThrow(/code-only/i);
    expect(() => createRollbackConfirmation("unsafe", "20260818T120000Z-aaaaaaaaaaaa", digest)).toThrow(
      /rollback mode/i,
    );
  });

  it("redacts credential-like stderr without changing ordinary hashes", () => {
    const hash = "a".repeat(64);
    const redacted = redactSensitiveText(
      `password=hunter2 token:abc123 https://user:pass@example.test ${hash}`,
    );
    expect(redacted).not.toContain("hunter2");
    expect(redacted).not.toContain("abc123");
    expect(redacted).not.toContain("user:pass@");
    expect(redacted).toContain(hash);
  });

  it("не удаляет expired managed payload без более нового stable release", () => {
    const plan = buildRetentionPlan({
      now: new Date("2026-08-18T12:00:00.000Z"),
      currentReleaseId: "active-operation",
      previousReleaseId: null,
      bundles: [
        {
          releaseId: "prepared-old",
          status: "prepared",
          retentionClass: "prepared",
          createdAt: "2026-08-16T00:00:00.000Z",
          sizeBytes: 100,
          managedBy: RELEASE_SCHEMA_VERSION,
          manifestDigestValid: true,
          exactPaths: ["releases/prepared-old"],
        },
      ],
    });
    expect(plan.deleteSet).toEqual([]);
    expect(plan.protectedSet).toContainEqual({
      releaseId: "prepared-old",
      reason: "no_newer_stable_release",
    });
  });
});
