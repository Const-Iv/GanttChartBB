import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";
import { spawn, spawnSync } from "node:child_process";
import { afterEach, describe, expect, it } from "vitest";
import { appendTaskHistoryEvent } from "./worktree-history.mjs";
import { cycleStatePath } from "./workspace-cycles.mjs";
import { computeWorktreeSnapshotDigest } from "./worktree-snapshot.mjs";
import { parseProcessCleanupArgs, verifyInstalledCleanupDependencies } from "./worktree-process-cleanup.mjs";
import { parseLastJsonObject, prepareFinishProfileInventory } from "./worktree-finish-core.mjs";

const sourceRoot = process.cwd();
const runner = fs.realpathSync(path.join(process.env.CODEX_HOME || path.join(os.homedir(), ".codex"), "skills/worktree-cleanup/scripts/cleanup-runner.mjs"));
const roots: string[] = [];
const run = (cwd: string, program: string, args: string[]) => {
  const result = spawnSync(program, args, { cwd, encoding: "utf8", timeout: 120000, maxBuffer: 16 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(`${program}: ${result.stderr || result.stdout || result.error}`);
  return result.stdout.trim();
};
const git = (cwd: string, ...args: string[]) => run(cwd, "git", args);
const json = (file: string) => JSON.parse(fs.readFileSync(file, "utf8"));
const fixture = ({ managed = false } = {}) => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "gantt-process-cleanup-")));
  roots.push(root);
  git(root, "init", "--bare", "origin.git");
  git(root, "clone", "origin.git", "main");
  const main = path.join(root, "main");
  const commonDir = path.join(main, ".git");
  const taskId = `20260910-000000-${crypto.randomBytes(2).toString("hex")}`;
  const container = path.join(managed ? path.join(os.homedir(), ".codex/worktrees") : root, taskId);
  if (managed) { fs.mkdirSync(container); roots.push(container); }
  const worktree = path.join(container, "task");
  const branch = `codex/${taskId}-fixture`;
  git(main, "config", "user.name", "Cleanup test");
  git(main, "config", "user.email", "cleanup@example.invalid");
  git(main, "checkout", "-b", "main");
  fs.mkdirSync(path.join(main, "scripts"));
  for (const file of fs.readdirSync(path.join(sourceRoot, "scripts")).filter((file) => file.endsWith(".mjs"))) {
    fs.copyFileSync(path.join(sourceRoot, "scripts", file), path.join(main, "scripts", file));
  }
  fs.mkdirSync(path.join(main, ".memory-bank"));
  fs.copyFileSync(path.join(sourceRoot, ".memory-bank/finish-profile.json"), path.join(main, ".memory-bank/finish-profile.json"));
  fs.writeFileSync(path.join(main, ".gitignore"), "node_modules\nbackend/data/\nruntime/\n");
  fs.writeFileSync(path.join(main, "feature.txt"), "base\n");
  fs.mkdirSync(path.join(main, "backend/data"), { recursive: true });
  const packageJson = { ...json(path.join(sourceRoot, "package.json")), type: "module", scripts: {
    "task:finish:verify:pre": "node scripts/fixture-runtime.mjs", "task:finish:verify:post": "node scripts/fixture-runtime.mjs",
  } };
  fs.writeFileSync(path.join(main, "package.json"), JSON.stringify(packageJson));
  fs.copyFileSync(path.join(sourceRoot, "package-lock.json"), path.join(main, "package-lock.json"));
  fs.copyFileSync(path.join(sourceRoot, "backend/package.json"), path.join(main, "backend/package.json"));
  fs.copyFileSync(path.join(sourceRoot, "backend/package-lock.json"), path.join(main, "backend/package-lock.json"));
  fs.writeFileSync(path.join(main, "scripts/fixture-runtime.mjs"), `
import fs from 'node:fs';
import { createRequire } from 'node:module';
const context=JSON.parse(fs.readFileSync(process.argv[process.argv.indexOf('--context')+1]));
const Database=createRequire(process.cwd()+'/backend/package.json')('better-sqlite3');
const db=new Database(process.cwd()+'/backend/data/gantt-bb.sqlite',{readonly:true});
const ok=context.mainWorktreePath===process.cwd() && db.pragma('integrity_check',{simple:true})==='ok';db.close();
console.log(JSON.stringify({status:ok?'passed':'failed',runtimeSourcePaths:[process.cwd()],blocked:[]},null,2));
`);
  git(main, "add", ".");
  git(main, "commit", "-m", "fixture baseline");
  git(main, "push", "-u", "origin", "main");
  git(main, "worktree", "add", "-b", branch, worktree, "main");
  fs.symlinkSync(path.join(sourceRoot, "node_modules"), path.join(main, "node_modules"));
  fs.symlinkSync(path.join(sourceRoot, "backend/node_modules"), path.join(main, "backend/node_modules"));
  const Database = createRequire(path.join(sourceRoot, "backend/package.json"))("better-sqlite3");
  const makeDb = (base: string, text: string) => {
    fs.mkdirSync(path.join(base, "backend/data"), { recursive: true });
    const db = new Database(path.join(base, "backend/data/gantt-bb.sqlite"));
    db.exec("CREATE TABLE evidence(value TEXT)");
    db.prepare("INSERT INTO evidence VALUES(?)").run(text);
    db.close();
  };
  makeDb(main, "canonical"); makeDb(worktree, "preserve exact source");
  const state = { taskId, branch, worktreePath: worktree, originRepoRoot: main, commonDir,
    startedSha: git(worktree, "rev-parse", "HEAD"), title: "Cleanup fixture", createdAt: "2026-09-10 00:00:00", baseRef: "main",
    qaLastPassSha: git(worktree, "rev-parse", "HEAD"), qaLastPassSnapshotDigest: "", qaFinalStatus: "pass", qaAttempts: [],
    commitSha: "", pushStatus: "ok", localMainMergeStatus: "done", localMainMergeCommitSha: "",
    mainPublishStatus: "done", mainPublishQaStatus: "pass", mainPublishCommitSha: "", cleanupStatus: "pending", pendingCleanupDecision: true };
  const event = (eventName: string, fields: Record<string, unknown>) => appendTaskHistoryEvent({ repoRoot: main, ...state, eventName, fields, eventTimestamp: "2026-09-10 00:01:00" });
  fs.appendFileSync(path.join(worktree, "feature.txt"), "accepted change\n");
  state.qaLastPassSnapshotDigest = computeWorktreeSnapshotDigest(worktree);
  event("QA_REUSE", { status: "PASS", head_sha: state.qaLastPassSha, snapshot_digest: state.qaLastPassSnapshotDigest });
  git(worktree, "add", "feature.txt"); git(worktree, "commit", "-m", "fixture change");
  state.commitSha = git(worktree, "rev-parse", "HEAD"); git(worktree, "push", "-u", "origin", branch);
  event("COMMIT_PUSH", { qa_status: "PASS", push_status: "ok", commit_sha: state.commitSha });
  git(main, "merge", "--no-ff", branch, "-m", "fixture publication");
  state.localMainMergeCommitSha = git(main, "rev-parse", "HEAD");
  event("MERGE_MAIN", { status: "SUCCESS", merge_commit_sha: state.localMainMergeCommitSha });
  git(main, "push", "origin", "main"); state.mainPublishCommitSha = git(main, "rev-parse", "HEAD");
  event("PUSH_MAIN", { status: "SUCCESS", qa_status: "PASS", commit_sha: state.mainPublishCommitSha });
  const statePath = cycleStatePath(commonDir, branch);
  fs.mkdirSync(path.dirname(statePath), { recursive: true }); fs.writeFileSync(statePath, JSON.stringify(state));
  const cli = (args: string[], cwd = main) => spawnSync(process.execPath, [runner, ...args], { cwd, encoding: "utf8", timeout: 120000 });
  const preview = () => {
    const result = cli(["--source-worktree", worktree, "--preview"], worktree);
    if (result.status !== 0) {
      const native = spawnSync(process.execPath, [path.join(main, "scripts/worktree-process-cleanup.mjs"),
        "--source-worktree", worktree, "--preflight-json"], { cwd: main, encoding: "utf8" });
      throw new Error(`${result.stderr || result.stdout}\n${JSON.stringify(JSON.parse(native.stdout).blockers)}`);
    }
    return JSON.parse(result.stdout);
  };
  return { root, main, worktree, commonDir, state, statePath, cli, preview, Database };
};
afterEach(() => {
  const pending = roots.some((root) => {
    const journal = path.join(root, "main/.git/codex-process-cleanup");
    return fs.existsSync(journal) && fs.readdirSync(journal).some((name) =>
      fs.existsSync(path.join(journal, name, "operation.json")) && !fs.existsSync(path.join(journal, name, "result.json")));
  });
  if (pending) throw new Error(`Fixture runner outcome unknown; preserve journals for read-back: ${roots.join(", ")}`);
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

describe("GanttBB external cleanup native contract", () => {
  it("rejects ambiguous flags and deletion without an external release", () => {
    expect(() => parseProcessCleanupArgs(["--source-worktree", "/tmp/source", "--confirm-delete"])).toThrow(/receipt/);
    expect(() => parseProcessCleanupArgs(["--source-worktree", "/tmp/source", "--preflight-json", "--publish"])).toThrow(/Unknown/);
    expect(parseLastJsonObject('log prefix\n{\n"status":"passed",\n"checks":[]\n}')).toEqual({ status: "passed", checks: [] });
  });

  it("checks installed versions against the exact dependency lock", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "cleanup-dependency-proof-")); roots.push(root);
    const manifest = { dependencies: { fixture: "^1.0.0" } };
    fs.writeFileSync(path.join(root, "package.json"), JSON.stringify(manifest));
    fs.writeFileSync(path.join(root, "package-lock.json"), JSON.stringify({ lockfileVersion: 3,
      packages: { "": manifest, "node_modules/fixture": { version: "1.0.1" } } }));
    expect(() => verifyInstalledCleanupDependencies(root)).toThrow(/Missing locked/);
    fs.mkdirSync(path.join(root, "node_modules/fixture"), { recursive: true });
    fs.writeFileSync(path.join(root, "node_modules/fixture/package.json"), '{"version":"1.0.2"}');
    expect(() => verifyInstalledCleanupDependencies(root)).toThrow(/differs from lock/);
    fs.writeFileSync(path.join(root, "node_modules/fixture/package.json"), '{"version":"1.0.1"}');
    expect(verifyInstalledCleanupDependencies(root)).toMatch(/^[a-f0-9]{64}$/);
  });

  it("returns exact blockers for publication, history, private data and forged release without offering deletion", () => {
    const f = fixture({ managed: true });
    const native = (extra: string[] = []) => JSON.parse(run(f.main, process.execPath,
      [path.join(f.main, "scripts/worktree-process-cleanup.mjs"), "--source-worktree", f.worktree, "--preflight-json", ...extra]));
    const originalState = fs.readFileSync(f.statePath);
    fs.writeFileSync(f.statePath, JSON.stringify({ ...f.state, mainPublishStatus: "pending" }));
    expect(native().blockers.some((item: { code: string }) => item.code === "identity_publication")).toBe(true);
    fs.writeFileSync(f.statePath, originalState);
    const historyPath = path.join(f.commonDir, "codex-task-pipeline/history/events.ndjson");
    const history = fs.readFileSync(historyPath);
    fs.appendFileSync(historyPath, '{"taskId":"' + f.state.taskId + '","eventName":"FORGED"}\n');
    expect(native().deleteEligible).toBe(false);
    fs.writeFileSync(historyPath, history);
    const privateFile = path.join(f.worktree, "backend/data/private-note.txt");
    fs.writeFileSync(privateFile, "disposable test material");
    const blocked = native();
    expect(blocked.deleteEligible).toBe(false);
    expect(blocked.blockers.some((item: { code: string; reason: string }) => item.code === "local_only" && item.reason.includes("Unknown ignored"))).toBe(true);
    fs.unlinkSync(privateFile);
    const sibling = path.join(path.dirname(f.worktree), "unowned-note.txt");
    fs.writeFileSync(sibling, "preserve this disposable fixture file");
    expect(native().blockers.some((item: { code: string }) => item.code === "task_container")).toBe(true);
    expect(fs.existsSync(f.worktree)).toBe(true);
    fs.unlinkSync(sibling);
    const forged = path.join(f.root, "forged-release.json");
    fs.writeFileSync(forged, JSON.stringify({ schemaVersion: 1, protocol: "worktree-process-release/v1", sourceCwdClear: true, expiresAt: 1 }));
    expect(native(["--process-release", forged]).blockers.some((item: { code: string }) => item.code === "shared_process_proof")).toBe(true);
    expect(fs.existsSync(f.worktree)).toBe(true);
    expect(fs.readFileSync(f.statePath)).toEqual(originalState);
    expect(fs.existsSync(path.join(f.main, "runtime/preserved-worktree-artifacts"))).toBe(false);
    const legacy = [path.join(f.main, "scripts/worktree-finish-core.mjs"), "--cleanup-only", "--task-id", f.state.taskId];
    expect(JSON.parse(run(f.main, process.execPath, legacy)).deleteEligible).toBe(true);
    const unsealedDelete = spawnSync(process.execPath, [...legacy, "--cleanup", "1"], { cwd: f.main, encoding: "utf8" });
    expect(unsealedDelete.status).not.toBe(0);
    expect(unsealedDelete.stderr).toMatch(/external runner/);
    expect(fs.readFileSync(f.statePath)).toEqual(originalState);
    git(f.worktree, "checkout", "--detach");
    expect(f.cli(["--source-worktree", f.worktree, "--preview"]).status).not.toBe(0);
  }, 120000);

  it("previews without writing backups and runs real outside preview-confirm-status with SQLite preservation", async () => {
    const f = fixture({ managed: true });
    const sourceDb = fs.readFileSync(path.join(f.worktree, "backend/data/gantt-bb.sqlite"));
    const mainDb = fs.readFileSync(path.join(f.main, "backend/data/gantt-bb.sqlite"));
    const beforeState = fs.readFileSync(f.statePath);
    const remote = git(f.main, "ls-remote", "--refs", "origin");
    const localRefs = git(f.main, "for-each-ref", "--format=%(refname) %(objectname)", "refs/remotes/");
    const inventory = prepareFinishProfileInventory({ controlRoot: f.main, state: f.state, preview: true });
    expect(fs.existsSync(inventory.inventory.backupRoot)).toBe(false);
    const preview = f.preview();
    expect(preview.nativePreview.deleteEligible).toBe(true);
    expect(preview.appTasks).toBe("history_retained");
    expect(fs.readFileSync(f.statePath)).toEqual(beforeState);
    expect(fs.existsSync(inventory.inventory.backupRoot)).toBe(false);
    const confirm = f.cli(["--source-worktree", f.worktree, "--confirm", preview.digest], f.worktree);
    expect(confirm.status, confirm.stderr || confirm.stdout).toBe(0);
    const started = JSON.parse(confirm.stdout);
    const deadline = Date.now() + 180000;
    while (Date.now() < deadline && !fs.existsSync(started.resultPath)) await new Promise((resolve) => setTimeout(resolve, 250));
    expect(fs.existsSync(started.resultPath), fs.existsSync(started.logPath) ? fs.readFileSync(started.logPath, "utf8") : "missing log").toBe(true);
    const status = f.cli(["--status", started.resultPath], f.main);
    const result = JSON.parse(status.stdout);
    expect(result.status, JSON.stringify(result)).toBe("passed");
    expect(fs.existsSync(f.worktree)).toBe(false);
    expect(fs.existsSync(path.dirname(f.worktree))).toBe(false);
    expect(git(f.main, "worktree", "list", "--porcelain")).not.toContain(f.worktree);
    expect(git(f.main, "branch", "--list", f.state.branch)).toBe("");
    expect(json(f.statePath).cleanupStatus).toBe("passed");
    expect(fs.readFileSync(path.join(inventory.inventory.backupRoot, "backend/data/gantt-bb.sqlite"))).toEqual(sourceDb);
    expect(fs.readFileSync(path.join(f.main, "backend/data/gantt-bb.sqlite"))).toEqual(mainDb);
    expect(git(f.main, "ls-remote", "--refs", "origin")).toBe(remote);
    expect(git(f.main, "for-each-ref", "--format=%(refname) %(objectname)", "refs/remotes/")).toBe(localRefs);
    const history = fs.readFileSync(path.join(f.commonDir, "codex-task-pipeline/history/events.ndjson"));
    expect(f.cli(["--status", started.resultPath], f.main).stdout).toBe(status.stdout);
    expect(fs.readFileSync(path.join(f.commonDir, "codex-task-pipeline/history/events.ndjson"))).toEqual(history);
  }, 240000);

  it("blocks digest and native-data drift without deletion", () => {
    const f = fixture();
    const preview = f.preview();
    const wrong = f.cli(["--source-worktree", f.worktree, "--confirm", "0".repeat(64)]);
    expect(wrong.status).not.toBe(0);
    expect(wrong.stderr).toMatch(/digest/);
    const db = new f.Database(path.join(f.worktree, "backend/data/gantt-bb.sqlite"));
    db.prepare("INSERT INTO evidence VALUES(?)").run("drift"); db.close();
    const drift = f.cli(["--source-worktree", f.worktree, "--confirm", preview.digest]);
    expect(drift.status).not.toBe(0);
    expect(fs.existsSync(f.worktree)).toBe(true);
    expect(json(f.statePath).cleanupStatus).toBe("pending");
  }, 120000);

  it("blocks an unknown source process without signaling it", async () => {
    const f = fixture();
    const child = spawn(process.execPath, ["-e", "setInterval(()=>{},1000)"], { cwd: f.worktree, stdio: "ignore" });
    try {
      await new Promise((resolve) => setTimeout(resolve, 150));
      const preview = f.cli(["--source-worktree", f.worktree, "--preview"]);
      expect(preview.status).not.toBe(0);
      expect(fs.existsSync(f.worktree)).toBe(true);
      expect(() => process.kill(child.pid!, 0)).not.toThrow();
    } finally {
      child.kill("SIGTERM");
      await new Promise((resolve) => child.once("exit", resolve));
    }
  }, 120000);
});
