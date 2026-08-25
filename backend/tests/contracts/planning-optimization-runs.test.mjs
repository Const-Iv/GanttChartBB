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
});
