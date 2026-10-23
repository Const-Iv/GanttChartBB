import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const require = createRequire(import.meta.url);
const dbPath = path.resolve(process.cwd(), "tmp", `qa-planning-optimization-${Date.now()}.sqlite`);
process.env.DB_PATH = dbPath;
process.env.FRONTEND_ORIGIN = "*";

const {
  initDb,
  saveProjectState,
  getProjectStateMetadata,
  listScenarios,
  getPlanningOptimizationRun,
  savePlanningOptimizationCheckpoint,
  releasePlanningOptimizationWriter,
} = require("../../src/db");
const { createApp } = require("../../src/index");

const projectId = "planning-project";
const runId = "planning-run-1";
let server;
let baseUrl;

const baseState = {
  projectName: "Planning optimization QA",
  projectStartDate: "2026-08-24T00:00:00.000Z",
  tasksData: [], groups: [], roles: [], taskTypes: [], workNorms: [], epicTemplates: [],
  resources: [], resourceRates: [], resourceLoads: [], resourcePayments: [], serviceExpenses: [],
  assignments: [], resourceCalendars: [], reportingPeriods: [], weeklyProfile: null,
  weeklyReportHistory: [], weeklyReportLineConfig: [],
};

const buildCheckpointInput = ({
  projectRevision,
  runId: checkpointRunId = runId,
  writerId = "writer-a",
  expectedCheckpointRevision = 0,
  completeness = "partial",
} = {}) => ({
  runId: checkpointRunId,
  writerId,
  expectedCheckpointRevision,
  projectRevision,
  inputFingerprint: "input-fingerprint",
  methodologyVersion: "method-v1",
  registryVersion: "registry-v1",
  policyVersion: "policy-v1",
  executionState: completeness === "complete" ? "complete" : "paused_progress",
  validity: completeness === "complete" ? "complete_valid" : "partial_valid",
  completeness,
  checkpoint: {
    runId: checkpointRunId,
    projectId,
    projectRevision,
    checkpointRevision: expectedCheckpointRevision,
    inputFingerprint: "input-fingerprint",
    methodologyVersion: "method-v1",
    registryVersion: "registry-v1",
    policyVersion: "policy-v1",
    executionState: completeness === "complete" ? "complete" : "paused_progress",
    validity: completeness === "complete" ? "complete_valid" : "partial_valid",
    completeness,
    activeCandidateId: completeness === "complete" ? null : "candidate-1",
  },
  receipt: completeness === "complete" ? {
    runId: checkpointRunId,
    projectId,
    projectRevision,
    inputFingerprint: "input-fingerprint",
    executionState: "complete",
    validity: "complete_valid",
    completeness: "complete",
    semanticResultHash: "semantic-result",
  } : null,
});

