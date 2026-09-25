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
  const portable = String(value ?? "").trim().replaceAll("\\", "/");
  const normalized = path.posix.normalize(portable).replace(/^\.\//, "").replace(/\/$/, "");
  if (
    !normalized
    || normalized === "."
    || path.posix.isAbsolute(normalized)
    || /^[A-Za-z]:\//.test(normalized)
    || normalized.split("/").includes("..")
  ) {
    throw new Error(`Local-only path must stay inside the task worktree: ${value}`);
  }
  return normalized;
};

const isSameOrNested = (candidate, root) => candidate === root || candidate.startsWith(`${root}/`);

export const validateDisposableLocalOnlyDeclarations = (entries, preservePaths = []) => {
  if (!Array.isArray(entries)) {
    throw new Error("Disposable local-only declarations must be an array.");
  }
  const declarations = entries.map((entry, index) => {
    if (
      !entry
      || typeof entry.path !== "string"
      || entry.exact !== true
      || typeof entry.reason !== "string"
      || !entry.reason.trim()
    ) {
      throw new Error(
        `Disposable local-only declaration[${index}] must declare path, exact=true, and a non-empty reason.`,
      );
    }
    const relativePath = normalizeRelativePath(entry.path);
    if (entry.path !== relativePath) {
      throw new Error(`Disposable local-only path must use canonical relative syntax: ${entry.path}`);
    }
    return { path: relativePath, exact: true, reason: entry.reason.trim() };
  });
  for (let index = 0; index < declarations.length; index += 1) {
    const declaration = declarations[index];
    const policyOverlap = declarations.find((candidate, candidateIndex) => (
      candidateIndex !== index
      && (isSameOrNested(candidate.path, declaration.path) || isSameOrNested(declaration.path, candidate.path))
    ));
    if (policyOverlap) {
      throw new Error(`Disposable local-only declarations overlap: ${declaration.path} <-> ${policyOverlap.path}`);
    }
    const generatedOverlap = GENERATED_ROOTS.find((generatedRoot) => (
      isSameOrNested(declaration.path, generatedRoot) || isSameOrNested(generatedRoot, declaration.path)
    ));
    if (generatedOverlap) {
      throw new Error(`Disposable local-only path overlaps built-in generated output: ${declaration.path} <-> ${generatedOverlap}`);
    }
  }
  const normalizedPreservePaths = [...new Set(preservePaths.map(normalizeRelativePath))].sort();
  for (const preservePath of normalizedPreservePaths) {
    const overlap = declarations.find((declaration) => (
      isSameOrNested(preservePath, declaration.path) || isSameOrNested(declaration.path, preservePath)
    ));
    if (overlap) {
      throw new Error(`Local-only path cannot be both preserved and disposable: ${preservePath} <-> ${overlap.path}`);
    }
  }
  return declarations;
};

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

const hashFile = (filePath) => {
  const handle = fs.openSync(filePath, "r");
  const hash = crypto.createHash("sha256");
  const buffer = Buffer.allocUnsafe(1024 * 1024);
  try {
    let bytesRead = 0;
    do {
      bytesRead = fs.readSync(handle, buffer, 0, buffer.length, null);
      if (bytesRead > 0) hash.update(buffer.subarray(0, bytesRead));
    } while (bytesRead > 0);
  } finally {
    fs.closeSync(handle);
  }
  return hash.digest("hex");
};

const buildManifest = (sourcePath) => {
  const rootStat = fs.lstatSync(sourcePath);
  if (rootStat.isSymbolicLink()) {
    throw new Error(`Local-only preservation refuses symlinks: ${sourcePath}`);
  }
  const entries = [];
  const pending = [{ currentPath: sourcePath, relativePath: "" }];
  while (pending.length > 0) {
    const { currentPath, relativePath } = pending.pop();
    const stat = fs.lstatSync(currentPath);
    if (stat.isSymbolicLink()) {
      throw new Error(`Local-only preservation refuses symlinks: ${currentPath}`);
    }
    if (stat.isDirectory()) {
      const children = fs.readdirSync(currentPath).sort().reverse();
      for (const entry of children) {
        pending.push({
          currentPath: path.join(currentPath, entry),
          relativePath: relativePath ? `${relativePath}/${entry}` : entry,
        });
      }
      continue;
    }
    if (!stat.isFile()) {
      throw new Error(`Unsupported local-only artifact type: ${currentPath}`);
    }
    entries.push({
      path: relativePath || path.basename(currentPath),
      size: stat.size,
      mode: stat.mode & 0o777,
      sha256: hashFile(currentPath),
    });
  }
  return {
    rootType: rootStat.isDirectory() ? "directory" : "file",
    entries,
    digest: crypto.createHash("sha256").update(JSON.stringify(entries)).digest("hex"),
  };
};

const copyPreservedPath = ({ worktreePath, backupRoot, relativePath, preview = false }) => {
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
  } else if (!preview) {
    fs.mkdirSync(path.dirname(destinationPath), { recursive: true });
    fs.cpSync(sourcePath, destinationPath, { recursive: true, errorOnExist: true, force: false, preserveTimestamps: true });
    copied = true;
  }
  const destinationManifest = preview && !fs.existsSync(destinationPath) ? sourceManifest : buildManifest(destinationPath);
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

