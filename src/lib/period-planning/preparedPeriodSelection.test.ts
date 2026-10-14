import { describe, expect, it, vi } from "vitest";
import { buildTrustworthyReviewExample } from "@/lib/design-review/trustworthyPeriodReview";
import { calculatePeriodPlanPreview } from "./calculatePeriodPlanPreview";
import * as search from "./calculatePeriodPlanScenarioSchedule";
import { buildPreparedPeriodGanttComparison, materializePreparedPeriodCandidate, preparePeriodCandidateViews } from "./preparedPeriodSelection";
import { processPlanningOptimizationWorkerRequest } from "@/lib/planning-optimization/workerProtocol";

describe("prepared period selections", () => {
  it("presents and materializes every saved ready candidate without rerunning search or changing the receipt", () => {
    const { source, request, receipt } = buildTrustworthyReviewExample();
    const preview = calculatePeriodPlanPreview({ snapshot: source, request, checkpoint: receipt.checkpoint, inspectCheckpointOnly: true });
    const input = JSON.stringify(preview.optimizationReceipt);
    const solver = vi.spyOn(search, "calculatePeriodPlanScenarioSchedule").mockImplementation(() => { throw new Error("Unexpected search on selection"); });
    try {
      const candidates = preparePeriodCandidateViews({ snapshot: source, request, preview });
      expect(Object.keys(candidates).length).toBeGreaterThan(1);
      for (const [candidateId, view] of Object.entries(candidates)) {
        const applied = materializePreparedPeriodCandidate({ snapshot: source, request, receipt: preview.optimizationReceipt!, candidateId });
        expect(view.previewHash).toBe(applied.previewHash);
        expect(view.newDeadline).toBe(applied.newDeadline);
        expect(view.taskChanges).toHaveLength(3);
        expect(view.applyAllowed).toBe(true);
        expect(view.application).toBeNull();
        const deltas = buildPreparedPeriodGanttComparison(view, request)!.taskDeltas;
        expect(deltas.map(row => row.taskId)).toEqual(view.taskChanges.filter(row => row.scheduleChange !== "unchanged").map(row => row.taskId));
        for (const delta of deltas) {
          expect(delta.changeType).toBe(delta.baselineStartDate === delta.candidateStartDate && delta.baselineEndDate === delta.candidateEndDate ? "workload" : "rescheduled");
        }
        expect(applied.application?.manifest.certificate?.validation.valid).toBe(true);
        expect(applied.application?.manifest.candidateEvidence?.candidateId).toBe(candidateId);
      }
      expect(solver).not.toHaveBeenCalled();
      const candidateId = Object.keys(candidates)[0];
      const response = processPlanningOptimizationWorkerRequest({ type: "prepare-period-application", requestId: "apply", inputFingerprint: "same",
        snapshot: source, request, receipt: preview.optimizationReceipt!, candidateId });
      expect(response.type).toBe("period-result");
      if (response.type === "period-result") expect(response.result.previewHash).toBe(candidates[candidateId].previewHash);
      expect(solver).not.toHaveBeenCalled();
      expect(JSON.stringify(preview.optimizationReceipt)).toBe(input);
      const warning = { code: "historical_start_constraint_violation", taskId: source.tasksData[0].id, severity: "warning" as const };
      const withWarning = preparePeriodCandidateViews({ snapshot: source, request, preview: { ...preview, dataIssues: [warning] } });
      for (const view of Object.values(withWarning)) expect(view.dataIssues).toContainEqual(warning);
    } finally { solver.mockRestore(); }
  });

  it("keeps ready candidates usable during search and excludes blocked or unfinished candidates", () => {
    const { source, request, receipt } = buildTrustworthyReviewExample();
    const preview = calculatePeriodPlanPreview({ snapshot: source, request, checkpoint: receipt.checkpoint, inspectCheckpointOnly: true });
    const partial = structuredClone(preview.optimizationReceipt!);
    partial.executionState = "paused_progress";
    partial.completeness = "partial";
    partial.validity = "partial_valid";
    const finished = partial.checkpoint.evaluations.find(item => item.candidateId !== "baseline" && item.valid)!;
    const paused = partial.checkpoint.evaluations.find(item => item.candidateId !== "baseline" && item.candidateId !== finished.candidateId)!;
    paused.needsContinuation = true;
    const candidates = preparePeriodCandidateViews({ snapshot: source, request, preview: { ...preview, optimizationReceipt: partial } });
    expect(candidates[finished.candidateId]?.applyAllowed).toBe(true);
    expect(candidates[paused.candidateId]).toBeUndefined();
    expect(materializePreparedPeriodCandidate({ snapshot: source, request, receipt: partial, candidateId: finished.candidateId }).applyAllowed).toBe(true);
    expect(() => materializePreparedPeriodCandidate({ snapshot: source, request, receipt: partial, candidateId: paused.candidateId })).toThrow();
  });
});
