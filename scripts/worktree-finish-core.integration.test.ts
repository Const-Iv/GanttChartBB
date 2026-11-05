import fs from "node:fs";
import crypto from "node:crypto";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { afterEach, describe, expect, it } from "vitest";
import {
  adoptExistingTaskHead,
  beginPublishedContinuation,
  performLocalMainMerge,
  pullMainWithTaskHistoryNormalization,
  startTaskConflictResolution,
} from "./worktree-finish-core.mjs";
import { computeWorktreeSnapshotDigest } from "./worktree-snapshot.mjs";
import { TASK_HISTORY_PATH } from "./worktree-task-utils.mjs";
import { writeQaFixtureDependencies } from "./qa-fixture-dependencies";
import {
  captureOperationalDocs,
  markOperationalArtifactsSynced,
  resolveOperationalArtifactPaths,
  shouldContinuePublishedRecovery,
  syncOperationalDocs,
} from "./worktree-operational-docs.mjs";

const tempRoots: string[] = [];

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
    eventId: crypto.createHash("sha1").update([
      state.taskId,
      eventName,
      eventTimestamp,
      stableStringify(fields),
    ].join("|")).digest("hex"),
  };
};

const runCommand = (cwd: string, command: string, args: string[]) => {
  const result = spawnSync(command, args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (result.error || result.status !== 0) {
    throw new Error(
      `${command} ${args.join(" ")} failed: ${result.error?.message || result.stderr || `exit ${String(result.status)}`}`,
    );
  }
  return result.stdout.trim();
};

afterEach(() => {
  for (const rootPath of tempRoots.splice(0, tempRoots.length)) {
    fs.rmSync(rootPath, { recursive: true, force: true });
  }
});

describe("worktree-finish-core main normalization integration", () => {
  const createAdoptionFixture = ({ withTaskCommit = true } = {}) => {
    const sandboxRoot = fs.mkdtempSync(path.join(os.tmpdir(), "finish-core-adopt-head-"));
    tempRoots.push(sandboxRoot);
    const bareRepo = path.join(sandboxRoot, "origin.git");
    const localRepo = path.join(sandboxRoot, "local");
    const taskWorktree = path.join(sandboxRoot, "task");
    const branch = "codex/adopt-existing-head";

    runCommand(sandboxRoot, "git", ["init", "--bare", bareRepo]);
    runCommand(sandboxRoot, "git", ["clone", bareRepo, localRepo]);
    runCommand(localRepo, "git", ["config", "user.name", "Codex Test"]);
    runCommand(localRepo, "git", ["config", "user.email", "codex@example.com"]);
    runCommand(localRepo, "git", ["checkout", "-b", "main"]);
    fs.mkdirSync(path.join(localRepo, "Docs"), { recursive: true });
    fs.writeFileSync(path.join(localRepo, "README.md"), "base\n", "utf8");
    fs.writeFileSync(path.join(localRepo, "Docs", "qa-implementation-log.md"), "# QA implementation log\n", "utf8");
    fs.writeFileSync(path.join(localRepo, "Docs", "triz-usage-log.md"), "# TRIZ Usage Log\n", "utf8");
    fs.writeFileSync(
      path.join(localRepo, "CODEX_MEMORY.md"),
      "# CODEX Project Memory\n\n## Hard Rules\n\n- base\n\n## Learned Rules\n\nEntries:\n\n## Project Notes\n\nEntries:\n",
      "utf8",
    );
    runCommand(localRepo, "git", ["add", "."]);
    runCommand(localRepo, "git", ["commit", "-m", "base"]);
    runCommand(localRepo, "git", ["push", "-u", "origin", "main"]);
    const startedSha = runCommand(localRepo, "git", ["rev-parse", "HEAD"]);
    runCommand(localRepo, "git", ["worktree", "add", "-b", branch, taskWorktree, "main"]);

    if (withTaskCommit) {
      fs.writeFileSync(path.join(taskWorktree, "feature.txt"), "feature\n", "utf8");
      runCommand(taskWorktree, "git", ["add", "."]);
      runCommand(taskWorktree, "git", ["commit", "-m", "existing task commit", "-m", "existing task body"]);
    }

    const headSha = runCommand(taskWorktree, "git", ["rev-parse", "HEAD"]);
    const statePath = path.join(sandboxRoot, "state.json");
    const state: {
      taskId: string;
      title: string;
      branch: string;
      worktreePath: string;
      originRepoRoot: string;
      createdAt: string;
      baseRef: string;
      startedSha: string;
      commitSha: string | null;
      commitSource?: string | null;
      commitMessage?: string;
      localMainMergeStatus?: string;
      qaFinalStatus: string;
      qaLastPassSha: string;
      qaLastPassSnapshotDigest: string;
      operationalSyncStatus: string;
      operationalArtifactHashes: Record<string, string>;
    } = {
      taskId: "adopt-existing-head",
      title: "Adopt existing task head",
      branch,
      worktreePath: taskWorktree,
      originRepoRoot: localRepo,
      createdAt: "2026-08-25 17:00:00",
      baseRef: "main",
      startedSha,
      commitSha: null,
      qaFinalStatus: "pass",
      qaLastPassSha: headSha,
      qaLastPassSnapshotDigest: computeWorktreeSnapshotDigest(taskWorktree),
      operationalSyncStatus: "none",
      operationalArtifactHashes: {},
    };
    fs.writeFileSync(statePath, JSON.stringify(state, null, 2), "utf8");
    const commonDirRaw = runCommand(taskWorktree, "git", ["rev-parse", "--git-common-dir"]);
    const commonDir = path.isAbsolute(commonDirRaw) ? commonDirRaw : path.resolve(taskWorktree, commonDirRaw);
    return { bareRepo, branch, commonDir, headSha, localRepo, sandboxRoot, startedSha, state, statePath, taskWorktree };
  };

  it("adopts and pushes an existing clean task HEAD without creating a commit", () => {
    const fixture = createAdoptionFixture();

    expect(adoptExistingTaskHead({
      repoRoot: fixture.taskWorktree,
      state: fixture.state,
      statePath: fixture.statePath,
    })).toBe(true);

    expect(runCommand(fixture.taskWorktree, "git", ["rev-parse", "HEAD"])).toBe(fixture.headSha);
    expect(runCommand(fixture.taskWorktree, "git", ["rev-list", "--count", `${fixture.startedSha}..HEAD`])).toBe("1");
    expect(runCommand(fixture.bareRepo, "git", ["rev-parse", `refs/heads/${fixture.branch}`])).toBe(fixture.headSha);
    expect(runCommand(fixture.taskWorktree, "git", ["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"]))
      .toBe(`origin/${fixture.branch}`);
    expect(fixture.state.commitSha).toBe(fixture.headSha);
    expect(fixture.state.commitMessage).toBe("existing task commit\n\nexisting task body");
    const persistedState = JSON.parse(fs.readFileSync(fixture.statePath, "utf8"));
    expect(persistedState.commitSha).toBe(fixture.headSha);
    const historyPath = path.join(fixture.commonDir, "codex-task-pipeline", "history", "events.ndjson");
    expect(fs.readFileSync(historyPath, "utf8")).toContain('"commit_source":"existing_task_head"');
  });

  it("binds the existing base HEAD and syncs a real artifact after QA normalization", () => {
    const fixture = createAdoptionFixture({ withTaskCommit: false });
    const qaPath = path.join(fixture.taskWorktree, "Docs", "qa-implementation-log.md");
    fs.appendFileSync(qaPath, "\n## Existing task adoption QA\n\n- PASS\n", "utf8");
    const verifiedQaCheckpoint = {
      headSha: fixture.headSha,
      snapshotDigest: computeWorktreeSnapshotDigest(fixture.taskWorktree),
      normalizedFiles: [] as string[],
      preNormalizationChangedFiles: ["Docs/qa-implementation-log.md"],
    };
    fixture.state.qaLastPassSnapshotDigest = verifiedQaCheckpoint.snapshotDigest;
    const capture = captureOperationalDocs({
      repoRoot: fixture.taskWorktree,
      commonDir: fixture.commonDir,
      state: fixture.state,
      statePath: fixture.statePath,
    });
    verifiedQaCheckpoint.normalizedFiles = capture.normalizedFiles;
    expect(capture.hasArtifacts).toBe(true);
    expect(runCommand(fixture.taskWorktree, "git", ["status", "--porcelain"])).toBe("");

    expect(adoptExistingTaskHead({
      repoRoot: fixture.taskWorktree,
      state: fixture.state,
      statePath: fixture.statePath,
      verifiedQaCheckpoint,
    })).toBe(true);

    expect(runCommand(fixture.taskWorktree, "git", ["rev-parse", "HEAD"])).toBe(fixture.startedSha);
    expect(runCommand(fixture.taskWorktree, "git", ["rev-list", "--count", `${fixture.startedSha}..HEAD`])).toBe("0");
    expect(fixture.state.commitSha).toBe(fixture.startedSha);
    performLocalMainMerge({
      repoRoot: fixture.taskWorktree,
      commonDir: fixture.commonDir,
      state: fixture.state,
      statePath: fixture.statePath,
    });
    expect(fixture.state.localMainMergeStatus).toBe("done");
    expect(runCommand(fixture.localRepo, "git", ["rev-parse", "HEAD"])).toBe(fixture.startedSha);
    const sync = syncOperationalDocs({
      repoRoot: fixture.localRepo,
      commonDir: fixture.commonDir,
      state: fixture.state,
      statePath: fixture.statePath,
    });
    expect(sync.synced).toBe(true);
    expect(fs.readFileSync(path.join(fixture.localRepo, "Docs", "qa-implementation-log.md"), "utf8"))
      .toContain("Existing task adoption QA");
  });

  it("accepts an unchanged HEAD when startedSha differs only by hexadecimal case", () => {
    const fixture = createAdoptionFixture({ withTaskCommit: false });
    fixture.state.startedSha = fixture.startedSha.toUpperCase();
    const qaPath = path.join(fixture.taskWorktree, "Docs", "qa-implementation-log.md");
    fs.appendFileSync(qaPath, "\n## Uppercase SHA QA\n\n- PASS\n", "utf8");
    const verifiedQaCheckpoint = {
      headSha: fixture.headSha,
      snapshotDigest: computeWorktreeSnapshotDigest(fixture.taskWorktree),
      normalizedFiles: [] as string[],
      preNormalizationChangedFiles: ["Docs/qa-implementation-log.md"],
    };
    fixture.state.qaLastPassSnapshotDigest = verifiedQaCheckpoint.snapshotDigest;
    const capture = captureOperationalDocs({
      repoRoot: fixture.taskWorktree,
      commonDir: fixture.commonDir,
      state: fixture.state,
      statePath: fixture.statePath,
    });
    verifiedQaCheckpoint.normalizedFiles = capture.normalizedFiles;

    expect(adoptExistingTaskHead({
      repoRoot: fixture.taskWorktree,
      state: fixture.state,
      statePath: fixture.statePath,
      verifiedQaCheckpoint,
    })).toBe(true);
    performLocalMainMerge({
      repoRoot: fixture.taskWorktree,
      commonDir: fixture.commonDir,
      state: fixture.state,
      statePath: fixture.statePath,
    });
    expect(fixture.state.localMainMergeStatus).toBe("done");
  });

  it("rejects unsafe lineage and dirty worktrees without remote or persisted-state mutation", () => {
    const lineageFixture = createAdoptionFixture();
    lineageFixture.state.startedSha = "1111111111111111111111111111111111111111";
    expect(() => adoptExistingTaskHead({
      repoRoot: lineageFixture.taskWorktree,
      state: lineageFixture.state,
      statePath: lineageFixture.statePath,
    })).toThrow(/startedSha/);
    expect(runCommand(lineageFixture.bareRepo, "git", ["for-each-ref", "--format=%(refname)", `refs/heads/${lineageFixture.branch}`])).toBe("");
    expect(JSON.parse(fs.readFileSync(lineageFixture.statePath, "utf8")).commitSha).toBeNull();

    const dirtyFixture = createAdoptionFixture();
    fs.writeFileSync(path.join(dirtyFixture.taskWorktree, "untracked.txt"), "dirty\n", "utf8");
    expect(() => adoptExistingTaskHead({
      repoRoot: dirtyFixture.taskWorktree,
      state: dirtyFixture.state,
      statePath: dirtyFixture.statePath,
    })).toThrow(/незакоммиченные изменения/);
    expect(runCommand(dirtyFixture.bareRepo, "git", ["for-each-ref", "--format=%(refname)", `refs/heads/${dirtyFixture.branch}`])).toBe("");
    expect(JSON.parse(fs.readFileSync(dirtyFixture.statePath, "utf8")).commitSha).toBeNull();
  });

  it("rejects branch, exact-worktree and stale-QA mismatches before push", () => {
    const branchFixture = createAdoptionFixture();
    branchFixture.state.branch = "main";
    expect(() => adoptExistingTaskHead({
      repoRoot: branchFixture.taskWorktree,
      state: branchFixture.state,
      statePath: branchFixture.statePath,
    })).toThrow(/codex/);
    expect(runCommand(branchFixture.bareRepo, "git", ["for-each-ref", "--format=%(refname)", `refs/heads/${branchFixture.branch}`])).toBe("");
    expect(JSON.parse(fs.readFileSync(branchFixture.statePath, "utf8")).commitSha).toBeNull();

    const pathFixture = createAdoptionFixture();
    pathFixture.state.worktreePath = pathFixture.localRepo;
    expect(() => adoptExistingTaskHead({
      repoRoot: pathFixture.taskWorktree,
      state: pathFixture.state,
      statePath: pathFixture.statePath,
    })).toThrow(/exact worktreePath/);
    expect(runCommand(pathFixture.bareRepo, "git", ["for-each-ref", "--format=%(refname)", `refs/heads/${pathFixture.branch}`])).toBe("");
    expect(JSON.parse(fs.readFileSync(pathFixture.statePath, "utf8")).commitSha).toBeNull();

    const staleQaFixture = createAdoptionFixture();
    staleQaFixture.state.qaLastPassSha = staleQaFixture.startedSha;
    const verifiedQaCheckpoint = {
      headSha: staleQaFixture.headSha,
      snapshotDigest: staleQaFixture.state.qaLastPassSnapshotDigest,
      normalizedFiles: ["Docs/qa-implementation-log.md"],
      preNormalizationChangedFiles: ["Docs/qa-implementation-log.md"],
    };
    expect(() => adoptExistingTaskHead({
      repoRoot: staleQaFixture.taskWorktree,
      state: staleQaFixture.state,
      statePath: staleQaFixture.statePath,
      verifiedQaCheckpoint,
    })).toThrow(/актуальный QA checkpoint/);
    expect(runCommand(staleQaFixture.bareRepo, "git", ["for-each-ref", "--format=%(refname)", `refs/heads/${staleQaFixture.branch}`])).toBe("");
    expect(JSON.parse(fs.readFileSync(staleQaFixture.statePath, "utf8")).commitSha).toBeNull();
  });

  it("rejects an empty descendant", () => {
    const emptyFixture = createAdoptionFixture({ withTaskCommit: false });
    runCommand(emptyFixture.taskWorktree, "git", ["commit", "--allow-empty", "-m", "empty task commit"]);
    emptyFixture.state.qaLastPassSha = runCommand(emptyFixture.taskWorktree, "git", ["rev-parse", "HEAD"]);
    emptyFixture.state.qaLastPassSnapshotDigest = computeWorktreeSnapshotDigest(emptyFixture.taskWorktree);
    expect(() => adoptExistingTaskHead({
      repoRoot: emptyFixture.taskWorktree,
      state: emptyFixture.state,
      statePath: emptyFixture.statePath,
    })).toThrow(/empty\/net-zero commit range/);
  });

  it("rejects a real net-zero add/delete range", () => {
    const netZeroFixture = createAdoptionFixture({ withTaskCommit: false });
    fs.writeFileSync(path.join(netZeroFixture.taskWorktree, "temporary.txt"), "temporary\n", "utf8");
    runCommand(netZeroFixture.taskWorktree, "git", ["add", "temporary.txt"]);
    runCommand(netZeroFixture.taskWorktree, "git", ["commit", "-m", "add temporary file"]);
    runCommand(netZeroFixture.taskWorktree, "git", ["rm", "temporary.txt"]);
    runCommand(netZeroFixture.taskWorktree, "git", ["commit", "-m", "remove temporary file"]);
    netZeroFixture.state.qaLastPassSha = runCommand(netZeroFixture.taskWorktree, "git", ["rev-parse", "HEAD"]);
    netZeroFixture.state.qaLastPassSnapshotDigest = computeWorktreeSnapshotDigest(netZeroFixture.taskWorktree);
    expect(() => adoptExistingTaskHead({
      repoRoot: netZeroFixture.taskWorktree,
      state: netZeroFixture.state,
      statePath: netZeroFixture.statePath,
    })).toThrow(/empty\/net-zero commit range/);
  });

  it("rejects a committed generated artifact", () => {
    const generatedFixture = createAdoptionFixture({ withTaskCommit: false });
    const generatedPath = path.join(generatedFixture.taskWorktree, "src", "__pycache__", "render.pyc");
    fs.mkdirSync(path.dirname(generatedPath), { recursive: true });
    fs.writeFileSync(generatedPath, "generated", "utf8");
    runCommand(generatedFixture.taskWorktree, "git", ["add", "-f", "src/__pycache__/render.pyc"]);
    runCommand(generatedFixture.taskWorktree, "git", ["commit", "-m", "generated artifact"]);
    generatedFixture.state.qaLastPassSha = runCommand(generatedFixture.taskWorktree, "git", ["rev-parse", "HEAD"]);
    generatedFixture.state.qaLastPassSnapshotDigest = computeWorktreeSnapshotDigest(generatedFixture.taskWorktree);
    expect(() => adoptExistingTaskHead({
      repoRoot: generatedFixture.taskWorktree,
      state: generatedFixture.state,
      statePath: generatedFixture.statePath,
    })).toThrow(/Generated artifacts/);
  });

  it("rejects a generated artifact removed before the final diff", () => {
    const generatedHistoryFixture = createAdoptionFixture({ withTaskCommit: false });
    const generatedHistoryPath = path.join(generatedHistoryFixture.taskWorktree, "src", "__pycache__", "history.pyc");
    fs.mkdirSync(path.dirname(generatedHistoryPath), { recursive: true });
    fs.writeFileSync(generatedHistoryPath, "generated", "utf8");
    runCommand(generatedHistoryFixture.taskWorktree, "git", ["add", "-f", "src/__pycache__/history.pyc"]);
    runCommand(generatedHistoryFixture.taskWorktree, "git", ["commit", "-m", "add generated history artifact"]);
    runCommand(generatedHistoryFixture.taskWorktree, "git", ["rm", "src/__pycache__/history.pyc"]);
    fs.writeFileSync(path.join(generatedHistoryFixture.taskWorktree, "feature.txt"), "safe final change\n", "utf8");
    runCommand(generatedHistoryFixture.taskWorktree, "git", ["add", "feature.txt"]);
    runCommand(generatedHistoryFixture.taskWorktree, "git", ["commit", "-m", "remove artifact and keep feature"]);
    generatedHistoryFixture.state.qaLastPassSha = runCommand(generatedHistoryFixture.taskWorktree, "git", ["rev-parse", "HEAD"]);
    generatedHistoryFixture.state.qaLastPassSnapshotDigest = computeWorktreeSnapshotDigest(generatedHistoryFixture.taskWorktree);
    expect(() => adoptExistingTaskHead({
      repoRoot: generatedHistoryFixture.taskWorktree,
      state: generatedHistoryFixture.state,
      statePath: generatedHistoryFixture.statePath,
    })).toThrow(/Generated artifacts/);
  });

  it("rejects a generated artifact introduced only by a merge commit", () => {
    const mergeGeneratedFixture = createAdoptionFixture({ withTaskCommit: false });
    fs.writeFileSync(path.join(mergeGeneratedFixture.taskWorktree, "ours.txt"), "ours\n", "utf8");
    runCommand(mergeGeneratedFixture.taskWorktree, "git", ["add", "ours.txt"]);
    runCommand(mergeGeneratedFixture.taskWorktree, "git", ["commit", "-m", "task parent"]);
    runCommand(mergeGeneratedFixture.taskWorktree, "git", ["branch", "side", mergeGeneratedFixture.startedSha]);
    runCommand(mergeGeneratedFixture.taskWorktree, "git", ["checkout", "side"]);
    fs.writeFileSync(path.join(mergeGeneratedFixture.taskWorktree, "theirs.txt"), "theirs\n", "utf8");
    runCommand(mergeGeneratedFixture.taskWorktree, "git", ["add", "theirs.txt"]);
    runCommand(mergeGeneratedFixture.taskWorktree, "git", ["commit", "-m", "side parent"]);
    runCommand(mergeGeneratedFixture.taskWorktree, "git", ["checkout", mergeGeneratedFixture.branch]);
    runCommand(mergeGeneratedFixture.taskWorktree, "git", ["merge", "--no-ff", "--no-commit", "side"]);
    const mergeGeneratedPath = path.join(mergeGeneratedFixture.taskWorktree, "src", "__pycache__", "merge.pyc");
    fs.mkdirSync(path.dirname(mergeGeneratedPath), { recursive: true });
    fs.writeFileSync(mergeGeneratedPath, "merge generated", "utf8");
    runCommand(mergeGeneratedFixture.taskWorktree, "git", ["add", "-f", "src/__pycache__/merge.pyc"]);
    runCommand(mergeGeneratedFixture.taskWorktree, "git", ["commit", "-m", "merge with generated resolution"]);
    runCommand(mergeGeneratedFixture.taskWorktree, "git", ["rm", "src/__pycache__/merge.pyc"]);
    fs.writeFileSync(path.join(mergeGeneratedFixture.taskWorktree, "safe.txt"), "safe final change\n", "utf8");
    runCommand(mergeGeneratedFixture.taskWorktree, "git", ["add", "safe.txt"]);
    runCommand(mergeGeneratedFixture.taskWorktree, "git", ["commit", "-m", "remove merge artifact"]);
    mergeGeneratedFixture.state.qaLastPassSha = runCommand(mergeGeneratedFixture.taskWorktree, "git", ["rev-parse", "HEAD"]);
    mergeGeneratedFixture.state.qaLastPassSnapshotDigest = computeWorktreeSnapshotDigest(mergeGeneratedFixture.taskWorktree);
    expect(() => adoptExistingTaskHead({
      repoRoot: mergeGeneratedFixture.taskWorktree,
      state: mergeGeneratedFixture.state,
      statePath: mergeGeneratedFixture.statePath,
    })).toThrow(/Generated artifacts/);
  });

  it("rejects artifact-only adoption when the captured artifact does not match its hash", () => {
    const fixture = createAdoptionFixture({ withTaskCommit: false });
    const qaPath = path.join(fixture.taskWorktree, "Docs", "qa-implementation-log.md");
    fs.appendFileSync(qaPath, "\n## Artifact integrity QA\n\n- PASS\n", "utf8");
    const verifiedQaCheckpoint = {
      headSha: fixture.headSha,
      snapshotDigest: computeWorktreeSnapshotDigest(fixture.taskWorktree),
      normalizedFiles: [] as string[],
      preNormalizationChangedFiles: ["Docs/qa-implementation-log.md"],
    };
    fixture.state.qaLastPassSnapshotDigest = verifiedQaCheckpoint.snapshotDigest;
    const capture = captureOperationalDocs({
      repoRoot: fixture.taskWorktree,
      commonDir: fixture.commonDir,
      state: fixture.state,
      statePath: fixture.statePath,
    });
    verifiedQaCheckpoint.normalizedFiles = capture.normalizedFiles;
    const artifactPaths = resolveOperationalArtifactPaths(fixture.commonDir, fixture.state.taskId);
    fs.appendFileSync(artifactPaths.qaLog, "tampered\n", "utf8");

    expect(() => captureOperationalDocs({
      repoRoot: fixture.taskWorktree,
      commonDir: fixture.commonDir,
      state: fixture.state,
      statePath: fixture.statePath,
    })).toThrow(/artifact integrity/i);

    expect(() => adoptExistingTaskHead({
      repoRoot: fixture.taskWorktree,
      state: fixture.state,
      statePath: fixture.statePath,
      verifiedQaCheckpoint,
    })).toThrow(/artifact integrity/i);
    expect(runCommand(fixture.bareRepo, "git", ["for-each-ref", "--format=%(refname)", `refs/heads/${fixture.branch}`])).toBe("");
    expect(JSON.parse(fs.readFileSync(fixture.statePath, "utf8")).commitSha).toBeNull();
  });

  it("blocks orphan artifacts before capture can re-seal them", () => {
    const fixture = createAdoptionFixture({ withTaskCommit: false });
    const artifactPaths = resolveOperationalArtifactPaths(fixture.commonDir, fixture.state.taskId);
    fs.mkdirSync(artifactPaths.dir, { recursive: true });
    fs.writeFileSync(artifactPaths.qaLog, "orphan artifact\n", "utf8");

    expect(() => captureOperationalDocs({
      repoRoot: fixture.taskWorktree,
      commonDir: fixture.commonDir,
      state: fixture.state,
      statePath: fixture.statePath,
    })).toThrow(/file\/hash set mismatch/);
    expect(JSON.parse(fs.readFileSync(fixture.statePath, "utf8")).operationalArtifactHashes).toEqual({});
  });

  it("rechecks artifact integrity after push hooks before recording state", () => {
    const fixture = createAdoptionFixture();
    const artifactPaths = resolveOperationalArtifactPaths(fixture.commonDir, fixture.state.taskId);
    fs.mkdirSync(artifactPaths.dir, { recursive: true });
    fs.writeFileSync(artifactPaths.qaLog, "captured artifact\n", "utf8");
    fixture.state.operationalSyncStatus = "captured";
    fixture.state.operationalArtifactHashes = {
      "qa-log.md": crypto.createHash("sha1").update("captured artifact\n").digest("hex"),
    };
    fs.writeFileSync(fixture.statePath, JSON.stringify(fixture.state, null, 2), "utf8");
    const hookPath = path.join(fixture.commonDir, "hooks", "pre-push");
    fs.writeFileSync(
      hookPath,
      `#!/bin/sh\nprintf 'tampered by hook\\n' >> '${artifactPaths.qaLog.replaceAll("'", "'\\''")}'\n`,
      "utf8",
    );
    fs.chmodSync(hookPath, 0o755);

    expect(() => adoptExistingTaskHead({
      repoRoot: fixture.taskWorktree,
      state: fixture.state,
      statePath: fixture.statePath,
    })).toThrow(/artifact integrity/i);
    expect(runCommand(fixture.bareRepo, "git", ["rev-parse", `refs/heads/${fixture.branch}`])).toBe(fixture.headSha);
    expect(JSON.parse(fs.readFileSync(fixture.statePath, "utf8")).commitSha).toBeNull();
  });

  it("rejects an orphan artifact created by a push hook", () => {
    const fixture = createAdoptionFixture();
    const artifactPaths = resolveOperationalArtifactPaths(fixture.commonDir, fixture.state.taskId);
    fs.mkdirSync(artifactPaths.dir, { recursive: true });
    const hookPath = path.join(fixture.commonDir, "hooks", "pre-push");
    fs.writeFileSync(
      hookPath,
      `#!/bin/sh\nprintf 'orphan from hook\\n' > '${artifactPaths.qaLog.replaceAll("'", "'\\''")}'\n`,
      "utf8",
    );
    fs.chmodSync(hookPath, 0o755);

    expect(() => adoptExistingTaskHead({
      repoRoot: fixture.taskWorktree,
      state: fixture.state,
      statePath: fixture.statePath,
    })).toThrow(/file\/hash set mismatch/);
    expect(runCommand(fixture.bareRepo, "git", ["rev-parse", `refs/heads/${fixture.branch}`])).toBe(fixture.headSha);
    expect(JSON.parse(fs.readFileSync(fixture.statePath, "utf8")).commitSha).toBeNull();
  });

  it("reopens an explicitly continued published task only from the published main SHA", () => {
    const sandboxRoot = fs.mkdtempSync(path.join(os.tmpdir(), "finish-core-continuation-"));
    tempRoots.push(sandboxRoot);
    const bareRepo = path.join(sandboxRoot, "origin.git");
    const localRepo = path.join(sandboxRoot, "local");
    const taskWorktree = path.join(sandboxRoot, "task");
    const branch = "codex/continued-task";

    runCommand(sandboxRoot, "git", ["init", "--bare", bareRepo]);
    runCommand(sandboxRoot, "git", ["clone", bareRepo, localRepo]);
    runCommand(localRepo, "git", ["config", "user.name", "Codex Test"]);
    runCommand(localRepo, "git", ["config", "user.email", "codex@example.com"]);
    runCommand(localRepo, "git", ["checkout", "-b", "main"]);
    fs.writeFileSync(path.join(localRepo, "README.md"), "base\n");
    runCommand(localRepo, "git", ["add", "."]);
    runCommand(localRepo, "git", ["commit", "-m", "base"]);
    runCommand(localRepo, "git", ["push", "-u", "origin", "main"]);
    runCommand(localRepo, "git", ["worktree", "add", "-b", branch, taskWorktree, "main"]);
    fs.writeFileSync(path.join(taskWorktree, "feature.txt"), "feature\n");
    runCommand(taskWorktree, "git", ["add", "."]);
    runCommand(taskWorktree, "git", ["commit", "-m", "feature"]);
    const oldTaskSha = runCommand(taskWorktree, "git", ["rev-parse", "HEAD"]);
    runCommand(taskWorktree, "git", ["push", "-u", "origin", branch]);
    runCommand(localRepo, "git", ["merge", "--no-ff", branch, "-m", "publish"]);
    runCommand(localRepo, "git", ["push", "origin", "main"]);
    const publishedMainSha = runCommand(localRepo, "git", ["rev-parse", "HEAD"]);
    runCommand(taskWorktree, "git", ["merge", "--ff-only", "main"]);
    fs.writeFileSync(path.join(taskWorktree, "continuation.txt"), "continued\n");

    const statePath = path.join(sandboxRoot, "state.json");
    const state: {
      taskId: string;
      title: string;
      branch: string;
      worktreePath: string;
      originRepoRoot: string;
      createdAt: string;
      baseRef: string;
      startedSha: string;
      initialStartedSha?: string;
      commitSha: string | null;
      commitSource?: string | null;
      mainPublishStatus: string | null;
      mainPublishCommitSha: string | null;
      pendingCleanupDecision: boolean;
      publishedContinuations: Array<{ continuedFromSha: string }>;
      operationalSyncStatus?: string;
    } = {
      taskId: "continued-task",
      title: "Continued task",
      branch,
      worktreePath: taskWorktree,
      originRepoRoot: localRepo,
      createdAt: "2026-08-05 10:00:00",
      baseRef: "main",
      startedSha: oldTaskSha,
      commitSha: oldTaskSha,
      commitSource: "existing_artifact_base",
      mainPublishStatus: "done",
      mainPublishCommitSha: publishedMainSha,
      pendingCleanupDecision: true,
      publishedContinuations: [],
    };
    fs.writeFileSync(statePath, JSON.stringify(state));

    const before = fs.readFileSync(statePath, "utf8");
    expect(() => beginPublishedContinuation({ requested: true })).toThrow(/task:continue/);
    expect(fs.readFileSync(statePath, "utf8")).toBe(before);
    expect(state.commitSha).toBe(oldTaskSha);
    expect(state.mainPublishStatus).toBe("done");
    expect(state.publishedContinuations).toEqual([]);
    expect(fs.readFileSync(path.join(taskWorktree, "continuation.txt"), "utf8")).toBe("continued\n");
  });

  it("prepares code conflicts in the task worktree and leaves main clean", () => {
    const sandboxRoot = fs.mkdtempSync(path.join(os.tmpdir(), "finish-core-task-conflict-"));
    tempRoots.push(sandboxRoot);
    const localRepo = path.join(sandboxRoot, "local");
    const taskWorktree = path.join(sandboxRoot, "task");
    const branch = "codex/conflicting-task";
    fs.mkdirSync(localRepo);
    runCommand(localRepo, "git", ["init", "-b", "main"]);
    runCommand(localRepo, "git", ["config", "user.name", "Codex Test"]);
    runCommand(localRepo, "git", ["config", "user.email", "codex@example.com"]);
    fs.writeFileSync(path.join(localRepo, "shared.txt"), "base\n");
    runCommand(localRepo, "git", ["add", "."]);
    runCommand(localRepo, "git", ["commit", "-m", "base"]);
    runCommand(localRepo, "git", ["worktree", "add", "-b", branch, taskWorktree, "main"]);
    fs.writeFileSync(path.join(taskWorktree, "shared.txt"), "task\n");
    runCommand(taskWorktree, "git", ["commit", "-am", "task"]);
    const taskSha = runCommand(taskWorktree, "git", ["rev-parse", "HEAD"]);
    fs.writeFileSync(path.join(localRepo, "shared.txt"), "main\n");
    runCommand(localRepo, "git", ["commit", "-am", "main"]);
    const mainSha = runCommand(localRepo, "git", ["rev-parse", "HEAD"]);
    const statePath = path.join(sandboxRoot, "state.json");
    const state: {
      taskId: string;
      title: string;
      branch: string;
      worktreePath: string;
      createdAt: string;
      baseRef: string;
      startedSha: string;
      commitSha: string;
      conflictResolutionFiles: string[];
      conflictResolutionStatus?: string;
      conflictResolutionMainSha?: string;
    } = {
      taskId: "conflicting-task",
      title: "Conflicting task",
      branch,
      worktreePath: taskWorktree,
      createdAt: "2026-08-05 10:00:00",
      baseRef: "main",
      startedSha: taskSha,
      commitSha: taskSha,
      conflictResolutionFiles: [],
    };
    fs.writeFileSync(statePath, JSON.stringify(state));

    startTaskConflictResolution({
      state,
      statePath,
      mainSha,
      conflictFiles: ["shared.txt"],
    });

    expect(runCommand(localRepo, "git", ["status", "--porcelain"])).toBe("");
    expect(runCommand(taskWorktree, "git", ["diff", "--name-only", "--diff-filter=U"])).toBe("shared.txt");
    expect(state.conflictResolutionStatus).toBe("pending");
    expect(state.conflictResolutionMainSha).toBe(mainSha);
  });

  it("clears legacy dirty task-history before pull and keeps main clean", () => {
    const sandboxRoot = fs.mkdtempSync(path.join(os.tmpdir(), "finish-core-integration-"));
    tempRoots.push(sandboxRoot);

    const bareRepo = path.join(sandboxRoot, "origin.git");
    const localRepo = path.join(sandboxRoot, "local");

    runCommand(sandboxRoot, "git", ["init", "--bare", bareRepo]);
    runCommand(sandboxRoot, "git", ["clone", bareRepo, localRepo]);

    runCommand(localRepo, "git", ["config", "user.name", "Codex Test"]);
    runCommand(localRepo, "git", ["config", "user.email", "codex@example.com"]);
    runCommand(localRepo, "git", ["checkout", "-b", "main"]);

    const historyPath = path.join(localRepo, TASK_HISTORY_PATH);
    fs.mkdirSync(path.dirname(historyPath), { recursive: true });
    fs.writeFileSync(historyPath, "# Task History\n\ninitial\n", "utf8");

    runCommand(localRepo, "git", ["add", "."]);
    runCommand(localRepo, "git", ["commit", "-m", "init"]);
    runCommand(localRepo, "git", ["push", "-u", "origin", "main"]);

    fs.appendFileSync(historyPath, "\nlegacy-dirty-change\n", "utf8");
    const dirtyBefore = runCommand(localRepo, "git", ["status", "--porcelain"]);
    expect(dirtyBefore).toContain(TASK_HISTORY_PATH);

    const rawCommonDir = runCommand(localRepo, "git", ["rev-parse", "--git-common-dir"]);
    const commonDir = path.isAbsolute(rawCommonDir) ? rawCommonDir : path.resolve(localRepo, rawCommonDir);

    pullMainWithTaskHistoryNormalization({
      repoRoot: localRepo,
      commonDir,
      blockingMessagePrefix: "integration",
    });

    const dirtyAfter = runCommand(localRepo, "git", ["status", "--porcelain"]);
    expect(dirtyAfter).toBe("");

    const legacyDir = path.join(commonDir, "codex-task-pipeline", "history", "legacy");
    expect(fs.existsSync(legacyDir)).toBe(true);
    const archived = fs.readdirSync(legacyDir).filter((fileName) => fileName.endsWith(".md"));
    expect(archived.length).toBeGreaterThan(0);
  });

  it("keeps already-published recovery pending until its operational commit is pushed", () => {
    const sandboxRoot = fs.mkdtempSync(path.join(os.tmpdir(), "finish-core-published-recovery-"));
    tempRoots.push(sandboxRoot);

    const bareRepo = path.join(sandboxRoot, "origin.git");
    const localRepo = path.join(sandboxRoot, "local");
    runCommand(sandboxRoot, "git", ["init", "--bare", bareRepo]);
    runCommand(sandboxRoot, "git", ["clone", bareRepo, localRepo]);
    runCommand(localRepo, "git", ["config", "user.name", "Codex Test"]);
    runCommand(localRepo, "git", ["config", "user.email", "codex@example.com"]);
    runCommand(localRepo, "git", ["checkout", "-b", "main"]);

    fs.mkdirSync(path.join(localRepo, "Docs"), { recursive: true });
    fs.writeFileSync(
      path.join(localRepo, "Docs", "qa-implementation-log.md"),
      "# QA implementation log\n\n## Base QA\n- value: base\n",
      "utf8",
    );
    fs.writeFileSync(
      path.join(localRepo, "Docs", "triz-usage-log.md"),
      "# TRIZ Usage Log\n\n## Base TRIZ\n- value: base\n",
      "utf8",
    );
    fs.writeFileSync(
      path.join(localRepo, "CODEX_MEMORY.md"),
      "# CODEX Project Memory\n\n## Hard Rules\n\n- base\n\n## Learned Rules\n\nEntries:\n\n## Project Notes\n\nEntries:\n",
      "utf8",
    );
    runCommand(localRepo, "git", ["add", "."]);
    runCommand(localRepo, "git", ["commit", "-m", "published task"]);
    runCommand(localRepo, "git", ["push", "-u", "origin", "main"]);

    const rawCommonDir = runCommand(localRepo, "git", ["rev-parse", "--git-common-dir"]);
    const commonDir = path.isAbsolute(rawCommonDir) ? rawCommonDir : path.resolve(localRepo, rawCommonDir);
    const artifactPaths = resolveOperationalArtifactPaths(commonDir, "published-recovery");
    const trizArtifact = "## Late TRIZ\n- value: recovered\n";
    fs.mkdirSync(artifactPaths.dir, { recursive: true });
    fs.writeFileSync(artifactPaths.trizLog, trizArtifact, "utf8");
    const state = {
      taskId: "published-recovery",
      operationalSyncStatus: "captured",
      operationalSyncedAt: null,
      operationalArtifactHashes: {
        "triz.md": crypto.createHash("sha1").update(trizArtifact, "utf8").digest("hex"),
      },
    };

    syncOperationalDocs({ repoRoot: localRepo, commonDir, state });
    expect(state.operationalSyncStatus).toBe("applied");
    expect(shouldContinuePublishedRecovery({ alreadyPublished: true, state })).toBe(true);
    expect(fs.readFileSync(path.join(localRepo, "Docs", "triz-usage-log.md"), "utf8")).toContain("Late TRIZ");

    runCommand(localRepo, "git", ["add", "Docs/triz-usage-log.md"]);
    runCommand(localRepo, "git", ["commit", "-m", "recover operational artifact"]);
    runCommand(localRepo, "git", ["push", "origin", "main"]);
    markOperationalArtifactsSynced({ state });

    expect(state.operationalSyncStatus).toBe("synced");
    expect(shouldContinuePublishedRecovery({ alreadyPublished: true, state })).toBe(false);
    expect(runCommand(localRepo, "git", ["status", "--porcelain"])).toBe("");
  });

  it("runs real already-published finish recovery through push failure, retry, and idempotent cleanup", () => {
    const sandboxRoot = fs.mkdtempSync(path.join(os.tmpdir(), "finish-core-real-recovery-"));
    tempRoots.push(sandboxRoot);

    const bareRepo = path.join(sandboxRoot, "origin.git");
    const localRepo = path.join(sandboxRoot, "local");
    const taskWorktree = path.join(sandboxRoot, "task-worktree");
    const stubBin = path.join(sandboxRoot, "bin");
    const branch = "codex/real-recovery";
    const taskId = "real-recovery";
    const finishScript = path.resolve(process.cwd(), "scripts", "worktree-finish-core.mjs");

    runCommand(sandboxRoot, "git", ["init", "--bare", bareRepo]);
    runCommand(sandboxRoot, "git", ["clone", bareRepo, localRepo]);
    runCommand(localRepo, "git", ["config", "user.name", "Codex Test"]);
    runCommand(localRepo, "git", ["config", "user.email", "codex@example.com"]);
    runCommand(localRepo, "git", ["checkout", "-b", "main"]);

    fs.mkdirSync(path.join(localRepo, "Docs"), { recursive: true });
    fs.writeFileSync(path.join(localRepo, "README.md"), "base\n", "utf8");
    fs.writeFileSync(
      path.join(localRepo, "Docs", "qa-implementation-log.md"),
      "# QA implementation log\n\n## Base QA\n- value: base\n",
      "utf8",
    );
    fs.writeFileSync(
      path.join(localRepo, "Docs", "triz-usage-log.md"),
      "# TRIZ Usage Log\n\n## Base TRIZ\n- value: base\n",
      "utf8",
    );
    fs.writeFileSync(
      path.join(localRepo, "CODEX_MEMORY.md"),
      "# CODEX Project Memory\n\n## Hard Rules\n\n- base\n\n## Learned Rules\n\nEntries:\n\n## Project Notes\n\nEntries:\n",
      "utf8",
    );
    fs.writeFileSync(path.join(localRepo, TASK_HISTORY_PATH), "# Task History\n", "utf8");
    writeQaFixtureDependencies(localRepo);
    runCommand(localRepo, "git", ["add", "."]);
    runCommand(localRepo, "git", ["commit", "-m", "base"]);
    runCommand(localRepo, "git", ["push", "-u", "origin", "main"]);
    const startedSha = runCommand(localRepo, "git", ["rev-parse", "HEAD"]);

    runCommand(localRepo, "git", ["worktree", "add", "-b", branch, taskWorktree, "main"]);
    fs.writeFileSync(path.join(taskWorktree, "README.md"), "task\n", "utf8");
    runCommand(taskWorktree, "git", ["commit", "-am", "task commit"]);
    const commitSha = runCommand(taskWorktree, "git", ["rev-parse", "HEAD"]);
    runCommand(taskWorktree, "git", ["push", "-u", "origin", branch]);
    runCommand(localRepo, "git", ["merge", "--no-ff", branch, "-m", "publish task"]);
    runCommand(localRepo, "git", ["push", "origin", "main"]);
    const publishedTaskMainSha = runCommand(localRepo, "git", ["rev-parse", "HEAD"]);

    const rawCommonDir = runCommand(localRepo, "git", ["rev-parse", "--git-common-dir"]);
    const commonDir = path.isAbsolute(rawCommonDir) ? rawCommonDir : path.resolve(localRepo, rawCommonDir);
    const artifactPaths = resolveOperationalArtifactPaths(commonDir, taskId);
    const trizArtifact = "## Late QA TRIZ\n- value: real recovery\n";
    fs.mkdirSync(artifactPaths.dir, { recursive: true });
    fs.writeFileSync(artifactPaths.trizLog, trizArtifact, "utf8");

    const statePath = path.join(
      commonDir,
      "codex-task-pipeline",
      "tasks",
      `${encodeURIComponent(branch)}.json`,
    );
    fs.mkdirSync(path.dirname(statePath), { recursive: true });
    fs.writeFileSync(statePath, JSON.stringify({
      taskId,
      title: "Real published recovery",
      branch,
      worktreePath: taskWorktree,
      originRepoRoot: localRepo,
      createdAt: "2026-07-14 10:00:00",
      baseRef: "main",
      startedSha,
      commitSha,
      pushStatus: "ok",
      qaAttempts: [],
      qaFinalStatus: "pass",
      localMainMergeStatus: "done",
      localMainMergeCommitSha: publishedTaskMainSha,
      mainMergeStatus: "done",
      mainPublishStatus: "done",
      mainPublishedAt: "2026-07-14 10:10:00",
      pendingCleanupDecision: false,
      cleanupStatus: null,
      operationalSyncStatus: "captured",
      operationalSyncedAt: null,
      operationalArtifactHashes: {
        "triz.md": crypto.createHash("sha1").update(trizArtifact, "utf8").digest("hex"),
      },
    }, null, 2), "utf8");

    fs.mkdirSync(stubBin, { recursive: true });
    const npmStub = path.join(stubBin, "npm");
    fs.writeFileSync(npmStub, "#!/bin/sh\nif [ \"$1\" = \"--version\" ]; then echo 11.0.0; fi\nif [ \"$1\" = \"config\" ]; then echo node-options=null; echo script-shell=null; fi\nexit 0\n", { mode: 0o755 });
    const finishEnv = {
      ...process.env,
      PATH: `${stubBin}:${process.env.PATH ?? ""}`,
    };
    const runFinish = (args: string[]) => spawnSync(process.execPath, [finishScript, ...args], {
      cwd: taskWorktree,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      env: finishEnv,
    });

    const rejectHook = path.join(bareRepo, "hooks", "pre-receive");
    fs.writeFileSync(
      rejectHook,
      [
        "#!/bin/sh",
        "while read old new ref; do",
        "  if [ \"$ref\" = \"refs/heads/main\" ]; then exit 1; fi",
        "done",
        "exit 0",
        "",
      ].join("\n"),
      { mode: 0o755 },
    );

    const failedPush = runFinish([]);
    expect(failedPush.status).toBe(1);
    let state = JSON.parse(fs.readFileSync(statePath, "utf8"));
    expect(state.mainPublishStatus, failedPush.stdout + failedPush.stderr).toBe("fail");
    expect(state.operationalSyncStatus).toBe("applied");
    expect(state.mainAutoCommitSha).toBeTruthy();
    expect(runCommand(localRepo, "git", ["ls-remote", "origin", "refs/heads/main"])).toContain(publishedTaskMainSha);

    fs.rmSync(rejectHook);
    const recovered = runFinish(["--publish-main", "retry"]);
    expect(recovered.status).toBe(40);
    state = JSON.parse(fs.readFileSync(statePath, "utf8"));
    expect(state.mainPublishStatus).toBe("done");
    expect(state.operationalSyncStatus).toBe("synced");
    expect(state.pendingCleanupDecision).toBe(true);
    const recoveredOriginSha = runCommand(localRepo, "git", ["rev-parse", "origin/main"]);
    expect(recoveredOriginSha).not.toBe(publishedTaskMainSha);
    expect(runCommand(localRepo, "git", ["show", "origin/main:Docs/triz-usage-log.md"])).toContain("Late QA TRIZ");

    const idempotentFinish = runFinish(["--cleanup", "no"]);
    expect(idempotentFinish.status).toBe(0);
    expect(runCommand(localRepo, "git", ["rev-parse", "origin/main"])).toBe(recoveredOriginSha);
    expect(runCommand(localRepo, "git", ["status", "--porcelain"])).toBe("");
  }, 15_000);

  it("reopens a kept task and runs cleanup with finish-profile backup and post-removal proof", () => {
    const sandboxRoot = fs.mkdtempSync(path.join(os.tmpdir(), "finish-core-standard-cleanup-"));
    tempRoots.push(sandboxRoot);
    const bareRepo = path.join(sandboxRoot, "origin.git");
    const localRepo = path.join(sandboxRoot, "local");
    const taskWorktree = path.join(sandboxRoot, "task-worktree");
    const stubBin = path.join(sandboxRoot, "bin");
    const branch = "codex/standard-cleanup";
    const taskId = "standard-cleanup";
    const finishScript = path.resolve(process.cwd(), "scripts", "worktree-finish-core.mjs");

    runCommand(sandboxRoot, "git", ["init", "--bare", bareRepo]);
    runCommand(sandboxRoot, "git", ["clone", bareRepo, localRepo]);
    runCommand(localRepo, "git", ["config", "user.name", "Codex Test"]);
    runCommand(localRepo, "git", ["config", "user.email", "codex@example.com"]);
    runCommand(localRepo, "git", ["checkout", "-b", "main"]);
    fs.mkdirSync(path.join(localRepo, ".memory-bank"), { recursive: true });
    fs.writeFileSync(
      path.join(localRepo, ".gitignore"),
      "backend/data/\n_bmad-output/\n.agent-optimization/outputs/\nruntime/preserved-worktree-artifacts/\n",
    );
    fs.writeFileSync(
      path.join(localRepo, ".memory-bank", "finish-profile.json"),
      JSON.stringify({
        version: 1,
        localOnlyPaths: [{ path: "backend/data/gantt-bb.sqlite", required: true, exact: true }],
        disposableLocalOnlyPaths: [
          {
            path: "_bmad-output",
            exact: true,
            reason: "BMAD execution scratch",
          },
          {
            path: ".agent-optimization/outputs",
            exact: true,
            reason: "Browser-oracle runtime scratch",
          },
        ],
      }),
    );
    fs.writeFileSync(path.join(localRepo, "README.md"), "base\n");
    runCommand(localRepo, "git", ["add", "."]);
    runCommand(localRepo, "git", ["commit", "-m", "base"]);
    runCommand(localRepo, "git", ["push", "-u", "origin", "main"]);
    const startedSha = runCommand(localRepo, "git", ["rev-parse", "HEAD"]);

    runCommand(localRepo, "git", ["worktree", "add", "-b", branch, taskWorktree, "main"]);
    fs.writeFileSync(path.join(taskWorktree, "README.md"), "task\n");
    runCommand(taskWorktree, "git", ["commit", "-am", "task"]);
    const commitSha = runCommand(taskWorktree, "git", ["rev-parse", "HEAD"]);
    runCommand(taskWorktree, "git", ["push", "-u", "origin", branch]);
    fs.mkdirSync(path.join(taskWorktree, "backend", "data"), { recursive: true });
    fs.writeFileSync(path.join(taskWorktree, "backend", "data", "gantt-bb.sqlite"), "task-local-db");
    const bmadScratch = path.join(taskWorktree, "_bmad-output", "implementation-artifacts", "spec.md");
    fs.mkdirSync(path.dirname(bmadScratch), { recursive: true });
    fs.writeFileSync(bmadScratch, "completed execution scratch");
    const scratchStat = fs.statSync(bmadScratch);
    const expectedScratchDigest = crypto.createHash("sha256").update(JSON.stringify([{
      path: "implementation-artifacts/spec.md",
      size: scratchStat.size,
      mode: scratchStat.mode & 0o777,
      sha256: crypto.createHash("sha256").update("completed execution scratch").digest("hex"),
    }])).digest("hex");
    const browserOracleScratch = path.join(
      taskWorktree,
      ".agent-optimization",
      "outputs",
      "browser-oracles",
      "run-1",
      "action-log.md",
    );
    fs.mkdirSync(path.dirname(browserOracleScratch), { recursive: true });
    fs.writeFileSync(browserOracleScratch, "browser oracle evidence");
    const browserOracleStat = fs.statSync(browserOracleScratch);
    const expectedBrowserOracleDigest = crypto.createHash("sha256").update(JSON.stringify([{
      path: "browser-oracles/run-1/action-log.md",
      size: browserOracleStat.size,
      mode: browserOracleStat.mode & 0o777,
      sha256: crypto.createHash("sha256").update("browser oracle evidence").digest("hex"),
    }])).digest("hex");
    runCommand(localRepo, "git", ["merge", "--no-ff", branch, "-m", "publish task"]);
    runCommand(localRepo, "git", ["push", "origin", "main"]);
    const publishedMainSha = runCommand(localRepo, "git", ["rev-parse", "HEAD"]);

    const rawCommonDir = runCommand(localRepo, "git", ["rev-parse", "--git-common-dir"]);
    const commonDir = path.isAbsolute(rawCommonDir) ? rawCommonDir : path.resolve(localRepo, rawCommonDir);
    const statePath = path.join(commonDir, "codex-task-pipeline", "tasks", `${encodeURIComponent(branch)}.json`);
    fs.mkdirSync(path.dirname(statePath), { recursive: true });
    fs.writeFileSync(statePath, JSON.stringify({
      taskId,
      title: "Standard cleanup",
      branch,
      worktreePath: taskWorktree,
      originRepoRoot: localRepo,
      createdAt: "2026-08-05 10:00:00",
      baseRef: "main",
      startedSha,
      commitSha,
      pushStatus: "ok",
      qaAttempts: [],
      qaFinalStatus: "pass",
      localMainMergeStatus: "done",
      localMainMergeCommitSha: publishedMainSha,
      mainMergeStatus: "done",
      mainPublishStatus: "done",
      mainPublishCommitSha: publishedMainSha,
      pendingCleanupDecision: false,
      cleanupStatus: "kept",
    }, null, 2));

    fs.writeFileSync(path.join(localRepo, "UNRELATED.md"), "later unrelated main change\n");
    runCommand(localRepo, "git", ["add", "UNRELATED.md"]);
    runCommand(localRepo, "git", ["commit", "-m", "advance main outside task paths"]);
    runCommand(localRepo, "git", ["push", "origin", "main"]);
    const currentMainSha = runCommand(localRepo, "git", ["rev-parse", "HEAD"]);
    expect(currentMainSha).not.toBe(publishedMainSha);

    fs.mkdirSync(stubBin, { recursive: true });
    fs.writeFileSync(
      path.join(stubBin, "npm"),
      `#!/bin/sh\necho '{"status":"passed","runtimeSourcePaths":["${localRepo}"],"blocked":[]}'\nexit 0\n`,
      { mode: 0o755 },
    );
    const result = spawnSync(process.execPath, [
      finishScript,
      "--cleanup-only",
      "--task-id",
      taskId,
      "--cleanup",
      "yes",
    ], {
      cwd: localRepo,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, PATH: `${stubBin}:${process.env.PATH ?? ""}` },
    });
    expect(result.status, result.stderr).toBe(0);

    const state = JSON.parse(fs.readFileSync(statePath, "utf8"));
    const backupPath = path.join(
      localRepo,
      "runtime",
      "preserved-worktree-artifacts",
      taskId,
      "backend",
      "data",
      "gantt-bb.sqlite",
    );
    expect(state.cleanupStatus).toBe("passed");
    expect(state.cleanupReopenedAt).toBeTruthy();
    expect(state.localOnlyPreRemovalVerificationStatus).toBe("passed");
    expect(fs.readFileSync(backupPath, "utf8")).toBe("task-local-db");
    expect(fs.existsSync(state.localOnlyInventoryPath)).toBe(true);
    const inventory = JSON.parse(fs.readFileSync(state.localOnlyInventoryPath, "utf8"));
    expect(inventory.disposablePolicySource).toEqual({
      path: ".memory-bank/finish-profile.json",
      sha256: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
    expect(inventory.disposableRoots).toEqual([".agent-optimization/outputs", "_bmad-output"]);
    expect(inventory.disposable).toEqual(expect.arrayContaining([
      expect.objectContaining({
        relativePath: "_bmad-output",
        entryCount: 1,
        sizeBytes: 27,
        digest: expectedScratchDigest,
        reason: "BMAD execution scratch",
      }),
      expect.objectContaining({
        relativePath: ".agent-optimization/outputs",
        entryCount: 1,
        sizeBytes: 23,
        digest: expectedBrowserOracleDigest,
        reason: "Browser-oracle runtime scratch",
      }),
    ]));
    expect(fs.existsSync(path.join(path.dirname(backupPath), "..", "..", "_bmad-output"))).toBe(false);
    expect(fs.existsSync(path.join(
      path.dirname(backupPath),
      "..",
      "..",
      ".agent-optimization",
      "outputs",
    ))).toBe(false);
    expect(fs.existsSync(taskWorktree)).toBe(false);
    expect(spawnSync("git", ["show-ref", "--verify", "--quiet", `refs/heads/${branch}`], { cwd: localRepo }).status).not.toBe(0);
    expect(state.mainPublishCommitSha).toBe(publishedMainSha);
    expect(runCommand(localRepo, "git", ["rev-parse", "HEAD"])).toBe(currentMainSha);
    expect(runCommand(localRepo, "git", ["rev-parse", "origin/main"])).toBe(currentMainSha);
  }, 15_000);

  // Eight real conveyor invocations cover failures, recovery, and finalization.
  it("cleans an unsealed historical recorded task through explicitly declared managed successor merges", () => {
    const sandboxRoot = fs.mkdtempSync(path.join(os.tmpdir(), "finish-core-composed-successor-"));
    tempRoots.push(sandboxRoot);
    const bareRepo = path.join(sandboxRoot, "origin.git");
    const localRepo = path.join(sandboxRoot, "local");
    const taskWorktree = path.join(sandboxRoot, "original-task");
    const successorWorktree = path.join(sandboxRoot, "successor-task");
    const secondSuccessorWorktree = path.join(sandboxRoot, "second-successor-task");
    const stubBin = path.join(sandboxRoot, "bin");
    const branch = "codex/original-composed";
    const successorBranch = "codex/managed-successor";
    const secondSuccessorBranch = "codex/managed-successor-two";
    const taskId = "original-composed";
    const successorTaskId = "managed-successor";
    const secondSuccessorTaskId = "managed-successor-two";
    const postFailureMarker = path.join(sandboxRoot, "post-verification-failed-once");
    const finishScript = path.resolve(process.cwd(), "scripts", "worktree-finish-core.mjs");

    runCommand(sandboxRoot, "git", ["init", "--bare", bareRepo]);
    runCommand(sandboxRoot, "git", ["clone", bareRepo, localRepo]);
    runCommand(localRepo, "git", ["config", "user.name", "Codex Test"]);
    runCommand(localRepo, "git", ["config", "user.email", "codex@example.com"]);
    runCommand(localRepo, "git", ["checkout", "-b", "main"]);
    fs.mkdirSync(path.join(localRepo, ".memory-bank"), { recursive: true });
    fs.writeFileSync(
      path.join(localRepo, ".gitignore"),
      "backend/data/\n_bmad-output/\n.agent-optimization/outputs/\nruntime/preserved-worktree-artifacts/\n",
    );
    fs.writeFileSync(
      path.join(localRepo, ".memory-bank", "finish-profile.json"),
      JSON.stringify({
        version: 1,
        localOnlyPaths: [{ path: "backend/data/gantt-bb.sqlite", required: true, exact: true }],
        disposableLocalOnlyPaths: [],
      }),
    );
    fs.writeFileSync(path.join(localRepo, "shared.txt"), "one\ntwo\nthree\n");
    fs.writeFileSync(path.join(localRepo, "task.txt"), "base\n");
    runCommand(localRepo, "git", ["add", "."]);
    runCommand(localRepo, "git", ["commit", "-m", "base"]);
    runCommand(localRepo, "git", ["push", "-u", "origin", "main"]);
    const startedSha = runCommand(localRepo, "git", ["rev-parse", "HEAD"]);

    runCommand(localRepo, "git", ["worktree", "add", "-b", branch, taskWorktree, "main"]);
    fs.writeFileSync(path.join(taskWorktree, "shared.txt"), "one\ntwo\ntask-three\n");
    fs.writeFileSync(path.join(taskWorktree, "task.txt"), "task\n");
    runCommand(taskWorktree, "git", ["commit", "-am", "original task"]);
    fs.writeFileSync(path.join(taskWorktree, "task-two.txt"), "second\n");
    runCommand(taskWorktree, "git", ["add", "."]);
    runCommand(taskWorktree, "git", ["commit", "-m", "original follow-up"]);
    const taskCommitSha = runCommand(taskWorktree, "git", ["rev-parse", "HEAD"]);
    runCommand(taskWorktree, "git", ["push", "-u", "origin", branch]);
    fs.mkdirSync(path.join(taskWorktree, "backend", "data"), { recursive: true });
    fs.writeFileSync(path.join(taskWorktree, "backend", "data", "gantt-bb.sqlite"), "task-local-db");

    fs.writeFileSync(path.join(localRepo, "main-only.txt"), "parallel main\n");
    runCommand(localRepo, "git", ["add", "."]);
    runCommand(localRepo, "git", ["commit", "-m", "parallel main"]);
    runCommand(localRepo, "git", ["merge", "--no-ff", branch, "-m", "merge original task"]);
    const rootMergeSha = runCommand(localRepo, "git", ["rev-parse", "HEAD"]);
    fs.writeFileSync(path.join(localRepo, "root-published.txt"), "accepted\n");
    runCommand(localRepo, "git", ["add", "."]);
    runCommand(localRepo, "git", ["commit", "-m", "root publication evidence"]);
    const rootAcceptedMainSha = runCommand(localRepo, "git", ["rev-parse", "HEAD"]);
    runCommand(localRepo, "git", ["push", "origin", "main"]);

    const rawCommonDir = runCommand(localRepo, "git", ["rev-parse", "--git-common-dir"]);
    const commonDir = path.isAbsolute(rawCommonDir) ? rawCommonDir : path.resolve(localRepo, rawCommonDir);
    const statePath = path.join(commonDir, "codex-task-pipeline", "tasks", `${encodeURIComponent(branch)}.json`);
    fs.mkdirSync(path.dirname(statePath), { recursive: true });
    const originalState = {
      taskId,
      title: "Original composed task",
      branch,
      worktreePath: taskWorktree,
      originRepoRoot: localRepo,
      createdAt: "2026-08-25 10:00:00",
      baseRef: "origin/main",
      startedSha,
      commitSha: taskCommitSha,
      pushStatus: "ok",
      qaAttempts: [],
      qaFinalStatus: "pass",
      localMainMergeStatus: "done",
      localMainMergeCommitSha: rootMergeSha,
      mainMergeStatus: "done",
      mainPublishStatus: "done",
      mainPublishCommitSha: rootAcceptedMainSha,
      pendingCleanupDecision: true,
      cleanupStatus: "pending",
    };
    fs.writeFileSync(statePath, JSON.stringify(originalState, null, 2));

    const historyPath = path.join(commonDir, "codex-task-pipeline", "history", "events.ndjson");
    fs.mkdirSync(path.dirname(historyPath), { recursive: true });
    fs.writeFileSync(historyPath, [
      runtimeEvent(originalState, "COMMIT_PUSH", { commit_sha: taskCommitSha, qa_status: "PASS" }),
      runtimeEvent(originalState, "MERGE_MAIN", { merge_commit_sha: rootMergeSha, status: "SUCCESS" }),
      runtimeEvent(originalState, "PUSH_MAIN", {
        commit_sha: rootAcceptedMainSha,
        status: "SUCCESS",
        qa_status: "PASS",
      }),
    ].map((event) => JSON.stringify(event)).join("\n") + "\n");

    fs.mkdirSync(stubBin, { recursive: true });
    fs.writeFileSync(
      path.join(stubBin, "npm"),
      `#!/bin/sh
case "$*" in
  *task:finish:verify:post*)
    if [ ! -f "${postFailureMarker}" ]; then
      touch "${postFailureMarker}"
      echo '{"status":"failed","runtimeSourcePaths":["${localRepo}"],"blocked":["forced post failure"]}'
      exit 1
    fi
    ;;
esac
echo '{"status":"passed","runtimeSourcePaths":["${localRepo}"],"blocked":[]}'
exit 0
`,
      { mode: 0o755 },
    );
    const finishEnv = { ...process.env, PATH: `${stubBin}:${process.env.PATH ?? ""}` };
    runCommand(localRepo, "git", ["worktree", "add", "-b", successorBranch, successorWorktree, rootAcceptedMainSha]);
    fs.writeFileSync(path.join(successorWorktree, "task.txt"), "accepted successor\n");
    runCommand(successorWorktree, "git", ["commit", "-am", "managed successor"]);
    const successorCommitSha = runCommand(successorWorktree, "git", ["rev-parse", "HEAD"]);
    runCommand(successorWorktree, "git", ["push", "-u", "origin", successorBranch]);
    fs.writeFileSync(path.join(localRepo, "before-successor.txt"), "parallel\n");
    runCommand(localRepo, "git", ["add", "."]);
    runCommand(localRepo, "git", ["commit", "-m", "main before successor"]);
    runCommand(localRepo, "git", ["merge", "--no-ff", successorBranch, "-m", "merge successor"]);
    const successorMergeSha = runCommand(localRepo, "git", ["rev-parse", "HEAD"]);
    fs.writeFileSync(path.join(localRepo, "successor-published.txt"), "accepted\n");
    runCommand(localRepo, "git", ["add", "."]);
    runCommand(localRepo, "git", ["commit", "-m", "successor publication evidence"]);
    const firstAcceptedMainSha = runCommand(localRepo, "git", ["rev-parse", "HEAD"]);
    runCommand(localRepo, "git", ["push", "origin", "main"]);

    runCommand(localRepo, "git", [
      "worktree",
      "add",
      "-b",
      secondSuccessorBranch,
      secondSuccessorWorktree,
      firstAcceptedMainSha,
    ]);
    fs.writeFileSync(path.join(secondSuccessorWorktree, "task.txt"), "accepted second successor\n");
    runCommand(secondSuccessorWorktree, "git", ["commit", "-am", "managed successor two"]);
    const secondSuccessorCommitSha = runCommand(secondSuccessorWorktree, "git", ["rev-parse", "HEAD"]);
    runCommand(secondSuccessorWorktree, "git", ["push", "-u", "origin", secondSuccessorBranch]);
    fs.writeFileSync(path.join(localRepo, "before-successor-two.txt"), "parallel two\n");
    runCommand(localRepo, "git", ["add", "."]);
    runCommand(localRepo, "git", ["commit", "-m", "main before successor two"]);
    runCommand(localRepo, "git", ["merge", "--no-ff", secondSuccessorBranch, "-m", "merge successor two"]);
    const secondSuccessorMergeSha = runCommand(localRepo, "git", ["rev-parse", "HEAD"]);
    fs.writeFileSync(path.join(localRepo, "successor-two-published.txt"), "accepted\n");
    runCommand(localRepo, "git", ["add", "."]);
    runCommand(localRepo, "git", ["commit", "-m", "successor two publication evidence"]);
    const currentMainSha = runCommand(localRepo, "git", ["rev-parse", "HEAD"]);
    runCommand(localRepo, "git", ["push", "origin", "main"]);

    const successorStatePath = path.join(
      commonDir,
      "codex-task-pipeline",
      "tasks",
      `${encodeURIComponent(successorBranch)}.json`,
    );
    const successorState = {
      taskId: successorTaskId,
      title: "Managed successor",
      branch: successorBranch,
      worktreePath: successorWorktree,
      createdAt: "2026-08-25 11:00:00",
      baseRef: "origin/main",
      startedSha: rootAcceptedMainSha,
      commitSha: successorCommitSha,
      localMainMergeStatus: "done",
      localMainMergeCommitSha: successorMergeSha,
      mainPublishStatus: "done",
      mainPublishCommitSha: firstAcceptedMainSha,
    };
    fs.writeFileSync(successorStatePath, JSON.stringify(successorState, null, 2));
    fs.appendFileSync(historyPath, [
      runtimeEvent(successorState, "COMMIT_PUSH", { commit_sha: successorCommitSha, qa_status: "PASS" }),
      runtimeEvent(successorState, "MERGE_MAIN", {
        merge_commit_sha: successorMergeSha,
        status: "SUCCESS",
      }),
      runtimeEvent(successorState, "PUSH_MAIN", {
        commit_sha: firstAcceptedMainSha,
        status: "SUCCESS",
        qa_status: "PASS",
      }),
    ].map((event) => JSON.stringify(event)).join("\n") + "\n");

    const secondSuccessorStatePath = path.join(
      commonDir,
      "codex-task-pipeline",
      "tasks",
      `${encodeURIComponent(secondSuccessorBranch)}.json`,
    );
    const secondSuccessorState = {
      taskId: secondSuccessorTaskId,
      title: "Managed successor two",
      branch: secondSuccessorBranch,
      worktreePath: secondSuccessorWorktree,
      createdAt: "2026-08-25 12:00:00",
      baseRef: "origin/main",
      startedSha: firstAcceptedMainSha,
      commitSha: secondSuccessorCommitSha,
      localMainMergeStatus: "done",
      localMainMergeCommitSha: secondSuccessorMergeSha,
      mainPublishStatus: "done",
      mainPublishCommitSha: currentMainSha,
    };
    fs.writeFileSync(secondSuccessorStatePath, JSON.stringify(secondSuccessorState, null, 2));
    fs.appendFileSync(historyPath, [
      runtimeEvent(secondSuccessorState, "COMMIT_PUSH", {
        commit_sha: secondSuccessorCommitSha,
        qa_status: "PASS",
      }),
      runtimeEvent(secondSuccessorState, "MERGE_MAIN", {
        merge_commit_sha: secondSuccessorMergeSha,
        status: "SUCCESS",
      }),
      runtimeEvent(secondSuccessorState, "PUSH_MAIN", {
        commit_sha: currentMainSha,
        status: "SUCCESS",
        qa_status: "PASS",
      }),
    ].map((event) => JSON.stringify(event)).join("\n") + "\n");

    const cleanupArgs = [
      finishScript,
      "--cleanup-only",
      "--task-id",
      taskId,
      "--composed-successor",
      successorMergeSha,
      "--composed-successor",
      secondSuccessorMergeSha,
      "--cleanup",
      "1",
    ];
    const incompleteCleanup = spawnSync(process.execPath, cleanupArgs.slice(0, -4).concat(["--cleanup", "1"]), {
      cwd: localRepo,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      env: finishEnv,
    });
    expect(incompleteCleanup.status).not.toBe(0);

    const reversedCleanupArgs = [
      finishScript,
      "--cleanup-only",
      "--task-id",
      taskId,
      "--composed-successor",
      secondSuccessorMergeSha,
      "--composed-successor",
      successorMergeSha,
      "--cleanup",
      "1",
    ];
    const reversedCleanup = spawnSync(process.execPath, reversedCleanupArgs, {
      cwd: localRepo,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      env: finishEnv,
    });
    expect(reversedCleanup.status).not.toBe(0);

    const firstCleanup = spawnSync(process.execPath, cleanupArgs, {
      cwd: localRepo,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      env: finishEnv,
    });
    expect(firstCleanup.status).not.toBe(0);
    const failedState = JSON.parse(fs.readFileSync(statePath, "utf8"));
    expect(failedState.cleanupStatus).toBe("failed");
    expect(failedState.postCleanupVerificationStatus).toBe("failed");
    expect(fs.existsSync(taskWorktree)).toBe(false);

    const switchedModeRetry = spawnSync(process.execPath, [
      finishScript,
      "--cleanup-only",
      "--task-id",
      taskId,
      "--successor-commit",
      currentMainSha,
      "--cleanup",
      "1",
    ], {
      cwd: localRepo,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      env: finishEnv,
    });
    expect(switchedModeRetry.status).not.toBe(0);
    expect(switchedModeRetry.stderr).toMatch(/exact sealed recovery mode/);

    fs.writeFileSync(statePath, JSON.stringify({
      ...failedState,
      composedSuccessorLineageProofDigest: "f".repeat(64),
    }, null, 2));
    const driftedStateRetry = spawnSync(process.execPath, cleanupArgs, {
      cwd: localRepo,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      env: finishEnv,
    });
    expect(driftedStateRetry.status).not.toBe(0);
    expect(driftedStateRetry.stderr).toMatch(/state drifted|seal changed/);
    fs.writeFileSync(statePath, JSON.stringify(failedState, null, 2));

    const sealedHistory = fs.readFileSync(historyPath, "utf8");
    const withoutLineageEvent = sealedHistory
      .split(/\r?\n/)
      .filter((line) => !line.includes('"eventName":"COMPOSED_SUCCESSOR_LINEAGE"'))
      .join("\n");
    fs.writeFileSync(historyPath, `${withoutLineageEvent}\n`);
    const missingHistoryRetry = spawnSync(process.execPath, cleanupArgs, {
      cwd: localRepo,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      env: finishEnv,
    });
    expect(missingHistoryRetry.status).not.toBe(0);
    expect(missingHistoryRetry.stderr).toMatch(/sealed runtime-history event/);
    fs.writeFileSync(historyPath, sealedHistory);

    runCommand(localRepo, "git", ["worktree", "add", "-b", branch, taskWorktree, taskCommitSha]);
    fs.mkdirSync(path.join(taskWorktree, "backend", "data"), { recursive: true });
    fs.writeFileSync(path.join(taskWorktree, "backend", "data", "gantt-bb.sqlite"), "task-local-db");
    fs.writeFileSync(statePath, JSON.stringify({
      ...failedState,
      cleanupStatus: "removal_in_progress",
      cleanupRemovalStatus: "in_progress",
      postCleanupVerificationStatus: null,
      pendingCleanupDecision: false,
    }, null, 2));

    const cleanupRetry = spawnSync(process.execPath, cleanupArgs, {
      cwd: localRepo,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      env: finishEnv,
    });
    expect(cleanupRetry.status, cleanupRetry.stderr).toBe(0);

    const state = JSON.parse(fs.readFileSync(statePath, "utf8"));
    expect(state.cleanupStatus).toBe("passed");
    expect(state.cleanupRemovalRecoveredAt).toBeTruthy();
    expect(state.composedSuccessorLineageStatus).toBe("passed");
    expect(state.composedSuccessorMergeShas).toEqual([successorMergeSha, secondSuccessorMergeSha]);
    expect(fs.existsSync(state.composedSuccessorLineageProofPath)).toBe(true);
    expect(fs.existsSync(taskWorktree)).toBe(false);
    expect(spawnSync("git", ["show-ref", "--verify", "--quiet", `refs/heads/${branch}`], { cwd: localRepo }).status)
      .not.toBe(0);
    expect(runCommand(bareRepo, "git", ["rev-parse", `refs/heads/${branch}`])).toBe(taskCommitSha);
    expect(runCommand(localRepo, "git", ["rev-parse", "HEAD"])).toBe(currentMainSha);
    expect(runCommand(localRepo, "git", ["rev-parse", "origin/main"])).toBe(currentMainSha);

    fs.writeFileSync(statePath, JSON.stringify({
      ...state,
      cleanupStatus: "finalizing",
      cleanupRemovalStatus: "passed",
      postCleanupVerificationStatus: "finalizing",
      pendingCleanupDecision: false,
    }, null, 2));
    const finalizingRetry = spawnSync(process.execPath, cleanupArgs, {
      cwd: localRepo,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      env: finishEnv,
    });
    expect(finalizingRetry.status, finalizingRetry.stderr).toBe(0);
    expect(JSON.parse(fs.readFileSync(statePath, "utf8")).cleanupStatus).toBe("passed");
  }, 60_000);
});
