import { buildPeriodPlanPreview } from "@/lib/period-planning/calculatePeriodPlanPreview";
import { calculatePeriodPlanScenarioSchedule } from "@/lib/period-planning/calculatePeriodPlanScenarioSchedule";
import { materializePreparedPeriodCandidate, preparePeriodCandidateViews, type PreparedPeriodCandidates } from "@/lib/period-planning/preparedPeriodSelection";
import type { PeriodPlanningPreview, PeriodPlanningRequest } from "@/lib/period-planning/types";
import {
  optimizeScenarioTeam,
  type OptimizeScenarioParams,
  type ScenarioOptimizationResult,
} from "@/lib/scenarios/optimizer";
import type { ProjectSnapshot } from "@/lib/types";
import type { PlanningOptimizationCheckpoint } from "@/lib/planning-optimization/types";
import type { PlanningScheduleContinuation } from "@/lib/planning-optimization/types";

export type PlanningOptimizationWorkerRequest =
  | {
      type: "prepare-period-application";
      requestId: string;
      inputFingerprint: string;
      snapshot: ProjectSnapshot;
      request: PeriodPlanningRequest;
      receipt: NonNullable<PeriodPlanningPreview["optimizationReceipt"]>;
      candidateId: string;
    }
  | {
      type: "run-scenario";
      requestId: string;
      inputFingerprint: string;
      params: OptimizeScenarioParams;
    }
  | {
      type: "run-period";
      requestId: string;
      inputFingerprint: string;
      snapshot: ProjectSnapshot;
      request: PeriodPlanningRequest;
      projectId?: string;
      projectRevision?: number;
      checkpoint?: PlanningOptimizationCheckpoint<import("@/lib/period-planning/types").PeriodPlanningScheduleEvaluationResult, PlanningScheduleContinuation> | null;
      selectedCandidateId?: string | null;
      inspectCheckpointOnly?: boolean;
    };

export type PlanningOptimizationWorkerProgress = {
  type: "progress";
  requestId: string;
  inputFingerprint: string;
  completedBlocks: number;
  totalBlocks: number;
  phase: "normalization" | "candidate-evaluation" | "frontier";
};

export type PlanningOptimizationWorkerResult =
  | {
      type: "scenario-result";
      requestId: string;
      inputFingerprint: string;
      result: ScenarioOptimizationResult;
    }
  | {
      type: "period-result";
      requestId: string;
      inputFingerprint: string;
      result: PeriodPlanningPreview;
      candidates?: PreparedPeriodCandidates;
    }
  | {
      type: "error";
      requestId: string;
      inputFingerprint: string;
      error: string;
    };

export type PlanningOptimizationWorkerResponse =
  | PlanningOptimizationWorkerProgress
  | PlanningOptimizationWorkerResult;

export const processPlanningOptimizationWorkerRequest = (
  request: PlanningOptimizationWorkerRequest,
  onProgress: (progress: PlanningOptimizationWorkerProgress) => void = () => undefined
): PlanningOptimizationWorkerResult => {
  const progress = (
    completedBlocks: number,
    totalBlocks: number,
    phase: PlanningOptimizationWorkerProgress["phase"]
  ) => onProgress({
    type: "progress",
    requestId: request.requestId,
    inputFingerprint: request.inputFingerprint,
    completedBlocks,
    totalBlocks,
    phase,
  });
  try {
    progress(0, 2, "normalization");
    if (request.type === "prepare-period-application") {
      return { type: "period-result", requestId: request.requestId, inputFingerprint: request.inputFingerprint,
        result: materializePreparedPeriodCandidate(request) };
    }
    if (request.type === "run-scenario") {
      progress(1, 2, "candidate-evaluation");
      const result = optimizeScenarioTeam(request.params);
      progress(2, 2, "frontier");
      return {
        type: "scenario-result",
        requestId: request.requestId,
        inputFingerprint: request.inputFingerprint,
        result,
      };
    }
    progress(1, 2, "candidate-evaluation");
    const calculation = calculatePeriodPlanScenarioSchedule({
      snapshot: request.snapshot,
      request: request.request,
      projectId: request.projectId,
      projectRevision: request.projectRevision,
      checkpoint: request.checkpoint,
      selectedCandidateId: request.selectedCandidateId,
      inspectCheckpointOnly: request.inspectCheckpointOnly,
    });
    const candidates = preparePeriodCandidateViews({ snapshot: request.snapshot, request: request.request, preview: {
      optimizationReceipt: calculation.optimizationReceipt, calculationMode: calculation.calculationMode,
      calculationLineCount: calculation.slice.lines.length,
      dataIssues: [...calculation.slice.workLedger.issues, ...(calculation.dataIssues ?? [])],
      calculationIterationCount: calculation.result?.schedule.iterationDiagnostics?.iterations.length ?? null,
    } });
    const result = (calculation.selectedCandidateId ? candidates[calculation.selectedCandidateId] : null)
      ?? Object.values(candidates)[0]
      ?? buildPeriodPlanPreview({ snapshot: request.snapshot, request: request.request, projectRevision: request.projectRevision, calculation });
    progress(2, 2, "frontier");
    return {
      type: "period-result",
      requestId: request.requestId,
      inputFingerprint: request.inputFingerprint,
      result,
      candidates,
    };
  } catch (error) {
    return {
      type: "error",
      requestId: request.requestId,
      inputFingerprint: request.inputFingerprint,
      error: error instanceof Error ? error.message : "Не удалось выполнить расчёт.",
    };
  }
};
