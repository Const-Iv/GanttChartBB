#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { extractTools, provisionTools, sha256, toolManifest } from "./nightly-tools.mjs";

export const stages = ["workflow-lint", "actions-security", "qa:e2e:nightly", "qa:contracts", "qa:security", "qa:coverage:critical", "qa:perf:critical"];
const sourceRoot = path.resolve(fileURLToPath(new URL("..", import.meta.url)));

// Never forward QA overrides, production configuration or tokens to test processes.
/** @param {Record<string, string | undefined>} parent */
export function isolatedEnv(parent = process.env) {
  return Object.fromEntries([
    ...["PATH", "HOME", "TMPDIR", "LANG", "LC_ALL", "SYSTEMROOT"].filter((key) => parent[key]).map((key) => [key, parent[key]]),
    ["CI", "1"], ["NEXT_TELEMETRY_DISABLED", "1"], ["GIT_TERMINAL_PROMPT", "0"],
  ]);
}

function command(cwd, executable, args, options = {}) {
  const result = spawnSync(executable, args, {
    cwd, env: isolatedEnv(), encoding: "utf8", timeout: 120_000,
    maxBuffer: 32 * 1024 * 1024, ...options,
  });
  if (result.error || result.status !== 0) throw new Error(`${path.basename(executable)} ${args[0]} failed (${result.status ?? result.error?.code})`);
  return result.stdout.trim();
}
const git = (cwd, ...args) => command(cwd, "git", args);

export function snapshot(root, includeUntracked = true) {
  const files = git(root, "ls-files", "--cached", ...(includeUntracked ? ["--others", "--exclude-standard"] : []), "-z").split("\0").filter(Boolean);
  const entries = [...new Set(files)].sort().map((file) => {
    if (path.isAbsolute(file) || file.split("/").includes("..") || /(^|\/)\.env(?!\.example$)|^backend\/data\//.test(file)) {
      throw new Error("Unsafe source path in snapshot");
    }
    const absolute = path.join(root, file);
    if (!fs.existsSync(absolute)) return null;
    const stat = fs.lstatSync(absolute);
    if (!stat.isFile()) throw new Error(`Source must be a regular file: ${file}`);
    return { file, mode: stat.mode & 0o111 ? 0o755 : 0o644, hash: sha256(fs.readFileSync(absolute)) };
  }).filter(Boolean);
  return { entries, digest: sha256(JSON.stringify(entries)) };
}

export function validateSource({ branch, dirty, sha, remoteSha, candidate, digest, canonical }) {
  if (!/^[a-f0-9]{40}$/.test(remoteSha)) throw new Error("Remote main freshness is unverified");
  if (candidate) {
    if (!branch.startsWith("codex/") || candidate !== digest) throw new Error("Candidate requires codex/* and exact snapshot digest");
  } else {
    if (branch !== "main" || !canonical) throw new Error("Scheduled execution requires canonical main");
    if (dirty) throw new Error("Main is dirty; no confirmed Nightly result");
    if (sha !== remoteSha) throw new Error("Main is stale or unpublished; synchronize through the conveyor");
  }
}

// Kirov is UTC+3. A scheduled slot belongs to the day whose 00:15 has elapsed.
export function scheduleState(now, reports = []) {
  const shifted = new Date(now.getTime() + 3 * 3600_000 - 15 * 60_000);
  const slot = shifted.toISOString().slice(0, 10);
  const due = Date.parse(`${slot}T00:15:00+03:00`);
  const previous = reports.filter((r) => r.mode === "scheduled" && r.slot < slot).sort((a, b) => b.slot.localeCompare(a.slot))[0];
  const missedDays = previous ? Math.max(0, Math.round((due - Date.parse(`${previous.slot}T00:15:00+03:00`)) / 86400_000) - 1) : null;
  return { slot, dueAt: new Date(due).toISOString(), freshness: now.getTime() - due <= 2 * 3600_000 ? "on_time" : "late", missedDays };
}

