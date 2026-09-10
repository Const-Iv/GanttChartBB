#!/usr/bin/env node

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { assertWorkspaceOwner, assertPublishedEvidence, cycleStatePath, withWorkspaceMutation } from "./workspace-cycles.mjs";
import { assertSafeLifecyclePath } from "./workspace-lock.mjs";
import { readCanonicalRuntimeHistoryEvents, compareDirectTaskBlobs, validateSealedComposedProof } from "./worktree-composed-clean-merge.mjs";
import { QA_REQUIRED_FILES, resolveMissingDependencyFiles, validateBackendRuntimeDependencies } from "./dependency-preflight.mjs";
import { verifyLocalOnlyInventorySnapshot, verifyPreservedLocalOnlyInventory } from "./worktree-local-only-inventory.mjs";
import { resolveTaskWorktreeContainerPath, TASK_CONTAINER_METADATA_ENTRY_PATTERN } from "./worktree-task-utils.mjs";
import { prepareFinishProfileInventory, prepareStandardCleanup, finalizeStandardCleanup, performCleanup,
  parseLastJsonObject, ensureStateDefaults, withComposedSuccessorCleanupBoundary } from "./worktree-finish-core.mjs";

const hash = (value) => crypto.createHash("sha256").update(value).digest("hex");
const fail = (condition, message) => { if (!condition) throw new Error(message); };
const inside = (root, file) => file === root || file.startsWith(`${root}${path.sep}`);
const command = (cwd, program, args) => {
  const result = spawnSync(program, args, { cwd, encoding: "utf8", timeout: 600000, maxBuffer: 16 * 1024 * 1024 });
  fail(result.status === 0, `${program} ${args[0]} failed: ${String(result.error?.message || result.stderr || result.stdout).slice(0, 2500)}`);
  return result.stdout.trim();
};
const git = (root, ...args) => command(root, "git", args);
const read = (file) => JSON.parse(fs.readFileSync(file, "utf8"));

export const verifyInstalledCleanupDependencies = (root) => {
  const lock = read(path.join(root, "package-lock.json"));
  const manifest = read(path.join(root, "package.json"));
  fail(lock.lockfileVersion >= 2 && lock.packages?.[""], "Versioned npm package lock required");
  for (const field of ["dependencies", "devDependencies", "optionalDependencies"]) {
    fail(JSON.stringify(manifest[field] ?? {}) === JSON.stringify(lock.packages[""][field] ?? {}), `Manifest/lock mismatch: ${field}`);
  }
  const versions = [];
  for (const [relative, expected] of Object.entries(lock.packages)) {
    if (!relative) continue;
    fail(relative.startsWith("node_modules/") && !relative.split("/").includes("..") && !expected.link, "Unsupported dependency lock path/link");
    const file = path.join(root, relative, "package.json");
    if (!fs.existsSync(file) && expected.optional === true) continue;
    fail(fs.existsSync(file), `Missing locked dependency: ${relative}`);
    fail(read(file).version === expected.version, `Installed dependency differs from lock: ${relative}`);
    versions.push([relative, expected.version]);
  }
  return hash(JSON.stringify(versions));
};

export const parseProcessCleanupArgs = (args) => {
  const flags = {};
  for (let index = 0; index < args.length; index += 1) {
    const key = args[index];
    fail(["--source-worktree", "--preflight-json", "--confirm-delete", "--process-preview", "--process-release"].includes(key) && !(key in flags), "Unknown or duplicate cleanup argument");
    if (["--preflight-json", "--confirm-delete"].includes(key)) flags[key] = true;
    else {
      fail(args[index + 1] && !args[index + 1].startsWith("--"), `Missing ${key} value`);
      flags[key] = args[++index];
    }
  }
  fail(typeof flags["--source-worktree"] === "string" && path.isAbsolute(flags["--source-worktree"]), "Exact absolute source worktree required");
  fail(Boolean(flags["--preflight-json"]) !== Boolean(flags["--confirm-delete"]), "Choose preflight or confirm-delete");
  fail(!(flags["--process-preview"] && flags["--process-release"]), "Preview and release cannot be combined");
  fail(!flags["--confirm-delete"] || Boolean(flags["--process-release"]), "Deletion requires verified external process-release receipt");
  return flags;
};

