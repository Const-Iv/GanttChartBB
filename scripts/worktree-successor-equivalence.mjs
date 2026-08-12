import crypto from "node:crypto";
import { spawnSync } from "node:child_process";

const OPERATIONAL_PATHS = [
  "CODEX_MEMORY.md",
  "Docs/qa-implementation-log.md",
  "Docs/task-history.md",
  "Docs/triz-usage-log.md",
];
const GIT_MAX_BUFFER_BYTES = 64 * 1024 * 1024;

const runGit = (repoRoot, args, { allowFailure = false, input = undefined } = {}) => {
  const result = spawnSync("git", args, {
    cwd: repoRoot,
    encoding: "utf8",
    input,
    maxBuffer: GIT_MAX_BUFFER_BYTES,
  });
  if (result.error) {
    throw new Error(`git ${args.join(" ")} failed: ${result.error.message}`);
  }
  if (!allowFailure && result.status !== 0) {
    throw new Error(`git ${args.join(" ")} failed: ${(result.stderr || result.stdout || "unknown error").trim()}`);
  }
  return {
    status: result.status ?? 1,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
  };
};

const resolveCommit = (repoRoot, commitish) => {
  const result = runGit(repoRoot, ["rev-parse", "--verify", `${commitish}^{commit}`], { allowFailure: true });
  if (result.status !== 0) {
    throw new Error(`Commit is not readable: ${commitish}`);
  }
  return result.stdout.trim();
};

const assertAncestor = (repoRoot, ancestorSha, descendantSha, label) => {
  const result = runGit(repoRoot, ["merge-base", "--is-ancestor", ancestorSha, descendantSha], {
    allowFailure: true,
  });
  if (result.status !== 0) {
    throw new Error(`${label}: ${ancestorSha} is not an ancestor of ${descendantSha}.`);
  }
};

const getFirstParent = (repoRoot, commitSha) => {
  const parts = runGit(repoRoot, ["rev-list", "--parents", "-n", "1", commitSha])
    .stdout.trim()
    .split(/\s+/);
  if (parts.length < 2) {
    throw new Error(`Task commit has no parent: ${commitSha}`);
  }
  return parts[1];
};

const parseNameStatus = (raw) => {
  const tokens = raw.split("\0").filter(Boolean);
  const changes = [];
  for (let index = 0; index < tokens.length;) {
    const status = tokens[index];
    index += 1;
    const pathCount = status.startsWith("R") || status.startsWith("C") ? 2 : 1;
    const paths = tokens.slice(index, index + pathCount);
    if (paths.length !== pathCount) {
      throw new Error(`Invalid name-status record for ${status}.`);
    }
    changes.push({ status, paths });
    index += pathCount;
  }
  return changes;
};

const getFunctionalChanges = (repoRoot, baseSha, taskCommitSha) => {
  const pathspecs = [".", ...OPERATIONAL_PATHS.map((filePath) => `:(exclude)${filePath}`)];
  const raw = runGit(repoRoot, [
    "diff",
    "--name-status",
    "-z",
    `${baseSha}..${taskCommitSha}`,
    "--",
    ...pathspecs,
  ]).stdout;
  return { changes: parseNameStatus(raw), pathspecs };
};

const pathExistsAtCommit = (repoRoot, commitSha, filePath) => {
  return runGit(repoRoot, ["cat-file", "-e", `${commitSha}:${filePath}`], { allowFailure: true }).status === 0;
};

const stablePatchId = (repoRoot, patch) => {
  const result = spawnSync("git", ["patch-id", "--stable"], {
    cwd: repoRoot,
    encoding: "utf8",
    input: patch,
  });
  if (result.status !== 0) {
    throw new Error(`Unable to calculate task patch-id: ${(result.stderr || result.stdout || "").trim()}`);
  }
  const patchId = result.stdout.trim().split(/\s+/)[0] ?? "";
  if (!patchId) {
    throw new Error("Successor cleanup requires a non-empty functional task patch.");
  }
  return patchId;
};

export const proveSuccessorCleanupLineage = ({
  repoRoot,
  taskCommitish,
  successorCommitish,
  expectedBaseCommitish,
  mainRef = "HEAD",
}) => {
  const taskCommitSha = resolveCommit(repoRoot, taskCommitish);
  const successorCommitSha = resolveCommit(repoRoot, successorCommitish);
  const mainSha = resolveCommit(repoRoot, mainRef);
  const headSha = resolveCommit(repoRoot, "HEAD");
  const expectedBaseSha = resolveCommit(repoRoot, expectedBaseCommitish);

  if (mainSha !== headSha) {
    throw new Error(`Successor cleanup requires ${mainRef} to match current HEAD.`);
  }
  if (taskCommitSha === successorCommitSha) {
    throw new Error("Successor cleanup requires a distinct successor commit.");
  }

  const taskBaseSha = getFirstParent(repoRoot, taskCommitSha);
  if (taskBaseSha !== expectedBaseSha) {
    throw new Error(`Recorded task base does not match the task first parent: ${expectedBaseSha}.`);
  }

  assertAncestor(repoRoot, taskCommitSha, successorCommitSha, "Invalid successor lineage");
  assertAncestor(repoRoot, successorCommitSha, mainSha, "Successor is not published in current main");

  const { changes, pathspecs } = getFunctionalChanges(repoRoot, taskBaseSha, taskCommitSha);
  if (changes.length === 0) {
    throw new Error("Successor cleanup requires non-operational tracked task changes.");
  }

  for (const change of changes) {
    const kind = change.status[0];
    const sourcePath = change.paths[0];
    const targetPath = change.paths.at(-1) ?? sourcePath;
    if (kind === "D") {
      if (pathExistsAtCommit(repoRoot, successorCommitSha, sourcePath) || pathExistsAtCommit(repoRoot, mainSha, sourcePath)) {
        throw new Error(`Task-deleted path was reintroduced after publication: ${sourcePath}`);
      }
      continue;
    }
    if (!pathExistsAtCommit(repoRoot, successorCommitSha, targetPath)) {
      throw new Error(`Successor commit dropped a task path: ${targetPath}`);
    }
    if (!pathExistsAtCommit(repoRoot, mainSha, targetPath)) {
      throw new Error(`Current main dropped a task path: ${targetPath}`);
    }
  }

  const taskPatch = runGit(repoRoot, [
    "diff",
    "--binary",
    "--full-index",
    taskBaseSha,
    taskCommitSha,
    "--",
    ...pathspecs,
  ]).stdout;
  const taskPatchId = stablePatchId(repoRoot, taskPatch);
  const ancestryCommits = runGit(repoRoot, [
    "rev-list",
    "--ancestry-path",
    "--reverse",
    `${taskCommitSha}..${mainSha}`,
  ]).stdout.trim().split("\n").filter(Boolean);
  if (!ancestryCommits.includes(successorCommitSha)) {
    throw new Error(`Successor commit is outside the task-to-main ancestry path: ${successorCommitSha}`);
  }
  const ancestryDigest = crypto.createHash("sha256").update(ancestryCommits.join("\n")).digest("hex");

  return {
    proofMethod: "explicit_successor_ancestry_and_acceptance",
    taskCommitSha,
    successorCommitSha,
    mainSha,
    taskBaseSha,
    taskPatchId,
    ancestryDigest,
    changedFiles: [...new Set(changes.flatMap((change) => change.paths))],
  };
};