export function consecutivePasses(reports) {
  const grouped = new Map();
  for (const report of reports.filter((r) => r.mode === "scheduled")) {
    if (!grouped.has(report.slot)) grouped.set(report.slot, []);
    grouped.get(report.slot).push(report);
  }
  const slots = [...grouped.keys()].sort().reverse();
  let count = 0;
  for (const slot of slots) {
    const entries = grouped.get(slot);
    const report = entries[0];
    if (entries.length !== 1 || report.status !== "PASS" || report.freshness !== "on_time" || !report.sourceUnchanged || report.sha !== report.remoteSha || !/^[a-f0-9]{40}$/.test(report.sha) || !/^[a-f0-9]{64}$/.test(report.digest) || !stages.every((stage) => report.results?.some((r) => r.stage === stage && r.status === "PASS"))) break;
    if (count && Date.parse(`${slots[count - 1]}T00:00:00Z`) - Date.parse(`${slot}T00:00:00Z`) !== 86400_000) break;
    count += 1;
  }
  return count;
}

/** @param {{execute: (stage: string) => number, check: () => void}} options */
export function runStages({ execute, check }) {
  const results = [];
  let firstFailure = null;
  for (const stage of stages) {
    if (firstFailure) {
      results.push({ stage, status: "SKIP", durationMs: 0 });
      continue;
    }
    const started = Date.now();
    try {
      check();
    } catch (error) {
      firstFailure = "snapshot-integrity";
      results.push({ stage, status: "FAIL", durationMs: Date.now() - started, error: error.message });
      continue;
    }
    try {
      let exitCode;
      try { exitCode = execute(stage); } catch (error) {
        firstFailure = stage;
        results.push({ stage, status: "FAIL", durationMs: Date.now() - started, error: error.message });
        continue;
      }
      if (exitCode !== 0) firstFailure = stage;
      try { check(); } catch (error) {
        if (!firstFailure) firstFailure = "snapshot-integrity";
        results.push({ stage, status: "FAIL", exitCode, durationMs: Date.now() - started, error: error.message });
        continue;
      }
      results.push({ stage, status: exitCode === 0 ? "PASS" : "FAIL", exitCode, durationMs: Date.now() - started });
    } catch (error) {
      firstFailure = "snapshot-integrity";
      results.push({ stage, status: "FAIL", durationMs: Date.now() - started, error: error.message });
    }
  }
  return { results, firstFailure };
}

function readReports(root) {
  if (!fs.existsSync(root)) return [];
  return fs.readdirSync(root).filter((name) => name.startsWith("run-")).map((name) => {
    const dir = path.join(root, name);
    // An interrupted run has no completion record and must break the streak.
    const file = fs.existsSync(path.join(dir, "report.json")) ? "report.json" : "started.json";
    return JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
  });
}

// Seal PASS only after both the final source read-back and owned export cleanup.
export function finalizeReport(report, sourceUnchanged, cleanup) {
  report.sourceUnchanged = sourceUnchanged;
  if (!sourceUnchanged) {
    report.status = "FAIL";
    report.firstFailure ??= "source-postflight";
    report.reason ??= "Source changed before report sealing";
  }
  if (report.status === "PASS") {
    try { cleanup(); } catch (error) {
      report.status = "FAIL";
      report.firstFailure = "artifact-cleanup";
      report.reason = error.message;
    }
  }
  return report;
}

