import { afterEach, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  compareDirectTaskBlobs,
  proveComposedCleanMerge,
  resolveComposedProofArtifactPath,
  sha256Bytes,
  validateSealedComposedProof,
} from "./worktree-composed-clean-merge.mjs";

const cleanups: Array<() => void> = [];
const git = (root: string, args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();

const commit = (root: string, message: string) => {
  git(root, ["add", "."]);
  git(root, ["commit", "-m", message]);
  return git(root, ["rev-parse", "HEAD"]);
};

const fixture = ({ compose = true, secondTaskCommit = true } = {}) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "gantt-composed-proof-"));
  cleanups.push(() => fs.rmSync(root, { recursive: true, force: true }));
  git(root, ["init", "-b", "main"]);
  git(root, ["config", "user.name", "Codex Test"]);
  git(root, ["config", "user.email", "codex@example.test"]);
  fs.writeFileSync(path.join(root, "shared.txt"), "one\ntwo\nthree\n", "utf8");
  fs.writeFileSync(path.join(root, "task.txt"), "base\n", "utf8");
  const startedSha = commit(root, "base");

  git(root, ["switch", "-c", "task"]);
  fs.writeFileSync(path.join(root, "shared.txt"), "one\ntwo\ntask-three\n", "utf8");
  fs.writeFileSync(path.join(root, "task.txt"), "task\n", "utf8");
  commit(root, "task change");
  if (secondTaskCommit) {
    fs.writeFileSync(path.join(root, "task-two.txt"), "second\n", "utf8");
    commit(root, "task follow-up");
  }
  const taskCommitSha = git(root, ["rev-parse", "HEAD"]);

  git(root, ["switch", "main"]);
  if (compose) {
    fs.writeFileSync(path.join(root, "shared.txt"), "main-one\ntwo\nthree\n", "utf8");
  } else {
    fs.writeFileSync(path.join(root, "main-only.txt"), "main\n", "utf8");
  }
  const preMergeMainSha = commit(root, "parallel main");
  git(root, ["merge", "--no-ff", "task", "-m", "merge task"]);
  const mergeCommitSha = git(root, ["rev-parse", "HEAD"]);
  fs.writeFileSync(path.join(root, "after.txt"), "unrelated\n", "utf8");
  const acceptedMainSha = commit(root, "published metadata");
  const state = {
    taskId: "task-proof",
    branch: "task",
    startedSha,
    commitSha: taskCommitSha,
    localMainMergeStatus: "done",
    localMainMergeCommitSha: mergeCommitSha,
    mainPublishStatus: "done",
    mainPublishCommitSha: acceptedMainSha,
  };
  return { root, state, startedSha, taskCommitSha, preMergeMainSha, mergeCommitSha, acceptedMainSha };
};

const sealProof = (value: ReturnType<typeof fixture>) => {
  const commonDir = path.join(value.root, ".git");
  const proof = proveComposedCleanMerge({
    repoRoot: value.root,
    state: value.state,
    mergeCommitish: value.mergeCommitSha,
    currentMainCommitish: value.acceptedMainSha,
  });
  const artifactPath = resolveComposedProofArtifactPath(commonDir, value.state.taskId);
  fs.mkdirSync(path.dirname(artifactPath), { recursive: true });
  const raw = Buffer.from(`${JSON.stringify({ proof }, null, 2)}\n`, "utf8");
  fs.writeFileSync(artifactPath, raw);
  const artifactSha256 = sha256Bytes(raw);
  Object.assign(value.state, {
    composedMergeProofStatus: "passed",
    composedMergeProofPath: artifactPath,
    composedMergeProofSha256: artifactSha256,
    composedMergeProofDigest: proof.proofDigest,
  });
  const eventsPath = path.join(commonDir, "codex-task-pipeline", "history", "events.ndjson");
  fs.mkdirSync(path.dirname(eventsPath), { recursive: true });
  const events = [
    {
      taskId: value.state.taskId,
      eventName: "COMPOSED_MERGE_PROOF",
      fields: {
        merge_sha: proof.mergeCommitSha,
        main_sha: proof.currentMainSha,
        proof_digest: proof.proofDigest,
        artifact_sha256: artifactSha256,
      },
    },
    {
      taskId: value.state.taskId,
      eventName: "MAIN_VERIFY",
      fields: { status: "passed", mode: proof.proofMethod, main_sha: proof.currentMainSha },
    },
  ];
  fs.writeFileSync(eventsPath, `${events.map((event) => JSON.stringify(event)).join("\n")}\n`, "utf8");
  return { commonDir, proof, artifactPath };
};

