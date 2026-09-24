import assert from "node:assert/strict";
import { test } from "vitest";
import { inheritWorktreeTrust } from "./lib/codex-worktree-trust.mjs";

/** @param {{source?: string|null, target?: string, mismatch?: boolean, conflict?: boolean}} [options] */
function fixture({ source = "trusted", target, mismatch = false, conflict = false }: { source?: string | null; target?: string; mismatch?: boolean; conflict?: boolean } = {}) {
  /** @type {Record<string, {trust_level: string|null}>} */
  const projects: Record<string, { trust_level: string | null }> = { "/source": { trust_level: source } };
  if (target) projects["/new"] = { trust_level: target };
  /** @type {object[]} */
  const writes: object[] = [];
  let reads = 0;
  /** @type {import("./lib/codex-worktree-trust.mjs").Request} */
  const request = async (method: string, params: object) => {
    if (method === "config/read") {
      reads++;
      return {
        config: { projects },
        layers: [{ name: { type: "user", file: "/home/config.toml" }, version: "v1", config: { projects } }]
      };
    }
    assert.equal(method, "config/value/write");
    writes.push(params);
    if (conflict) throw new Error("version conflict");
    if (!mismatch) projects["/new"] = { trust_level: "trusted" };
    return { status: "ok", filePath: "/home/config.toml" };
  };
  return { request, writes, projects, get reads() { return reads; } };
}

test("trusts only the new path using a versioned write and verified read-back", async () => {
  const f = fixture();
  const result = await inheritWorktreeTrust(f.request, "/source", "/new", "/home/config.toml");
  assert.equal(result.trustStatus, "verified");
  assert.equal(f.reads, 2);
  assert.deepEqual(f.writes, [{
    keyPath: 'projects."/new".trust_level', value: "trusted",
    mergeStrategy: "replace", filePath: "/home/config.toml", expectedVersion: "v1"
  }]);
  assert.deepEqual(Object.keys(f.projects), ["/source", "/new"]);
});

test("explicit untrusted target and untrusted or missing source never write", async () => {
  for (const options of [{ target: "untrusted" }, { source: "untrusted" }, { source: null }]) {
    const f = fixture(options);
    const result = await inheritWorktreeTrust(f.request, "/source", "/new", "/home/config.toml");
    assert.equal(result.trustStatus, "skipped");
    assert.equal(f.writes.length, 0);
  }
});

test("already trusted target is idempotent", async () => {
  const f = fixture({ target: "trusted" });
  assert.equal((await inheritWorktreeTrust(f.request, "/source", "/new", "/home/config.toml")).trustStatus, "verified");
  assert.equal(f.writes.length, 0);
});

test("mismatched read-back cannot claim verified and conflict is not retried", async () => {
  const f = fixture({ mismatch: true });
  assert.equal((await inheritWorktreeTrust(f.request, "/source", "/new", "/home/config.toml")).trustStatus, "unverified");
  const conflict = fixture({ conflict: true });
  await assert.rejects(inheritWorktreeTrust(conflict.request, "/source", "/new", "/home/config.toml"), /conflict/);
  assert.equal(conflict.writes.length, 1);
});

test("missing user-layer version never permits an unguarded write", async () => {
  let writes = 0;
  /** @param {string} method */
  const request = async (method: string) => {
    if (method !== "config/read") writes++;
    return { config: { projects: { "/source": { trust_level: "trusted" } } }, layers: [] };
  };
  assert.equal((await inheritWorktreeTrust(request, "/source", "/new", "/home/config.toml")).trustStatus, "skipped");
  assert.equal(writes, 0);
});

// Execute the real config-only child boundary against temporary fixture binaries.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { prepareWorktreeTrust } from "./lib/codex-worktree-trust.mjs";

