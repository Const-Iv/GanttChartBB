#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { allocateLocalPort, bootstrapFreshDb } from "./qa-e2e-isolated.mjs";
import { buildLocalQaAuthEnv, QA_AUTH_USERNAME, QA_AUTH_PASSWORD } from "./qa-auth-fixture.mjs";
import { createCedarProject, summarizeCedar, DEMO_AS_OF } from "../tests/fixtures/period-planning-demo/cedar.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const asOfArgument = process.argv.indexOf("--as-of");
const asOf = asOfArgument < 0 ? DEMO_AS_OF : process.argv[asOfArgument + 1];
if (!["2026-10-12", "2026-10-14", "2026-11-11"].includes(asOf)) throw new Error("Supported Cedar checkpoints: 2026-10-12, 2026-10-14, 2026-11-11");
const session = path.join(root, "tmp/period-planning-demo/sessions", new Date().toISOString().replace(/[:.]/g, "-"));
fs.mkdirSync(session, { recursive: true });
const dbPath = path.join(session, "cedar.sqlite");
if (fs.existsSync(dbPath)) throw new Error("Cedar session already exists; refusing to replace its data");
bootstrapFreshDb({ repoRoot: root, targetDbPath: dbPath });
const frontendPort = await allocateLocalPort();
const backendPort = await allocateLocalPort();
const baseURL = `http://127.0.0.1:${frontendPort}`;
const backendURL = `http://127.0.0.1:${backendPort}`;
const authEnv = buildLocalQaAuthEnv(baseURL);
const environment = { ...process.env, ...authEnv, DB_PATH: dbPath, BACKEND_HOST: "127.0.0.1", PORT: String(backendPort),
  NEXT_PUBLIC_API_URL: backendURL, NEXT_QA_DIST_DIR: `tmp/qa-next-runs/preview-cedar-${frontendPort}` };
const children = [];
const launch = (args, cwd, logName) => {
  const log = fs.openSync(path.join(session, logName), "a");
  const child = spawn(process.execPath, args, { cwd, env: environment, stdio: ["ignore", log, log] });
  fs.closeSync(log);
  children.push(child);
  return child;
};
let stopping = false;
const stop = () => { if (stopping) return; stopping = true; for (const child of children) child.kill("SIGTERM"); };
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
const ready = async url => {
  for (let attempt = 0; attempt < 120; attempt++) {
    try { if ((await fetch(url)).ok) return; } catch { /* Startup only; no writes are retried. */ }
    if (children.some(child => child.exitCode !== null)) throw new Error(`Demo child exited; inspect ${session}`);
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  throw new Error(`Demo startup timeout: ${url}`);
};
try {
  launch(["src/index.js"], path.join(root, "backend"), "backend.log");
  await ready(`${backendURL}/api/health`);
  const login = await fetch(`${backendURL}/api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: QA_AUTH_USERNAME, password: QA_AUTH_PASSWORD }) });
  if (!login.ok) throw new Error(`Demo login failed: ${login.status}`);
  const cookie = login.headers.getSetCookie().map(value => value.split(";")[0]).join("; ");
  const api = async (route, method = "GET", body) => {
    const response = await fetch(`${backendURL}/api/${route}`, { method, headers: { "Content-Type": "application/json", Cookie: cookie },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    if (!response.ok) throw new Error(`${method} ${route}: ${response.status} ${await response.text()}`);
    return response.json();
  };
  const projectId = "cedar-demo";
  const state = createCedarProject(asOf);
  await api("projects", "POST", { id: projectId, name: state.projectName, startDate: state.projectStartDate });
  const initial = await api(`state?projectId=${projectId}`);
  await api(`state?projectId=${projectId}`, "PUT", { state, viewState: initial.viewState });
  const readback = await api(`state?projectId=${projectId}`);
  if (readback.state.tasksData.length !== state.tasksData.length || readback.state.resources.length !== 4) throw new Error("Demo read-back mismatch");
  fs.writeFileSync(path.join(session, "source.json"), JSON.stringify(readback, null, 2));
  fs.writeFileSync(path.join(session, "summary.json"), JSON.stringify(summarizeCedar(state), null, 2));
  launch(["node_modules/next/dist/bin/next", "dev", ".", "--hostname", "127.0.0.1", "--port", String(frontendPort)], root, "frontend.log");
  await ready(`${baseURL}/gant/`);
  const manifest = { projectId, baseURL, backendURL, dbPath, session, url: `${baseURL}/gant/p/${projectId}/?tab=planning`,
    pids: children.map(child => child.pid), launcherPid: process.pid, asOf };
  fs.writeFileSync(path.join(session, "session.json"), JSON.stringify(manifest, null, 2));
  console.log(JSON.stringify(manifest));
  for (const child of children) child.on("exit", () => stop());
} catch (error) { stop(); console.error(error.message); process.exitCode = 1; }
