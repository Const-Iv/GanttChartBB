import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { computeWorktreeSnapshotDigest } from "./worktree-snapshot.mjs";
import { ensureTaskWorktreeDependencies, validateLockedDependencies } from "./dependency-preflight.mjs";
import { readCanonicalRuntimeHistoryEvents } from "./worktree-composed-clean-merge.mjs";

const digest = (value) => crypto.createHash("sha256").update(value).digest("hex");
const SAFE_ENV = /^(?:PATH|HOME|USER|LOGNAME|SHELL|PWD|OLDPWD|TMPDIR|TMP|TEMP|TZ|LANG|LC_(?:ALL|CTYPE|COLLATE|MESSAGES|MONETARY|NUMERIC|TIME|PAPER|NAME|ADDRESS|TELEPHONE|MEASUREMENT|IDENTIFICATION)|TERM|COLORTERM|NO_COLOR|FORCE_COLOR|CI|SSH_AUTH_SOCK|NODE_ENV|NODE_OPTIONS|NODE_PATH|npm_(?:execpath|node_execpath|lifecycle_event|lifecycle_script|command|package_json|package_name|package_version)|npm_config_(?:user_agent|cache|prefix|userconfig|globalconfig|local_prefix|global_prefix|noproxy|registry|init_module)|INIT_CWD|VITEST(?:_(?:WORKER_ID|POOL_ID|MODE|MAX_WORKERS|MIN_WORKERS|MAX_THREADS|MIN_THREADS))?|QA_(?:FRONTEND_PORT|BACKEND_PORT|E2E_FRONTEND_MODE|E2E_DIST_KEY|E2E_DB_PATH|E2E_PERFORMANCE_SPEC|FIXTURE_LOG)|NEXT_(?:QA_DIST_DIR|TELEMETRY_DISABLED)|GANTTBB_ALLOW_GENERATED_DEPENDENCY_REMOVAL)$/;
const SAFE_HOST_ENV = new Set(["BUN_INSTALL", "COMMAND_MODE", "DISABLE_AUTO_UPDATE", "FPATH", "GH_PAGER", "GIT_PAGER",
  "HOMEBREW_CELLAR", "HOMEBREW_PREFIX", "HOMEBREW_REPOSITORY", "INFOPATH", "LOG_FORMAT", "MallocNanoZone",
  "OSLogRateLimit", "PAGER", "RUST_LOG", "SHLVL", "XPC_FLAGS", "XPC_SERVICE_NAME", "ZSH_TMUX_AUTOSTART",
  "ZSH_TMUX_AUTOSTARTED", "__CF_USER_TEXT_ENCODING", "CODEX_HOME", "npm_config_node_gyp", "npm_config_install_links",
  "npm_config_npm_version", "COLOR", "EDITOR", "NODE"]);
const RUNNER_ENV = new Set(["_", "QA_AGENT_SUMMARY_PATH", "npm_lifecycle_event", "npm_lifecycle_script", "npm_command",
  "BROWSER_USE_ACCESS_EXECUTOR_ID", "BROWSER_USE_ACCESS_PIPE_PATH", "BROWSER_USE_ACCESS_VERIFYING_IDENTITY",
  "CODEX_APPLY_PATCH_PRESERVE_LINE_ENDINGS", "CODEX_APP_RUNTIME_CLI_PATH", "CODEX_APP_TOOLS_PIPE_PATH", "CODEX_CI",
  "CODEX_INTERNAL_ORIGINATOR_OVERRIDE", "CODEX_MCP_NODE_PATH", "CODEX_PERMISSION_PROFILE", "CODEX_SAGE_BACKFILL_TRACKER_TAB_REUSE",
  "CODEX_SESSION_ID", "CODEX_SHELL", "CODEX_TASK_WORKSPACE_VERIFYING_IDENTITY", "CODEX_TECTONIC_PATH", "CODEX_THREAD_ID",
  "CODEX_TOOL_CALL_ID", "CODEX_VERSION", "NODE_REPL_TRUSTED_BROWSER_CLIENT_SHA256S"]);
