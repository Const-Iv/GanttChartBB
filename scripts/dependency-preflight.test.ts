import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  describeTaskWorktreeDependencyFailure,
  describeDependencyPreflightFailure,
  ensureTaskWorktreeDependencies,
  ensureDependenciesInstalled,
  isDependencyPreflightSuccessful,
  resolveMissingDependencyFiles,
  validateBackendRuntimeDependencies,
  validateLockedDependencies,
} from "./dependency-preflight.mjs";

const tempDirs: string[] = [];

const createTempRoot = () => {
  const dirPath = fs.mkdtempSync(path.join(os.tmpdir(), "dependency-preflight-"));
  tempDirs.push(dirPath);
  return dirPath;
};

const createFile = (rootPath: string, relativeFilePath: string, content = "ok\n") => {
  const fullPath = path.join(rootPath, relativeFilePath);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, content, "utf8");
};

const createJson = (rootPath: string, relativePath: string, value: unknown) =>
  createFile(rootPath, relativePath, JSON.stringify(value));

const createLockedFixture = (rootPath: string, directory = ".", packages: Record<string, Record<string, unknown>> = {}) => {
  const prefix = directory === "." ? "" : `${directory}/`;
  const manifest = { name: "fixture", version: "1.0.0", dependencies: Object.fromEntries(
    Object.entries(packages).filter(([location]) => !location.includes("/node_modules/")).map(([location, entry]) =>
      [location.slice("node_modules/".length), String(entry.version)]),
  ) };
  createJson(rootPath, `${prefix}package.json`, manifest);
  createJson(rootPath, `${prefix}package-lock.json`, { lockfileVersion: 3, packages: { "": manifest, ...packages } });
  for (const [location, entry] of Object.entries(packages)) {
    createJson(rootPath, `${prefix}${location}/package.json`, {
      name: entry.name ?? location.split("node_modules/").at(-1), version: entry.version,
    });
  }
};

const createTaskMetadata = (rootPath: string) => {
  createLockedFixture(rootPath);
  createLockedFixture(rootPath, "backend");
};

afterEach(() => {
  for (const dirPath of tempDirs.splice(0, tempDirs.length)) {
    fs.rmSync(dirPath, { recursive: true, force: true });
  }
});

