import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const GENERATED_ROOTS = [
  ".next",
  ".playwright-cli",
  "backend/node_modules",
  "next-env.d.ts",
  "node_modules",
  "out",
  "tmp",
  "tsconfig.tsbuildinfo",
];

const normalizeRelativePath = (value) => {
  const normalized = String(value ?? "").trim().replaceAll("\\", "/").replace(/^\.\//, "").replace(/\/$/, "");
  if (!normalized || normalized === "." || path.posix.isAbsolute(normalized) || normalized.split("/").includes("..")) {
    throw new Error(`Local-only preserve path must stay inside the task worktree: ${value}`);
  }
  return normalized;
};

const isSameOrNested = (candidate, root) => candidate === root || candidate.startsWith(`${root}/`);

const listLeafPaths = (worktreePath, relativeRoot) => {
  const absoluteRoot = path.resolve(worktreePath, relativeRoot);
  if (!fs.existsSync(absoluteRoot)) return [];
  const leaves = [];
  const walk = (currentPath, currentRelativePath) => {
    const stat = fs.lstatSync(currentPath);
    if (stat.isSymbolicLink()) {
      throw new Error(`Local-only inventory refuses symlinks: ${currentRelativePath}`);
    }
    if (stat.isDirectory()) {
      for (const entry of fs.readdirSync(currentPath).sort()) {
        walk(path.join(currentPath, entry), `${currentRelativePath}/${entry}`);
      }
      return;
    }
    leaves.push(currentRelativePath);
  };
  walk(absoluteRoot, relativeRoot);
  return leaves;
};

const runGit = (repoRoot, args) => {
  const result = spawnSync("git", args, { cwd: repoRoot, encoding: "utf8" });
  if (result.status !== 0) {
    throw new Error(`git ${args.join(" ")} failed: ${(result.stderr || result.stdout || "unknown error").trim()}`);
  }
  return result.stdout ?? "";
};

const assertBackupRootIgnored = (mainWorktreePath, backupRoot) => {
  const relativeBackupRoot = path.relative(mainWorktreePath, backupRoot).replaceAll("\\", "/");
  const result = spawnSync("git", ["check-ignore", "--quiet", "--no-index", relativeBackupRoot], {
    cwd: mainWorktreePath,
    encoding: "utf8",
  });
  if (result.status !== 0) {
    throw new Error(`Local-only backup root must be ignored by canonical main: ${relativeBackupRoot}`);
  }
};

const listIgnoredRoots = (worktreePath) => {
  return runGit(worktreePath, ["status", "--porcelain", "--ignored=matching", "--untracked-files=normal"])
    .split("\n")
    .filter((line) => line.startsWith("!! "))
    .map((line) => normalizeRelativePath(line.slice(3)))
    .filter((entry, index, entries) => entries.indexOf(entry) === index)
    .sort();
};

const buildManifest = (sourcePath) => {
  const rootStat = fs.lstatSync(sourcePath);
  if (rootStat.isSymbolicLink()) {
    throw new Error(`Local-only preservation refuses symlinks: ${sourcePath}`);
  }
  const entries = [];
  const walk = (currentPath, relativePath) => {
    const stat = fs.lstatSync(currentPath);
    if (stat.isSymbolicLink()) {
      throw new Error(`Local-only preservation refuses symlinks: ${currentPath}`);
    }
    if (stat.isDirectory()) {
      for (const entry of fs.readdirSync(currentPath).sort()) {
        walk(path.join(currentPath, entry), relativePath ? `${relativePath}/${entry}` : entry);
      }
      return;
    }
    if (!stat.isFile()) {
      throw new Error(`Unsupported local-only artifact type: ${currentPath}`);
    }
    entries.push({
      path: relativePath || path.basename(currentPath),
      size: stat.size,
      mode: stat.mode & 0o777,
      sha256: crypto.createHash("sha256").update(fs.readFileSync(currentPath)).digest("hex"),
    });
  };
  walk(sourcePath, "");
  return {
    rootType: rootStat.isDirectory() ? "directory" : "file",
    entries,
    digest: crypto.createHash("sha256").update(JSON.stringify(entries)).digest("hex"),
  };
};

const copyPreservedPath = ({ worktreePath, backupRoot, relativePath }) => {
  const sourcePath = path.resolve(worktreePath, relativePath);
  const destinationPath = path.resolve(backupRoot, relativePath);
  if (!sourcePath.startsWith(`${path.resolve(worktreePath)}${path.sep}`)) {
    throw new Error(`Local-only source escapes the task worktree: ${relativePath}`);
  }
  if (!destinationPath.startsWith(`${path.resolve(backupRoot)}${path.sep}`)) {
    throw new Error(`Local-only destination escapes the backup root: ${relativePath}`);
  }
  if (!fs.existsSync(sourcePath)) {
    throw new Error(`Declared local-only path is missing: ${relativePath}`);
  }

  const sourceManifest = buildManifest(sourcePath);
  let copied = false;
  if (fs.existsSync(destinationPath)) {
    const destinationManifest = buildManifest(destinationPath);
    if (destinationManifest.digest !== sourceManifest.digest) {
      throw new Error(`Local-only backup already exists with different content: ${relativePath}`);
    }
  } else {
    fs.mkdirSync(path.dirname(destinationPath), { recursive: true });
    fs.cpSync(sourcePath, destinationPath, { recursive: true, errorOnExist: true, force: false, preserveTimestamps: true });
    copied = true;
  }
  const destinationManifest = buildManifest(destinationPath);
  if (destinationManifest.digest !== sourceManifest.digest) {
    throw new Error(`Local-only backup verification failed: ${relativePath}`);
  }
  return {
    relativePath,
    sourcePath,
    destinationPath,
    copied,
    manifest: sourceManifest,
  };
};

/**
 * @param {{taskId: string, worktreePath: string, mainWorktreePath: string, preservePaths?: string[]}} input
 */
export const prepareLocalOnlyInventory = ({ taskId, worktreePath, mainWorktreePath, preservePaths = [] }) => {
  const normalizedPreservePaths = [...new Set(preservePaths.map(normalizeRelativePath))].sort();
  const ignoredRoots = listIgnoredRoots(worktreePath);
  const generated = [];
  const preservedRoots = [];
  const blocked = [];

  for (const ignoredRoot of ignoredRoots) {
    if (GENERATED_ROOTS.some((generatedRoot) => isSameOrNested(ignoredRoot, generatedRoot))) {
      generated.push(ignoredRoot);
      continue;
    }
    const ignoredLeaves = listLeafPaths(worktreePath, ignoredRoot);
    if (
      ignoredLeaves.length > 0
      && ignoredLeaves.every((leafPath) => normalizedPreservePaths.some((preservePath) => isSameOrNested(leafPath, preservePath)))
    ) {
      preservedRoots.push(ignoredRoot);
      continue;
    }
    blocked.push(ignoredRoot);
  }

  if (blocked.length > 0) {
    throw new Error(`Unknown ignored/local-only paths block cleanup: ${blocked.join(", ")}`);
  }

  const backupRoot = path.join(mainWorktreePath, "runtime", "preserved-worktree-artifacts", taskId);
  assertBackupRootIgnored(mainWorktreePath, backupRoot);
  const preserved = normalizedPreservePaths.map((relativePath) => copyPreservedPath({
    worktreePath,
    backupRoot,
    relativePath,
  }));
  const fingerprintPayload = {
    taskId,
    worktreePath: path.resolve(worktreePath),
    mainWorktreePath: path.resolve(mainWorktreePath),
    generated,
    preserved: preserved.map((entry) => ({
      relativePath: entry.relativePath,
      destinationPath: entry.destinationPath,
      digest: entry.manifest.digest,
    })),
  };

  return {
    version: 1,
    status: "passed",
    ...fingerprintPayload,
    ignoredRoots,
    preservedRoots,
    blocked,
    backupRoot,
    fingerprint: crypto.createHash("sha256").update(JSON.stringify(fingerprintPayload)).digest("hex"),
  };
};

export const verifyPreservedLocalOnlyInventory = (inventory) => {
  const failures = [];
  for (const entry of inventory.preserved) {
    if (!fs.existsSync(entry.destinationPath)) {
      failures.push(`${entry.relativePath}: backup is missing`);
      continue;
    }
    const manifest = buildManifest(entry.destinationPath);
    if (manifest.digest !== entry.digest) {
      failures.push(`${entry.relativePath}: backup digest mismatch`);
    }
  }
  return failures;
};