export async function main(argv = process.argv.slice(2)) {
  const candidateIndex = argv.indexOf("--candidate");
  const candidate = candidateIndex >= 0 ? argv[candidateIndex + 1] : null;
  if (argv.some((arg, i) => !["--inspect", "--status", "--provision-tools", "--candidate"].includes(arg) && !(candidateIndex >= 0 && i === candidateIndex + 1))) throw new Error("Unknown argument");
  if (["--inspect", "--status", "--provision-tools", "--candidate"].filter((arg) => argv.includes(arg)).length > 1) throw new Error("Choose one operation");
  if (candidateIndex >= 0 && !/^[a-f0-9]{64}$/.test(candidate ?? "")) throw new Error("--candidate requires a SHA-256 digest from --inspect");
  if (path.resolve(process.cwd()) !== sourceRoot) throw new Error("Run from the runner's repository root");
  const common = git(sourceRoot, "rev-parse", "--path-format=absolute", "--git-common-dir");
  const storage = path.join(common, "codex-task-pipeline", "nightly-local");
  const cache = path.join(storage, "tools");
  if (argv.includes("--status")) {
    const reports = readReports(storage);
    console.log(JSON.stringify({ ...scheduleState(new Date(), reports), consecutivePasses: consecutivePasses(reports), latest: reports.sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0] ?? null }));
    return;
  }
  const before = snapshot(sourceRoot);
  if (argv.includes("--inspect")) {
    console.log(JSON.stringify({ sha: git(sourceRoot, "rev-parse", "HEAD"), branch: git(sourceRoot, "branch", "--show-current"), digest: before.digest, files: before.entries.length }));
    return;
  }
  if (argv.includes("--provision-tools")) {
    if (!git(sourceRoot, "branch", "--show-current").startsWith("codex/")) throw new Error("Provision tools in the approved task worktree");
    await provisionTools(cache);
    console.log("Pinned tool archives: PASS");
    return;
  }
  fs.mkdirSync(storage, { recursive: true });
  const previousReports = readReports(storage);
  const lock = path.join(storage, "active.lock");
  const lockFd = fs.openSync(lock, "wx", 0o600);
  fs.writeFileSync(lockFd, JSON.stringify({ pid: process.pid, sourceRoot, startedAt: new Date().toISOString() }));
  const run = fs.mkdtempSync(path.join(storage, "run-"));
  const startedAt = new Date().toISOString();
  const report = { mode: candidate ? "candidate" : "scheduled", status: "INCOMPLETE", startedAt, sourceRoot, ...scheduleState(new Date(), previousReports), sha: null, branch: null, digest: before.digest, firstFailure: null, results: stages.map((stage) => ({ stage, status: "SKIP", durationMs: 0 })), node: process.version, tools: toolManifest };
  fs.writeFileSync(path.join(run, "started.json"), JSON.stringify(report, null, 2), { flag: "wx" });
  let current = "source-preflight";
  let workspace = null;
  let timedOut = false;
  try {
    const previous = readReports(storage).filter((r) => r.startedAt !== startedAt);
    if (!candidate && previous.some((r) => r.mode === "scheduled" && r.slot === report.slot)) throw new Error("This scheduled slot already has a run; do not replay it");
    report.sha = git(sourceRoot, "rev-parse", "HEAD");
    const branch = git(sourceRoot, "branch", "--show-current");
    report.branch = branch;
    const remote = git(sourceRoot, "remote", "get-url", "origin");
    if (!/^(https:\/\/github\.com\/|git@github\.com:)Const-Iv\/GanttChartBB(?:\.git)?$/.test(remote)) throw new Error("Unexpected origin repository");
    const remoteSha = git(sourceRoot, "ls-remote", "--exit-code", "origin", "refs/heads/main").split(/\s+/)[0];
    report.remoteSha = remoteSha;
    const canonical = fs.realpathSync(sourceRoot) === fs.realpathSync(path.dirname(common));
    validateSource({ branch, dirty: Boolean(git(sourceRoot, "status", "--porcelain")), sha: report.sha, remoteSha, candidate, digest: before.digest, canonical });
    if (candidate) git(sourceRoot, "merge-base", "--is-ancestor", remoteSha, "HEAD");
    current = "environment-preflight";
    if (process.versions.node !== toolManifest.node || command(sourceRoot, "npm", ["--version"]) !== toolManifest.npm) throw new Error(`Requires Node ${toolManifest.node} / npm ${toolManifest.npm}`);
    const bin = path.join(run, "bin");
    extractTools(cache, bin);
    // Keep credentials in memory and only pass them to the online workflow audit.
    const token = command(sourceRoot, "gh", ["auth", "token"]);
    if (!token) throw new Error("GitHub read authorization unavailable for zizmor online audits");
    workspace = path.join(run, "workspace");
    fs.mkdirSync(workspace);
    for (const entry of before.entries) {
      const target = path.join(workspace, entry.file);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.copyFileSync(path.join(sourceRoot, entry.file), target, fs.constants.COPYFILE_EXCL);
      fs.chmodSync(target, entry.mode);
    }
    git(workspace, "init", "--quiet");
    git(workspace, "add", "--force", "--all");
    git(workspace, "-c", "user.name=Local QA", "-c", "user.email=qa@localhost", "-c", "core.hooksPath=/dev/null", "-c", "commit.gpgsign=false", "commit", "--quiet", "-m", "Isolated Nightly snapshot");
    const exported = snapshot(workspace);
    if (exported.digest !== before.digest) throw new Error("Snapshot export differs from candidate (including deletions)");
    const check = () => {
      if (snapshot(sourceRoot).digest !== before.digest || git(sourceRoot, "rev-parse", "HEAD") !== report.sha || git(sourceRoot, "branch", "--show-current") !== report.branch) throw new Error("Source changed during Nightly; no confirmed result");
      if (snapshot(workspace, false).digest !== exported.digest || git(workspace, "status", "--porcelain", "--untracked-files=no")) throw new Error("QA changed the tracked snapshot; no automatic restore");
    };
    const env = { ...isolatedEnv(), PATH: `${bin}${path.delimiter}${process.env.PATH}`, PLAYWRIGHT_BROWSERS_PATH: path.join(workspace, "tmp", "browsers") };
    const execute = (stage, executable, args, extraEnv = {}) => {
      const log = fs.openSync(path.join(run, `${stage.replaceAll(":", "-")}.log`), "wx", 0o600);
      const started = Date.now();
      console.log(`Nightly ${stage}: START`);
      try {
        const result = spawnSync(executable, args, { cwd: workspace, env: { ...env, ...extraEnv }, stdio: ["ignore", log, log], timeout: 60 * 60_000 });
        if (result.error?.code === "ETIMEDOUT") timedOut = true;
        const code = result.error || result.status === null ? 1 : result.status;
        console.log(`Nightly ${stage}: ${code === 0 ? "PASS" : "FAIL"} (${Date.now() - started}ms)`);
        return code;
      } finally { fs.closeSync(log); }
    };
    current = "dependencies";
    for (const [name, args] of [["install-root", ["ci"]], ["install-backend", ["--prefix", "backend", "ci"]], ["install-browser", ["exec", "--no", "--", "playwright", "install", "chromium"]]]) {
      current = name;
      if (execute(name, "npm", args)) throw new Error(`${name} failed; see private run log`);
      check();
    }
    current = "qa";
    const result = runStages({ check, execute: (stage) => {
      if (stage === "workflow-lint") return execute(stage, path.join(bin, "actionlint"), ["-color"]);
      if (stage === "actions-security") return execute(stage, path.join(bin, "zizmor"), ["--persona=regular", ".github/workflows"], { GH_TOKEN: token });
      return execute(stage, "npm", ["run", stage], { PERF_ARTIFACT_PATH: path.join(run, "critical-perf.json") });
    } });
    report.results = result.results;
    report.firstFailure = result.firstFailure;
    if (report.firstFailure) throw new Error(`Stage failed: ${report.firstFailure}`);
    current = "source-postflight";
    check();
    if (git(sourceRoot, "ls-remote", "--exit-code", "origin", "refs/heads/main").split(/\s+/)[0] !== remoteSha) throw new Error("Remote main moved during Nightly");
    report.status = "PASS";
  } catch (error) {
    report.status = "FAIL";
    report.firstFailure ??= current;
    report.reason = error.message;
  } finally {
    const sourceUnchanged = snapshot(sourceRoot).digest === before.digest && git(sourceRoot, "rev-parse", "HEAD") === report.sha && git(sourceRoot, "branch", "--show-current") === report.branch;
    finalizeReport(report, sourceUnchanged, () => {
      // Only this run's exported files are disposable; source and prior receipts stay intact.
      if (workspace) fs.rmSync(workspace, { recursive: true });
    });
    report.processState = timedOut ? "timeout_requires_owned_process_inspection" : "completed";
    report.completedAt = new Date().toISOString();
    report.durationMs = Date.now() - Date.parse(startedAt);
    fs.writeFileSync(path.join(run, "report.json"), JSON.stringify(report, null, 2), { flag: "wx", mode: 0o600 });
    fs.closeSync(lockFd);
    if (!timedOut) fs.unlinkSync(lock);
    console.log(`QA_NIGHTLY_LOCAL_SUMMARY ${JSON.stringify({ ...report, reportPath: path.join(run, "report.json") })}`);
    process.exitCode = report.status === "PASS" ? 0 : 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => { console.error(`Nightly BLOCKED: ${error.message}`); process.exitCode = 1; });
}
