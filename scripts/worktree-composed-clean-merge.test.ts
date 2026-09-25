import { afterEach, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  compareDirectTaskBlobs,
  proveComposedCleanMerge,
  proveComposedSuccessorLineage,
  proveHistoricalRecordedTaskMerge,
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

const stableStringify = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value).sort(([left], [right]) => left.localeCompare(right));
    return `{${entries.map(([key, currentValue]) => `${JSON.stringify(key)}:${stableStringify(currentValue)}`).join(",")}}`;
  }
  return JSON.stringify(value);
};

const runtimeEvent = (
  state: Record<string, unknown>,
  eventName: string,
  fields: Record<string, unknown>,
) => {
  const eventTimestamp = "2026-08-25 12:00:00";
  const eventId = createHash("sha1").update([
    state.taskId,
    eventName,
    eventTimestamp,
    stableStringify(fields),
  ].join("|")).digest("hex");
  return {
    schemaVersion: 1,
    taskId: state.taskId,
    title: state.title,
    branch: state.branch,
    worktreePath: state.worktreePath,
    createdAt: state.createdAt,
    baseRef: state.baseRef,
    startedSha: state.startedSha,
    eventName,
    eventTimestamp,
    fields,
    eventId,
  };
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

  const branch = "codex/original-task";
  git(root, ["switch", "-c", branch]);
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
  git(root, ["merge", "--no-ff", branch, "-m", "merge task"]);
  const mergeCommitSha = git(root, ["rev-parse", "HEAD"]);
  fs.writeFileSync(path.join(root, "after.txt"), "unrelated\n", "utf8");
  const acceptedMainSha = commit(root, "published metadata");
  const state = {
    taskId: "task-proof",
    title: "Original task proof",
    branch,
    worktreePath: path.join(root, "original-task-worktree"),
    createdAt: "2026-08-25 10:00:00",
    baseRef: "origin/main",
    startedSha,
    commitSha: taskCommitSha,
    localMainMergeStatus: "done",
    localMainMergeCommitSha: mergeCommitSha,
    mainPublishStatus: "done",
    mainPublishCommitSha: acceptedMainSha,
  };
  const commonDir = path.join(root, ".git");
  const statePath = path.join(
    commonDir,
    "codex-task-pipeline",
    "tasks",
    `${encodeURIComponent(branch)}.json`,
  );
  fs.mkdirSync(path.dirname(statePath), { recursive: true });
  fs.writeFileSync(statePath, `${JSON.stringify(state, null, 2)}\n`, "utf8");
  const eventsPath = path.join(commonDir, "codex-task-pipeline", "history", "events.ndjson");
  fs.mkdirSync(path.dirname(eventsPath), { recursive: true });
  fs.writeFileSync(eventsPath, [
    runtimeEvent(state, "COMMIT_PUSH", { commit_sha: taskCommitSha, qa_status: "PASS" }),
    runtimeEvent(state, "MERGE_MAIN", { merge_commit_sha: mergeCommitSha, status: "SUCCESS" }),
    runtimeEvent(state, "PUSH_MAIN", {
      commit_sha: acceptedMainSha,
      status: "SUCCESS",
      qa_status: "PASS",
    }),
  ].map((event) => JSON.stringify(event)).join("\n") + "\n", "utf8");
  return {
    root,
    commonDir,
    statePath,
    state,
    startedSha,
    taskCommitSha,
    preMergeMainSha,
    mergeCommitSha,
    acceptedMainSha,
  };
};

const sealProof = (value: ReturnType<typeof fixture>) => {
  const commonDir = value.commonDir;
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
    runtimeEvent(value.state, "COMPOSED_MERGE_PROOF", {
        merge_sha: proof.mergeCommitSha,
        main_sha: proof.currentMainSha,
        proof_digest: proof.proofDigest,
        artifact_sha256: artifactSha256,
    }),
    runtimeEvent(value.state, "MAIN_VERIFY", {
      status: "passed",
      mode: proof.proofMethod,
      main_sha: proof.currentMainSha,
    }),
  ];
  fs.appendFileSync(eventsPath, `${events.map((event) => JSON.stringify(event)).join("\n")}\n`, "utf8");
  return { commonDir, proof, artifactPath };
};

