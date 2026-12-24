import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const directory = await fs.mkdtemp(path.join(os.tmpdir(), "gantt-diag-perf-"));
process.env.DB_PATH = path.join(directory, "fixture.sqlite");
const db = require("../backend/src/db");
const { createApp } = require("../backend/src/index");
const { createDiagnosticStore } = require("../backend/src/diagnostics/store");
const projectId = "qa-diagnostic-performance";
const authService = { enabled: true, login() {}, logout() {}, session() {}, requireSession(req, _res, next) {
  req.auth = { username: "qa-fixture", access: { kind: "full" } }; next();
} };
const fixtureTasks = process.argv.includes("--small") ? 30 : 3000;
let revision;
let index = 0;
const samples = { disabled: [], enabled: [], unavailable: [] };
const p95 = values => [...values].sort((a, b) => a - b)[Math.ceil(values.length * 0.95) - 1];
try {
  db.initDb();
  db.saveProjectState({ projectName: "QA performance", projectStartDate: "2026-11-18",
    groups: [{ id: "qa-group", name: "QA", color: "#cccccc", isCollapsed: false, order: 0 }], roles: [], resources: [],
    tasksData: Array.from({ length: fixtureTasks }, (_, index) => ({ id: `qa-${index}`, name: `QA ${index}`, duration: 1,
      status: "todo", groupId: "qa-group", level: 0, order: index, progress: 0, dependencies: [] })),
  }, projectId);
  revision = db.getProjectStateMetadata(projectId).projectRevision;
  for (const mode of ["disabled", "enabled", "unavailable", "enabled", "disabled", "unavailable"]) {
    const store = createDiagnosticStore({ directory: mode === "disabled" ? null : path.join(directory, mode), minFreeBytes: 0,
      ...(mode === "unavailable" ? { statfs: async () => { throw new Error("QA simulated unavailable disk"); } } : {}) });
    const server = createApp({ authService, diagnosticStore: store }).listen(0, "127.0.0.1");
    await new Promise(resolve => server.once("listening", resolve));
    try {
      for (let iteration = 0; iteration < 120; iteration++) {
        const payload = JSON.stringify({ write: { changeId: `qa-perf-${++index}`, baseProjectRevision: revision },
          project: { name: `QA ${index}`, startDate: "2026-11-18" }, changes: {} });
        const started = performance.now();
        const response = await fetch(`http://127.0.0.1:${server.address().port}/api/state?projectId=${projectId}`, {
          method: "PATCH", headers: { "Content-Type": "application/json" }, body: payload,
        });
        const acknowledgment = await response.json();
        assert.equal(response.status, 200);
        revision = acknowledgment.projectRevision;
        if (iteration >= 20) samples[mode].push(performance.now() - started);
        if (iteration % 24 === 0) await store.flush();
      }
    } finally { await new Promise(resolve => server.close(resolve)); await store.close(); }
  }
  const result = { fixtureTasks, samplesPerMode: 200, baselineP95Ms: p95(samples.disabled),
    enabledP95Ms: p95(samples.enabled), unavailableP95Ms: p95(samples.unavailable) };
  const allowedIncreaseMs = Math.max(5, result.baselineP95Ms * 0.05);
  assert.ok(result.enabledP95Ms - result.baselineP95Ms <= allowedIncreaseMs, JSON.stringify(result));
  assert.ok(result.unavailableP95Ms - result.baselineP95Ms <= allowedIncreaseMs, JSON.stringify(result));
  console.log(JSON.stringify({ ...result, allowedIncreaseMs, pass: true }, null, 2));
} finally { await fs.rm(directory, { recursive: true, force: true }); }
