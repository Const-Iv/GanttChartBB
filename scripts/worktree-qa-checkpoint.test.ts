import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { afterEach, describe, expect, it, vi } from "vitest";
import { computeQaInputsDigest, matchesQaCheckpoint, runMainQaWithCheckpoint, runTaskQaWithStableInputs, hasRecordedMainPublication } from "./worktree-qa-checkpoint.mjs";
import { appendTaskHistoryEvent } from "./worktree-history.mjs";
import { computeWorktreeSnapshotDigest } from "./worktree-snapshot.mjs";

const roots: string[] = [];
const git = (root: string, ...args: string[]) => {
  const result = spawnSync("git", args, { cwd: root, encoding: "utf8" });
  if (result.status !== 0) throw new Error(result.stderr);
  return result.stdout.trim();
};
const fixture = () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "qa-checkpoint-"));
  roots.push(root);
  git(root, "init", "-b", "main");
  git(root, "config", "user.name", "Fixture");
  git(root, "config", "user.email", "fixture@example.invalid");
  fs.writeFileSync(path.join(root, ".gitignore"), "node_modules/\nbackend/node_modules/\n.env*\n");
  for (const directory of [".", "backend"]) {
    const target = path.join(root, directory);
    fs.mkdirSync(path.join(target, "node_modules/pkg"), { recursive: true });
    const manifest = { name: "fixture", version: "1.0.0", dependencies: { pkg: "1.0.0" } };
    fs.writeFileSync(path.join(target, "package.json"), JSON.stringify(manifest));
    fs.writeFileSync(path.join(target, "package-lock.json"), JSON.stringify({ lockfileVersion: 3,
      packages: { "": manifest, "node_modules/pkg": { version: "1.0.0" } } }));
    fs.writeFileSync(path.join(target, "node_modules/pkg/package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
    fs.writeFileSync(path.join(target, "node_modules/pkg/index.js"), "module.exports = 1;\n");
  }
  git(root, "add", ".");
  git(root, "commit", "-m", "base");
  return root;
};
afterEach(() => { for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true }); });

describe("QA input evidence", () => {
  it("hashes actual installed bytes, including backend and extra packages", () => {
    const root = fixture();
    const first = computeQaInputsDigest(root, {});
    expect(first).toMatch(/^[a-f0-9]{64}$/);
    fs.writeFileSync(path.join(root, "node_modules/pkg/index.js"), "module.exports = 2;\n");
    const second = computeQaInputsDigest(root, {});
    expect(second).not.toBe(first);
    fs.writeFileSync(path.join(root, "backend/node_modules/pkg/index.js"), "module.exports = 3;\n");
    expect(computeQaInputsDigest(root, {})).not.toBe(second);
  });

  it("includes environment and never reads private env files or secret values", () => {
    const root = fixture();
    expect(computeQaInputsDigest(root, { TZ: "UTC" })).not.toBe(computeQaInputsDigest(root, { TZ: "Europe/Kirov" }));
    const privateEnv = Object.defineProperty({}, "API_TOKEN", { enumerable: true, get: () => { throw new Error("must not read"); } });
    expect(computeQaInputsDigest(root, privateEnv)).toBeNull();
    const databaseEnv = Object.defineProperty({}, "DATABASE_URL", { enumerable: true, get: () => { throw new Error("must not read"); } });
    expect(computeQaInputsDigest(root, databaseEnv)).toBeNull();
    let reads = 0;
    const prefixedSecret = Object.defineProperty({}, "VITEST_API_TOKEN", { enumerable: true, get: () => { reads++; return "private fixture"; } });
    expect(computeQaInputsDigest(root, prefixedSecret)).toBeNull();
    expect(reads).toBe(0);
    expect(computeQaInputsDigest(root, { NODE_OPTIONS: "--require external.js" })).toBeNull();
    fs.writeFileSync(path.join(root, ".env.local"), "private fixture\n");
    expect(computeQaInputsDigest(root, {})).toBeNull();
  });

  it("disables reuse for custom dotenv names without reading their bytes", () => {
    const root = fixture();
    fs.writeFileSync(path.join(root, ".env.development.local"), "private fixture");
    expect(computeQaInputsDigest(root, {})).toBeNull();
  });

  it("invalidates malformed, legacy, cross-task, SHA, snapshot and artifact evidence", () => {
    const base = { version: 1, taskId: "task", taskCommitSha: "task-sha", headSha: "main-sha", snapshotDigest: "snapshot",
      inputsDigest: "a".repeat(64), artifactsDigest: "artifacts" };
    expect(matchesQaCheckpoint(base, base)).toBe(true);
    for (const key of Object.keys(base)) expect(matchesQaCheckpoint(base, { ...base, [key]: "different" })).toBe(false);
    expect(matchesQaCheckpoint({ headSha: "main-sha" }, base)).toBe(false);
    expect(matchesQaCheckpoint(base, null)).toBe(false);
  });
});