const git = (root, args) => {
  const result = spawnSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (result.status !== 0) throw new Error("Cannot read QA checkpoint Git inputs.");
  return result.stdout.trim();
};

// Hash installed bytes, not just package versions or an installation marker.
const hashDependencyTree = (root) => {
  const hash = crypto.createHash("sha256");
  const visit = (relative) => {
    const absolute = path.join(root, relative);
    const stat = fs.lstatSync(absolute);
    hash.update(JSON.stringify([relative, stat.mode & 0o777]));
    if (stat.isSymbolicLink()) {
      const target = fs.realpathSync(absolute);
      if (!target.startsWith(`${root}${path.sep}`)) throw new Error("External dependency link.");
      hash.update(fs.readlinkSync(absolute));
    } else if (stat.isDirectory()) {
      for (const entry of fs.readdirSync(absolute).sort()) {
        // Vitest's timings/result JSON is output, not installed package code.
        if (/^\.vite\/vitest\/[^/]+\/results\.json$/.test(path.join(relative, entry).replaceAll(path.sep, "/"))) continue;
        visit(path.join(relative, entry));
      }
    } else if (stat.isFile()) {
      hash.update(digest(fs.readFileSync(absolute)));
    } else {
      throw new Error("Unsupported dependency input.");
    }
    hash.update("\0");
  };
  visit("");
  return hash.digest("hex");
};

/** Unknown/private inputs disable reuse without reading credential files.
 * @param {string} repoRoot
 * @param {Record<string, string | undefined>} env
 */
export const computeQaInputEvidence = (repoRoot, env = process.env) => {
  try {
    const root = fs.realpathSync(repoRoot);
    let reusable = !(env.NODE_OPTIONS || env.NODE_PATH);
    const environment = [];
    const privateMetadata = [];
    for (const key of Object.keys(env).sort()) {
      // These are output/lock capabilities, replaced or consumed by the parent runner.
      if (key.startsWith("GANTT_LOCK_") || RUNNER_ENV.has(key)) continue;
      if ((!SAFE_ENV.test(key) && !SAFE_HOST_ENV.has(key)) || key === "npm_config_registry") { reusable = false; continue; }
      environment.push([key, env[key]]);
    }
    const commandEnv = Object.fromEntries(environment.filter(([key]) => !["NODE_OPTIONS", "NODE_PATH"].includes(key)));
    if (!commandEnv.PATH) {
      commandEnv.PATH = process.env.PATH;
      environment.push(["PATH", commandEnv.PATH]);
    }
    for (const directory of [".", "backend"]) {
      if (validateLockedDependencies({ repoRoot: root, directory })) return null;
      const files = fs.readdirSync(path.join(root, directory)).filter((name) => name.startsWith(".env") || name === ".npmrc");
      for (const file of files) {
        const relative = directory === "." ? file : `${directory}/${file}`;
        if (/\.(?:example|template)$/.test(file) && git(root, ["ls-files", "--", relative])) continue;
        if (file !== ".npmrc" || !git(root, ["ls-files", "--", relative])) {
          reusable = false;
          const stat = fs.lstatSync(path.join(root, relative));
          if (!stat.isFile() || stat.isSymbolicLink()) return null;
          privateMetadata.push([relative, stat.dev, stat.ino, stat.size, stat.mtimeMs, stat.ctimeMs]);
        }
      }
    }
    const npm = spawnSync(process.platform === "win32" ? "npm.cmd" : "npm", ["--version"], {
      cwd: root, encoding: "utf8", timeout: 10_000, env: commandEnv,
    });
    if (npm.status !== 0 || !/^\d+\.\d+\.\d+/.test(npm.stdout.trim())) return null;
    const config = spawnSync(process.platform === "win32" ? "npm.cmd" : "npm", ["config", "get",
      "script-shell", "ignore-scripts", "node-options", "workspace", "workspaces", "include-workspace-root",
      "omit", "include", "production"], {
      cwd: root, encoding: "utf8", timeout: 10_000, env: commandEnv,
    });
    if (config.status !== 0) return null;
    if (!/^node-options=(?:null)?$/m.test(config.stdout)) reusable = false;
    if (!/^script-shell=(?:null)?$/m.test(config.stdout)) reusable = false;
    // The CLI is resolved from PATH, never from a caller-supplied arbitrary file path.
    const npmName = process.platform === "win32" ? "npm.cmd" : "npm";
    const npmPath = (commandEnv.PATH ?? "").split(path.delimiter).map((directory) => path.resolve(root, directory, npmName))
      .find((candidate) => {
        try { fs.accessSync(candidate, fs.constants.X_OK); return fs.statSync(candidate).isFile(); }
        catch { return false; }
      });
    if (!npmPath) return null;
    const npmCli = fs.realpathSync(npmPath);
    const executionDigest = digest(JSON.stringify({
      version: 1, root, privateMetadata,
      toolchain: { node: process.versions, platform: process.platform, arch: process.arch,
        executable: process.execPath, nodeBytes: digest(fs.readFileSync(process.execPath)),
        npm: npm.stdout.trim(), npmCli: [npmCli, digest(fs.readFileSync(npmCli))], config: digest(config.stdout) },
      dependencies: ["node_modules", "backend/node_modules"].map((entry) => hashDependencyTree(path.join(root, entry))),
    }));
    return { executionDigest, inputsDigest: reusable ? digest(JSON.stringify({ executionDigest, environment })) : null };
  } catch {
    return null;
  }
};