const resolveContext = (source) => {
  const sourceWorktree = fs.realpathSync(source);
  const canonicalMain = fs.realpathSync(process.cwd());
  fail(canonicalMain !== sourceWorktree && git(canonicalMain, "branch", "--show-current") === "main", "Adapter must run outside source in canonical main");
  const commonDir = fs.realpathSync(git(canonicalMain, "rev-parse", "--path-format=absolute", "--git-common-dir"));
  fail(fs.realpathSync(git(sourceWorktree, "rev-parse", "--path-format=absolute", "--git-common-dir")) === commonDir, "Source belongs to another repository");
  const branch = git(sourceWorktree, "branch", "--show-current");
  fail(branch.startsWith("codex/"), "Exact managed codex branch required");
  const statePath = cycleStatePath(commonDir, branch);
  const state = read(statePath);
  fail(state.branch === branch && fs.realpathSync(state.worktreePath) === sourceWorktree && /^[\w-]+$/.test(state.taskId), "Task/source identity mismatch");
  fail(fs.realpathSync(state.originRepoRoot) === canonicalMain, "Canonical main identity mismatch");
  assertWorkspaceOwner(commonDir, state);
  return { sourceWorktree, canonicalMain, commonDir, branch, statePath, state,
    headSha: git(sourceWorktree, "rev-parse", "HEAD"), mainSha: git(canonicalMain, "rev-parse", "HEAD") };
};

const verifierPath = (context) => {
  const file = fs.realpathSync(path.join(process.env.CODEX_HOME || path.join(os.homedir(), ".codex"), "skills", "worktree-cleanup", "scripts", "process-release.mjs"));
  fail(!inside(context.sourceWorktree, file), "Installed shared verifier is inside source");
  return file;
};

const verifyProcesses = (context, flags, after = false) => {
  const { canonicalMain, sourceWorktree, branch, headSha, mainSha } = context;
  const verifier = verifierPath(context);
  if (after || (!flags["--process-preview"] && !flags["--process-release"])) {
    const args = [verifier, "--check-clear", sourceWorktree, "--canonical-main", canonicalMain];
    if (flags["--process-release"]) args.push("--process-release", flags["--process-release"]);
    return JSON.parse(command(canonicalMain, process.execPath, args));
  }
  const mode = flags["--process-release"] ? "--verify-release" : "--verify-preview";
  return JSON.parse(command(canonicalMain, process.execPath, [verifier, mode,
    flags["--process-release"] || flags["--process-preview"], "--source-worktree", sourceWorktree,
    "--canonical-main", canonicalMain, "--branch", branch, "--head", headSha, "--main-sha", mainSha]));
};

const remoteSnapshot = (root) => ({
  local: git(root, "for-each-ref", "--format=%(refname) %(objectname)", "refs/remotes/"),
  remote: git(root, "ls-remote", "--refs", "origin"),
});

const containerSnapshot = (context) => {
  const { containerPath, isManagedContainer } = resolveTaskWorktreeContainerPath({
    worktreePath: context.sourceWorktree, taskId: context.state.workspaceId ?? context.state.taskId,
  });
  if (!isManagedContainer) return { managed: false };
  const metadata = fs.readdirSync(containerPath, { withFileTypes: true }).filter((entry) => entry.name !== path.basename(context.sourceWorktree));
  for (const entry of metadata) fail(entry.isFile() && TASK_CONTAINER_METADATA_ENTRY_PATTERN.test(entry.name), `Unknown task container entry: ${entry.name}`);
  return { managed: true, containerPath, metadata: metadata.map((entry) => ({ name: entry.name,
    sha256: hash(fs.readFileSync(path.join(containerPath, entry.name))) })).sort((a, b) => a.name.localeCompare(b.name)) };
};