function rpcFixture(fault = "none", noOpen = false) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "gantt-trust-"));
  const home = path.join(root, "home");
  const source = path.join(root, "source");
  const target = path.join(home, "worktrees", "task", "gantt");
  const bin = path.join(root, "bin");
  for (const directory of [home, source, target, bin]) fs.mkdirSync(directory, { recursive: true });
  const configFile = path.join(home, "config.toml");
  const original = "# unchanged user-config fixture\n";
  fs.writeFileSync(configFile, original);
  fs.writeFileSync(path.join(bin, "codex"), `#!${process.execPath}
const fs = require("node:fs");
const path = require("node:path");
const home = fs.realpathSync(process.env.CODEX_HOME);
const source = fs.realpathSync(process.env.TRUST_SOURCE);
const target = fs.realpathSync(process.env.TRUST_TARGET);
const fault = process.env.TRUST_FAULT;
const projects = { [source]: { trust_level: "trusted" } };
if (fault === "unavailable") process.exit(1);
if (fault === "stalled") {
  process.on("SIGTERM", () => {});
  process.on("SIGUSR2", () => process.exit(0));
  fs.writeFileSync(path.join(home,"fixture.pid"), String(process.pid));
  setInterval(() => {}, 1000);
} else require("node:readline").createInterface({input:process.stdin}).on("line", line => {
  const msg = JSON.parse(line); if (msg.id == null) return;
  fs.appendFileSync(path.join(home,"rpc.jsonl"), JSON.stringify(msg) + "\\n");
  let result = {};
  if (msg.method === "config/read") result = {config:{projects},layers:[{name:{type:"user",file:path.join(home,"config.toml")},version:"v1"}]};
  if (msg.method === "config/value/write") {
    if (fault === "rejected") {
      process.stdout.write(JSON.stringify({id:msg.id,error:{message:"SECRET_MUST_NOT_ESCAPE"}})+"\\n"); return;
    }
    if (msg.params.expectedVersion !== "v1" || msg.params.keyPath !== 'projects.' + JSON.stringify(target) + '.trust_level') process.exit(2);
    projects[target] = {trust_level:"trusted"};
  }
  process.stdout.write(JSON.stringify({id:msg.id,result})+"\\n");
});
`, { mode: 0o755 });
  try {
    const script = `import {prepareWorktreeTrust} from ${JSON.stringify(new URL("./lib/codex-worktree-trust.mjs", import.meta.url).href)}; console.log(JSON.stringify(await prepareWorktreeTrust(process.env.TRUST_SOURCE,process.env.TRUST_TARGET,process.env.CODEX_HOME,${noOpen})));`;
    const result = spawnSync(process.execPath, ["--input-type=module", "-e", script], {
      encoding: "utf8", timeout: 20000,
      env: { ...process.env, CODEX_HOME: home, TRUST_SOURCE: source, TRUST_TARGET: target, TRUST_FAULT: fault, PATH: bin + path.delimiter + process.env.PATH },
    });
    assert.equal(result.status, 0, String(result.error ?? result.stderr));
    assert.ok(!result.stdout.includes("SECRET_MUST_NOT_ESCAPE"));
    assert.equal(fs.readFileSync(configFile, "utf8"), original);
    const log = path.join(home, "rpc.jsonl");
    const events = fs.existsSync(log) ? fs.readFileSync(log, "utf8").trim().split("\n").map(line => JSON.parse(line)) : [];
    return { receipt: JSON.parse(result.stdout), methods: events.map(event => event.method) };
  } finally {
    const pidFile = path.join(home, "fixture.pid");
    if (fs.existsSync(pidFile)) process.kill(Number(fs.readFileSync(pidFile, "utf8")), "SIGUSR2");
    fs.rmSync(root, { recursive: true, force: true });
  }
}

test("config-only subprocess verifies trust without thread or turn RPC", () => {
  const result = rpcFixture();
  assert.equal(result.receipt.trustStatus, "verified");
  assert.deepEqual(result.methods, ["initialize", "config/read", "config/value/write", "config/read"]);
});

test("RPC rejection and unavailable server return sanitized fallback without retry", () => {
  for (const fault of ["rejected", "unavailable"]) {
    const result = rpcFixture(fault);
    assert.equal(result.receipt.trustStatus, "unverified");
    assert.equal(result.methods.filter(method => method === "config/value/write").length, fault === "rejected" ? 1 : 0);
  }
});