afterEach(() => {
  while (cleanups.length > 0) cleanups.pop()?.();
});

describe("proveComposedCleanMerge", () => {
  it("proves an exact Git-generated merge with a strict multi-commit task range", () => {
    const value = fixture();
    const proof = proveComposedCleanMerge({
      repoRoot: value.root,
      state: value.state,
      mergeCommitish: value.mergeCommitSha,
      currentMainCommitish: value.acceptedMainSha,
    });
    expect(proof.status).toBe("composed_clean_merge_verified");
    expect(proof.taskRangeCommitShas).toHaveLength(2);
    expect(proof.composedPaths).toEqual(["shared.txt"]);
    expect(proof.generatedTreeSha).toBe(proof.mergeTreeSha);
    expect(proof.proofDigest).toMatch(/^[0-9a-f]{64}$/);
  });

  it("reports direct blob mismatches without accepting semantic similarity", () => {
    const value = fixture();
    const comparison = compareDirectTaskBlobs({
      repoRoot: value.root,
      state: value.state,
      currentMainCommitish: value.acceptedMainSha,
    });
    expect(comparison.mismatchedPaths).toEqual(["shared.txt"]);
  });

  it("rejects active replacement refs before direct blob comparison", () => {
    const value = fixture();
    git(value.root, ["replace", value.taskCommitSha, value.acceptedMainSha]);
    expect(() => compareDirectTaskBlobs({
      repoRoot: value.root,
      state: value.state,
      currentMainCommitish: value.acceptedMainSha,
    })).toThrow(/active Git replacement refs/);
  });

  it("rejects a rewritten current main even when task entries match", () => {
    const value = fixture({ compose: false });
    const acceptedTree = git(value.root, ["rev-parse", `${value.acceptedMainSha}^{tree}`]);
    const rewrittenMainSha = git(value.root, ["commit-tree", acceptedTree, "-m", "rewritten root"]);
    expect(() => compareDirectTaskBlobs({
      repoRoot: value.root,
      state: value.state,
      currentMainCommitish: rewrittenMainSha,
    })).toThrow(/Current-main accepted lineage gap/);
  });

  it("reports task entries missing from the recorded accepted main", () => {
    const value = fixture({ compose: false });
    value.state.mainPublishCommitSha = value.preMergeMainSha;
    const comparison = compareDirectTaskBlobs({
      repoRoot: value.root,
      state: value.state,
      currentMainCommitish: value.acceptedMainSha,
    });
    expect(comparison.mismatchedPaths).toEqual(["shared.txt", "task-two.txt", "task.txt"]);
  });

  it("rejects a tree entry whose referenced blob object is unavailable", () => {
    const value = fixture({ compose: false });
    const blobSha = git(value.root, ["rev-parse", `${value.taskCommitSha}:task.txt`]);
    fs.unlinkSync(path.join(value.root, ".git", "objects", blobSha.slice(0, 2), blobSha.slice(2)));
    expect(() => compareDirectTaskBlobs({
      repoRoot: value.root,
      state: value.state,
      currentMainCommitish: value.acceptedMainSha,
    })).toThrow(/git cat-file -t .* failed/);
  });

  it("reports a task path whose executable mode changed with identical blob bytes", () => {
    const value = fixture({ compose: false });
    git(value.root, ["update-index", "--chmod=+x", "task.txt"]);
    git(value.root, ["commit", "-m", "change task path mode"]);
    const currentMainSha = git(value.root, ["rev-parse", "HEAD"]);
    const comparison = compareDirectTaskBlobs({
      repoRoot: value.root,
      state: value.state,
      currentMainCommitish: currentMainSha,
    });
    expect(comparison.mismatchedPaths).toEqual(["task.txt"]);
  });

  it("rejects reversed merge parents", () => {
    const value = fixture();
    const tree = git(value.root, ["rev-parse", `${value.mergeCommitSha}^{tree}`]);
    const reversed = git(value.root, [
      "commit-tree", tree,
      "-p", value.taskCommitSha,
      "-p", value.preMergeMainSha,
      "-m", "reversed",
    ]);
    value.state.localMainMergeCommitSha = reversed;
    expect(() => proveComposedCleanMerge({
      repoRoot: value.root,
      state: value.state,
      mergeCommitish: reversed,
      currentMainCommitish: value.acceptedMainSha,
    })).toThrow(/pre-merge main first.*task tip second/);
  });

  it("rejects a custom merge tree", () => {
    const value = fixture();
    git(value.root, ["switch", "--detach", value.mergeCommitSha]);
    fs.writeFileSync(path.join(value.root, "shared.txt"), "custom\n", "utf8");
    git(value.root, ["add", "shared.txt"]);
    const customTree = git(value.root, ["write-tree"]);
    const customMerge = git(value.root, [
      "commit-tree", customTree,
      "-p", value.preMergeMainSha,
      "-p", value.taskCommitSha,
      "-m", "custom merge",
    ]);
    value.state.localMainMergeCommitSha = customMerge;
    value.state.mainPublishCommitSha = customMerge;
    expect(() => proveComposedCleanMerge({
      repoRoot: value.root,
      state: value.state,
      mergeCommitish: customMerge,
      currentMainCommitish: customMerge,
    })).toThrow(/exact Git-generated merge tree/);
  });

  it("rejects a later mutation of an original task path", () => {
    const value = fixture();
    fs.writeFileSync(path.join(value.root, "task.txt"), "later mutation\n", "utf8");
    const currentMainSha = commit(value.root, "later mutation");
    expect(() => proveComposedCleanMerge({
      repoRoot: value.root,
      state: value.state,
      mergeCommitish: value.mergeCommitSha,
      currentMainCommitish: currentMainSha,
    })).toThrow(/does not preserve the composed merge tree entry/);
  });

  it("rejects a later mode-only mutation of a composed task path", () => {
    const value = fixture();
    git(value.root, ["update-index", "--chmod=+x", "task.txt"]);
    git(value.root, ["commit", "-m", "change task path mode"]);
    const currentMainSha = git(value.root, ["rev-parse", "HEAD"]);
    expect(() => proveComposedCleanMerge({
      repoRoot: value.root,
      state: value.state,
      mergeCommitish: value.mergeCommitSha,
      currentMainCommitish: currentMainSha,
    })).toThrow(/does not preserve the composed merge tree entry/);
  });

  it("rejects a clean merge that has no genuinely composed task path", () => {
    const value = fixture({ compose: false });
    expect(() => proveComposedCleanMerge({
      repoRoot: value.root,
      state: value.state,
      mergeCommitish: value.mergeCommitSha,
      currentMainCommitish: value.acceptedMainSha,
    })).toThrow(/at least one genuinely composed/);
  });

  it("revalidates the sealed artifact, state, history and Git proof", () => {
    const value = fixture();
    const sealed = sealProof(value);
    const proof = validateSealedComposedProof({
      repoRoot: value.root,
      commonDir: sealed.commonDir,
      state: value.state,
      currentMainCommitish: value.acceptedMainSha,
    });
    expect(proof.proofDigest).toBe(sealed.proof.proofDigest);
  });

  it("rejects byte-level artifact drift even when JSON remains parseable", () => {
    const value = fixture();
    const sealed = sealProof(value);
    fs.appendFileSync(sealed.artifactPath, "\n", "utf8");
    expect(() => validateSealedComposedProof({
      repoRoot: value.root,
      commonDir: sealed.commonDir,
      state: value.state,
      currentMainCommitish: value.acceptedMainSha,
    })).toThrow(/artifact SHA256/);
  });

  it("rejects a sealed artifact without matching runtime history", () => {
    const value = fixture();
    const sealed = sealProof(value);
    fs.writeFileSync(
      path.join(sealed.commonDir, "codex-task-pipeline", "history", "events.ndjson"),
      "",
      "utf8",
    );
    expect(() => validateSealedComposedProof({
      repoRoot: value.root,
      commonDir: sealed.commonDir,
      state: value.state,
      currentMainCommitish: value.acceptedMainSha,
    })).toThrow(/runtime-history/);
  });
});
