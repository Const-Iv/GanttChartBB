import { createServer, type Server } from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { gunzipSync } from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  applyPeriodReplan, comparePeriodPlanPreview, deserializeSnapshot,
  getPeriodReplanOperationResult, listPeriodReplans, loadProjectState as reloadProjectState, rollbackPeriodReplan,
  serializeSnapshot, type ApplyPeriodReplanInput,
} from "@/lib/api";
import { buildTrustworthyReviewExample } from "@/lib/design-review/trustworthyPeriodReview";
import { compactPlanningReceipt } from "@/lib/planning-optimization/receiptTransport";
import proofTransport from "../../../backend/src/lib/planningProofTransport";
import { calculatePeriodPlanScenarioSchedule } from "./calculatePeriodPlanScenarioSchedule";
import { materializePreparedPeriodCandidate } from "./preparedPeriodSelection";

const require = createRequire(import.meta.url);
const nativeFetch = globalThis.fetch;
const wireLimit = 1024 * 1024;
const projectId = "qa-period-apply-http";

const listen = async (server: Server) => {
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing isolated HTTP port");
  return `http://127.0.0.1:${address.port}`;
};

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("period apply through a real HTTP size gate", () => {
  it("transmits the complete canonical payload and preserves apply, replay, rejection and rollback safeguards", async () => {
    const directory = await mkdtemp(path.join(tmpdir(), "gantt-period-apply-http-"));
    const servers: Server[] = [];
    try {
      vi.stubEnv("DB_PATH", path.join(directory, "qa.sqlite"));
      vi.stubEnv("DB_AUTO_MIGRATE", "1");
      vi.stubEnv("FRONTEND_ORIGIN", "*");
      vi.stubEnv("AUTH_ENABLED", "false");
      const db = require("../../../backend/src/db.js");
      expect(db.DB_PATH).toBe(path.join(directory, "qa.sqlite"));
      db.initDb();
      const { createApp } = require("../../../backend/src/index.js");
      const api = createServer(createApp());
      servers.push(api);
      const backendUrl = await listen(api);
      const captured: { encoding: string; bytes: number; json: string; status: number }[] = [];
      const proxy = createServer(async (request, response) => {
        try {
          const chunks: Buffer[] = [];
          for await (const chunk of request) chunks.push(Buffer.from(chunk));
          const body = Buffer.concat(chunks);
          const encoding = String(request.headers["content-encoding"] || "identity");
          const isApply = request.url?.startsWith("/api/period-replans/apply?");
          if (isApply && body.length > wireLimit) {
            captured.push({ encoding, bytes: body.length, json: body.toString("utf8"), status: 413 });
            response.writeHead(413, { "Content-Type": "text/html" });
            response.end("<html><body>413 Request Entity Too Large</body></html>");
            return;
          }
          const upstream = await nativeFetch(`${backendUrl}${request.url}`, {
            method: request.method,
            headers: { "Content-Type": "application/json", ...(encoding === "gzip" ? { "Content-Encoding": "gzip" } : {}) },
            ...(request.method !== "GET" && request.method !== "HEAD" ? { body } : {}),
          });
          if (isApply) captured.push({ encoding, bytes: body.length,
            json: (encoding === "gzip" ? gunzipSync(body) : body).toString("utf8"), status: upstream.status });
          response.writeHead(upstream.status, { "Content-Type": upstream.headers.get("content-type") || "application/json" });
          response.end(Buffer.from(await upstream.arrayBuffer()));
        } catch (error) {
          response.writeHead(500, { "Content-Type": "application/json" });
          response.end(JSON.stringify({ error: String(error) }));
        }
      });
      servers.push(proxy);
      const proxyUrl = await listen(proxy);
      vi.stubGlobal("fetch", (input: string | URL | Request, init?: RequestInit) => {
        const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, proxyUrl);
        return nativeFetch(`${proxyUrl}${url.pathname}${url.search}`, init);
      });

      const example = buildTrustworthyReviewExample();
      // Real task descriptions enlarge every naturally generated proof; no proof fields are removed or invented.
      for (const task of example.source.tasksData) {
        if (!task.isParent) task.name += `: ${"Подготовить и проверить материалы проекта; ".repeat(1024)}`;
      }
      example.source.assignments[0].actualHours = 1;
      example.source.assignments[0].actualDaily = { "2026-09-04": 1 };
      db.saveProjectState(serializeSnapshot(example.source), projectId);
      const original = db.loadProjectState(projectId);
      const source = deserializeSnapshot(original);
      const revision = db.getProjectStateMetadata(projectId).projectRevision;
      let calculation = calculatePeriodPlanScenarioSchedule({ snapshot: source, request: example.request, projectId, projectRevision: revision });
      for (let block = 0; block < 64 && calculation.optimizationReceipt?.executionState === "paused_progress"; block += 1) {
        calculation = calculatePeriodPlanScenarioSchedule({ snapshot: source, request: example.request, projectId,
          projectRevision: revision, checkpoint: calculation.optimizationReceipt.checkpoint });
      }
      const receipt = calculation.optimizationReceipt!;
      expect(receipt?.executionState).toBe("complete");
      const candidate = receipt.checkpoint.evaluations.find(item => item.candidateId !== "baseline" && item.valid && !item.needsContinuation)!;
      const preview = materializePreparedPeriodCandidate({ snapshot: source, request: example.request, receipt, candidateId: candidate.candidateId });
      expect(preview.applyAllowed, preview.applyBlockedReason || undefined).toBe(true);
      const application = preview.application!;
      const range = example.request.range;
      const comparison = await comparePeriodPlanPreview({ periodKind: example.request.kind, rangeId: range.id,
        periodLabel: range.label, startDate: range.startDate, endDate: range.endDate, previewHash: preview.previewHash,
        expectedProjectRevision: revision, beforeSnapshot: source, afterProjectState: application.afterProjectState }, projectId);
      const input: ApplyPeriodReplanInput = {
        baselineVersionId: comparison.baseline.versionId, rangeId: range.id, periodKind: example.request.kind,
        periodLabel: range.label, startDate: range.startDate, endDate: range.endDate,
        freezeMode: example.request.freezeMode, freezeBoundary: example.request.freezeBoundary, budgetTotal: 0,
        oldDeadline: preview.oldDeadline, newDeadline: preview.newDeadline, previewHash: preview.previewHash, warnings: preview.warnings,
        summary: { changedTaskIds: application.changedTaskIds, taskChanges: preview.taskChanges,
          budgetDiagnostics: preview.budgetDiagnostics, comparison }, manifest: { ...application.manifest },
        beforeSnapshot: source, afterProjectState: application.afterProjectState, expectedProjectRevision: comparison.sourceProjectRevision,
        optimizationReceipt: receipt, approval: { name: "HTTP QA", reason: "Verify complete compressed application",
          idempotencyKey: "qa-http-complete-apply", comparisonHash: comparison.comparisonHash },
      };
      const canonicalJson = JSON.stringify(proofTransport.encodePlanningPayload({ ...input,
        optimizationReceipt: compactPlanningReceipt(receipt), beforeSnapshot: serializeSnapshot(source),
        afterProjectState: serializeSnapshot(application.afterProjectState) }));
      expect(Buffer.byteLength(canonicalJson)).toBeGreaterThan(wireLimit);
      const rejected = await nativeFetch(`${proxyUrl}/api/period-replans/apply?projectId=${projectId}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: canonicalJson,
      });
      expect(rejected.status).toBe(413);
      expect(await rejected.text()).toContain("<html>");
      expect(captured[0]).toEqual({ encoding: "identity", bytes: Buffer.byteLength(canonicalJson), json: canonicalJson, status: 413 });
      expect(await listPeriodReplans(projectId)).toHaveLength(0);
      expect(db.loadProjectState(projectId)).toEqual(original);

      const tampered = structuredClone(input);
      (tampered.manifest!.candidateEvidence as { candidateId: string }).candidateId = "tampered-candidate";
      tampered.approval!.idempotencyKey = "qa-http-tamper";
      await expect(applyPeriodReplan(tampered, projectId)).rejects.toMatchObject({ status: 400 });
      const stale = { ...input, expectedProjectRevision: revision - 1,
        approval: { ...input.approval!, idempotencyKey: "qa-http-stale" } };
      await expect(applyPeriodReplan(stale, projectId)).rejects.toMatchObject({ status: 409 });
      expect(await listPeriodReplans(projectId)).toHaveLength(0);
      expect(db.getProjectStateMetadata(projectId).projectRevision).toBe(revision);
      expect(db.loadProjectState(projectId)).toEqual(original);

      const applied = await applyPeriodReplan(input, projectId);
      const accepted = captured.at(-1)!;
      expect(accepted.status).toBe(201);
      expect(accepted.encoding).toBe("gzip");
      expect(accepted.bytes).toBeLessThan(wireLimit);
      expect(accepted.json).toBe(canonicalJson);
      const saved = db.loadProjectState(projectId);
      expect(saved.tasksData.find((task: { id: string }) => task.id === "prepare").name).toBe(source.tasksData.find(task => task.id === "prepare")!.name);
      expect(saved.assignments).toEqual(original.assignments);
      expect(saved.tasksData.map((task: { id: string; startDate: string }) => [task.id, task.startDate]))
        .toEqual(serializeSnapshot(application.afterProjectState).tasksData.map(task => [task.id, task.startDate]));
      const readback = await getPeriodReplanOperationResult(applied.id, "apply", projectId);
      const canonicalSaved = serializeSnapshot(deserializeSnapshot(saved));
      expect(serializeSnapshot(readback.snapshot)).toEqual(canonicalSaved);
      const reloaded = await reloadProjectState(projectId);
      if (!reloaded?.state) throw new Error("Applied project state was not reloaded");
      expect(serializeSnapshot(reloaded.state)).toEqual(canonicalSaved);
      expect(reloaded.revision.projectRevision).toBe(revision + 1);
      const replay = await applyPeriodReplan(input, projectId);
      expect(replay.id).toBe(applied.id);
      expect(await listPeriodReplans(projectId)).toHaveLength(1);
      expect(db.loadProjectState(projectId)).toEqual(saved);
      expect(db.getProjectStateMetadata(projectId).projectRevision).toBe(revision + 1);

      await rollbackPeriodReplan(applied.id, projectId);
      const restored = db.loadProjectState(projectId);
      expect(restored.tasksData).toEqual(original.tasksData);
      expect(restored.assignments).toEqual(original.assignments);
      expect(restored.assignments.find((assignment: { taskId: string }) => assignment.taskId === "prepare"))
        .toMatchObject({ actualHours: 1, actualDaily: { "2026-09-04": 1 } });
      const rollbackReloaded = await reloadProjectState(projectId);
      if (!rollbackReloaded?.state) throw new Error("Rolled-back project state was not reloaded");
      expect(serializeSnapshot(rollbackReloaded.state)).toEqual(serializeSnapshot(deserializeSnapshot(restored)));
      expect((await listPeriodReplans(projectId))[0].status).toBe("rolled_back");
      console.info(`period apply HTTP: canonical=${Buffer.byteLength(canonicalJson)}B gzip=${accepted.bytes}B gate=${wireLimit}B; raw=413 gzip=201 replay=one rollback=preserved`);
    } finally {
      vi.unstubAllGlobals();
      for (const server of servers.reverse()) {
        await new Promise<void>((resolve, reject) => {
          server.close(error => error ? reject(error) : resolve());
          server.closeAllConnections();
        });
      }
      await rm(directory, { recursive: true, force: true });
    }
  });
});
