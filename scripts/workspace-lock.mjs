import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const alive = (pid) => {
  try { process.kill(pid, 0); return true; }
  catch (error) { return error.code !== "ESRCH"; }
};

// Check each lifecycle-owned component without following symlinks. System
// aliases above the Git common directory are not lifecycle-owned paths.
export const assertSafeLifecyclePath = (commonDir, target, expected = "file") => {
  const root = path.resolve(commonDir);
  const relative = path.relative(root, path.resolve(target));
  if (relative.startsWith(`..${path.sep}`) || relative === ".." || path.isAbsolute(relative)) throw new Error("Lifecycle path escapes Git common directory.");
  const parts = relative ? relative.split(path.sep) : [];
  let current = root;
  for (let index = 0; index <= parts.length; index += 1) {
    if (index) current = path.join(current, parts[index - 1]);
    let stat;
    try { stat = fs.lstatSync(current); }
    catch (error) { if (error.code === "ENOENT") return; throw error; }
    if (stat.isSymbolicLink()) throw new Error("Unsafe symlink in lifecycle path; preserve it without following or removing it.");
    const directory = index < parts.length || expected === "directory";
    if (directory ? !stat.isDirectory() : !stat.isFile()) throw new Error("Unsupported lifecycle path type; preserve the workspace.");
  }
};

export const assertSafeTaskStatePath = (statePath) => {
  const parent = path.dirname(statePath);
  const commonDir = path.basename(parent) === "tasks" ? path.dirname(path.dirname(parent)) : parent;
  assertSafeLifecyclePath(commonDir, statePath);
};

export const assertSafeTaskStateDirectory = (tasksDir) =>
  assertSafeLifecyclePath(path.dirname(path.dirname(tasksDir)), tasksDir, "directory");

// A live or unknown owner is never displaced by elapsed time. Children inherit
// an unguessable capability so nested conveyor commands retain the same lock.
export const acquireLifecycleLock = (commonDir, name) => {
  if (!/^[a-zA-Z0-9_-]+$/.test(name)) throw new Error("Invalid lifecycle lock identity.");
  const lockPath = path.join(commonDir, "codex-task-pipeline", "locks", `${name}.lock`);
  const envKey = `GANTT_LOCK_${name.replaceAll("-", "_")}`;
  const previous = process.env[envKey];
  assertSafeLifecyclePath(commonDir, lockPath);
  fs.mkdirSync(path.dirname(lockPath), { recursive: true });
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      assertSafeLifecyclePath(commonDir, lockPath);
      const token = crypto.randomUUID();
      fs.writeFileSync(lockPath, JSON.stringify({ pid: process.pid, token }), { flag: "wx", mode: 0o600 });
      process.env[envKey] = token;
      let released = false;
      const release = () => {
        if (released) return;
        assertSafeLifecyclePath(commonDir, lockPath);
        const owner = JSON.parse(fs.readFileSync(lockPath, "utf8"));
        if (owner.pid !== process.pid || owner.token !== token) throw new Error("Lifecycle lock ownership changed.");
        fs.unlinkSync(lockPath);
        released = true;
        process.removeListener("exit", release);
        if (previous === undefined) delete process.env[envKey];
        else process.env[envKey] = previous;
      };
      // Native CLIs use process.exit for decision gates as well as errors.
      process.once("exit", release);
      return release;
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      let raw;
      assertSafeLifecyclePath(commonDir, lockPath);
      try { raw = fs.readFileSync(lockPath, "utf8"); }
      catch (readError) { if (readError.code === "ENOENT") continue; throw readError; }
      const owner = JSON.parse(raw);
      if (!Number.isInteger(owner.pid) || owner.pid <= 0) throw new Error("Unknown lifecycle lock owner; preserve the workspace.");
      if (alive(owner.pid)) {
        if (typeof owner.token === "string" && previous === owner.token) return () => {};
        throw new Error(`Workspace lifecycle is busy (${name}); wait for the active command.`);
      }
      const recovery = `${lockPath}.recovery-${crypto.createHash("sha256").update(raw).digest("hex")}`;
      assertSafeLifecyclePath(commonDir, recovery);
      fs.writeFileSync(recovery, JSON.stringify({ pid: process.pid }), { flag: "wx", mode: 0o600 });
      try {
        assertSafeLifecyclePath(commonDir, lockPath);
        if (fs.readFileSync(lockPath, "utf8") !== raw) throw new Error("Lifecycle lock owner changed during recovery.");
        fs.unlinkSync(lockPath);
      } finally { assertSafeLifecyclePath(commonDir, recovery); fs.unlinkSync(recovery); }
    }
  }
  throw new Error("Lifecycle lock changed during acquisition; retry later.");
};

export const acquireWorkspaceLock = (commonDir, state) =>
  acquireLifecycleLock(commonDir, `workspace-${state.workspaceId ?? state.taskId}`);
