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
    const rootRequiredFile = "node_modules/vitest/vitest.mjs";
    const backendRequiredFile = "backend/node_modules/better-sqlite3/package.json";

    const result = ensureTaskWorktreeDependencies({
      repoRoot: rootPath,
      stdio: "pipe",
      logger: () => {},
      rootRequiredFiles: [rootRequiredFile],
      backendRequiredFiles: [backendRequiredFile],
      rootRunInstall: () => {
        createFile(rootPath, rootRequiredFile);
        return { status: 0 };
      },
      backendRunInstall: () => {
        createFile(rootPath, backendRequiredFile);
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