const runtimePreview = (context, profile) => {
  const temp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "gantt-cleanup-readback-")));
  try {
    const contextPath = path.join(temp, "context.json");
    fs.writeFileSync(contextPath, JSON.stringify({ version: 1, phase: "preCleanup", taskId: context.state.taskId,
      worktreePath: context.sourceWorktree, mainWorktreePath: context.canonicalMain, mainSha: context.mainSha }), { mode: 0o600, flag: "wx" });
    const result = parseLastJsonObject(command(context.canonicalMain, "npm", ["run", "--silent", profile.preCleanupScript,
      "--", "--phase", "preCleanup", "--context", contextPath]));
    fail(result?.status === "passed" && Array.isArray(result.runtimeSourcePaths), "Runtime pre-cleanup verification failed");
    const sources = result.runtimeSourcePaths.map((file) => fs.realpathSync(file));
    fail(sources.includes(context.canonicalMain) && sources.every((file) => !inside(context.sourceWorktree, file)), "Runtime still depends on source worktree");
    return { status: "passed", runtimeSourcePaths: sources,
      canonicalDatabaseSha256: hash(fs.readFileSync(path.join(context.canonicalMain, "backend/data/gantt-bb.sqlite"))) };
  } finally { fs.rmSync(temp, { recursive: true }); }
};

