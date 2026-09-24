// @ts-check

import { spawn } from "node:child_process";
import { realpath } from "node:fs/promises";
import path from "node:path";
import { createInterface } from "node:readline";

/** @typedef {{trustStatus: "verified"|"skipped"|"unverified", trustDiagnostics: string}} TrustResult */
/** @typedef {{ config?: { projects?: Record<string, { trust_level?: unknown }> }, layers?: Array<{ name?: { type?: string, file?: string }, disabledReason?: unknown, version?: string }> }} ConfigResult */
/** @typedef {(method: string, params: object) => Promise<ConfigResult>} Request */

/**
 * Transfer only exact source trust; never overwrite an explicit denial.
 * @param {Request} request
 * @param {string} source
 * @param {string} target
 * @param {string} configFile
 * @returns {Promise<TrustResult>}
 */
export async function inheritWorktreeTrust(request, source, target, configFile) {
  const before = await request("config/read", { includeLayers: true });
  const projects = before.config?.projects;
  const targetTrust = projects?.[target]?.trust_level;
  if (targetTrust === "trusted") {
    return { trustStatus: "verified", trustDiagnostics: "Exact worktree is already trusted." };
  }
  if (targetTrust != null || projects?.[source]?.trust_level !== "trusted") {
    return { trustStatus: "skipped", trustDiagnostics: "Source is not trusted or target has an explicit trust decision; use the normal Codex folder prompt." };
  }
  const layer = before.layers?.find(
    (entry) => entry.name?.type === "user" && entry.name.file === configFile && !entry.disabledReason
  );
  if (typeof layer?.version !== "string" || !layer.version) {
    return { trustStatus: "skipped", trustDiagnostics: "User config version unavailable; no trust write attempted." };
  }
  await request("config/value/write", {
    keyPath: `projects.${JSON.stringify(target)}.trust_level`,
    value: "trusted", mergeStrategy: "replace",
    filePath: configFile, expectedVersion: layer.version
  });
  const after = await request("config/read", { includeLayers: false });
  return after.config?.projects?.[target]?.trust_level === "trusted"
    ? { trustStatus: "verified", trustDiagnostics: "Exact worktree trust saved and verified before opening." }
    : { trustStatus: "unverified", trustDiagnostics: "Trust write was not confirmed by config read-back; no retry." };
}

/**
 * Documented config RPC only, never thread/turn submission. Do not expose stderr or
 * raw RPC errors: configuration may contain secrets.
 * @param {string} codexHome
 */
function configClient(codexHome) {
  const child = spawn("codex", ["app-server", "--listen", "stdio://"], {
    cwd: codexHome, env: { ...process.env, CODEX_HOME: codexHome },
    stdio: ["pipe", "pipe", "ignore"]
  });
  /** @type {Map<number, {resolve: (value: ConfigResult) => void, reject: (error: Error) => void}>} */
  const pending = new Map();
  let nextId = 0;
  let stopped = false;
  const fail = () => {
    stopped = true;
    for (const item of pending.values()) item.reject(new Error("Codex config RPC unavailable."));
    pending.clear();
  };
  child.on("error", fail);
  child.on("exit", fail);
  child.stdin.on("error", fail);
  const lines = createInterface({ input: child.stdout });
  lines.on("line", (line) => {
    let message;
    try { message = JSON.parse(line); } catch { fail(); return; }
    const item = pending.get(message.id);
    if (!item) return;
    pending.delete(message.id);
    if (message.error) item.reject(new Error("Codex config RPC rejected the operation."));
    else item.resolve(message.result);
  });
  // One bounded deadline for initialization, read, write and read-back; no retries.
  const timer = setTimeout(() => { fail(); child.kill("SIGTERM"); }, 10000);
  /** @type {Request} */
  const request = (method, params) => new Promise((resolve, reject) => {
    if (stopped) { reject(new Error("Codex config RPC stopped.")); return; }
    const id = ++nextId;
    pending.set(id, { resolve, reject });
    child.stdin.write(JSON.stringify({ id, method, params }) + "\n");
  });
  return {
    request,
    initialized() { child.stdin.write(JSON.stringify({ method: "initialized" }) + "\n"); },
    close() {
      clearTimeout(timer);
      fail();
      lines.close();
      child.stdin.destroy();
      child.stdout.destroy();
      child.kill("SIGTERM");
      // This owned config-only child must not hold the caller open if shutdown stalls.
      // No thread/turn has been started; do not escalate to SIGKILL.
      child.unref();
    }
  };
}

/**
 * For the worktree just created by task:start, before its first open attempt.
 * @param {string} source
 * @param {string} target
 * @param {string} codexHome
 * @param {boolean} noOpen
 * @returns {Promise<TrustResult>}
 */
export async function prepareWorktreeTrust(source, target, codexHome, noOpen) {
  if (noOpen) return { trustStatus: "skipped", trustDiagnostics: "Auto-open disabled; config untouched." };
  let client;
  try {
    const home = await realpath(codexHome);
    const sourcePath = await realpath(source);
    const targetPath = await realpath(target);
    const relative = path.relative(path.join(home, "worktrees"), targetPath);
    if (relative.startsWith("..") || path.isAbsolute(relative) || relative.split(path.sep).length !== 2 || sourcePath === targetPath) {
      return { trustStatus: "skipped", trustDiagnostics: "Target is not a distinct managed worktree path." };
    }
    client = configClient(home);
    await client.request("initialize", { clientInfo: { name: "ganttbb_worktree_trust", version: "1.0.0" } });
    client.initialized();
    return await inheritWorktreeTrust(client.request, sourcePath, targetPath, path.join(home, "config.toml"));
  } catch {
    return { trustStatus: "unverified", trustDiagnostics: "Codex trust preparation unavailable or rejected; use the normal folder prompt. No automatic retry." };
  } finally {
    client?.close();
  }
}