before(() => {
  initDb();
  saveProjectState(baseState, projectId);
  const app = createApp();
  server = app.listen(0);
  const address = server.address();
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(() => {
  if (server) server.close();
  for (const suffix of ["", "-wal", "-shm"]) {
    if (fs.existsSync(`${dbPath}${suffix}`)) fs.unlinkSync(`${dbPath}${suffix}`);
  }
});

describe("planning optimization checkpoint store", () => {
  it("persists a completed search without valid candidates through both API mounts", async () => {
    const projectRevision = getProjectStateMetadata(projectId).projectRevision;
    for (const mount of ["/api", "/gant/api"]) {
      const id = `no-valid-${mount === "/api" ? "api" : "gant"}`;
      const input = buildCheckpointInput({ projectRevision, runId: id, completeness: "complete" });
      input.validity = input.checkpoint.validity = input.receipt.validity = "invalid";
      const response = await fetch(`${baseUrl}${mount}/planning-optimization-runs/${id}/checkpoint?projectId=${projectId}`, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
      });
      const body = await response.json();
      assert.equal(response.status, 200, JSON.stringify(body));
      const saved = getPlanningOptimizationRun(id, projectId);
      assert.equal(saved.receipt.validity, "invalid");
      assert.equal(saved.receipt.completeness, "complete");
      assert.deepEqual(saved.receipt, input.receipt);
      const loaded = await fetch(`${baseUrl}${mount}/planning-optimization-runs/${id}?projectId=${projectId}`);
      assert.deepEqual((await loaded.json()).item.receipt, input.receipt);
    }
    assert.equal(getProjectStateMetadata(projectId).projectRevision, projectRevision);
  });

  it("rejects incomplete or mismatched final validity without persisting a run", () => {
    for (const validity of ["partial_valid", "stale", "unknown", "invalid"]) {
      const input = buildCheckpointInput({ projectRevision: getProjectStateMetadata(projectId).projectRevision,
        runId: `rejected-final-${validity}`, completeness: "complete" });
      input.receipt.validity = validity;
      if (validity !== "invalid") input.validity = input.checkpoint.validity = validity;
      assert.throws(() => savePlanningOptimizationCheckpoint(input, projectId), error => error.code === "OPTIMIZATION_INVALID");
      assert.equal(getPlanningOptimizationRun(input.runId, projectId), null);
    }
  });

  it("persists one checkpoint without changing the project business revision", () => {
    const beforeRevision = getProjectStateMetadata(projectId).projectRevision;
    const saved = savePlanningOptimizationCheckpoint(
      buildCheckpointInput({ projectRevision: beforeRevision }),
      projectId,
    );
    assert.equal(saved.checkpointRevision, 1);
    assert.equal(saved.checkpoint.checkpointRevision, 1);
    assert.equal(saved.receipt, null);
    assert.equal(getProjectStateMetadata(projectId).projectRevision, beforeRevision);
    assert.deepEqual(getPlanningOptimizationRun(runId, projectId), saved);
  });

  it("accepts a gzip checkpoint whose decoded JSON is larger than the public ingress limit", async () => {
    const projectRevision = getProjectStateMetadata(projectId).projectRevision;
    const compressedRunId = "planning-run-compressed";
    const input = buildCheckpointInput({
      projectRevision,
      runId: compressedRunId,
      writerId: "writer-compressed",
    });
    input.checkpoint.evaluations = [{ result: { payload: "x".repeat(2 * 1024 * 1024) } }];
    const rawBody = JSON.stringify(input);
    const compressedBody = zlib.gzipSync(rawBody);

    assert.ok(Buffer.byteLength(rawBody) > 1024 * 1024);
    assert.ok(compressedBody.byteLength < 1024 * 1024);
    const response = await fetch(
      `${baseUrl}/api/planning-optimization-runs/${compressedRunId}/checkpoint?projectId=${projectId}`,
      {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "Content-Encoding": "gzip",
        },
        body: compressedBody,
      },
    );
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.item.runId, compressedRunId);
    assert.equal(body.item.checkpoint.evaluations[0].result.payload.length, 2 * 1024 * 1024);
  });

  it("rejects another writer and accepts it only after an explicit release", () => {
    const projectRevision = getProjectStateMetadata(projectId).projectRevision;
    assert.throws(
      () => savePlanningOptimizationCheckpoint(
        buildCheckpointInput({ projectRevision, writerId: "writer-b", expectedCheckpointRevision: 1 }),
        projectId,
      ),
      (error) => error.code === "OPTIMIZATION_WRITER_CONFLICT",
    );
    assert.ok(releasePlanningOptimizationWriter(runId, "writer-a", projectId));
    assert.ok(
      releasePlanningOptimizationWriter(runId, "writer-a", projectId),
      "releasing an already free run must be idempotent",
    );
    const saved = savePlanningOptimizationCheckpoint(
      buildCheckpointInput({
        projectRevision,
        writerId: "writer-b",
        expectedCheckpointRevision: 1,
        completeness: "complete",
      }),
      projectId,
    );
    assert.equal(saved.checkpointRevision, 2);
    assert.equal(saved.receipt.semanticResultHash, "semantic-result");
    assert.equal(saved.receipt.checkpoint, undefined);
  });

  it("fails stale project revisions and keeps /api and /gant/api reads identical", async () => {
    const oldRevision = getProjectStateMetadata(projectId).projectRevision;
    saveProjectState({ ...baseState, projectName: "Changed" }, projectId);
    assert.throws(
      () => savePlanningOptimizationCheckpoint(
        buildCheckpointInput({
          projectRevision: oldRevision,
          writerId: "writer-b",
          expectedCheckpointRevision: 2,
        }),
        projectId,
      ),
      (error) => error.code === "OPTIMIZATION_STALE",
    );
    const [api, gant] = await Promise.all([
      fetch(`${baseUrl}/api/planning-optimization-runs/${runId}?projectId=${projectId}`),
      fetch(`${baseUrl}/gant/api/planning-optimization-runs/${runId}?projectId=${projectId}`),
    ]);
    assert.equal(api.status, 200);
    assert.equal(gant.status, 200);
    assert.deepEqual(await api.json(), await gant.json());
  });

  it("fails closed when checkpoint metadata disagrees with the envelope", () => {
    const currentRevision = getProjectStateMetadata(projectId).projectRevision;
    const invalid = buildCheckpointInput({
      projectRevision: currentRevision,
      writerId: "writer-c",
      expectedCheckpointRevision: 2,
    });
    invalid.checkpoint.inputFingerprint = "tampered";
    assert.throws(
      () => savePlanningOptimizationCheckpoint(invalid, projectId),
      (error) => error.code === "OPTIMIZATION_INVALID",
    );
  });

  it("creates an optimized scenario only at the expected project revision", async () => {
    const currentRevision = getProjectStateMetadata(projectId).projectRevision;
    const response = await fetch(`${baseUrl}/api/scenarios?projectId=${projectId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Atomic optimized scenario",
        lines: [],
        startDate: "2026-08-24",
        expectedProjectRevision: currentRevision,
      }),
    });

    assert.equal(response.status, 201);
    const payload = await response.json();
    assert.equal(payload.projectRevision, currentRevision + 1);
    assert.equal(getProjectStateMetadata(projectId).projectRevision, payload.projectRevision);
    assert.equal(listScenarios(projectId).length, 1);

    const nextResponse = await fetch(`${baseUrl}/api/scenarios?projectId=${projectId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Next atomic scenario",
        lines: [],
        startDate: "2026-08-24",
        expectedProjectRevision: payload.projectRevision,
      }),
    });
    const nextPayload = await nextResponse.json();
    assert.equal(nextResponse.status, 201);
    assert.equal(nextPayload.projectRevision, payload.projectRevision + 1);
    assert.equal(listScenarios(projectId).length, 2);
  });

  it("acknowledges scenario edits and rejects stale edits through both mounts", async () => {
    const id = listScenarios(projectId)[0].id;
    for (const mount of ["/api", "/gant/api"]) {
      const revision = getProjectStateMetadata(projectId).projectRevision;
      const url = `${baseUrl}${mount}/scenarios/${id}?projectId=${projectId}`;
      const send = body => fetch(url, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const response = await send({ name: "Verified edit", lines: [], expectedProjectRevision: revision });
      assert.equal(response.status, 200);
      const payload = await response.json();
      assert.equal(payload.projectRevision, revision + 1);
      assert.equal(payload.scenario.name, "Verified edit");
      const stale = await send({ name: "Must not overwrite", lines: [], expectedProjectRevision: revision });
      assert.equal(stale.status, 409);
      assert.equal((await stale.json()).code, "PROJECT_REVISION_CONFLICT");
      for (const token of [null, false, "7", -1, 0.5]) {
        const invalid = await send({ name: "Invalid", expectedProjectRevision: token });
        assert.equal(invalid.status, 400);
      }
      const readBack = await (await fetch(url)).json();
      assert.equal(readBack.scenario.name, "Verified edit");
      assert.equal(getProjectStateMetadata(projectId).projectRevision, revision + 1);
    }
  });

  it("rejects a stale optimized scenario atomically after an external write", async () => {
    const receiptRevision = getProjectStateMetadata(projectId).projectRevision;
    saveProjectState({ ...baseState, projectName: "Changed in another tab" }, projectId);
    const revisionAfterExternalWrite = getProjectStateMetadata(projectId).projectRevision;
    const scenarioCountBefore = listScenarios(projectId).length;
    const response = await fetch(`${baseUrl}/api/scenarios?projectId=${projectId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Must not be created",
        lines: [],
        startDate: "2026-08-24",
        expectedProjectRevision: receiptRevision,
      }),
    });
    const payload = await response.json();

    assert.equal(response.status, 409);
    assert.equal(payload.code, "PROJECT_REVISION_CONFLICT");
    assert.equal(listScenarios(projectId).length, scenarioCountBefore);
    assert.equal(getProjectStateMetadata(projectId).projectRevision, revisionAfterExternalWrite);
  });

  it("rejects non-numeric revision tokens without changing scenarios or revision", async () => {
    const revisionBefore = getProjectStateMetadata(projectId).projectRevision;
    const scenarioCountBefore = listScenarios(projectId).length;
    for (const expectedProjectRevision of [null, false, "7", ""]) {
      const response = await fetch(`${baseUrl}/api/scenarios?projectId=${projectId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Invalid CAS token",
          lines: [],
          startDate: "2026-08-24",
          expectedProjectRevision,
        }),
      });
      const payload = await response.json();
      assert.equal(response.status, 400);
      assert.equal(payload.code, "INVALID_PROJECT_REVISION");
    }
    assert.equal(listScenarios(projectId).length, scenarioCountBefore);
    assert.equal(getProjectStateMetadata(projectId).projectRevision, revisionBefore);
  });
});