export const previewProcessCleanup = (context, flags) => {
  const checks = [];
  const check = (id, action) => {
    try { const evidence = action(); checks.push({ id, status: "passed", evidence }); return evidence; }
    catch (error) { checks.push({ id, status: "blocked", reason: error.message }); return null; }
  };
  const { canonicalMain, sourceWorktree, commonDir, state, mainSha, headSha } = context;
  check("identity_publication", () => {
    assertWorkspaceOwner(commonDir, state);
    fail(state.commitSha === headSha && state.pendingCleanupDecision === true && state.cleanupStatus === "pending", "Exact published pending task required; terminal/recovery state needs read-back");
    assertPublishedEvidence(commonDir, state, canonicalMain);
    fail(!git(canonicalMain, "status", "--porcelain") && !git(sourceWorktree, "status", "--porcelain"), "Main or source has unaccepted changes");
    const rows = git(canonicalMain, "worktree", "list", "--porcelain");
    fail(rows.includes(`worktree ${sourceWorktree}\nHEAD ${headSha}\nbranch refs/heads/${state.branch}`), "Exact Git registration missing");
    return { taskId: state.taskId, workspaceId: state.workspaceId ?? state.taskId, stateDigest: hash(fs.readFileSync(context.statePath)),
      historyDigest: hash(JSON.stringify(readCanonicalRuntimeHistoryEvents(commonDir, state.taskId))) };
  });
  check("main_equivalence", () => {
    const remote = remoteSnapshot(canonicalMain);
    fail(git(canonicalMain, "rev-parse", "origin/main") === mainSha && remote.remote.split("\n").includes(`${mainSha}\trefs/heads/main`), "Main/origin/main/remote main mismatch");
    const comparison = compareDirectTaskBlobs({ repoRoot: canonicalMain, state, currentMainCommitish: mainSha });
    if (comparison.mismatchedPaths.length) validateSealedComposedProof({ repoRoot: canonicalMain, commonDir, state, currentMainCommitish: mainSha });
    return { mainSha, headSha, remote };
  });
  check("task_container", () => containerSnapshot(context));
  const inventory = check("local_only", () => {
    const result = prepareFinishProfileInventory({ controlRoot: canonicalMain, state, preview: true });
    fail(result.profile.version === 1 && result.profile.mode === "runtime" && result.profile.environment === "test" &&
      result.profile.preCleanupScript === "task:finish:verify:pre" && result.profile.postCleanupScript === "task:finish:verify:post" &&
      result.profile.localOnlyPaths.some((entry) => entry.path === "backend/data/gantt-bb.sqlite" && entry.required === true && entry.exact === true), "GanttBB runtime/test and exact SQLite profile required");
    return { profile: result.profile, fingerprint: result.inventory.fingerprint, preserved: result.inventory.preserved,
      disposable: result.inventory.disposable, generated: result.inventory.generated };
  });
  check("dependencies", () => {
    const files = ["package.json", "package-lock.json", "backend/package.json", "backend/package-lock.json"];
    const fingerprint = files.map((file) => {
      fail(git(canonicalMain, "show", `HEAD:${file}`).trim() === fs.readFileSync(path.join(canonicalMain, file), "utf8").trim(), `Dependency manifest drift: ${file}`);
      return { file, sha256: hash(fs.readFileSync(path.join(canonicalMain, file))) };
    });
    const missing = resolveMissingDependencyFiles({ repoRoot: canonicalMain, requiredFiles: QA_REQUIRED_FILES });
    fail(missing.length === 0, `Missing canonical dependencies: ${missing.join(", ")}`);
    const error = validateBackendRuntimeDependencies({ repoRoot: canonicalMain });
    fail(!error, `Canonical backend dependencies invalid: ${error}`);
    return { manifests: fingerprint, installed: [canonicalMain, path.join(canonicalMain, "backend")].map(verifyInstalledCleanupDependencies) };
  });
  check("runtime", () => { fail(inventory, "Finish profile/local-only check blocked"); return runtimePreview(context, inventory.profile); });
  const repository = { status: checks.every((item) => item.status === "passed") ? "passed" : "blocked", checks };
  const processChecks = [];
  try { verifyProcesses(context, flags); processChecks.push({ id: "shared_process_proof", status: "passed" }); }
  catch (error) { processChecks.push({ id: "shared_process_proof", status: "blocked", reason: error.message }); }
  const blockers = [...checks, ...processChecks].filter((item) => item.status !== "passed").map(({ id, reason }) => ({ code: id, reason }));
  // The runner treats repository.status as a hard gate, including process proof failures.
  if (blockers.length) repository.status = "blocked";
  return { schemaVersion: 1, protocol: "gantt-worktree-cleanup/v1", taskId: state.taskId, sourceWorktree,
    status: blockers.length ? "blocked" : "passed", disposition: blockers.length ? "blocked" : "ready",
    deleteEligible: blockers.length === 0, repository, processChecks, blockers, appTransition: { requirements: [] }, appTasks: "history_retained" };
};

