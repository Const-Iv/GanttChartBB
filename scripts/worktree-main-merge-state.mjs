import { spawnSync } from "node:child_process";

import { AUTO_RESOLVABLE_DOC_PATHS } from "./worktree-doc-conflicts.mjs";

const runGit = (repoRoot, args, options = {}) => {
  const result = spawnSync("git", args, {
    cwd: repoRoot,
    encoding: "utf8",
    stdio: options.stdio ?? ["ignore", "pipe", "pipe"],
  });
  if (result.error) {
    throw new Error(`git ${args.join(" ")} failed: ${result.error.message}`);
  }
  if (!options.allowFailure && result.status !== 0) {
    throw new Error(`git ${args.join(" ")} failed (${result.status}): ${result.stderr.trim()}`);
  }
  return result;
};

const listUnmergedFiles = (repoRoot) => {
  return runGit(repoRoot, ["diff", "--name-only", "--diff-filter=U"])
    .stdout
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
};

const resolveRev = (repoRoot, rev) => {
  const result = runGit(repoRoot, ["rev-parse", "-q", "--verify", rev], {
    allowFailure: true,
  });
  return result.status === 0 ? result.stdout.trim() : null;
};

/**
 * @param {{ repoRoot: string; expectedSourceRefs?: string[] }} params
 * @returns {{
 *   status: "none" | "foreign_merge" | "blocking_conflicts" | "docs_only_conflicts" | "ready_to_commit";
 *   hasMergeHead: boolean;
 *   mergeHeadSha: string | null;
 *   matchingSourceRef: string | null;
 *   unresolvedFiles: string[];
 *   autoResolvableFiles: string[];
 *   blockingFiles: string[];
 * }}
 */
export const detectExistingMainMergeState = ({ repoRoot, expectedSourceRefs = [] }) => {
  const mergeHeadSha = resolveRev(repoRoot, "MERGE_HEAD");
  if (!mergeHeadSha) {
    return {
      status: "none",
      hasMergeHead: false,
      mergeHeadSha: null,
      matchingSourceRef: null,
      unresolvedFiles: [],
      autoResolvableFiles: [],
      blockingFiles: [],
    };
  }

  let matchingSourceRef = null;
  for (const ref of expectedSourceRefs) {
    if (!ref) {
      continue;
    }
    const refSha = resolveRev(repoRoot, ref);
    if (refSha && refSha === mergeHeadSha) {
      matchingSourceRef = ref;
      break;
    }
  }

  const unresolvedFiles = listUnmergedFiles(repoRoot);
  const autoResolvableFiles = unresolvedFiles.filter((filePath) => AUTO_RESOLVABLE_DOC_PATHS.includes(filePath));
  const blockingFiles = unresolvedFiles.filter((filePath) => !AUTO_RESOLVABLE_DOC_PATHS.includes(filePath));

  if (!matchingSourceRef) {
    return {
      status: "foreign_merge",
      hasMergeHead: true,
      mergeHeadSha,
      matchingSourceRef: null,
      unresolvedFiles,
      autoResolvableFiles,
      blockingFiles,
    };
  }

  if (blockingFiles.length > 0) {
    return {
      status: "blocking_conflicts",
      hasMergeHead: true,
      mergeHeadSha,
      matchingSourceRef,
      unresolvedFiles,
      autoResolvableFiles,
      blockingFiles,
    };
  }

  if (autoResolvableFiles.length > 0) {
    return {
      status: "docs_only_conflicts",
      hasMergeHead: true,
      mergeHeadSha,
      matchingSourceRef,
      unresolvedFiles,
      autoResolvableFiles,
      blockingFiles,
    };
  }

  return {
    status: "ready_to_commit",
    hasMergeHead: true,
    mergeHeadSha,
    matchingSourceRef,
    unresolvedFiles,
    autoResolvableFiles,
    blockingFiles,
  };
};
