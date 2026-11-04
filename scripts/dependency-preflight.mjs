import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm";

export const QA_REQUIRED_FILES = [
  "node_modules/eslint/bin/eslint.js",
  "node_modules/typescript/bin/tsc",
  "node_modules/vitest/vitest.mjs",
  "node_modules/next/dist/bin/next",
];

export const PREVIEW_ROOT_REQUIRED_FILES = [
  "node_modules/next/dist/bin/next",
  "node_modules/concurrently/dist/bin/concurrently.js",
];

export const QA_E2E_ROOT_REQUIRED_FILES = [
  "node_modules/next/dist/bin/next",
  "node_modules/playwright/cli.js",
];

export const PREVIEW_BACKEND_REQUIRED_FILES = [
  "backend/node_modules/express/index.js",
  "backend/node_modules/cors/lib/index.js",
  "backend/node_modules/better-sqlite3/package.json",
];

const isRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const packageNamePattern = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/i;
const packagePathPattern = /^(?:node_modules\/(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*)(?:\/node_modules\/(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*)*$/i;

const hasSymlink = (root, relativePath) => {
  let candidate = root;
  for (const part of relativePath.split("/")) {
    candidate = path.join(candidate, part);
    try {
      if (fs.lstatSync(candidate).isSymbolicLink()) return true;
    } catch (error) {
      if (error.code === "ENOENT") return false;
      throw error;
    }
  }
  return false;
};

const supportedPlatforms = {
  os: new Set(["any", "aix", "android", "darwin", "freebsd", "haiku", "linux", "openbsd", "openharmony", "sunos", "win32", "cygwin", "netbsd"]),
  cpu: new Set(["any", "arm", "arm64", "ia32", "loong64", "mips", "mipsel", "mips64el", "ppc", "ppc64", "riscv64", "s390", "s390x", "wasm32", "x64"]),
};

const platformMatches = (values, kind, current) => {
  if (values === undefined) return true;
  if (!Array.isArray(values) || values.length === 0 || values.some((value) =>
    typeof value !== "string" || !supportedPlatforms[kind].has(value.replace(/^!/, "")))) {
    throw new Error("Unsupported platform constraint");
  }
  if (values.includes(`!${current}`) || values.includes("!any")) return false;
  const positive = values.filter((value) => !value.startsWith("!"));
  return positive.length === 0 || positive.includes(current) || positive.includes("any");
};

/** Validate npm lockfile v2/v3 package locations without executing installed code.
 * @param {{ repoRoot: string; directory?: string }} params
 * @returns {string | null}
 */
export const validateLockedDependencies = ({ repoRoot, directory = "." }) => {
  const scope = directory === "." ? "root" : directory === "backend" ? "backend" : "directory";
  const fail = (reason) => `${scope} locked dependencies: ${reason}`;
  if (typeof directory !== "string" || (directory !== "." && !/^[a-z0-9_-]+(?:\/[a-z0-9_-]+)*$/i.test(directory))) {
    return fail("unsupported directory");
  }
  try {
    const normalizedRoot = fs.realpathSync(repoRoot);
    if (directory !== "." && hasSymlink(normalizedRoot, directory)) return fail("linked directory is unsupported");
    const root = path.resolve(normalizedRoot, directory);
    for (const file of ["package.json", "package-lock.json"]) {
      if (hasSymlink(root, file)) return fail("linked manifest or lockfile is unsupported");
    }
    const manifest = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
    const lock = JSON.parse(fs.readFileSync(path.join(root, "package-lock.json"), "utf8"));
    if (!isRecord(manifest) || !isRecord(lock) || ![2, 3].includes(lock.lockfileVersion) || !isRecord(lock.packages) || !isRecord(lock.packages[""])) {
      return fail("malformed manifest or unsupported lockfile");
    }
    const lockedRoot = lock.packages[""];
    if (manifest.name !== lockedRoot.name || manifest.version !== lockedRoot.version) return fail("manifest does not match lockfile");
    const peerMetadata = (value) => {
      if (value === undefined) return "[]";
      if (!isRecord(value) || Object.entries(value).some(([name, meta]) => !packageNamePattern.test(name)
        || !isRecord(meta) || Object.keys(meta).some((key) => key !== "optional")
        || (meta.optional !== undefined && typeof meta.optional !== "boolean"))) {
        throw new Error("Unsupported peer metadata");
      }
      return JSON.stringify(Object.entries(value).map(([name, meta]) => [name, meta.optional ?? false]).sort(([a], [b]) => a.localeCompare(b)));
    };
    if (peerMetadata(manifest.peerDependenciesMeta) !== peerMetadata(lockedRoot.peerDependenciesMeta)) return fail("manifest peer metadata does not match lockfile");
    for (const section of ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"]) {
      const declared = manifest[section] ?? {};
      const locked = lockedRoot[section] ?? {};
      if (!isRecord(declared) || !isRecord(locked) || Object.keys(declared).length !== Object.keys(locked).length ||
        Object.entries(declared).some(([name, spec]) => !packageNamePattern.test(name) || typeof spec !== "string" || spec !== locked[name])) {
        return fail("manifest dependency declarations do not match lockfile");
      }
      if (section !== "peerDependencies" && Object.keys(declared).some((name) => !Object.hasOwn(lock.packages, `node_modules/${name}`))) {
        return fail("direct dependency is absent from lockfile");
      }
    }
    const entries = Object.entries(lock.packages).filter(([location]) => location !== "");
    const incompatible = [];
    for (const [location, entry] of entries) {
      if (!packagePathPattern.test(location) || !isRecord(entry) || entry.link ||
        typeof entry.version !== "string" || !entry.version.trim() ||
        (entry.name !== undefined && (typeof entry.name !== "string" || !packageNamePattern.test(entry.name))) ||
        (entry.optional !== undefined && typeof entry.optional !== "boolean")) {
        return fail("unsupported package path, link or lock entry");
      }
      const osMatches = platformMatches(entry.os, "os", process.platform);
      const cpuMatches = platformMatches(entry.cpu, "cpu", process.arch);
      if (entry.libc !== undefined) return fail("unsupported platform constraint");
      if (entry.optional === true && (!osMatches || !cpuMatches)) incompatible.push(location);
      for (const section of ["dependencies", "optionalDependencies", "peerDependencies"]) {
        if (entry[section] !== undefined && (!isRecord(entry[section]) || Object.entries(entry[section]).some(([name, spec]) =>
          !packageNamePattern.test(name) || typeof spec !== "string"))) return fail("malformed dependency graph");
      }
      if (entry.peerDependenciesMeta !== undefined && (!isRecord(entry.peerDependenciesMeta) ||
        Object.entries(entry.peerDependenciesMeta).some(([name, meta]) => !packageNamePattern.test(name) ||
          !isRecord(meta) || (meta.optional !== undefined && typeof meta.optional !== "boolean")))) {
        return fail("malformed peer dependency metadata");
      }
    }
    const isIncompatible = (location) => incompatible.some((parent) => location === parent || location.startsWith(`${parent}/node_modules/`));
    const resolveLockedPackage = (location, name) => {
      let base = location;
      while (true) {
        if (path.posix.basename(base) !== "node_modules") {
          const candidate = base ? `${base}/node_modules/${name}` : `node_modules/${name}`;
          if (Object.hasOwn(lock.packages, candidate)) return candidate;
        }
        if (!base) return null;
        const parent = path.posix.dirname(base);
        base = parent === "." ? "" : parent;
      }
    };
    const active = new Set();
    const pending = [""];
    while (pending.length > 0) {
      const location = pending.pop();
      const entry = lock.packages[location];
      const dependencies = { ...entry.dependencies, ...(location === "" ? entry.devDependencies : {}), ...entry.optionalDependencies };
      for (const [name, spec] of Object.entries(entry.peerDependencies ?? {})) {
        if (Object.hasOwn(dependencies, name)) continue;
        const target = resolveLockedPackage(location, name);
        // An optional peer may legitimately remain absent; an installed peer still needs validation.
        if (entry.peerDependenciesMeta?.[name]?.optional === true &&
          (!target || !fs.existsSync(path.join(root, target, "package.json")))) continue;
        dependencies[name] = spec;
      }
      for (const name of Object.keys(dependencies)) {
        const target = resolveLockedPackage(location, name);
        if (!target) return fail("active dependency is absent from lockfile");
        if (!active.has(target) && !isIncompatible(target)) {
          active.add(target);
          pending.push(target);
        }
      }
    }
    for (const [location, entry] of entries) {
      if (hasSymlink(root, `${location}/package.json`)) return fail(`linked installed package is unsupported at ${location}`);
      if ((isIncompatible(location) || (entry.optional === true && !active.has(location))) && !fs.existsSync(path.join(root, location, "package.json"))) continue;
      let installed;
      try {
        installed = JSON.parse(fs.readFileSync(path.join(root, location, "package.json"), "utf8"));
      } catch {
        return fail(`missing or unreadable installed package at ${location}`);
      }
      const expectedName = entry.name ?? location.split("node_modules/").at(-1);
      if (!isRecord(installed) || installed.name !== expectedName || installed.version !== entry.version) {
        return fail(`installed package does not match lockfile at ${location}`);
      }
    }
    const inspectInstalled = (modules) => {
      if (!fs.existsSync(path.join(root, modules))) return;
      for (const entry of fs.readdirSync(path.join(root, modules), { withFileTypes: true })) {
        if ([".bin", ".package-lock.json", ".vite", ".cache"].includes(entry.name)) continue;
        const locations = entry.name.startsWith("@") && entry.isDirectory()
          ? fs.readdirSync(path.join(root, modules, entry.name)).map((name) => `${modules}/${entry.name}/${name}`)
          : [`${modules}/${entry.name}`];
        for (const location of locations) {
          if (!packagePathPattern.test(location) || !Object.hasOwn(lock.packages, location)
            || hasSymlink(root, location)) throw new Error("Unexpected installed package");
          inspectInstalled(`${location}/node_modules`);
        }
      }
    };
    try { inspectInstalled("node_modules"); }
    catch { return fail("installed package is absent from lockfile or linked"); }
    return null;
  } catch {
    // Filesystem and JSON exceptions can contain paths or source contents; keep diagnostics bounded.
    return fail("unreadable metadata or unsupported platform constraint");
  }
};

/**
 * @param {{
 *   repoRoot: string;
 *   stdio?: import("node:child_process").StdioOptions;
 *   logger?: (message: string) => void;
 *   rootRequiredFiles?: string[];
 *   backendRequiredFiles?: string[];
 *   rootInstallArgs?: string[];
 *   backendInstallArgs?: string[];
 *   rootRunInstall?: (params: { repoRoot: string; installArgs: string[]; stdio: import("node:child_process").StdioOptions }) => { status: number | null; error?: Error | null };
 *   backendRunInstall?: (params: { repoRoot: string; installArgs: string[]; stdio: import("node:child_process").StdioOptions }) => { status: number | null; error?: Error | null };
 *   backendValidateDependencies?: (params: { repoRoot: string }) => string | null;
 * }} params
 * @returns {{
 *   status: "ready" | "root_failed" | "backend_failed";
 *   root: ReturnType<typeof ensureDependenciesInstalled>;
 *   backend: ReturnType<typeof ensureDependenciesInstalled> | null;
 * }}
 */
export const ensureTaskWorktreeDependencies = ({
  repoRoot,
  stdio = "inherit",
  logger = console.log,
  rootRequiredFiles = QA_REQUIRED_FILES,
  backendRequiredFiles = PREVIEW_BACKEND_REQUIRED_FILES,
  rootInstallArgs = ["ci"],
  backendInstallArgs = ["--prefix", "backend", "ci"],
  rootRunInstall = defaultRunInstall,
  backendRunInstall = defaultRunInstall,
  backendValidateDependencies = validateBackendRuntimeDependencies,
}) => {
  const root = ensureDependenciesInstalled({
    repoRoot,
    requiredFiles: rootRequiredFiles,
    installArgs: rootInstallArgs,
    label: "task-worktree/root",
    stdio,
    runInstall: rootRunInstall,
    validateDependencies: ({ repoRoot: root }) => validateLockedDependencies({ repoRoot: root }),
    logger,
  });
  if (!isDependencyPreflightSuccessful(root.status)) {
    return {
      status: "root_failed",
      root,
      backend: null,
    };
  }

  const backend = ensureDependenciesInstalled({
    repoRoot,
    requiredFiles: backendRequiredFiles,
    installArgs: backendInstallArgs,
    label: "task-worktree/backend",
    stdio,
    runInstall: backendRunInstall,
    validateDependencies: ({ repoRoot: root }) => validateLockedDependencies({ repoRoot: root, directory: "backend" }) ?? backendValidateDependencies({ repoRoot: root }),
    logger,
  });
  if (!isDependencyPreflightSuccessful(backend.status)) {
    return {
      status: "backend_failed",
      root,
      backend,
    };
  }

  return {
    status: "ready",
    root,
    backend,
  };
};

/**
 * @param {{
 *   status: "ready" | "root_failed" | "backend_failed";
 *   root: ReturnType<typeof ensureDependenciesInstalled>;
 *   backend: ReturnType<typeof ensureDependenciesInstalled> | null;
 * }} result
 * @returns {string}
 */
export const describeTaskWorktreeDependencyFailure = (result) => {
  if (result.status === "root_failed") {
    return describeDependencyPreflightFailure(result.root);
  }
  if (result.status === "backend_failed" && result.backend) {
    return describeDependencyPreflightFailure(result.backend);
  }
  return "";
};

/**
 * @param {{ repoRoot: string; requiredFiles: string[] }} params
 * @returns {string[]}
 */
export const resolveMissingDependencyFiles = ({ repoRoot, requiredFiles }) => {
  const normalizedRoot = path.resolve(repoRoot);
  const normalizedFiles = Array.isArray(requiredFiles) ? requiredFiles : [];
  return normalizedFiles.filter((relativeFilePath) => {
    const candidatePath = path.join(normalizedRoot, relativeFilePath);
    return !fs.existsSync(candidatePath);
  });
};

const defaultRunInstall = ({ repoRoot, installArgs, stdio }) => {
  return spawnSync(npmCommand, installArgs, {
    cwd: repoRoot,
    stdio,
    env: process.env,
  });
};

const normalizeValidationError = (value) => {
  const message = typeof value === "string" ? value.trim() : "";
  return message.length > 0 ? message : null;
};

const runDependencyValidator = ({ repoRoot, validateDependencies }) => {
  if (typeof validateDependencies !== "function") {
    return null;
  }

  try {
    return normalizeValidationError(validateDependencies({ repoRoot: path.resolve(repoRoot) }));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return `validator threw: ${message}`;
  }
};

export const validateBackendRuntimeDependencies = ({ repoRoot }) => {
  const backendRoot = path.join(path.resolve(repoRoot), "backend");
  const result = spawnSync(
    process.execPath,
    [
      "-e",
      [
        "require('express');",
        "require('cors');",
        "const Database = require('better-sqlite3');",
        "const db = new Database(':memory:');",
        "db.close();",
      ].join(" "),
    ],
    {
      cwd: backendRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      env: process.env,
    },
  );

  if (result.error) {
    return `backend runtime dependency check failed to start: ${result.error.message}`;
  }

  if (result.status !== 0) {
    const output = [result.stderr, result.stdout]
      .map((value) => String(value || "").trim())
      .filter(Boolean)
      .join("\n");
    return `backend runtime dependencies are invalid: ${output || `exit code ${result.status}`}`;
  }

  return null;
};

/**
 * @param {{
 *   repoRoot: string;
 *   requiredFiles: string[];
 *   installArgs: string[];
 *   label: string;
 *   stdio?: import("node:child_process").StdioOptions;
 *   runInstall?: (params: { repoRoot: string; installArgs: string[]; stdio: import("node:child_process").StdioOptions }) => { status: number | null; error?: Error | null };
 *   validateDependencies?: (params: { repoRoot: string }) => string | null;
 *   logger?: (message: string) => void;
 * }} params
 * @returns {{
 *   status: "ready" | "installed" | "install_failed" | "missing_after_install";
 *   missingBefore: string[];
 *   missingAfter: string[];
  *   installExitCode: number | null;
  *   installError: string | null;
  *   installCommand: string;
 *   validationErrorBefore: string | null;
 *   validationErrorAfter: string | null;
 * }}
 */
export const ensureDependenciesInstalled = ({
  repoRoot,
  requiredFiles,
  installArgs,
  label,
  stdio = "inherit",
  runInstall = defaultRunInstall,
  validateDependencies = null,
  logger = console.log,
}) => {
  const normalizedRoot = path.resolve(repoRoot);
  const normalizedRequiredFiles = Array.isArray(requiredFiles) ? requiredFiles : [];
  const normalizedInstallArgs = Array.isArray(installArgs) && installArgs.length > 0 ? installArgs : ["ci"];
  const safeLabel = typeof label === "string" && label.trim().length > 0 ? label.trim() : "dependency preflight";
  const installCommand = `npm ${normalizedInstallArgs.join(" ")}`.trim();

  const missingBefore = resolveMissingDependencyFiles({
    repoRoot: normalizedRoot,
    requiredFiles: normalizedRequiredFiles,
  });
  const validationErrorBefore = missingBefore.length === 0
    ? runDependencyValidator({
      repoRoot: normalizedRoot,
      validateDependencies,
    })
    : null;

  if (missingBefore.length === 0 && !validationErrorBefore) {
    return {
      status: "ready",
      missingBefore: [],
      missingAfter: [],
      installExitCode: null,
      installError: null,
      installCommand,
      validationErrorBefore: null,
      validationErrorAfter: null,
    };
  }

  if (missingBefore.length > 0) {
    logger(`[dependency-preflight] ${safeLabel}: missing required files: ${missingBefore.join(", ")}`);
  }
  if (validationErrorBefore) {
    logger(`[dependency-preflight] ${safeLabel}: dependency validation failed: ${validationErrorBefore}`);
  }
  logger(`[dependency-preflight] ${safeLabel}: running ${installCommand}`);

  const installRun = runInstall({
    repoRoot: normalizedRoot,
    installArgs: normalizedInstallArgs,
    stdio,
  });
  const installExitCode = typeof installRun?.status === "number" ? installRun.status : 1;
  const installError = installRun?.error ? installRun.error.message : null;

  if (installRun?.error || installExitCode !== 0) {
    return {
      status: "install_failed",
      missingBefore,
      missingAfter: [...missingBefore],
      installExitCode,
      installError,
      installCommand,
      validationErrorBefore,
      validationErrorAfter: validationErrorBefore,
    };
  }

  const missingAfter = resolveMissingDependencyFiles({
    repoRoot: normalizedRoot,
    requiredFiles: normalizedRequiredFiles,
  });
  const validationErrorAfter = runDependencyValidator({
    repoRoot: normalizedRoot,
    validateDependencies,
  });

  if (missingAfter.length > 0 || validationErrorAfter) {
    return {
      status: "missing_after_install",
      missingBefore,
      missingAfter,
      installExitCode,
      installError: null,
      installCommand,
      validationErrorBefore,
      validationErrorAfter,
    };
  }

  logger(`[dependency-preflight] ${safeLabel}: dependencies are ready`);
  return {
    status: "installed",
    missingBefore,
    missingAfter: [],
    installExitCode,
    installError: null,
    installCommand,
    validationErrorBefore,
    validationErrorAfter: null,
  };
};

/**
 * @param {{
 *   status: "ready" | "installed" | "install_failed" | "missing_after_install";
 *   missingAfter: string[];
  *   installExitCode: number | null;
  *   installError: string | null;
  *   installCommand: string;
 *   validationErrorAfter?: string | null;
 * }} result
 * @returns {string}
 */
export const describeDependencyPreflightFailure = (result) => {
  if (result.status === "install_failed") {
    const reason = result.installError ?? `exit ${String(result.installExitCode ?? 1)}`;
    return `${result.installCommand} failed (${reason})`;
  }
  if (result.status === "missing_after_install") {
    if (result.missingAfter.length > 0 && result.validationErrorAfter) {
      return `${result.installCommand} completed, but required files are still missing: ${result.missingAfter.join(", ")}; validation still fails: ${result.validationErrorAfter}`;
    }
    if (result.validationErrorAfter) {
      return `${result.installCommand} completed, but dependency validation still fails: ${result.validationErrorAfter}`;
    }
    return `${result.installCommand} completed, but required files are still missing: ${result.missingAfter.join(", ")}`;
  }
  return "";
};

export const isDependencyPreflightSuccessful = (status) => {
  return status === "ready" || status === "installed";
};