export const computeLocalOnlyInventoryFingerprint = (inventory) => {
  const fingerprintPayload = {
    taskId: inventory.taskId,
    worktreePath: path.resolve(inventory.worktreePath),
    mainWorktreePath: path.resolve(inventory.mainWorktreePath),
    generated: inventory.generated,
    disposable: inventory.disposable,
    disposablePolicySource: inventory.disposablePolicySource ?? null,
    preserved: (inventory.preserved ?? []).map((entry) => ({
      relativePath: entry.relativePath,
      destinationPath: entry.destinationPath,
      digest: entry.digest,
    })),
  };
  return crypto.createHash("sha256").update(JSON.stringify(fingerprintPayload)).digest("hex");
};

/**
 * @param {{taskId: string, worktreePath: string, mainWorktreePath: string, preservePaths?: string[], disposableDeclarations?: Array<{path: string, exact: true, reason: string}>, disposablePolicySource?: {path: string, sha256: string} | null}} input
 */
export const prepareLocalOnlyInventory = ({
  taskId,
  worktreePath,
  mainWorktreePath,
  preservePaths = [],
  disposableDeclarations = [],
  disposablePolicySource = null,
  preview = false,
}) => {
  const normalizedPreservePaths = [...new Set(preservePaths.map(normalizeRelativePath))].sort();
  const normalizedDisposableDeclarations = validateDisposableLocalOnlyDeclarations(
    disposableDeclarations,
    normalizedPreservePaths,
  );
  for (const declaration of normalizedDisposableDeclarations) {
    const trackedPaths = runGit(worktreePath, ["ls-files", "--", `:(literal)${declaration.path}`])
      .split("\n")
      .filter(Boolean);
    if (trackedPaths.length > 0) {
      throw new Error(`Disposable local-only root contains tracked paths: ${declaration.path}`);
    }
  }
  const ignoredRoots = listIgnoredRoots(worktreePath);
  const generated = [];
  const disposable = [];
  const preservedRoots = [];
  const blocked = [];

  for (const ignoredRoot of ignoredRoots) {
    if (GENERATED_ROOTS.some((generatedRoot) => isSameOrNested(ignoredRoot, generatedRoot))) {
      generated.push(ignoredRoot);
      continue;
    }
    const disposableDeclaration = normalizedDisposableDeclarations.find((entry) => entry.path === ignoredRoot);
    if (disposableDeclaration) {
      const manifest = buildManifest(path.resolve(worktreePath, ignoredRoot));
      disposable.push({
        relativePath: ignoredRoot,
        entryCount: manifest.entries.length,
        sizeBytes: manifest.entries.reduce((total, entry) => total + entry.size, 0),
        digest: manifest.digest,
        reason: disposableDeclaration.reason,
      });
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
    preview,
  }));
  const fingerprintPayload = {
    taskId,
    worktreePath: path.resolve(worktreePath),
    mainWorktreePath: path.resolve(mainWorktreePath),
    generated,
    disposable,
    disposablePolicySource,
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
    disposableRoots: disposable.map((entry) => entry.relativePath),
    preservedRoots,
    blocked,
    backupRoot,
    fingerprint: computeLocalOnlyInventoryFingerprint(fingerprintPayload),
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

export const verifyLocalOnlyInventorySnapshot = (inventory) => {
  const failures = [];
  if (!inventory || !fs.existsSync(inventory.worktreePath)) {
    return ["task worktree is missing before local-only snapshot verification"];
  }
  if (computeLocalOnlyInventoryFingerprint(inventory) !== inventory.fingerprint) {
    failures.push("local-only inventory fingerprint does not match its recorded contents");
  }
  const currentIgnoredRoots = listIgnoredRoots(inventory.worktreePath);
  if (JSON.stringify(currentIgnoredRoots) !== JSON.stringify(inventory.ignoredRoots)) {
    failures.push("ignored roots changed after inventory was recorded");
  }
  for (const entry of inventory.disposable ?? []) {
    const sourcePath = path.resolve(inventory.worktreePath, entry.relativePath);
    if (!fs.existsSync(sourcePath)) {
      failures.push(`${entry.relativePath}: disposable source is missing`);
      continue;
    }
    const manifest = buildManifest(sourcePath);
    const sizeBytes = manifest.entries.reduce((total, manifestEntry) => total + manifestEntry.size, 0);
    if (
      manifest.digest !== entry.digest
      || manifest.entries.length !== entry.entryCount
      || sizeBytes !== entry.sizeBytes
    ) {
      failures.push(`${entry.relativePath}: disposable source changed after inventory was recorded`);
    }
  }
  for (const entry of inventory.preserved ?? []) {
    const sourcePath = path.resolve(inventory.worktreePath, entry.relativePath);
    if (!fs.existsSync(sourcePath)) {
      failures.push(`${entry.relativePath}: preserved source is missing`);
      continue;
    }
    const manifest = buildManifest(sourcePath);
    if (manifest.digest !== entry.digest) {
      failures.push(`${entry.relativePath}: preserved source changed after backup was recorded`);
    }
  }
  return failures;
};