describe("dependency preflight", () => {
  it("detects missing dependency files", () => {
    const rootPath = createTempRoot();
    createFile(rootPath, "node_modules/eslint/bin/eslint.js");

    const missing = resolveMissingDependencyFiles({
      repoRoot: rootPath,
      requiredFiles: [
        "node_modules/eslint/bin/eslint.js",
        "node_modules/typescript/bin/tsc",
      ],
    });

    expect(missing).toEqual(["node_modules/typescript/bin/tsc"]);
  });

  it("returns ready and skips installer when files already exist", () => {
    const rootPath = createTempRoot();
    createFile(rootPath, "node_modules/eslint/bin/eslint.js");

    const runInstall = vi.fn(() => ({ status: 0 }));
    const result = ensureDependenciesInstalled({
      repoRoot: rootPath,
      requiredFiles: ["node_modules/eslint/bin/eslint.js"],
      installArgs: ["ci"],
      label: "qa:agent",
      stdio: "pipe",
      runInstall,
      logger: () => {},
    });

    expect(result.status).toBe("ready");
    expect(isDependencyPreflightSuccessful(result.status)).toBe(true);
    expect(runInstall).not.toHaveBeenCalled();
  });

  it("installs missing dependencies when installer succeeds", () => {
    const rootPath = createTempRoot();
    const requiredFile = "node_modules/typescript/bin/tsc";

    const result = ensureDependenciesInstalled({
      repoRoot: rootPath,
      requiredFiles: [requiredFile],
      installArgs: ["ci"],
      label: "qa:agent",
      stdio: "pipe",
      runInstall: () => {
        createFile(rootPath, requiredFile);
        return { status: 0 };
      },
      logger: () => {},
    });

    expect(result.status).toBe("installed");
    expect(isDependencyPreflightSuccessful(result.status)).toBe(true);
    expect(result.missingBefore).toEqual([requiredFile]);
    expect(result.missingAfter).toEqual([]);
  });

  it("reports installer failure when npm ci exits non-zero", () => {
    const rootPath = createTempRoot();

    const result = ensureDependenciesInstalled({
      repoRoot: rootPath,
      requiredFiles: ["node_modules/typescript/bin/tsc"],
      installArgs: ["ci"],
      label: "qa:agent",
      stdio: "pipe",
      runInstall: () => ({ status: 1 }),
      logger: () => {},
    });

    expect(result.status).toBe("install_failed");
    expect(isDependencyPreflightSuccessful(result.status)).toBe(false);
    expect(describeDependencyPreflightFailure(result)).toContain("npm ci failed");
  });

  it("reports unresolved dependencies after successful installer exit", () => {
    const rootPath = createTempRoot();
    const requiredFile = "node_modules/vitest/vitest.mjs";

    const result = ensureDependenciesInstalled({
      repoRoot: rootPath,
      requiredFiles: [requiredFile],
      installArgs: ["ci"],
      label: "qa:agent",
      stdio: "pipe",
      runInstall: () => ({ status: 0 }),
      logger: () => {},
    });

    expect(result.status).toBe("missing_after_install");
    expect(isDependencyPreflightSuccessful(result.status)).toBe(false);
    expect(describeDependencyPreflightFailure(result)).toContain(requiredFile);
  });

  it("reinstalls backend dependencies when native runtime validation fails", () => {
    const rootPath = createTempRoot();
    const requiredFile = "backend/node_modules/better-sqlite3/package.json";
    createFile(rootPath, requiredFile);

    const validateDependencies = vi
      .fn()
      .mockReturnValueOnce("backend runtime dependencies are invalid: invalid ELF header")
      .mockReturnValueOnce(null);
    const runInstall = vi.fn(() => ({ status: 0 }));

    const result = ensureDependenciesInstalled({
      repoRoot: rootPath,
      requiredFiles: [requiredFile],
      installArgs: ["--prefix", "backend", "ci"],
      label: "qa-e2e/backend",
      stdio: "pipe",
      runInstall,
      validateDependencies,
      logger: () => {},
    });

    expect(result.status).toBe("installed");
    expect(isDependencyPreflightSuccessful(result.status)).toBe(true);
    expect(runInstall).toHaveBeenCalledOnce();
    expect(validateDependencies).toHaveBeenCalledTimes(2);
  });

  it("reports invalid backend runtime when install succeeds but native addon is still broken", () => {
    const rootPath = createTempRoot();
    const requiredFile = "backend/node_modules/better-sqlite3/package.json";
    createFile(rootPath, requiredFile);

    const result = ensureDependenciesInstalled({
      repoRoot: rootPath,
      requiredFiles: [requiredFile],
      installArgs: ["--prefix", "backend", "ci"],
      label: "qa-e2e/backend",
      stdio: "pipe",
      runInstall: () => ({ status: 0 }),
      validateDependencies: () => "backend runtime dependencies are invalid: invalid ELF header",
      logger: () => {},
    });

    expect(result.status).toBe("missing_after_install");
    expect(isDependencyPreflightSuccessful(result.status)).toBe(false);
    expect(describeDependencyPreflightFailure(result)).toContain("invalid ELF header");
  });

  it("validates backend runtime loadability against installed packages", () => {
    const result = validateBackendRuntimeDependencies({ repoRoot: process.cwd() });
    expect(result).toBeNull();
  });

  it("treats better-sqlite3 constructor failure as invalid backend runtime", () => {
    const rootPath = createTempRoot();
    createFile(rootPath, "backend/node_modules/express/index.js", "module.exports = {};\n");
    createFile(rootPath, "backend/node_modules/cors/index.js", "module.exports = {};\n");
    createFile(
      rootPath,
      "backend/node_modules/better-sqlite3/index.js",
      "module.exports = function Database() { throw new Error('invalid native binding'); };\n",
    );

    const result = validateBackendRuntimeDependencies({ repoRoot: rootPath });

    expect(result).toContain("invalid native binding");
  });

  it("prepares task worktree dependencies through root and backend preflight", () => {
    const rootPath = createTempRoot();
    createTaskMetadata(rootPath);
    const rootRequiredFile = "node_modules/vitest/vitest.mjs";
    const backendRequiredFile = "backend/node_modules/better-sqlite3/package.json";

    const result = ensureTaskWorktreeDependencies({
      repoRoot: rootPath,
      stdio: "pipe",
      logger: () => {},
      rootRequiredFiles: [rootRequiredFile],
      backendRequiredFiles: [backendRequiredFile],
      rootRunInstall: () => {
        createLockedFixture(rootPath, ".", { "node_modules/vitest": { version: "1.0.0" } });
        createFile(rootPath, rootRequiredFile);
        return { status: 0 };
      },
      backendRunInstall: () => {
        createLockedFixture(rootPath, "backend", { "node_modules/better-sqlite3": { version: "1.0.0" } });
        return { status: 0 };
      },
      backendValidateDependencies: () => null,
    });

    expect(result.status).toBe("ready");
    expect(result.root.status).toBe("installed");
    expect(result.backend?.status).toBe("installed");
  });

  it("reports root task-worktree dependency failure before backend stage", () => {
    const rootPath = createTempRoot();
    createTaskMetadata(rootPath);
    const backendRunInstall = vi.fn(() => ({ status: 0 }));

    const result = ensureTaskWorktreeDependencies({
      repoRoot: rootPath,
      stdio: "pipe",
      logger: () => {},
      rootRequiredFiles: ["node_modules/vitest/vitest.mjs"],
      backendRequiredFiles: ["backend/node_modules/better-sqlite3/package.json"],
      rootRunInstall: () => ({ status: 1 }),
      backendRunInstall,
    });

    expect(result.status).toBe("root_failed");
    expect(result.backend).toBeNull();
    expect(backendRunInstall).not.toHaveBeenCalled();
    expect(describeTaskWorktreeDependencyFailure(result)).toContain("npm ci failed");
  });

  it("reports backend task-worktree dependency failure", () => {
    const rootPath = createTempRoot();
    createTaskMetadata(rootPath);
    createLockedFixture(rootPath, ".", { "node_modules/vitest": { version: "1.0.0" } });
    const rootRequiredFile = "node_modules/vitest/vitest.mjs";
    createFile(rootPath, rootRequiredFile);

    const result = ensureTaskWorktreeDependencies({
      repoRoot: rootPath,
      stdio: "pipe",
      logger: () => {},
      rootRequiredFiles: [rootRequiredFile],
      backendRequiredFiles: ["backend/node_modules/better-sqlite3/package.json"],
      backendRunInstall: () => ({ status: 1 }),
    });

    expect(result.status).toBe("backend_failed");
    expect(result.backend?.status).toBe("install_failed");
    expect(describeTaskWorktreeDependencyFailure(result)).toContain("npm --prefix backend ci failed");
  });
});