const addManagedSuccessor = (
  value: ReturnType<typeof fixture>,
  { customTree = false, reversedParents = false, name = "one" } = {},
) => {
  const startedSha = git(value.root, ["rev-parse", "HEAD"]);
  const successorBranch = `codex/successor-${name}`;
  git(value.root, ["switch", "-c", successorBranch]);
  fs.writeFileSync(path.join(value.root, "task.txt"), `accepted successor ${name}\n`, "utf8");
  const successorCommitSha = commit(value.root, `successor task change ${name}`);
  git(value.root, ["switch", "main"]);
  fs.writeFileSync(path.join(value.root, `before-successor-${name}.txt`), `parallel main ${name}\n`, "utf8");
  const successorPreMergeMainSha = commit(value.root, `main before successor ${name}`);
  if (customTree) {
    git(value.root, ["merge", "--no-ff", "--no-commit", successorBranch]);
    fs.writeFileSync(path.join(value.root, "task.txt"), "custom merge result\n", "utf8");
    git(value.root, ["add", "task.txt"]);
    git(value.root, ["commit", "-m", "custom successor merge"]);
  } else if (reversedParents) {
    const generatedTree = git(value.root, [
      "merge-tree",
      "--write-tree",
      successorPreMergeMainSha,
      successorCommitSha,
    ]).split("\n")[0];
    const reversedMerge = git(value.root, [
      "commit-tree",
      generatedTree,
      "-p",
      successorCommitSha,
      "-p",
      successorPreMergeMainSha,
      "-m",
      "reversed successor merge",
    ]);
    git(value.root, ["reset", "--hard", reversedMerge]);
  } else {
    git(value.root, ["merge", "--no-ff", successorBranch, "-m", "merge successor"]);
  }
  const successorMergeSha = git(value.root, ["rev-parse", "HEAD"]);
  fs.writeFileSync(path.join(value.root, `successor-published-${name}.txt`), `accepted ${name}\n`, "utf8");
  const successorAcceptedMainSha = commit(value.root, `successor publication evidence ${name}`);

  const successorState = {
    taskId: `successor-proof-${name}`,
    title: `Successor proof ${name}`,
    branch: successorBranch,
    worktreePath: path.join(value.root, `successor-worktree-${name}`),
    createdAt: "2026-08-25 11:00:00",
    baseRef: "origin/main",
    startedSha,
    commitSha: successorCommitSha,
    localMainMergeStatus: "done",
    localMainMergeCommitSha: successorMergeSha,
    mainPublishStatus: "done",
    mainPublishCommitSha: successorAcceptedMainSha,
  };
  const commonDir = value.commonDir;
  const statePath = path.join(
    commonDir,
    "codex-task-pipeline",
    "tasks",
    `${encodeURIComponent(successorState.branch)}.json`,
  );
  fs.mkdirSync(path.dirname(statePath), { recursive: true });
  fs.writeFileSync(statePath, `${JSON.stringify(successorState, null, 2)}\n`, "utf8");
  const eventsPath = path.join(commonDir, "codex-task-pipeline", "history", "events.ndjson");
  fs.appendFileSync(eventsPath, [
    runtimeEvent(successorState, "COMMIT_PUSH", { commit_sha: successorCommitSha, qa_status: "PASS" }),
    runtimeEvent(successorState, "MERGE_MAIN", {
      merge_commit_sha: successorMergeSha,
      status: "SUCCESS",
    }),
    runtimeEvent(successorState, "PUSH_MAIN", {
      commit_sha: successorAcceptedMainSha,
      status: "SUCCESS",
      qa_status: "PASS",
    }),
  ].map((event) => JSON.stringify(event)).join("\n") + "\n", "utf8");
  return {
    commonDir,
    statePath,
    successorState,
    successorCommitSha,
    successorPreMergeMainSha,
    successorMergeSha,
    successorAcceptedMainSha,
  };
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
    git(value.root, ["repack", "-ad"]);
    const blobSha = git(value.root, ["rev-parse", `${value.taskCommitSha}:task.txt`]);
    const missingBlobSha = "f".repeat(40);
    expect(() => git(value.root, ["cat-file", "-e", missingBlobSha])).toThrow();
    const entries = git(value.root, ["ls-tree", value.taskCommitSha]);
    const missingTree = execFileSync("git", ["mktree", "--missing"], {
      cwd: value.root,
      encoding: "utf8",
      input: `${entries.replace(`${blobSha}\ttask.txt`, `${missingBlobSha}\ttask.txt`)}\n`,
    }).trim();
    const missingCommit = git(value.root, ["commit-tree", missingTree, "-p", value.taskCommitSha, "-m", "missing blob fixture"]);
    expect(() => compareDirectTaskBlobs({
      repoRoot: value.root,
      state: { ...value.state, commitSha: missingCommit },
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

  it("proves a strict multi-commit historical recorded merge without a prior composed artifact", () => {
    const value = fixture({ compose: false });
    const proof = proveHistoricalRecordedTaskMerge({
      repoRoot: value.root,
      commonDir: value.commonDir,
      state: value.state,
      currentMainCommitish: value.acceptedMainSha,
    });

    expect(proof.status).toBe("historical_recorded_task_merge_verified");
    expect(proof.taskRangeCommitShas).toHaveLength(2);
    expect(proof.generatedTreeSha).toBe(proof.mergeTreeSha);
    expect(proof.runtimeProvenance.publish.qaStatus).toBe("PASS");
  });

  it("rejects a historical recorded merge without exact PASS runtime provenance", () => {
    const value = fixture({ compose: false });
    fs.writeFileSync(
      path.join(value.commonDir, "codex-task-pipeline", "history", "events.ndjson"),
      "",
      "utf8",
    );
    expect(() => proveHistoricalRecordedTaskMerge({
      repoRoot: value.root,
      commonDir: value.commonDir,
      state: value.state,
      currentMainCommitish: value.acceptedMainSha,
    })).toThrow(/PASS commit\/merge\/publish runtime provenance/);
  });

  it("rejects hand-written minimal provenance that is not a canonical conveyor event", () => {
    const value = fixture({ compose: false });
    const eventsPath = path.join(value.commonDir, "codex-task-pipeline", "history", "events.ndjson");
    fs.appendFileSync(eventsPath, `${JSON.stringify({
      taskId: value.state.taskId,
      eventName: "COMMIT_PUSH",
      fields: { commit_sha: value.taskCommitSha, qa_status: "PASS" },
    })}\n`, "utf8");
    expect(() => proveHistoricalRecordedTaskMerge({
      repoRoot: value.root,
      commonDir: value.commonDir,
      state: value.state,
      currentMainCommitish: value.acceptedMainSha,
    })).toThrow(/not a canonical conveyor record/);
  });

  it("accepts an ordered recorded successor merge after an unsealed historical task merge", () => {
    const value = fixture({ compose: false });
    const successor = addManagedSuccessor(value);
    fs.writeFileSync(path.join(value.root, "later-unrelated.txt"), "unrelated\n", "utf8");
    const currentMainSha = commit(value.root, "later unrelated main");

    const rootProof = proveHistoricalRecordedTaskMerge({
      repoRoot: value.root,
      commonDir: value.commonDir,
      state: value.state,
      currentMainCommitish: currentMainSha,
    });
    const proof = proveComposedSuccessorLineage({
      repoRoot: value.root,
      commonDir: value.commonDir,
      state: value.state,
      rootProof,
      successorMergeCommitishes: [successor.successorMergeSha],
      currentMainCommitish: currentMainSha,
    });

    expect(proof.status).toBe("composed_successor_lineage_verified");
    expect(proof.successors).toHaveLength(1);
    expect(proof.successors[0].taskId).toBe(successor.successorState.taskId);
    expect(proof.successors[0].changedOriginalPaths).toEqual(["task.txt"]);
    expect(proof.currentMainSha).toBe(currentMainSha);
  });

  it("rejects an undeclared later mutation even when the final blob is restored", () => {
    const value = fixture({ compose: false });
    const successor = addManagedSuccessor(value);
    const acceptedBlob = fs.readFileSync(path.join(value.root, "task.txt"), "utf8");
    fs.writeFileSync(path.join(value.root, "task.txt"), "undeclared mutation\n", "utf8");
    commit(value.root, "undeclared mutation");
    fs.writeFileSync(path.join(value.root, "task.txt"), acceptedBlob, "utf8");
    const currentMainSha = commit(value.root, "restore accepted blob");
    const rootProof = proveHistoricalRecordedTaskMerge({
      repoRoot: value.root,
      commonDir: value.commonDir,
      state: value.state,
      currentMainCommitish: currentMainSha,
    });

    expect(() => proveComposedSuccessorLineage({
      repoRoot: value.root,
      commonDir: value.commonDir,
      state: value.state,
      rootProof,
      successorMergeCommitishes: [successor.successorMergeSha],
      currentMainCommitish: currentMainSha,
    })).toThrow(/undeclared original task-path mutation/);
  });

  it("rejects a successor merge without matching managed runtime provenance", () => {
    const value = fixture({ compose: false });
    const successor = addManagedSuccessor(value);
    const eventsPath = path.join(successor.commonDir, "codex-task-pipeline", "history", "events.ndjson");
    const retainedEvents = fs.readFileSync(eventsPath, "utf8")
      .split(/\r?\n/)
      .filter(Boolean)
      .filter((line) => JSON.parse(line).taskId !== successor.successorState.taskId);
    fs.writeFileSync(eventsPath, `${retainedEvents.join("\n")}\n`, "utf8");
    const rootProof = proveHistoricalRecordedTaskMerge({
      repoRoot: value.root,
      commonDir: value.commonDir,
      state: value.state,
      currentMainCommitish: successor.successorAcceptedMainSha,
    });

    expect(() => proveComposedSuccessorLineage({
      repoRoot: value.root,
      commonDir: value.commonDir,
      state: value.state,
      rootProof,
      successorMergeCommitishes: [successor.successorMergeSha],
      currentMainCommitish: successor.successorAcceptedMainSha,
    })).toThrow(/runtime provenance/);
  });

  it("proves two managed successor merges only in complete first-parent order", () => {
    const value = fixture({ compose: false });
    const first = addManagedSuccessor(value, { name: "first" });
    const second = addManagedSuccessor(value, { name: "second" });
    const rootProof = proveHistoricalRecordedTaskMerge({
      repoRoot: value.root,
      commonDir: value.commonDir,
      state: value.state,
      currentMainCommitish: second.successorAcceptedMainSha,
    });
    const proof = proveComposedSuccessorLineage({
      repoRoot: value.root,
      commonDir: value.commonDir,
      state: value.state,
      rootProof,
      successorMergeCommitishes: [first.successorMergeSha, second.successorMergeSha],
      currentMainCommitish: second.successorAcceptedMainSha,
    });

    expect(proof.successors.map((entry: { taskId: string }) => entry.taskId)).toEqual([
      first.successorState.taskId,
      second.successorState.taskId,
    ]);
    expect(() => proveComposedSuccessorLineage({
      repoRoot: value.root,
      commonDir: value.commonDir,
      state: value.state,
      rootProof,
      successorMergeCommitishes: [second.successorMergeSha, first.successorMergeSha],
      currentMainCommitish: second.successorAcceptedMainSha,
    })).toThrow(/first-parent order/);
    expect(() => proveComposedSuccessorLineage({
      repoRoot: value.root,
      commonDir: value.commonDir,
      state: value.state,
      rootProof,
      successorMergeCommitishes: [second.successorMergeSha],
      currentMainCommitish: second.successorAcceptedMainSha,
    })).toThrow(/undeclared original task-path mutation/);
  }, 15_000);

  it("rejects drifted successor publication state and malformed registry records", () => {
    const value = fixture({ compose: false });
    const successor = addManagedSuccessor(value);
    const rootProof = proveHistoricalRecordedTaskMerge({
      repoRoot: value.root,
      commonDir: value.commonDir,
      state: value.state,
      currentMainCommitish: successor.successorAcceptedMainSha,
    });
    const driftedState = {
      ...successor.successorState,
      mainPublishCommitSha: successor.successorMergeSha,
    };
    fs.writeFileSync(successor.statePath, `${JSON.stringify(driftedState, null, 2)}\n`, "utf8");
    expect(() => proveComposedSuccessorLineage({
      repoRoot: value.root,
      commonDir: value.commonDir,
      state: value.state,
      rootProof,
      successorMergeCommitishes: [successor.successorMergeSha],
      currentMainCommitish: successor.successorAcceptedMainSha,
    })).toThrow(/runtime provenance/);

    fs.writeFileSync(successor.statePath, `${JSON.stringify(successor.successorState, null, 2)}\n`, "utf8");
    const tasksDir = path.dirname(successor.statePath);
    fs.writeFileSync(path.join(tasksDir, "malformed.json"), "{not-json", "utf8");
    expect(() => proveComposedSuccessorLineage({
      repoRoot: value.root,
      commonDir: value.commonDir,
      state: value.state,
      rootProof,
      successorMergeCommitishes: [successor.successorMergeSha],
      currentMainCommitish: successor.successorAcceptedMainSha,
    })).toThrow(/Unreadable managed task state/);
  });

  it("rejects non-canonical or colliding managed successor identity", () => {
    const value = fixture({ compose: false });
    const successor = addManagedSuccessor(value);
    const rootProof = proveHistoricalRecordedTaskMerge({
      repoRoot: value.root,
      commonDir: value.commonDir,
      state: value.state,
      currentMainCommitish: successor.successorAcceptedMainSha,
    });
    const tasksDir = path.dirname(successor.statePath);
    const collidingBranch = "codex/colliding-successor";
    fs.writeFileSync(
      path.join(tasksDir, `${encodeURIComponent(collidingBranch)}.json`),
      `${JSON.stringify({
        ...successor.successorState,
        branch: collidingBranch,
        localMainMergeCommitSha: value.mergeCommitSha,
      }, null, 2)}\n`,
      "utf8",
    );
    expect(() => proveComposedSuccessorLineage({
      repoRoot: value.root,
      commonDir: value.commonDir,
      state: value.state,
      rootProof,
      successorMergeCommitishes: [successor.successorMergeSha],
      currentMainCommitish: successor.successorAcceptedMainSha,
    })).toThrow(/taskId.*not unique/i);
  });

  it("rejects symlink aliases of the same managed worktree, including a missing leaf", () => {
    const value = fixture({ compose: false });
    const successor = addManagedSuccessor(value);
    const rootProof = proveHistoricalRecordedTaskMerge({
      repoRoot: value.root,
      commonDir: value.commonDir,
      state: value.state,
      currentMainCommitish: successor.successorAcceptedMainSha,
    });
    const aliasRoot = path.join(value.root, "worktree-alias-root");
    fs.symlinkSync(value.root, aliasRoot, "dir");
    const aliasBranch = "codex/symlink-alias-successor";
    const tasksDir = path.dirname(successor.statePath);
    fs.writeFileSync(
      path.join(tasksDir, `${encodeURIComponent(aliasBranch)}.json`),
      `${JSON.stringify({
        ...successor.successorState,
        taskId: "symlink-alias-successor",
        branch: aliasBranch,
        worktreePath: path.join(aliasRoot, path.basename(successor.successorState.worktreePath)),
        localMainMergeCommitSha: "f".repeat(40),
      }, null, 2)}\n`,
      "utf8",
    );

    expect(() => proveComposedSuccessorLineage({
      repoRoot: value.root,
      commonDir: value.commonDir,
      state: value.state,
      rootProof,
      successorMergeCommitishes: [successor.successorMergeSha],
      currentMainCommitish: successor.successorAcceptedMainSha,
    })).toThrow(/worktreePath.*not unique/i);
  });

  it.each([
    [{ customTree: true }, /exact Git-generated merge tree/],
    [{ reversedParents: true }, /undeclared original task-path mutation|pre-merge main first.*task tip second/],
  ])("rejects an invalid managed successor merge %#", (options, expected) => {
    const value = fixture({ compose: false });
    const successor = addManagedSuccessor(value, options);
    const rootProof = proveHistoricalRecordedTaskMerge({
      repoRoot: value.root,
      commonDir: value.commonDir,
      state: value.state,
      currentMainCommitish: successor.successorAcceptedMainSha,
    });

    expect(() => proveComposedSuccessorLineage({
      repoRoot: value.root,
      commonDir: value.commonDir,
      state: value.state,
      rootProof,
      successorMergeCommitishes: [successor.successorMergeSha],
      currentMainCommitish: successor.successorAcceptedMainSha,
    })).toThrow(expected);
  });
});
