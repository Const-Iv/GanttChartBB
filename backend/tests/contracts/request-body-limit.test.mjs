import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);

const dbPath = path.resolve(process.cwd(), "tmp", `qa-request-body-limit-${Date.now()}.sqlite`);
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
process.env.DB_PATH = dbPath;
process.env.FRONTEND_ORIGIN = "*";

const { createProject, initDb } = require("../../src/db");
const { createApp } = require("../../src/index");

let server;
let baseUrl = "";

before(() => {
  initDb();
  createProject("qa-large-workspace", {
    name: "Large workspace",
    startDate: new Date("2026-05-06T00:00:00.000Z"),
  });
  const app = createApp();
  server = app.listen(0);
  const address = server.address();
  assert(address && typeof address === "object" && typeof address.port === "number");
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(() => {
  if (server) {
    server.close();
  }
  if (fs.existsSync(dbPath)) {
    fs.unlinkSync(dbPath);
  }
});

describe("API request body limits", () => {
  it("accepts large workspace restore JSON before validating payload shape", async () => {
    const response = await fetch(`${baseUrl}/api/state/restore-workspace?projectId=qa-large-workspace`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        payload: {
          oversizedFixture: "x".repeat(12 * 1024 * 1024),
        },
      }),
    });

    const body = await response.json();

    assert.equal(response.status, 400);
    assert.equal(body.error, "Invalid workspace payload.");
  });

  it("preflights a large raw workspace with an exact size and SHA-256 before any write", async () => {
    const rawText = JSON.stringify({
      version: 2,
      state: {
        projectName: "Imported workspace",
        projectStartDate: "2026-05-06T00:00:00.000Z",
        tasksData: [],
        groups: [],
        roles: [],
        taskTypes: [],
        workNorms: [],
        epicTemplates: [],
        resources: [],
        resourceRates: [],
        resourceLoads: [],
        resourcePayments: [],
        serviceExpenses: [],
        assignments: [],
        resourceCalendars: [],
        reportingPeriods: [],
        weeklyProfile: null,
        weeklyReportHistory: [],
        weeklyReportLineConfig: [],
        oversizedFixture: "x".repeat(12 * 1024 * 1024),
      },
      viewState: null,
      scenarios: [],
      planBaselines: [],
      periodPlanVersions: [],
    });
    const expectedHash = crypto.createHash("sha256").update(rawText).digest("hex");

    const response = await fetch(`${baseUrl}/gant/api/workspace-import?projectId=qa-large-workspace`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Workspace-Import-Mode": "preflight",
      },
      body: rawText,
    });
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.mode, "preflight");
    assert.equal(body.sourceHash, expectedHash);
    assert.equal(body.sizeBytes, Buffer.byteLength(rawText));
    assert.equal(body.manifest.projectName, "Imported workspace");
    assert.equal(body.manifest.taskCount, 0);
  });

  it("rejects a changed hash without writing, then applies the exact preflighted payload", async () => {
    const rawText = JSON.stringify({
      projectName: "Imported workspace",
      projectStartDate: "2026-05-06T00:00:00.000Z",
      tasksData: [],
      groups: [],
      roles: [],
      taskTypes: [],
      workNorms: [],
      epicTemplates: [],
      resources: [],
      resourceRates: [],
      resourceLoads: [],
      resourcePayments: [],
      serviceExpenses: [],
      assignments: [],
      resourceCalendars: [],
      reportingPeriods: [],
      weeklyProfile: null,
      weeklyReportHistory: [],
      weeklyReportLineConfig: [],
    });
    const expectedHash = crypto.createHash("sha256").update(rawText).digest("hex");
    const stateBefore = await (await fetch(`${baseUrl}/api/state?projectId=qa-large-workspace`)).json();

    const mismatchResponse = await fetch(`${baseUrl}/api/workspace-import?projectId=qa-large-workspace`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Workspace-Import-Mode": "apply",
        "X-Workspace-Source-Sha256": "0".repeat(64),
      },
      body: rawText,
    });
    const mismatchBody = await mismatchResponse.json();
    const stateAfterMismatch = await (await fetch(`${baseUrl}/api/state?projectId=qa-large-workspace`)).json();

    assert.equal(mismatchResponse.status, 409);
    assert.match(mismatchBody.error, /hash changed after preflight/);
    assert.deepEqual(stateAfterMismatch.revision, stateBefore.revision);

    const applyResponse = await fetch(`${baseUrl}/api/workspace-import?projectId=qa-large-workspace`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Workspace-Import-Mode": "apply",
        "X-Workspace-Source-Sha256": expectedHash,
      },
      body: rawText,
    });
    const applyBody = await applyResponse.json();
    const restored = await (await fetch(`${baseUrl}/api/state?projectId=qa-large-workspace`)).json();

    assert.equal(applyResponse.status, 200);
    assert.equal(applyBody.mode, "apply");
    assert.equal(applyBody.sourceHash, expectedHash);
    assert.equal(restored.state.projectName, "Large workspace");
  });
});