describe("locked dependency validation", () => {
  it("rejects installed packages absent from lock and root peer-metadata drift", () => {
    const rootPath = createTempRoot();
    createLockedFixture(rootPath);
    createJson(rootPath, "node_modules/extra/package.json", { name: "extra", version: "1.0.0" });
    expect(validateLockedDependencies({ repoRoot: rootPath })).toContain("absent from lockfile");
    fs.rmSync(path.join(rootPath, "node_modules/extra"), { recursive: true });
    createJson(rootPath, "package.json", { name: "fixture", version: "1.0.0", dependencies: {},
      peerDependenciesMeta: { peer: { optional: true } } });
    expect(validateLockedDependencies({ repoRoot: rootPath })).toContain("peer metadata");
  });
  it("accepts nested, scoped and aliased packages at their exact lock locations", () => {
    const rootPath = createTempRoot();
    createLockedFixture(rootPath, ".", {
      "node_modules/first": { version: "1.0.0" },
      "node_modules/first/node_modules/@scope/nested": { version: "2.0.0" },
      "node_modules/alias": { name: "real-name", version: "3.0.0" },
    });
    expect(validateLockedDependencies({ repoRoot: rootPath })).toBeNull();
    createJson(rootPath, "node_modules/first/node_modules/@scope/nested/package.json", { name: "@scope/nested", version: "1.0.0" });
    expect(validateLockedDependencies({ repoRoot: rootPath })).toContain("node_modules/first/node_modules/@scope/nested");
  });

  it("does not accept a hoisted package in place of the required nested copy", () => {
    const rootPath = createTempRoot();
    createLockedFixture(rootPath, ".", { "node_modules/parent/node_modules/child": { version: "1.0.0" } });
    fs.renameSync(path.join(rootPath, "node_modules/parent/node_modules/child"), path.join(rootPath, "node_modules/child"));
    expect(validateLockedDependencies({ repoRoot: rootPath })).toContain("missing or unreadable installed package");
  });

  it.each([2, 3])("supports package lock version %s", (lockfileVersion) => {
    const rootPath = createTempRoot();
    createLockedFixture(rootPath);
    const lockPath = path.join(rootPath, "package-lock.json");
    const lock = JSON.parse(fs.readFileSync(lockPath, "utf8"));
    createJson(rootPath, "package-lock.json", { ...lock, lockfileVersion });
    expect(validateLockedDependencies({ repoRoot: rootPath })).toBeNull();
  });

  it("detects manifest drift and missing direct lock entries", () => {
    const rootPath = createTempRoot();
    createLockedFixture(rootPath);
    const manifest = { name: "fixture", version: "1.0.0", dependencies: { missing: "^1.0.0" } };
    createJson(rootPath, "package.json", manifest);
    expect(validateLockedDependencies({ repoRoot: rootPath })).toContain("declarations do not match");
    createJson(rootPath, "package-lock.json", { lockfileVersion: 3, packages: { "": manifest } });
    expect(validateLockedDependencies({ repoRoot: rootPath })).toContain("direct dependency is absent");
  });

  it.each(["package.json", "package-lock.json"])("reports malformed %s without echoing its contents", (file) => {
    const rootPath = createTempRoot();
    createLockedFixture(rootPath);
    createFile(rootPath, file, "PRIVATE_TOKEN=do-not-echo");
    const error = validateLockedDependencies({ repoRoot: rootPath });
    expect(error).toContain("unreadable metadata");
    expect(error).not.toContain("PRIVATE_TOKEN");
    expect(error).not.toContain(rootPath);
  });

  it.each(["../escape", "/outside", "node_modules/foo/../../escape", "node_modules\\foo", "vendor/foo"])("fails closed for unsupported lock path %s", (location) => {
    const rootPath = createTempRoot();
    createLockedFixture(rootPath);
    createJson(rootPath, "package-lock.json", { lockfileVersion: 3, packages: {
      "": { name: "fixture", version: "1.0.0", dependencies: {} },
      [location]: { version: "1.0.0" },
    } });
    const error = validateLockedDependencies({ repoRoot: rootPath });
    expect(error).toContain("unsupported package path");
    expect(error).not.toContain(location);
  });

  it("rejects lock links and installed symlinks", () => {
    const rootPath = createTempRoot();
    createLockedFixture(rootPath, ".", { "node_modules/linked": { version: "1.0.0", link: true } });
    expect(validateLockedDependencies({ repoRoot: rootPath })).toContain("unsupported package path, link");
    createLockedFixture(rootPath, ".", { "node_modules/linked": { version: "1.0.0" } });
    fs.renameSync(path.join(rootPath, "node_modules/linked"), path.join(rootPath, "actual-package"));
    fs.symlinkSync(path.join(rootPath, "actual-package"), path.join(rootPath, "node_modules/linked"), "dir");
    expect(validateLockedDependencies({ repoRoot: rootPath })).toContain("linked installed package");
  });

  it("skips only optional packages with known incompatible os or cpu constraints", () => {
    const rootPath = createTempRoot();
    createLockedFixture(rootPath);
    const manifest = { name: "fixture", version: "1.0.0", dependencies: {} };
    createJson(rootPath, "package-lock.json", { lockfileVersion: 3, packages: { "": manifest,
      "node_modules/no-os": { version: "1.0.0", optional: true, os: [`!${process.platform}`] },
      "node_modules/no-cpu": { version: "1.0.0", optional: true, cpu: [`!${process.arch}`] },
      "node_modules/no-os/node_modules/child": { version: "1.0.0", optional: true },
    } });
    expect(validateLockedDependencies({ repoRoot: rootPath })).toBeNull();
  });

  it.each([
    { optional: true },
    { optional: true, os: [process.platform] },
    { optional: true, cpu: [process.arch] },
    { optional: false, os: [`!${process.platform}`] },
  ])("does not silently skip a missing package with constraints %j", (constraints) => {
    const rootPath = createTempRoot();
    createLockedFixture(rootPath);
    const manifest = { name: "fixture", version: "1.0.0", dependencies: { required: "1.0.0" } };
    createJson(rootPath, "package.json", manifest);
    createJson(rootPath, "package-lock.json", { lockfileVersion: 3, packages: {
      "": manifest,
      "node_modules/required": { version: "1.0.0", ...constraints },
    } });
    expect(validateLockedDependencies({ repoRoot: rootPath })).toContain("missing or unreadable installed package");
  });

  it("allows an absent hoisted optional child reached only through an incompatible optional parent", () => {
    const rootPath = createTempRoot();
    const manifest = { name: "fixture", version: "1.0.0", optionalDependencies: { native: "1.0.0" } };
    createJson(rootPath, "package.json", manifest);
    createJson(rootPath, "package-lock.json", { lockfileVersion: 3, packages: {
      "": manifest,
      "node_modules/native": { version: "1.0.0", optional: true, os: [`!${process.platform}`], dependencies: { child: "1.0.0" } },
      "node_modules/child": { version: "1.0.0", optional: true },
    } });
    expect(validateLockedDependencies({ repoRoot: rootPath })).toBeNull();
    createJson(rootPath, "node_modules/child/package.json", { name: "child", version: "0.9.0" });
    expect(validateLockedDependencies({ repoRoot: rootPath })).toContain("does not match lockfile at node_modules/child");
    fs.rmSync(path.join(rootPath, "node_modules/child"), { recursive: true });
    const lock = JSON.parse(fs.readFileSync(path.join(rootPath, "package-lock.json"), "utf8"));
    lock.packages["node_modules/native"].os = [process.platform];
    createJson(rootPath, "package-lock.json", lock);
    createJson(rootPath, "node_modules/native/package.json", { name: "native", version: "1.0.0" });
    expect(validateLockedDependencies({ repoRoot: rootPath })).toContain("missing or unreadable installed package at node_modules/child");
  });

  it("resolves hoisted dependencies while preferring a nested lock entry", () => {
    const rootPath = createTempRoot();
    createLockedFixture(rootPath, ".", {
      "node_modules/parent": { version: "1.0.0", dependencies: { child: "1.0.0" } },
      "node_modules/child": { version: "1.0.0", optional: true },
      "node_modules/parent/node_modules/child": { version: "1.0.0", optional: true },
    });
    fs.rmSync(path.join(rootPath, "node_modules/parent/node_modules/child"), { recursive: true });
    expect(validateLockedDependencies({ repoRoot: rootPath })).toContain("missing or unreadable installed package at node_modules/parent/node_modules/child");
    const lock = JSON.parse(fs.readFileSync(path.join(rootPath, "package-lock.json"), "utf8"));
    delete lock.packages["node_modules/parent/node_modules/child"];
    createJson(rootPath, "package-lock.json", lock);
    expect(validateLockedDependencies({ repoRoot: rootPath })).toBeNull();
  });

  it("allows absent optional peers but requires regular peers and validates installed optional peers", () => {
    const rootPath = createTempRoot();
    createLockedFixture(rootPath, ".", {
      "node_modules/parent": { version: "1.0.0", peerDependencies: { peer: "1.0.0" }, peerDependenciesMeta: { peer: { optional: true } } },
    });
    expect(validateLockedDependencies({ repoRoot: rootPath })).toBeNull();
    const lock = JSON.parse(fs.readFileSync(path.join(rootPath, "package-lock.json"), "utf8"));
    lock.packages["node_modules/peer"] = { version: "1.0.0", optional: true };
    createJson(rootPath, "package-lock.json", lock);
    expect(validateLockedDependencies({ repoRoot: rootPath })).toBeNull();
    createJson(rootPath, "node_modules/peer/package.json", { name: "peer", version: "0.9.0" });
    expect(validateLockedDependencies({ repoRoot: rootPath })).toContain("does not match lockfile at node_modules/peer");
    fs.rmSync(path.join(rootPath, "node_modules/peer"), { recursive: true });
    lock.packages["node_modules/parent"].peerDependenciesMeta.peer.optional = false;
    createJson(rootPath, "package-lock.json", lock);
    expect(validateLockedDependencies({ repoRoot: rootPath })).toContain("missing or unreadable installed package at node_modules/peer");
  });

  it.each([
    { os: ["unknown-os"] }, { cpu: ["!unknown-cpu"] }, { os: "darwin" }, { cpu: [] }, { libc: ["musl"] },
  ])("fails closed for unknown or malformed platform constraints %j", (constraints) => {
    const rootPath = createTempRoot();
    createLockedFixture(rootPath, ".", { "node_modules/optional": { version: "1.0.0", optional: true, ...constraints } });
    expect(validateLockedDependencies({ repoRoot: rootPath })).toContain("unsupported platform constraint");
  });

  it.each([".", "backend"])("repairs stale %s versions even when executable files exist", (directory) => {
    const rootPath = createTempRoot();
    createTaskMetadata(rootPath);
    createLockedFixture(rootPath, directory === "." ? "backend" : ".", { "node_modules/tool": { version: "1.0.0" } });
    createLockedFixture(rootPath, directory, { "node_modules/tool": { version: "2.0.0" } });
    const prefix = directory === "." ? "" : "backend/";
    createJson(rootPath, `${prefix}node_modules/tool/package.json`, { name: "tool", version: "1.0.0" });
    createFile(rootPath, "node_modules/tool/bin.js");
    createFile(rootPath, "backend/node_modules/tool/bin.js");
    const repair = vi.fn(() => {
      createJson(rootPath, `${prefix}node_modules/tool/package.json`, { name: "tool", version: "2.0.0" });
      return { status: 0 };
    });
    const unusedInstall = vi.fn(() => ({ status: 0 }));
    const result = ensureTaskWorktreeDependencies({ repoRoot: rootPath, stdio: "pipe", logger: () => {},
      rootRequiredFiles: ["node_modules/tool/bin.js"], backendRequiredFiles: ["backend/node_modules/tool/bin.js"],
      rootRunInstall: directory === "." ? repair : unusedInstall,
      backendRunInstall: directory === "backend" ? repair : unusedInstall,
      backendValidateDependencies: () => null,
    });
    expect(result.status).toBe("ready");
    expect(repair).toHaveBeenCalledOnce();
    expect(unusedInstall).not.toHaveBeenCalled();
    expect(directory === "." ? result.root.validationErrorBefore : result.backend?.validationErrorBefore).toContain("does not match lockfile");
  });

  it.each([".", "backend"])("blocks still-stale %s dependencies after successful install exit", (directory) => {
    const rootPath = createTempRoot();
    createTaskMetadata(rootPath);
    createLockedFixture(rootPath, directory, { "node_modules/tool": { version: "2.0.0" } });
    createJson(rootPath, `${directory === "." ? "" : "backend/"}node_modules/tool/package.json`, { name: "tool", version: "1.0.0" });
    const runInstall = vi.fn(() => ({ status: 0 }));
    const runtimeValidator = vi.fn(() => null);
    const result = ensureTaskWorktreeDependencies({ repoRoot: rootPath, stdio: "pipe", logger: () => {},
      rootRequiredFiles: [], backendRequiredFiles: [], rootRunInstall: runInstall, backendRunInstall: runInstall,
      backendValidateDependencies: runtimeValidator,
    });
    expect(result.status).toBe(directory === "." ? "root_failed" : "backend_failed");
    expect(directory === "." ? result.root.status : result.backend?.status).toBe("missing_after_install");
    expect(runInstall).toHaveBeenCalledOnce();
    expect(runtimeValidator).not.toHaveBeenCalled();
  });
});