/** @param {string} repoRoot @param {Record<string, string | undefined>} env */
export const computeQaInputsDigest = (repoRoot, env = process.env) => computeQaInputEvidence(repoRoot, env)?.inputsDigest ?? null;

export const readQaCheckpointInputs = (repoRoot, state, env = process.env) => {
  const evidence = computeQaInputEvidence(repoRoot, env);
  if (!evidence) return null;
  const artifacts = Object.entries(state.operationalArtifactHashes ?? {}).sort(([a], [b]) => a.localeCompare(b));
  return {
    version: 1, taskId: state.taskId, taskCommitSha: state.commitSha ?? null,
    headSha: git(repoRoot, ["rev-parse", "HEAD"]),
    snapshotDigest: computeWorktreeSnapshotDigest(repoRoot), ...evidence,
    artifactsDigest: digest(JSON.stringify(artifacts)),
  };
};

export const matchesQaCheckpoint = (recorded, current) => Boolean(recorded && current
  && recorded.version === 1 && current.version === 1
  && /^[a-f0-9]{64}$/.test(recorded.inputsDigest ?? "")
  && ["taskId", "taskCommitSha", "headSha", "snapshotDigest", "inputsDigest", "artifactsDigest"]
    .every((key) => recorded[key] === current[key]));

export const hasRecordedMainPublication = ({ repoRoot, commonDir, state }) => {
  if (state.mainPublishStatus !== "done" || state.mainPublishQaStatus !== "pass" || !state.mainPublishCommitSha) return false;
  const events = readCanonicalRuntimeHistoryEvents(commonDir, state.taskId);
  if (!events.some((event) => event.eventName === "PUSH_MAIN" && /^SUCCESS/.test(event.fields?.status ?? "")
    && event.fields?.qa_status === "PASS" && event.fields?.commit_sha === state.mainPublishCommitSha)) return false;
  for (const [from, to] of [[state.commitSha, state.mainPublishCommitSha],
    [state.localMainMergeCommitSha, state.mainPublishCommitSha], [state.mainPublishCommitSha, "origin/main"]]) {
    if (!from) return false;
    const ancestor = spawnSync("git", ["merge-base", "--is-ancestor", from, to], { cwd: repoRoot });
    if (![0, 1].includes(ancestor.status)) throw new Error("Cannot verify recorded publication ancestry.");
    if (ancestor.status !== 0) return false;
  }
  return true;
};

