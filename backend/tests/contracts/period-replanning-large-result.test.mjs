import { it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const artifact = process.env.PERIOD_FULL_PERF_RECEIPT;

// Feed the real full-search artifact from periodReplanningFull.performance.test.ts.
// This opt-in contract never opens the workspace or production database.
it("persists, applies and rolls back a complete large search through the real API", { skip: !artifact, timeout: 600_000 }, async () => {
  const { snapshot, request, receipt } = JSON.parse(fs.readFileSync(artifact, "utf8"));
  assert.ok([2504, 4000].includes(snapshot.tasksData.length));
  assert.equal(receipt.executionState, "complete");
  const runPath = fs.mkdtempSync(path.resolve(process.cwd(), "tmp", "qa-period-large-"));
  const dbPath = path.join(runPath, "qa.sqlite");
  process.env.DB_PATH = dbPath;
  process.env.FRONTEND_ORIGIN = "*";
  const { initDb, saveProjectState, loadProjectState, getProjectStateMetadata } = require("../../src/db");
  const { createApp } = require("../../src/index");
  const { restorePeriodExplanationSnapshot } = require("../../src/lib/periodExplanationMaterialization");
  const { createPeriodPlanCertificate, snapshotHash, snapshotIdentity } = require("../../src/lib/periodPlanCertificate");
  const { createPeriodCandidateEvidence } = require("../../src/lib/periodCandidateEvidence");
  let server;
  const metrics = { totalTasks: snapshot.tasksData.length, resultHash: receipt.semanticResultHash };
  try {
    initDb();
    const projectId = receipt.projectId;
    saveProjectState(snapshot, projectId);
    const source = loadProjectState(projectId);
    const revision = getProjectStateMetadata(projectId).projectRevision;
    assert.equal(revision, receipt.projectRevision);
    const left = snapshotIdentity(source);
    const right = snapshotIdentity(snapshot);
    metrics.sourceDifferences = Object.keys(left).flatMap(field => {
      if (JSON.stringify(left[field]) === JSON.stringify(right[field])) return [];
      const index = Array.isArray(left[field]) ? left[field].findIndex((value, i) => JSON.stringify(value) !== JSON.stringify(right[field][i])) : null;
      return [{ field, index, saved: index === null ? left[field] : left[field][index], input: index === null ? right[field] : right[field][index] }];
    });
    assert.equal(snapshotHash(source), snapshotHash(snapshot), JSON.stringify(metrics.sourceDifferences));
    server = createApp().listen(0, "127.0.0.1");
    await new Promise(resolve => server.once("listening", resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    const api = async (route, body, method = "POST") => {
      const started = performance.now();
      const rawBody = body === undefined ? undefined : JSON.stringify(body);
      const url = new URL(`/api/${route}`, baseUrl);
      url.searchParams.set("projectId", projectId);
      const response = await fetch(url, {
        method, headers: { "content-type": "application/json" }, body: rawBody,
      });
      const rawResponse = await response.text();
      const result = JSON.parse(rawResponse);
      metrics[route] = { status: response.status, elapsedMs: performance.now() - started,
        requestBytes: rawBody === undefined ? 0 : Buffer.byteLength(rawBody), responseBytes: Buffer.byteLength(rawResponse) };
      assert.ok(response.ok, `${route}: ${response.status} ${JSON.stringify(result)}`);
      return result.item ?? result.items;
    };

    const { checkpoint, periodExplanations, ...storedReceipt } = receipt;
    const stored = await api(`planning-optimization-runs/${receipt.runId}/checkpoint`, {
      writerId: "qa-large-result", expectedCheckpointRevision: 0,
      inputFingerprint: receipt.inputFingerprint, projectRevision: revision,
      methodologyVersion: receipt.methodologyVersion, registryVersion: receipt.registryVersion,
      policyVersion: receipt.policyVersion, executionState: receipt.executionState,
      validity: receipt.validity, completeness: receipt.completeness,
      checkpoint: { ...checkpoint, periodExplanations }, receipt: storedReceipt,
    }, "PUT");
    assert.equal(stored.checkpointRevision, 1);
    const loaded = await api(`planning-optimization-runs/${receipt.runId}`, undefined, "GET");
    assert.deepEqual(loaded.checkpoint.periodExplanations, periodExplanations);
    assert.equal(loaded.receipt.semanticResultHash, receipt.semanticResultHash);
    assert.equal(getProjectStateMetadata(projectId).projectRevision, revision);

    const candidateId = receipt.selectedByMode.balance;
    const explanation = periodExplanations.explanations[periodExplanations.candidates[candidateId]];
    assert.equal(explanation.status, "ready");
    const candidate = restorePeriodExplanationSnapshot({ source,
      materialization: periodExplanations.states[explanation.candidateKey].materialization,
      taskPatchSets: periodExplanations.taskPatchSets });
    const certificate = createPeriodPlanCertificate({ source, candidate, request, projectRevision: revision,
      activeBlockLimitPerResource: candidate.planningPolicy.activeBlockLimitPerResource });
    assert.equal(certificate.validation.valid, true);
    const previewHash = `qa-large-${receipt.semanticResultHash}`;
    const payload = { periodKind: request.kind, rangeId: request.range.id, periodLabel: request.range.label,
      startDate: request.range.startDate, endDate: request.range.endDate,
      freezeMode: request.freezeMode, freezeBoundary: request.freezeBoundary, budgetTotal: 0,
      oldDeadline: periodExplanations.states[explanation.publishedKey].outcome.deadline,
      newDeadline: periodExplanations.states[explanation.candidateKey].outcome.deadline,
      previewHash, beforeSnapshot: source, afterProjectState: candidate, expectedProjectRevision: revision,
      optimizationReceipt: receipt, manifest: { previewHash, request, budgetConstraints: [], certificate,
        candidateEvidence: createPeriodCandidateEvidence({ source, candidate, request, receipt, candidateId }) } };
    const comparison = await api("period-replans/preview-comparison", payload);
    payload.approval = { name: "QA large result", reason: "Verify exact saved result", idempotencyKey: "qa-large-apply",
      comparisonHash: comparison.comparisonHash };
    assert.ok(Buffer.byteLength(JSON.stringify(payload)) < 64 * 1024 * 1024);
    const applied = await api("period-replans/apply", payload);
    const fullHistory = await api("period-replans", undefined, "GET");
    assert.equal(fullHistory[0].summary.optimizationReceipt.semanticResultHash, receipt.semanticResultHash);
    const briefHistory = await api("period-replans?view=summary", undefined, "GET");
    assert.ok(metrics["period-replans?view=summary"].responseBytes < 64 * 1024,
      `Brief history is ${metrics["period-replans?view=summary"].responseBytes} bytes`);
    assert.equal(briefHistory.length, fullHistory.length);
    const { summary, warnings, ...displayed } = fullHistory[0];
    void summary;
    void warnings;
    assert.deepEqual(briefHistory[0], { ...displayed, summary: {}, warnings: [] });
    const result = await api(`period-replans/${applied.id}/result`, undefined, "GET");
    assert.equal(snapshotHash(result.snapshot), snapshotHash(candidate));
    assert.equal(snapshotHash(loadProjectState(projectId)), snapshotHash(candidate));
    const availability = await api(`period-replans/${applied.id}/rollback-availability`, undefined, "GET");
    assert.equal(availability.canRollback, true);
    await api(`period-replans/${applied.id}/rollback`, {
      idempotencyKey: "qa-large-rollback", expectedProjectRevision: availability.expectedProjectRevision,
      beforeSnapshotHash: availability.beforeSnapshotHash, expectedAssignmentId: availability.currentAssignmentId,
    });
    assert.equal(snapshotHash(loadProjectState(projectId)), snapshotHash(source));
    const rolledBack = await api(`period-replans/${applied.id}/result?operation=rollback`, undefined, "GET");
    assert.equal(snapshotHash(rolledBack.snapshot), snapshotHash(source));
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    for (const suffix of ["", "-wal", "-shm"]) fs.rmSync(`${dbPath}${suffix}`, { force: true });
    fs.rmdirSync(runPath);
    metrics.isolatedDatabaseRemoved = !fs.existsSync(runPath);
    fs.writeFileSync(`${artifact}.api-${Date.now()}.json`, JSON.stringify(metrics, null, 2), { flag: "wx" });
    assert.equal(metrics.isolatedDatabaseRemoved, true);
  }
});
