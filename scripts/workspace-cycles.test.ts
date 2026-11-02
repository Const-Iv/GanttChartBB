import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { afterEach, describe, expect, it, vi } from "vitest";
import { appendTaskHistoryEvent } from "./worktree-history.mjs";
import { computeWorktreeSnapshotDigest } from "./worktree-snapshot.mjs";
import { assertWorkspaceOwner, assertWritableCycle, continueWorkspace, cycleReceiptPath, cycleStatePath, loadCycleState } from "./workspace-cycles.mjs";
import { acquireLifecycleLock } from "./workspace-lock.mjs";
import { resolveTaskWorktreeContainerPath } from "./worktree-task-utils.mjs";

const roots: string[] = [];
const sourceRoot = process.cwd();
const run = (cwd: string, args: string[]) => {
  const result = spawnSync("git", args, { cwd, encoding: "utf8" });
  if (result.status !== 0) throw new Error(`git ${args.join(" ")}: ${result.stderr}`);
  return result.stdout.trim();
};
type State = Record<string, unknown> & {
  taskId: string; branch: string; worktreePath: string; originRepoRoot: string;
  startedSha: string; title: string; slug: string; createdAt: string; baseRef: string;
  workspaceId?: string;
};
const fixture = () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "gantt-workspace-cycles-"));
  roots.push(root);
  const main = path.join(root, "main");
  const home = path.join(root, "home");
  const managedWorktreesRoot = path.join(home, ".codex", "worktrees");
  const taskId = "20260830-000000-abcd";
  const worktree = path.join(managedWorktreesRoot, taskId, "gantt-task");
  run(root, ["init", "--bare", "remote.git"]);
  run(root, ["clone", "remote.git", "main"]);
  run(main, ["config", "user.email", "test@example.invalid"]);
  run(main, ["config", "user.name", "Cycle test"]);
  run(main, ["checkout", "-b", "main"]);
  fs.writeFileSync(path.join(main, ".gitignore"), "local/\n");
  fs.writeFileSync(path.join(main, "feature.txt"), "base\n");
  run(main, ["add", "."]);
  run(main, ["commit", "-m", "base"]);
  run(main, ["push", "-u", "origin", "main"]);
  run(main, ["worktree", "add", "-b", `codex/${taskId}-feature`, worktree, "main"]);
  const commonDir = path.join(main, ".git");
  const state: State = {
    taskId, branch: `codex/${taskId}-feature`, worktreePath: worktree,
    originRepoRoot: main, commonDir, startedSha: run(worktree, ["rev-parse", "HEAD"]),
    title: "Original feature", slug: "feature", createdAt: "2026-08-30 00:00:00", baseRef: "main",
  };
  const save = (value: State) => {
    const file = cycleStatePath(commonDir, value.branch);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(value, null, 2));
  };
  save(state);
  const publish = (value: State, fixes: number) => {
    for (let index = 0; index < fixes; index += 1) fs.appendFileSync(path.join(worktree, "feature.txt"), `${value.taskId} fix ${index}\n`);
    value.qaLastPassSha = run(worktree, ["rev-parse", "HEAD"]);
    value.qaLastPassSnapshotDigest = computeWorktreeSnapshotDigest(worktree);
    value.qaFinalStatus = "pass";
    const event = (eventName: string, fields: Record<string, unknown>) => appendTaskHistoryEvent({ repoRoot: main, ...value, eventName, fields, eventTimestamp: "2026-08-30 00:01:00" });
    event("QA_REUSE", { status: "PASS", head_sha: value.qaLastPassSha, snapshot_digest: value.qaLastPassSnapshotDigest });
    run(worktree, ["add", "feature.txt"]);
    run(worktree, ["commit", "-m", `fix ${value.taskId}`]);
    value.commitSha = run(worktree, ["rev-parse", "HEAD"]);
    run(worktree, ["push", "-u", "origin", value.branch]);
    value.pushStatus = "ok";
    event("COMMIT_PUSH", { qa_status: "PASS", push_status: "ok", commit_sha: value.commitSha });
    run(main, ["merge", "--no-ff", value.branch, "-m", `publish ${value.taskId}`]);
    value.localMainMergeStatus = "done";
    value.localMainMergeCommitSha = run(main, ["rev-parse", "HEAD"]);
    event("MERGE_MAIN", { status: "SUCCESS", merge_commit_sha: value.localMainMergeCommitSha });
    run(main, ["push", "origin", "main"]);
    value.mainPublishStatus = "done";
    value.mainPublishQaStatus = "pass";
    value.mainPublishCommitSha = run(main, ["rev-parse", "HEAD"]);
    value.cleanupStatus = "pending";
    event("PUSH_MAIN", { status: "SUCCESS", qa_status: "PASS", commit_sha: value.mainPublishCommitSha });
    save(value);
  };
  publish(state, 2);
  const proceed = (id = state.taskId, preview = false) => continueWorkspace({ repoRoot: worktree, taskId: id, title: "Related correction", preview, managedWorktreesRoot });
  const cli = (script: string, args: string[] = [], cwd = main) => spawnSync(process.execPath, [path.join(sourceRoot, "scripts", script), ...args], {
    cwd, encoding: "utf8", env: { ...process.env, HOME: home },
  });
  return { root, main, worktree, commonDir, managedWorktreesRoot, state, save, publish, proceed, cli };
};
afterEach(() => {
  vi.restoreAllMocks();
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

describe("stable Gantt workspaces with immutable publication cycles", () => {
  it.each(["valid", "missing-resolution", "wrong-original", "wrong-main", "missing-qa"])("validates native conflict publication evidence: %s", (variant) => {
    const f = fixture();
    const original = f.state.commitSha;
    const event = (eventName: string, fields: Record<string, unknown>) => appendTaskHistoryEvent({ repoRoot: f.main, ...f.state, eventName, fields, eventTimestamp: "2026-08-30 00:02:00" });
    fs.writeFileSync(path.join(f.main, "other.txt"), "main advance\n");
    run(f.main, ["add", "."]);
    run(f.main, ["commit", "-m", "main advance"]);
    const mergedMain = run(f.main, ["rev-parse", "HEAD"]);
    event("TASK_CONFLICT_PREPARED", { main_sha: mergedMain, task_sha: original });
    run(f.worktree, ["merge", "--no-ff", mergedMain, "-m", "resolve main"]);
    const resolved = run(f.worktree, ["rev-parse", "HEAD"]);
    run(f.worktree, ["push", "origin", f.state.branch]);
    Object.assign(f.state, { commitSha: resolved, qaLastPassSha: resolved, qaLastPassSnapshotDigest: computeWorktreeSnapshotDigest(f.worktree), conflictResolutionStatus: "resolved", conflictResolutionOriginalTaskSha: original, conflictResolutionMainSha: mergedMain, conflictResolutionHeadSha: resolved });
    if (variant !== "missing-qa") event("QA_REUSE", { status: "PASS", head_sha: resolved, snapshot_digest: f.state.qaLastPassSnapshotDigest });
    if (variant !== "missing-resolution") event("TASK_CONFLICT_RESOLVED", { original_task_sha: variant === "wrong-original" ? mergedMain : original, resolved_task_sha: resolved, merged_main_sha: variant === "wrong-main" ? original : mergedMain, qa_status: "PASS" });
    run(f.main, ["merge", "--no-ff", f.state.branch, "-m", "publish resolution"]);
    Object.assign(f.state, { localMainMergeCommitSha: run(f.main, ["rev-parse", "HEAD"]), mainPublishCommitSha: run(f.main, ["rev-parse", "HEAD"]) });
    event("MERGE_MAIN", { status: "SUCCESS", merge_commit_sha: f.state.localMainMergeCommitSha });
    run(f.main, ["push", "origin", "main"]);
    event("PUSH_MAIN", { status: "SUCCESS", qa_status: "PASS", commit_sha: f.state.mainPublishCommitSha });
    f.save(f.state);
    if (variant === "valid") expect(f.proceed().status).toBe("continued");
    else expect(() => f.proceed()).toThrow(/publication history/);
  });

  it("keeps five related corrections and three publications in one folder with independent evidence", () => {
    const f = fixture();
    const initial = fs.readFileSync(cycleStatePath(f.commonDir, f.state.branch), "utf8");
    const secondResult = f.proceed();
    const second = loadCycleState(f.commonDir, secondResult.taskId) as State;
    expect(second.workspaceId).toBe(f.state.taskId);
    expect(second.qaLastPassSha).toBeNull();
    expect(second.commitSha).toBeNull();
    expect(second.qaAttempts).toEqual([]);
    expect(second.worktreePath).toBe(f.worktree);
    f.publish(second, 2);
    const secondBytes = fs.readFileSync(cycleStatePath(f.commonDir, second.branch), "utf8");
    const thirdResult = f.proceed(second.taskId);
    const third = loadCycleState(f.commonDir, thirdResult.taskId) as State;
    expect(third.cycleNumber).toBe(3);
    f.publish(third, 1);
    expect(fs.readFileSync(cycleStatePath(f.commonDir, f.state.branch), "utf8")).toBe(initial);
    expect(fs.readFileSync(cycleStatePath(f.commonDir, second.branch), "utf8")).toBe(secondBytes);
    expect(fs.readFileSync(path.join(f.worktree, "feature.txt"), "utf8").match(/fix/g)).toHaveLength(5);
    expect(run(f.main, ["worktree", "list", "--porcelain"]).match(/^worktree /gm)).toHaveLength(2);
    expect(resolveTaskWorktreeContainerPath({ worktreePath: third.worktreePath, taskId: third.workspaceId, worktreesRoot: f.managedWorktreesRoot }).isManagedContainer).toBe(true);
    expect(() => assertWorkspaceOwner(f.commonDir, f.state)).toThrow(/historical/);
    expect(() => assertWorkspaceOwner(f.commonDir, third)).not.toThrow();
  });

  it("preflights without a receipt or checkout change and retries the same cycle without duplicate history", () => {
    const f = fixture();
    expect(f.proceed(f.state.taskId, true).status).toBe("ready");
    expect(fs.existsSync(cycleReceiptPath(f.commonDir, f.state.taskId))).toBe(false);
    const result = f.proceed();
    const retry = f.proceed();
    expect(retry.taskId).toBe(result.taskId);
    expect(retry.status).toBe("already_continued");
    const events = fs.readFileSync(path.join(f.commonDir, "codex-task-pipeline/history/events.ndjson"), "utf8").split("\n").filter((line) => line.includes('"eventName":"CYCLE_START"'));
    expect(events).toHaveLength(1);
  });

  it("rejects invalid parent cycle numbers before creating a continuation receipt", () => {
    const f = fixture();
    for (const cycleNumber of ["1", null, 0, -1, 1.5, Number.MAX_SAFE_INTEGER]) {
      f.state.cycleNumber = cycleNumber;
      f.save(f.state);
      const before = fs.readFileSync(cycleStatePath(f.commonDir, f.state.branch));
      expect(() => f.proceed()).toThrow(/cycle coordinates/);
      expect(fs.existsSync(cycleReceiptPath(f.commonDir, f.state.taskId))).toBe(false);
      expect(fs.readFileSync(cycleStatePath(f.commonDir, f.state.branch))).toEqual(before);
      expect(run(f.worktree, ["branch", "--show-current"])).toBe(f.state.branch);
    }
  });

  it("rejects untyped pending receipt coordinates without resolving a mutable base ref", () => {
    const f = fixture();
    const realLink = fs.linkSync;
    vi.spyOn(fs, "linkSync").mockImplementation((source, target) => {
      realLink(source, target);
      if (String(target).includes("/cycles/")) throw new Error("simulated crash");
    });
    expect(() => f.proceed()).toThrow(/simulated crash/);
    vi.restoreAllMocks();
    const receiptPath = cycleReceiptPath(f.commonDir, f.state.taskId);
    const original = JSON.parse(fs.readFileSync(receiptPath, "utf8"));
    for (const patch of [
      { parentState: { ...original.parentState, cycleNumber: "1" }, nextState: { ...original.nextState, cycleNumber: "11" } },
      { nextState: { ...original.nextState, cycleNumber: "2" } },
      { parentState: { ...original.parentState, startedSha: "main" } },
      { nextState: { ...original.nextState, startedSha: "main" } },
    ]) {
      const bytes = JSON.stringify({ ...original, ...patch });
      fs.writeFileSync(receiptPath, bytes);
      expect(() => f.proceed()).toThrow(/Malformed continuation receipt/);
      expect(fs.readFileSync(receiptPath, "utf8")).toBe(bytes);
      expect(run(f.worktree, ["branch", "--show-current"])).toBe(f.state.branch);
      expect(fs.existsSync(cycleStatePath(f.commonDir, original.nextState.branch))).toBe(false);
    }
  });

  it("pins the exact main snapshot whose origin parity passed if main advances during proof", () => {
    const f = fixture();
    const verifiedMainSha = run(f.main, ["rev-parse", "HEAD"]);
    const historyFile = fs.realpathSync(path.join(f.commonDir, "codex-task-pipeline", "history", "events.ndjson"));
    const readFile = fs.readFileSync;
    let advanced = false;
    vi.spyOn(fs, "readFileSync").mockImplementation(((file: fs.PathOrFileDescriptor, options?: unknown) => {
      // Native publication history is read after the initial main/origin parity check.
      if (String(file) === historyFile && !advanced) {
        advanced = true;
        fs.writeFileSync(path.join(f.main, "unverified-main.txt"), "concurrent main change\n");
        run(f.main, ["add", "unverified-main.txt"]);
        run(f.main, ["commit", "-m", "concurrent main advance"]);
      }
      return readFile(file, options as never);
    }) as typeof fs.readFileSync);
    const result = f.proceed();
    expect(advanced).toBe(true);
    expect(run(f.main, ["rev-parse", "HEAD"])).not.toBe(verifiedMainSha);
    expect(run(f.main, ["rev-parse", "origin/main"])).toBe(verifiedMainSha);
    expect(loadCycleState(f.commonDir, result.taskId).startedSha).toBe(verifiedMainSha);
    expect(run(f.worktree, ["rev-parse", "HEAD"])).toBe(verifiedMainSha);
    expect(fs.existsSync(path.join(f.worktree, "unverified-main.txt"))).toBe(false);
  });

  it.each(["receipt", "state"])("recovers after interrupted %s write with pinned base after main advances", (stage) => {
    const f = fixture();
    const base = run(f.main, ["rev-parse", "HEAD"]);
    const realLink = fs.linkSync;
    vi.spyOn(fs, "linkSync").mockImplementation((source, target) => {
      if (String(target).includes(stage === "receipt" ? "/cycles/" : "/tasks/")) {
        if (stage === "receipt") realLink(source, target);
        throw new Error("simulated crash");
      }
      realLink(source, target);
    });
    expect(() => f.proceed()).toThrow(/simulated crash/);
    vi.restoreAllMocks();
    expect(() => assertWorkspaceOwner(f.commonDir, f.state)).toThrow(/historical/);
    fs.writeFileSync(path.join(f.main, "later.txt"), "later\n");
    run(f.main, ["add", "."]);
    run(f.main, ["commit", "-m", "main advance"]);
    run(f.main, ["push", "origin", "main"]);
    const result = f.proceed();
    expect(loadCycleState(f.commonDir, result.taskId).startedSha).toBe(base);
    expect(run(f.worktree, ["rev-parse", "HEAD"])).toBe(base);
  });

  it.each(["state", "history", "artifact"])("rejects historical %s drift without rewriting the receipt", (kind) => {
    const f = fixture();
    const artifact = path.join(f.commonDir, "codex-task-pipeline", "artifacts", f.state.taskId, "evidence.txt");
    fs.mkdirSync(path.dirname(artifact), { recursive: true });
    fs.writeFileSync(artifact, "original");
    const result = f.proceed();
    const receipt = fs.readFileSync(cycleReceiptPath(f.commonDir, f.state.taskId), "utf8");
    if (kind === "state") fs.appendFileSync(cycleStatePath(f.commonDir, f.state.branch), " ");
    if (kind === "history") appendTaskHistoryEvent({ repoRoot: f.main, ...f.state, eventName: "UNEXPECTED", eventTimestamp: "2026-08-30 00:02:00", fields: {} });
    if (kind === "artifact") fs.writeFileSync(artifact, "changed");
    expect(() => assertWorkspaceOwner(f.commonDir, loadCycleState(f.commonDir, result.taskId))).toThrow(/evidence changed/);
    expect(() => f.proceed()).toThrow(/evidence changed/);
    expect(fs.readFileSync(cycleReceiptPath(f.commonDir, f.state.taskId), "utf8")).toBe(receipt);
  });

  it("rejects pending next-state drift before switching the published checkout", () => {
    const f = fixture();
    const realLink = fs.linkSync;
    vi.spyOn(fs, "linkSync").mockImplementation((source, target) => {
      realLink(source, target);
      if (String(target).includes("/cycles/")) throw new Error("simulated crash");
    });
    expect(() => f.proceed()).toThrow(/simulated crash/);
    vi.restoreAllMocks();
    const receipt = JSON.parse(fs.readFileSync(cycleReceiptPath(f.commonDir, f.state.taskId), "utf8"));
    f.save({ ...receipt.nextState, qaFinalStatus: "pass" });
    const before = run(f.worktree, ["branch", "--show-current"]);
    expect(() => f.proceed()).toThrow(/Pending cycle evidence changed/);
    expect(run(f.worktree, ["branch", "--show-current"])).toBe(before);
  });

  it.each(["branch", "startedSha", "worktreePath", "createdAt", "title", "taskId", "eventName", "eventTimestamp", "schemaVersion", "workspace_id", "previous_task_id", "cycle_number", "base_sha", "not-first"])("rejects CYCLE_START %s tampering with the original receipt digest", (field) => {
    const f = fixture();
    const next = f.proceed();
    const history = path.join(f.commonDir, "codex-task-pipeline/history/events.ndjson");
    const events = fs.readFileSync(history, "utf8").trim().split("\n").map((line) => JSON.parse(line));
    const start = events.find((event) => event.taskId === next.taskId);
    const receiptDigest = start.fields.receipt_digest;
    if (field === "not-first") events.splice(events.indexOf(start), 0, { ...start, eventName: "UNEXPECTED" });
    else if (field in start.fields) start.fields[field] = field === "cycle_number" ? 99 : "tampered";
    else start[field] = "tampered";
    fs.writeFileSync(history, events.map((event) => JSON.stringify(event)).join("\n") + "\n");
    expect(start.fields.receipt_digest).toBe(receiptDigest);
    expect(() => f.proceed()).toThrow(/Cycle start does not match/);
    expect(() => assertWorkspaceOwner(f.commonDir, loadCycleState(f.commonDir, next.taskId))).toThrow(/transition|Cycle start/);
  });

  it.each(["space", "crlf", "blank-line"])("seals exact parent history bytes including %s drift", (kind) => {
    const f = fixture();
    f.proceed();
    const history = path.join(f.commonDir, "codex-task-pipeline/history/events.ndjson");
    const bytes = fs.readFileSync(history, "utf8");
    fs.writeFileSync(history, bytes.replace("\n", kind === "space" ? " \n" : kind === "crlf" ? "\r\n" : "\n\n"));
    expect(() => f.proceed()).toThrow(/Historical cycle evidence changed/);
  });

  it("seals the final newline of a parent history record before a pending retry", () => {
    const f = fixture();
    const realLink = fs.linkSync;
    vi.spyOn(fs, "linkSync").mockImplementation((source, target) => {
      realLink(source, target);
      if (String(target).includes("/cycles/")) throw new Error("simulated crash");
    });
    expect(() => f.proceed()).toThrow(/simulated crash/);
    vi.restoreAllMocks();
    const history = path.join(f.commonDir, "codex-task-pipeline/history/events.ndjson");
    fs.writeFileSync(history, fs.readFileSync(history, "utf8").replace(/\n$/, ""));
    expect(() => f.proceed()).toThrow(/Historical cycle evidence changed/);
  });

  it.each(["lock", "state", "receipt", "locks", "tasks", "cycles", "history", "pipeline"])("rejects a symlink at lifecycle %s without following or deleting it", (kind) => {
    const f = fixture();
    f.proceed();
    const base = path.join(f.commonDir, "codex-task-pipeline");
    const targets: Record<string, string> = {
      lock: path.join(base, "locks", `workspace-${f.state.taskId}.lock`),
      state: cycleStatePath(f.commonDir, f.state.branch), receipt: cycleReceiptPath(f.commonDir, f.state.taskId),
      locks: path.join(base, "locks"), tasks: path.join(base, "tasks"), cycles: path.join(base, "cycles"),
      history: path.join(base, "history"), pipeline: base,
    };
    const target = targets[kind];
    if (kind === "lock") fs.writeFileSync(target, "{}");
    const outside = path.join(f.root, `retained-${kind}`);
    fs.renameSync(target, outside);
    fs.symlinkSync(outside, target);
    const directory = fs.statSync(outside).isDirectory();
    const before = directory ? fs.readdirSync(outside) : fs.readFileSync(outside, "utf8");
    expect(() => f.proceed()).toThrow(/symlink/);
    expect(fs.lstatSync(target).isSymbolicLink()).toBe(true);
    expect(directory ? fs.readdirSync(outside) : fs.readFileSync(outside, "utf8")).toEqual(before);
    if (kind === "state" || kind === "tasks" || kind === "pipeline") {
      const cli = f.cli("worktree-finish-core.mjs", ["--task-id", f.state.taskId, "--cleanup", "1"]);
      expect(cli.status).not.toBe(0);
      expect(cli.stderr).toContain("symlink");
    }
  });

  it.each([
    { mainPublishStatus: "fail" }, { qaLastPassSnapshotDigest: null }, { commitSha: null },
    { mainPublishQaStatus: "fail" }, { abandonStatus: "passed" }, { publishedContinuations: [{}] },
    { legacyStateReconciliations: [{}] }, { operationalSyncStatus: "captured" },
  ])("rejects incomplete or legacy published evidence %j", (change) => {
    const f = fixture();
    Object.assign(f.state, change);
    f.save(f.state);
    expect(() => f.proceed()).toThrow(/normally published/);
    expect(fs.existsSync(cycleReceiptPath(f.commonDir, f.state.taskId))).toBe(false);
  });

  it("rejects reordered native publication events, despite valid Git ancestry", () => {
    const f = fixture();
    const events = path.join(f.commonDir, "codex-task-pipeline/history/events.ndjson");
    fs.writeFileSync(events, fs.readFileSync(events, "utf8").trim().split("\n").reverse().join("\n") + "\n");
    expect(() => f.proceed()).toThrow(/history is incomplete/);
  });

  it("rejects a no-change cycle even with publication events", () => {
    const f = fixture();
    f.state.startedSha = String(f.state.commitSha);
    f.save(f.state);
    expect(() => f.proceed()).toThrow(/No-change/);
  });

  it("rejects orphan operational artifacts before sealing", () => {
    const f = fixture();
    const artifact = path.join(f.commonDir, "codex-task-pipeline", "artifacts", f.state.taskId, "qa-log.md");
    fs.mkdirSync(path.dirname(artifact), { recursive: true });
    fs.writeFileSync(artifact, "unrecorded");
    expect(() => f.proceed()).toThrow(/operational artifact hashes/);
    expect(fs.existsSync(cycleReceiptPath(f.commonDir, f.state.taskId))).toBe(false);
  });

  it("rejects changed QA snapshot evidence before sealing", () => {
    const f = fixture();
    f.state.qaLastPassSnapshotDigest = "f".repeat(64);
    f.save(f.state);
    expect(() => f.proceed()).toThrow(/history is incomplete/);
  });

  it("preserves dirty edits and rejects the deprecated resetting command before state writes", () => {
    const f = fixture();
    const file = cycleStatePath(f.commonDir, f.state.branch);
    const before = fs.readFileSync(file, "utf8");
    fs.writeFileSync(path.join(f.worktree, "new.txt"), "owner edit");
    expect(() => f.proceed()).toThrow(/preserve new edits/);
    const result = f.cli("worktree-finish-core.mjs", ["--continue-published"], f.worktree);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("task:continue");
    expect(fs.readFileSync(file, "utf8")).toBe(before);
    expect(fs.readFileSync(path.join(f.worktree, "new.txt"), "utf8")).toBe("owner edit");
  });

  it.each([false, true])("checks the complete ignored inventory above 1 MiB (collision=%s)", (collision) => {
    const f = fixture();
    const relative = path.join("local", "a".repeat(180), "b".repeat(180), "c".repeat(180));
    const directory = path.join(f.worktree, relative);
    fs.mkdirSync(directory, { recursive: true });
    for (let index = 0; index < 2200; index += 1) {
      fs.writeFileSync(path.join(directory, `${index}-${"x".repeat(90)}`), "local fixture");
    }
    const inventory = spawnSync("git", ["ls-files", "--others", "--ignored", "--exclude-standard", "-z"], {
      cwd: f.worktree, encoding: "utf8", maxBuffer: 4 * 1024 * 1024,
    });
    expect(inventory.status).toBe(0);
    expect(Buffer.byteLength(inventory.stdout)).toBeGreaterThan(1024 * 1024);
    const protectedPath = path.join(relative, `2199-${"x".repeat(90)}`);
    if (collision) {
      fs.mkdirSync(path.join(f.main, relative), { recursive: true });
      fs.writeFileSync(path.join(f.main, protectedPath), "tracked fixture");
      run(f.main, ["add", "-f", protectedPath]);
      run(f.main, ["commit", "-m", "track conflicting path"]);
      run(f.main, ["push", "origin", "main"]);
      expect(() => f.proceed()).toThrow(/ignored local data/);
      expect(fs.existsSync(cycleReceiptPath(f.commonDir, f.state.taskId))).toBe(false);
      expect(run(f.worktree, ["branch", "--show-current"])).toBe(f.state.branch);
    } else {
      const result = f.proceed();
      expect(loadCycleState(f.commonDir, result.taskId).previousTaskId).toBe(f.state.taskId);
    }
    expect(fs.readFileSync(path.join(f.worktree, protectedPath), "utf8")).toBe("local fixture");
  });

  it("preserves ignored data when new main would track that path", () => {
    const f = fixture();
    fs.mkdirSync(path.join(f.worktree, "local"));
    fs.writeFileSync(path.join(f.worktree, "local/private.txt"), "local-only");
    fs.mkdirSync(path.join(f.main, "local"));
    fs.writeFileSync(path.join(f.main, "local/private.txt"), "new tracked source");
    run(f.main, ["add", "-f", "local/private.txt"]);
    run(f.main, ["commit", "-m", "new tracked file"]);
    run(f.main, ["push", "origin", "main"]);
    expect(() => f.proceed()).toThrow(/ignored local data/);
    expect(fs.readFileSync(path.join(f.worktree, "local/private.txt"), "utf8")).toBe("local-only");
  });

  it("rejects stale-id CLI cleanup, merge, operational migration, abandonment and reconciliation", () => {
    const f = fixture();
    f.proceed();
    const before = fs.readFileSync(cycleStatePath(f.commonDir, f.state.branch), "utf8");
    for (const [script, args] of [
      ["worktree-finish-core.mjs", ["--cleanup-only", "--task-id", f.state.taskId, "--cleanup", "1"]],
      ["worktree-merge-main.mjs", ["--task-id", f.state.taskId]],
      ["worktree-operational-docs.mjs", ["migrate", "--task-id", f.state.taskId]],
      ["worktree-abandon.mjs", ["--task-id", f.state.taskId, "--confirm", `discard:${f.state.taskId}`]],
      ["worktree-reconcile.mjs", ["legacy", "--task-id", f.state.taskId, "--manifest", "absent.json", "--cleanup", "1"]],
    ] as Array<[string, string[]]>) {
      const result = f.cli(script, args);
      expect(result.status, `${script}: ${result.stderr}`).not.toBe(0);
      expect(result.stderr, script).toMatch(/historical|branch/i);
      expect(fs.readFileSync(cycleStatePath(f.commonDir, f.state.branch), "utf8")).toBe(before);
      expect(fs.existsSync(f.worktree)).toBe(true);
    }
  });

  it("rejects terminal QA before launching a preview or changing state", () => {
    const f = fixture();
    const before = fs.readFileSync(cycleStatePath(f.commonDir, f.state.branch), "utf8");
    expect(() => assertWritableCycle(f.state)).toThrow(/task:continue/);
    const result = f.cli("worktree-qa-agent.mjs", [], f.worktree);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("task:continue");
    expect(result.stdout).not.toContain("preview");
    expect(fs.readFileSync(cycleStatePath(f.commonDir, f.state.branch), "utf8")).toBe(before);
  });

  it("blocks independent processes and unknown lock owners; nested native commands retain ownership", () => {
    const f = fixture();
    const release = acquireLifecycleLock(f.commonDir, `workspace-${f.state.taskId}`);
    try {
      const env = { ...process.env };
      delete env[`GANTT_LOCK_workspace_${f.state.taskId.replaceAll("-", "_")}`];
      const result = spawnSync(process.execPath, ["--input-type=module", "-e", `import { acquireLifecycleLock } from ${JSON.stringify(path.join(sourceRoot, "scripts/workspace-lock.mjs"))}; acquireLifecycleLock(${JSON.stringify(f.commonDir)}, ${JSON.stringify(`workspace-${f.state.taskId}`)});`], { encoding: "utf8", env });
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain("busy");
      expect(() => f.proceed(f.state.taskId, true)).not.toThrow();
    } finally { release(); }
    const lockPath = path.join(f.commonDir, "codex-task-pipeline/locks/main-publish.lock");
    fs.writeFileSync(lockPath, "{}");
    fs.utimesSync(lockPath, 1, 1);
    expect(() => f.proceed()).toThrow(/Unknown lifecycle lock owner/);
    expect(fs.readFileSync(lockPath, "utf8")).toBe("{}");
  });
});