/** Install/recovery precedes the input boundary, never the saved proof.
 * @param {{repoRoot: string; runQa: () => {qaRun: {status: number | null; error?: unknown}; qaSummary?: Record<string, unknown> | null}; preflight?: () => {status: string}; snapshot?: () => string; inputs?: () => {executionDigest: string; inputsDigest: string | null} | null}} options
 */
export const runTaskQaWithStableInputs = ({ repoRoot, runQa,
  preflight = () => ensureTaskWorktreeDependencies({ repoRoot }),
  snapshot = () => computeWorktreeSnapshotDigest(repoRoot), inputs = () => computeQaInputEvidence(repoRoot) }) => {
  const failure = (stage) => ({ qaRun: { status: 1 }, inputsDigest: null, executionDigest: null, snapshotDigest: null,
    qaSummary: { status: "FAIL", firstFailedStage: stage, failedStageKeys: [stage] } });
  if (preflight().status !== "ready") return failure("dependencyPreflight");
  const before = snapshot();
  const beforeInputs = inputs();
  if (!beforeInputs) return failure("qaExecutionInputsUnknown");
  const result = runQa();
  const passed = !result.qaRun.error && result.qaRun.status === 0;
  const afterInputs = passed ? inputs() : null;
  if (passed && (before !== snapshot() || beforeInputs.executionDigest !== afterInputs?.executionDigest
    || beforeInputs.inputsDigest !== afterInputs?.inputsDigest)) return failure("qaInputDrift");
  return { ...result, snapshotDigest: before, executionDigest: afterInputs?.executionDigest,
    inputsDigest: passed ? afterInputs?.inputsDigest ?? null : null };
};

/** Shared by both native publishers. Preparation runs only on a checkpoint miss. */
export const runMainQaWithCheckpoint = ({ repoRoot, state, persist, prepare, runQa, assertClean,
  collect = () => readQaCheckpointInputs(repoRoot, state) }) => {
  const current = state.mainQaCheckpoint ? collect() : null;
  if (matchesQaCheckpoint(state.mainQaCheckpoint, current)) {
    assertClean();
    return { passed: true, reused: true, headSha: current.headSha };
  }
  state.mainQaCheckpoint = null;
  state.mainPublishQaStatus = "fail";
  persist();
  prepare();
  assertClean();
  const headSha = git(repoRoot, ["rev-parse", "HEAD"]);
  const snapshot = computeWorktreeSnapshotDigest(repoRoot);
  const before = collect();
  if (!before) throw new Error("Cannot seal QA execution inputs; publication is blocked.");
  if (!before.inputsDigest) console.log("[worktree-qa-checkpoint] Private or unsupported environment: full QA runs without a reusable checkpoint.");
  const result = runQa();
  if (result.error || result.status !== 0) return { passed: false, reused: false, headSha };
  assertClean();
  if (git(repoRoot, ["rev-parse", "HEAD"]) !== headSha || computeWorktreeSnapshotDigest(repoRoot) !== snapshot) {
    throw new Error("Main inputs changed during QA; publication is blocked.");
  }
  const after = collect();
  if (!after || (before.executionDigest ?? before.inputsDigest) !== (after.executionDigest ?? after.inputsDigest)
    || before.inputsDigest !== after.inputsDigest) {
    throw new Error("QA dependencies or environment changed during the run; publication is blocked.");
  }
  state.mainQaCheckpoint = matchesQaCheckpoint(before, after) ? after : null;
  state.mainPublishQaStatus = "pass";
  persist();
  return { passed: true, reused: false, headSha };
};