describe("historical native publication proof", () => {
  it("retains only the recorded accepted SHA and rejects missing/wrong proof or ancestry", () => {
    const root = fixture();
    const base = git(root, "rev-parse", "HEAD");
    git(root, "update-ref", "refs/remotes/origin/main", base);
    const state = { taskId: "history", title: "Fixture", branch: "codex/history", worktreePath: root,
      createdAt: "2026-11-04 10:00:00", baseRef: "origin/main", startedSha: base,
      commitSha: base, localMainMergeCommitSha: base, mainPublishCommitSha: base,
      mainPublishStatus: "done", mainPublishQaStatus: "pass" };
    const options = { repoRoot: root, commonDir: path.join(root, ".git"), state };
    expect(hasRecordedMainPublication(options)).toBe(false);
    const record = (sha: string, qa: string) => appendTaskHistoryEvent({ repoRoot: root, ...state, eventName: "PUSH_MAIN",
      eventTimestamp: "2026-11-04 10:01:00", fields: { status: "SUCCESS", commit_sha: sha, qa_status: qa } });
    record(base, "FAIL");
    expect(hasRecordedMainPublication(options)).toBe(false);
    record("a".repeat(40), "PASS");
    expect(hasRecordedMainPublication(options)).toBe(false);
    record(base, "PASS");
    expect(hasRecordedMainPublication(options)).toBe(true);
    fs.writeFileSync(path.join(root, "next.js"), "next"); git(root, "add", "next.js"); git(root, "commit", "-m", "advance");
    const next = git(root, "rev-parse", "HEAD"); git(root, "update-ref", "refs/remotes/origin/main", next);
    expect(hasRecordedMainPublication(options)).toBe(true);
    expect(state.mainPublishCommitSha).toBe(base);
    expect(hasRecordedMainPublication({ ...options, state: { ...state, commitSha: next } })).toBe(false);
    expect(hasRecordedMainPublication({ ...options, state: { ...state, localMainMergeCommitSha: next } })).toBe(false);
    git(root, "update-ref", "refs/remotes/origin/main", base);
    record(next, "PASS");
    expect(hasRecordedMainPublication({ ...options, state: { ...state, mainPublishCommitSha: next } })).toBe(false);
  });
});

describe("task QA input boundary", () => {
  it("captures inputs after recovery and rejects changed dependencies or source during QA", () => {
    const state = { source: "source", inputs: "old" };
    const preflight = () => { state.inputs = "installed"; return { status: "ready" }; };
    const runQa = vi.fn(() => ({ qaRun: { status: 0 } }));
    const options = { repoRoot: "/unused", preflight, runQa, snapshot: () => state.source,
      inputs: () => ({ executionDigest: state.inputs, inputsDigest: null }) };
    expect(runTaskQaWithStableInputs(options).executionDigest).toBe("installed");
    runQa.mockImplementation(() => { state.inputs = "changed"; return { qaRun: { status: 0 } }; });
    expect(runTaskQaWithStableInputs(options).qaRun.status).toBe(1);
    runQa.mockImplementation(() => { state.source = "changed"; return { qaRun: { status: 0 } }; });
    expect(runTaskQaWithStableInputs(options).qaRun.status).toBe(1);
  });
});