export const runProcessCleanup = (flags) => {
  const context = resolveContext(flags["--source-worktree"]);
  const preview = previewProcessCleanup(context, flags);
  if (flags["--preflight-json"] || preview.status !== "passed") return preview;
  const release = verifyProcesses(context, flags);
  const operation = read(release.operationPath);
  fail(JSON.stringify(operation.plan.nativePreview.repository) === JSON.stringify(preview.repository), "Native readiness changed since confirmed preview");
  return withWorkspaceMutation(context.commonDir, context.state, () => withComposedSuccessorCleanupBoundary({ commonDir: context.commonDir, state: context.state }, () => {
    const freshContext = resolveContext(context.sourceWorktree);
    const fresh = previewProcessCleanup(freshContext, flags);
    fail(fresh.status === "passed" && JSON.stringify(fresh.repository) === JSON.stringify(preview.repository), "Readiness drift while acquiring cleanup locks");
    const { state, statePath, commonDir, canonicalMain } = freshContext;
    const originalState = fs.readFileSync(statePath);
    ensureStateDefaults(state);
    const evidence = prepareStandardCleanup({ repoRoot: canonicalMain, commonDir, state, statePath, fetchRemote: false });
    const expectedRemote = preview.repository.checks.find((item) => item.id === "main_equivalence").evidence.remote;
    const preRemovalGuard = () => {
      verifyProcesses(context, flags);
      assertWorkspaceOwner(commonDir, state);
      fail(git(canonicalMain, "rev-parse", "HEAD") === context.mainSha && git(context.sourceWorktree, "rev-parse", "HEAD") === context.headSha, "Git drift before removal");
      fail(!git(canonicalMain, "status", "--porcelain") && !git(context.sourceWorktree, "status", "--porcelain"), "Tracked drift before removal");
      fail(JSON.stringify(remoteSnapshot(canonicalMain)) === JSON.stringify(expectedRemote), "Remote refs changed before removal");
      fail(evidence.inventory.fingerprint === preview.repository.checks.find((item) => item.id === "local_only").evidence.fingerprint, "Local-only snapshot drift before removal");
      fail(hash(fs.readFileSync(path.join(canonicalMain, "backend/data/gantt-bb.sqlite"))) ===
        preview.repository.checks.find((item) => item.id === "runtime").evidence.canonicalDatabaseSha256, "Canonical SQLite changed before removal");
      fail(JSON.stringify(read(statePath)) === JSON.stringify(state), "Task state changed before removal");
      fail(JSON.stringify(containerSnapshot(context)) === JSON.stringify(preview.repository.checks.find((item) => item.id === "task_container").evidence), "Task container changed before removal");
      const dataFailures = [...verifyLocalOnlyInventorySnapshot(evidence.inventory), ...verifyPreservedLocalOnlyInventory(evidence.inventory)];
      fail(dataFailures.length === 0, `Local-only data drift before removal: ${dataFailures.join("; ")}`);
    };
    preRemovalGuard();
    performCleanup({ repoRoot: canonicalMain, state, statePath, cleanupDecision: "yes", preRemovalGuard, processReleased: true });
    verifyProcesses(context, flags, true);
    fail(JSON.stringify(remoteSnapshot(canonicalMain)) === JSON.stringify(expectedRemote), "Remote refs changed after removal");
    evidence.postVerificationGuard = () => {
      verifyProcesses(context, flags, true);
      fail(JSON.stringify(remoteSnapshot(canonicalMain)) === JSON.stringify(expectedRemote), "Remote refs changed during post-cleanup verification");
      fail(hash(fs.readFileSync(path.join(canonicalMain, "backend/data/gantt-bb.sqlite"))) ===
        preview.repository.checks.find((item) => item.id === "runtime").evidence.canonicalDatabaseSha256, "Canonical SQLite changed during cleanup");
    };
    finalizeStandardCleanup({ commonDir, state, statePath, evidence });
    const result = { ...preview, status: "passed", disposition: "removed", deleteEligible: false,
      sourceCwdClear: true, cleanupStatus: state.cleanupStatus, previousStateDigest: hash(originalState), localOnlyFingerprint: evidence.inventory.fingerprint };
    const receiptPath = path.join(commonDir, "codex-task-pipeline", "artifacts", state.taskId, "process-cleanup-result.json");
    assertSafeLifecyclePath(commonDir, receiptPath);
    fs.writeFileSync(receiptPath, `${JSON.stringify(result, null, 2)}\n`, { flag: "wx", mode: 0o600 });
    return { ...result, receiptPath };
  }), { fresh: true });
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { console.log(JSON.stringify(runProcessCleanup(parseProcessCleanupArgs(process.argv.slice(2))))); }
  catch (error) {
    console.log(JSON.stringify({ schemaVersion: 1, status: "blocked", disposition: "blocked", deleteEligible: false,
      repository: { status: "blocked" }, blockers: [{ code: "native_cleanup", reason: error.message }], appTransition: { requirements: [] } }));
    process.exitCode = 1;
  }
}
