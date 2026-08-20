import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const require = createRequire(import.meta.url);

const dbPath = path.resolve(process.cwd(), "tmp", `qa-request-body-limit-${Date.now()}.sqlite`);
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
process.env.DB_PATH = dbPath;
process.env.FRONTEND_ORIGIN = "*";

const {
  applyProjectChanges,
  createProject,
  getProjectStateMetadata,
  initDb,
  loadProjectState,
  saveProjectState,
} = require("../../src/db");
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

  it("preflights and applies gzip workspace bytes using the decompressed source hash", async () => {
    const rawText = JSON.stringify({
      version: 2,
      state: {
        projectName: "Compressed import",
        projectStartDate: "2026-07-01T00:00:00.000Z",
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
        oversizedFixture: "x".repeat(2 * 1024 * 1024),
      },
      viewState: null,
      scenarios: [],
      planBaselines: [],
      periodPlanVersions: [],
    });
    const compressedBody = zlib.gzipSync(rawText);
    const expectedHash = crypto.createHash("sha256").update(rawText).digest("hex");
    const stateBefore = await (await fetch(`${baseUrl}/api/state?projectId=qa-large-workspace`)).json();

    const preflightResponse = await fetch(`${baseUrl}/gant/api/workspace-import?projectId=qa-large-workspace`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Content-Encoding": "gzip",
        "X-Workspace-Import-Mode": "preflight",
      },
      body: compressedBody,
    });
    const preflightBody = await preflightResponse.json();
    const stateAfterPreflight = await (await fetch(`${baseUrl}/api/state?projectId=qa-large-workspace`)).json();

    assert.equal(preflightResponse.status, 200);
    assert.equal(preflightBody.mode, "preflight");
    assert.equal(preflightBody.sourceHash, expectedHash);
    assert.equal(preflightBody.sizeBytes, Buffer.byteLength(rawText));
    assert.equal(preflightBody.manifest.projectName, "Compressed import");
    assert.equal(preflightBody.manifest.taskCount, 0);
    assert.deepEqual(stateAfterPreflight.revision, stateBefore.revision);

    const applyResponse = await fetch(`${baseUrl}/api/workspace-import?projectId=qa-large-workspace`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Content-Encoding": "gzip",
        "X-Workspace-Import-Mode": "apply",
        "X-Workspace-Source-Sha256": expectedHash,
      },
      body: compressedBody,
    });
    const applyBody = await applyResponse.json();
    const stateAfterApply = await (await fetch(`${baseUrl}/api/state?projectId=qa-large-workspace`)).json();

    assert.equal(applyResponse.status, 200);
    assert.equal(applyBody.mode, "apply");
    assert.equal(applyBody.sourceHash, expectedHash);
    assert.equal(applyBody.manifest.projectName, "Compressed import");
    assert.equal(stateAfterApply.state.projectStartDate, "2026-07-01T00:00:00.000Z");
    assert.ok(stateAfterApply.revision.projectRevision > stateBefore.revision.projectRevision);
  });

  it("applies a workspace while preserving the target project's reversible import history", async () => {
    const projectId = "qa-protected-import-history";
    const existingState = {
      projectName: "Protected import history",
      projectStartDate: "2026-06-01T00:00:00.000Z",
      tasksData: [],
      groups: [],
      roles: [],
      taskTypes: [],
      workNorms: [],
      epicTemplates: [],
      resources: [],
      resourceRates: [],
      resourceLoads: [],
      resourcePayments: [{
        id: "payment-existing",
        resourceId: "resource-existing",
        date: "2026-06-01T00:00:00.000Z",
        amount: 10,
      }],
      serviceExpenses: [],
      assignments: [],
      resourceCalendars: [],
      reportingPeriods: [],
      weeklyProfile: null,
      weeklyReportHistory: [],
      weeklyReportLineConfig: [],
      importHistory: [],
    };
    saveProjectState(existingState, projectId);
    applyProjectChanges({
      write: {
        changeId: "apply-protected-payment",
        baseProjectRevision: getProjectStateMetadata(projectId).projectRevision,
      },
      project: {
        name: existingState.projectName,
        startDate: existingState.projectStartDate,
      },
      changes: {
        resourcePayments: {
          upsert: [{ ...existingState.resourcePayments[0], amount: 20 }],
        },
      },
      importOperation: {
        type: "apply",
        kind: "payment-csv",
        entry: {
          id: "protected-payment-import",
          kind: "payment-csv",
          importedAt: "2026-06-02T00:00:00.000Z",
          sourceHash: null,
          sourceFileName: "payments.csv",
          previewHours: null,
          actualHours: null,
          previewAccruedAmount: null,
          actualAccruedAmount: null,
          previewPaidAmount: 20,
          actualPaidAmount: 20,
        },
      },
    }, projectId);
    const protectedHistoryBefore = loadProjectState(projectId).importHistory;
    assert.equal(protectedHistoryBefore[0]?.rollbackAvailable, true);

    const rawText = JSON.stringify({
      version: 3,
      state: {
        ...existingState,
        projectName: "Imported workspace",
        projectStartDate: "2026-07-01T00:00:00.000Z",
        resourcePayments: [],
        importHistory: [],
      },
      viewState: null,
      scenarios: [],
      planBaselines: [],
      periodPlanVersions: [],
      pmPlanVersions: [],
      pmPlanCorrectAssignments: [],
      pmPlanDeletionBackups: [],
      taskCompletionEvents: [],
    });
    const compressedBody = zlib.gzipSync(rawText);
    const expectedHash = crypto.createHash("sha256").update(rawText).digest("hex");

    const preflightResponse = await fetch(`${baseUrl}/gant/api/workspace-import?projectId=${projectId}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Content-Encoding": "gzip",
        "X-Workspace-Import-Mode": "preflight",
      },
      body: compressedBody,
    });
    const applyResponse = await fetch(`${baseUrl}/gant/api/workspace-import?projectId=${projectId}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Content-Encoding": "gzip",
        "X-Workspace-Import-Mode": "apply",
        "X-Workspace-Source-Sha256": expectedHash,
      },
      body: compressedBody,
    });
    const applyBody = await applyResponse.json();
    const restoredState = loadProjectState(projectId);

    assert.equal(preflightResponse.status, 200);
    assert.equal(applyResponse.status, 200);
    assert.equal(applyBody.mode, "apply");
    assert.equal(restoredState.projectStartDate, "2026-07-01T00:00:00.000Z");
    assert.deepEqual(restoredState.importHistory, protectedHistoryBefore);
  });

  it("rejects a corrupt gzip workspace without writing", async () => {
    const stateBefore = await (await fetch(`${baseUrl}/api/state?projectId=qa-large-workspace`)).json();
    const invalidBodies = [
      {
        route: "/api/workspace-import",
        body: Buffer.from("not-a-gzip-workspace"),
      },
      {
        route: "/gant/api/workspace-import",
        body: zlib.gzipSync('{"version":2}').subarray(0, -8),
      },
    ];

    for (const fixture of invalidBodies) {
      const response = await fetch(`${baseUrl}${fixture.route}?projectId=qa-large-workspace`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Content-Encoding": "gzip",
          "X-Workspace-Import-Mode": "preflight",
        },
        body: fixture.body,
      });
      const body = await response.json();

      assert.equal(response.status, 400);
      assert.match(response.headers.get("content-type"), /^application\/json/u);
      assert.deepEqual(body, { error: "Workspace import body could not be decoded." });
    }
    const stateAfter = await (await fetch(`${baseUrl}/api/state?projectId=qa-large-workspace`)).json();

    assert.deepEqual(stateAfter.revision, stateBefore.revision);
  });

  it("rejects malformed raw workspace JSON without writing", async () => {
    const stateBefore = await (await fetch(`${baseUrl}/api/state?projectId=qa-large-workspace`)).json();

    const response = await fetch(`${baseUrl}/api/workspace-import?projectId=qa-large-workspace`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Workspace-Import-Mode": "preflight",
      },
      body: '{"version":',
    });
    const body = await response.json();
    const stateAfter = await (await fetch(`${baseUrl}/api/state?projectId=qa-large-workspace`)).json();

    assert.equal(response.status, 400);
    assert.match(response.headers.get("content-type"), /^application\/json/u);
    assert.deepEqual(body, { error: "Workspace import is not valid JSON." });
    assert.deepEqual(stateAfter.revision, stateBefore.revision);
  });
});