test("no-open does not spawn config client or change the config fixture", () => {
  const result = rpcFixture("none", true);
  assert.equal(result.receipt.trustStatus, "skipped");
  assert.deepEqual(result.methods, []);
});

test("stalled owned config child cannot defeat the bounded deadline", () => {
  const result = rpcFixture("stalled");
  assert.equal(result.receipt.trustStatus, "unverified");
  assert.deepEqual(result.methods, []);
});

test("non-managed target is skipped before creating a config client", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "gantt-trust-outside-"));
  try {
    const source = path.join(root, "source");
    const target = path.join(root, "outside");
    fs.mkdirSync(source); fs.mkdirSync(target);
    assert.equal((await prepareWorktreeTrust(source, target, root, false)).trustStatus, "skipped");
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test("start persists ownership and trust receipt before actual fixture open routes", () => {
  for (const [mode, fault] of [["--open-only", "none"], ["--native-handoff", "none"], ["--open-only", "rejected"]]) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "gantt-start-trust-"));
    const repo = path.join(root, "repo");
    const fixtureHome = path.join(root, "user");
    const codexHome = path.join(fixtureHome, ".codex");
    const bin = path.join(root, "bin");
    const sourceScripts = path.dirname(fileURLToPath(import.meta.url));
    for (const directory of [repo, codexHome, bin, path.join(repo, "backend")]) fs.mkdirSync(directory, { recursive: true });
    const runGit = (args: string[], cwd = repo) => {
      const result = spawnSync("git", args, { cwd, encoding: "utf8" });
      assert.equal(result.status, 0, result.stderr);
    };
    try {
      // Only dependency symlinks and source scripts enter this disposable repository.
      fs.cpSync(sourceScripts, path.join(repo, "scripts"), {
        recursive: true, filter: (candidate) => fs.statSync(candidate).isDirectory() || candidate.endsWith(".mjs"),
      });
      fs.symlinkSync(path.resolve(sourceScripts, "../node_modules"), path.join(repo, "node_modules"), "dir");
      fs.symlinkSync(path.resolve(sourceScripts, "../backend/node_modules"), path.join(repo, "backend/node_modules"), "dir");
      runGit(["init", "-b", "main"]);
      runGit(["config", "user.name", "Trust Fixture"]);
      runGit(["config", "user.email", "fixture@example.invalid"]);
      runGit(["add", "."]);
      runGit(["commit", "-m", "fixture"]);
      const remote = path.join(root, "remote.git");
      runGit(["init", "--bare", remote]);
      runGit(["remote", "add", "origin", remote]);
      runGit(["push", "-u", "origin", "main"]);
      const configPath = path.join(codexHome, "fake-config.json");
      fs.writeFileSync(configPath, JSON.stringify({ projects: { [fs.realpathSync(repo)]: { trust_level: "trusted" } }, untouched: "sentinel" }));
      const fake = `#!${process.execPath}
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const home = fs.realpathSync(process.env.CODEX_HOME);
const source = fs.realpathSync(process.env.TRUST_SOURCE);
const configFile = path.join(home,"fake-config.json");
const log = event => fs.appendFileSync(path.join(home,"events.jsonl"),JSON.stringify(event)+"\\n");
const readState = () => {
  const dir = path.join(source,".git","codex-task-pipeline","tasks");
  const files = fs.readdirSync(dir).filter(name => name.endsWith(".json"));
  assert.equal(files.length,1);
  return JSON.parse(fs.readFileSync(path.join(dir,files[0])));
};
if (process.argv[2] === "app") {
  const state = readState();
  assert.equal(state.trustStatus, process.env.TRUST_FAULT === "none" ? "verified" : "unverified");
  assert.equal(fs.realpathSync(state.worktreePath), fs.realpathSync(process.argv[3]));
  const events = fs.readFileSync(path.join(source,".git","codex-task-pipeline","history","events.ndjson"),"utf8").trim().split("\\n").map(line=>JSON.parse(line));
  assert.equal(events.at(-1).eventName,"CODEX_WORKTREE_TRUST");
  log({method:"open",trustStatus:state.trustStatus,worktreePath:state.worktreePath});
} else require("node:readline").createInterface({input:process.stdin}).on("line",line=>{
  const msg=JSON.parse(line); if(msg.id==null) return;
  log({method:msg.method});
  const config=JSON.parse(fs.readFileSync(configFile)); let result={};
  if(msg.method==="config/read") result={config,layers:[{name:{type:"user",file:path.join(home,"config.toml")},version:"v1"}]};
  if(msg.method==="config/value/write") {
    const state=readState();
    assert.equal(state.trustStatus,"pending");
    assert.equal(state.originRepoRoot,source);
    assert.equal(msg.params.expectedVersion,"v1");
    const target=JSON.parse(msg.params.keyPath.slice(9,-12));
    assert.equal(target,fs.realpathSync(state.worktreePath));
    if(process.env.TRUST_FAULT==="rejected") {
      process.stdout.write(JSON.stringify({id:msg.id,error:{message:"fixture rejection"}})+"\\n"); return;
    }
    config.projects[target]={trust_level:"trusted"};
    fs.writeFileSync(configFile,JSON.stringify(config));
  }
  process.stdout.write(JSON.stringify({id:msg.id,result})+"\\n");
});
`;
      fs.writeFileSync(path.join(bin, "codex"), fake, { mode: 0o755 });
      fs.writeFileSync(path.join(bin, "open"), `#!${process.execPath}
require("node:fs").appendFileSync(require("node:path").join(process.env.CODEX_HOME,"deep-links.jsonl"),JSON.stringify(process.argv.slice(2))+"\\n");
`, { mode: 0o755 });
      const result = spawnSync(process.execPath, ["scripts/worktree-start.mjs", "--title", "Trust fixture", mode, "--no-copy-main-db"], {
        cwd: repo, encoding: "utf8", timeout: 20000,
        env: { ...process.env, HOME: fixtureHome, CODEX_HOME: codexHome, TRUST_SOURCE: repo, TRUST_FAULT: fault, STARTER_NO_OPEN: "0", PATH: bin + path.delimiter + process.env.PATH },
      });
      assert.equal(result.status, 0, String(result.error ?? result.stderr));
      const payload = JSON.parse(result.stdout.slice(result.stdout.lastIndexOf("\n{") + 1));
      assert.equal(payload.trustStatus, fault === "none" ? "verified" : "unverified");
      assert.equal(payload.workspaceOpened, true);
      assert.equal(payload.nativeHandoffRequired, mode === "--native-handoff");
      assert.equal(payload.composerPrefilled, false);
      assert.equal(payload.threadCreated, false);
      assert.equal(payload.turnStarted, false);
      assert.equal(payload.dbBootstrap.reason, "disabled_by_flag");
      assert.ok(!payload.openCommand.includes("prompt="));
      const events = fs.readFileSync(path.join(codexHome, "events.jsonl"), "utf8").trim().split("\n").map(line => JSON.parse(line));
      assert.deepEqual(events.map(event => event.method), fault === "none"
        ? ["initialize", "config/read", "config/value/write", "config/read", "open"]
        : ["initialize", "config/read", "config/value/write", "open"]);
      const state = JSON.parse(fs.readFileSync(payload.statePath, "utf8"));
      assert.equal(state.trustStatus, payload.trustStatus);
      assert.equal(state.openOnly, mode === "--open-only");
      assert.equal(state.nativeHandoffRequested, mode === "--native-handoff");
      const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
      assert.equal(config.untouched, "sentinel");
      assert.deepEqual(Object.keys(config.projects), fault === "none" ? [fs.realpathSync(repo), fs.realpathSync(payload.worktreePath)] : [fs.realpathSync(repo)]);
      const links = path.join(codexHome, "deep-links.jsonl");
      if (fs.existsSync(links)) assert.ok(!fs.readFileSync(links, "utf8").includes("prompt="));
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  }
});
