import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const runGitBuffer = (repoRoot, args) => {
  const result = spawnSync("git", args, {
    cwd: repoRoot,
    encoding: null,
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.status !== 0) {
    throw new Error(`git ${args.join(" ")} failed: ${String(result.stderr || result.stdout || "unknown error").trim()}`);
  }
  return result.stdout ?? Buffer.alloc(0);
};

const listNullSeparatedPaths = (buffer) => buffer
  .toString("utf8")
  .split("\0")
  .filter(Boolean)
  .sort();

const hashFile = (filePath) => crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");

export const computeWorktreeSnapshotDigest = (repoRoot) => {
  const root = path.resolve(repoRoot);
  const head = runGitBuffer(root, ["rev-parse", "HEAD"]).toString("utf8").trim();
  const stagedDiff = runGitBuffer(root, ["diff", "--cached", "--binary", "HEAD"]);
  const worktreeDiff = runGitBuffer(root, ["diff", "--binary", "HEAD"]);
  const untrackedPaths = listNullSeparatedPaths(runGitBuffer(root, [
    "ls-files",
    "--others",
    "--exclude-standard",
    "-z",
  ]));
  const untracked = untrackedPaths.map((relativePath) => {
    const absolutePath = path.resolve(root, relativePath);
    if (!absolutePath.startsWith(`${root}${path.sep}`)) {
      throw new Error(`Untracked path escapes worktree: ${relativePath}`);
    }
    const stat = fs.lstatSync(absolutePath);
    if (!stat.isFile() || stat.isSymbolicLink()) {
      throw new Error(`Unsupported untracked artifact in QA snapshot: ${relativePath}`);
    }
    return {
      path: relativePath,
      mode: stat.mode & 0o777,
      size: stat.size,
      sha256: hashFile(absolutePath),
    };
  });

  const hash = crypto.createHash("sha256");
  hash.update(JSON.stringify({ version: 1, head, untracked }));
  hash.update("\0staged\0");
  hash.update(stagedDiff);
  hash.update("\0worktree\0");
  hash.update(worktreeDiff);
  return hash.digest("hex");
};

const isForbiddenGeneratedPath = (relativePath) => {
  const normalized = relativePath.replaceAll("\\", "/");
  const segments = normalized.split("/");
  const basename = segments.at(-1) ?? "";
  return segments.includes("__pycache__")
    || basename === ".DS_Store"
    || /\.(?:pyc|pyo)$/i.test(basename);
};

export const assertNoForbiddenGeneratedPaths = (relativePaths) => {
  if (!Array.isArray(relativePaths)) {
    throw new TypeError("relativePaths must be an array");
  }
  const blocked = [...new Set(relativePaths)]
    .filter(isForbiddenGeneratedPath)
    .sort();
  if (blocked.length > 0) {
    throw new Error(`Generated artifacts must not enter the task commit: ${blocked.join(", ")}`);
  }
  return blocked;
};

export const listForbiddenGeneratedChanges = (repoRoot) => {
  const root = path.resolve(repoRoot);
  const trackedChanges = listNullSeparatedPaths(runGitBuffer(root, [
    "diff",
    "--name-only",
    "-z",
    "HEAD",
  ]));
  const untrackedChanges = listNullSeparatedPaths(runGitBuffer(root, [
    "ls-files",
    "--others",
    "--exclude-standard",
    "-z",
  ]));
  return [...new Set([...trackedChanges, ...untrackedChanges])]
    .filter(isForbiddenGeneratedPath)
    .sort();
};

export const assertNoForbiddenGeneratedChanges = (repoRoot) => {
  const blocked = listForbiddenGeneratedChanges(repoRoot);
  return assertNoForbiddenGeneratedPaths(blocked);
};