describe("main publication checkpoint", () => {
  const setup = () => {
    const root = fixture();
    const state: Record<string, unknown> = { taskId: "task", commitSha: "task-sha" };
    let inputs = "a".repeat(64);
    const collect = () => ({ version: 1, taskId: "task", taskCommitSha: "task-sha", headSha: git(root, "rev-parse", "HEAD"),
      snapshotDigest: computeWorktreeSnapshotDigest(root), inputsDigest: inputs, executionDigest: inputs, artifactsDigest: "artifacts" });
    const prepare = vi.fn(() => {
      fs.writeFileSync(path.join(root, "history.md"), "prepared history\n");
      git(root, "add", "history.md"); git(root, "commit", "-m", "operational candidate");
    });
    const runQa = vi.fn(() => ({ status: 0 }));
    const options = { repoRoot: root, state, collect, persist: vi.fn(), prepare, runQa, assertClean: () => {
      if (git(root, "status", "--porcelain")) throw new Error("dirty main");
    } };
    return { root, state, options, changeInputs: () => { inputs = "b".repeat(64); } };
  };

  it("prepares the final SHA before QA and retries without another QA or commit", () => {
    const { root, options } = setup();
    const before = git(root, "rev-parse", "HEAD");
    const first = runMainQaWithCheckpoint(options);
    expect(first.headSha).not.toBe(before);
    expect(first.passed).toBe(true);
    const retry = runMainQaWithCheckpoint(options);
    expect(retry).toEqual({ passed: true, reused: true, headSha: first.headSha });
    expect(options.prepare).toHaveBeenCalledTimes(1);
    expect(options.runQa).toHaveBeenCalledTimes(1);
  });

  it("runs QA again for changed inputs and clears PASS before a later failure", () => {
    const { state, options, changeInputs } = setup();
    runMainQaWithCheckpoint(options);
    options.prepare.mockImplementation(() => {});
    changeInputs();
    options.runQa.mockReturnValue({ status: 1 });
    expect(runMainQaWithCheckpoint(options).passed).toBe(false);
    expect(state.mainQaCheckpoint).toBeNull();
    expect(state.mainPublishQaStatus).toBe("fail");
    options.runQa.mockReturnValue({ status: 0 });
    expect(runMainQaWithCheckpoint(options).reused).toBe(false);
    expect(options.runQa).toHaveBeenCalledTimes(3);
  });

  it("blocks source drift or dependency drift during QA", () => {
    const { root, options, changeInputs } = setup();
    options.runQa.mockImplementation(() => { changeInputs(); return { status: 0 }; });
    expect(() => runMainQaWithCheckpoint(options)).toThrow(/dependencies or environment/);
    expect(options.state.mainQaCheckpoint).toBeNull();
    options.prepare.mockImplementation(() => {});
    options.runQa.mockImplementation(() => { fs.writeFileSync(path.join(root, "source.js"), "changed"); return { status: 0 }; });
    expect(() => runMainQaWithCheckpoint(options)).toThrow(/dirty main/);
  });

  it("allows full QA with unknown inputs but never stores a reusable PASS", () => {
    const { state, options } = setup();
    const collect = () => ({ version: 1, taskId: "task", taskCommitSha: "task-sha", headSha: git(options.repoRoot, "rev-parse", "HEAD"),
      snapshotDigest: computeWorktreeSnapshotDigest(options.repoRoot), inputsDigest: null, executionDigest: "known-execution", artifactsDigest: "artifacts" });
    const result = runMainQaWithCheckpoint({ ...options, collect });
    expect(result.passed).toBe(true);
    expect(state.mainQaCheckpoint).toBeNull();
  });
});
