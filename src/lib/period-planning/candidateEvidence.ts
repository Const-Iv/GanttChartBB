import sharedEvidence from "../../../backend/src/lib/periodCandidateEvidence";
import type { ProjectSnapshot } from "@/lib/types";
import type { PlanningOptimizationReceipt, PlanningScheduleContinuation } from "@/lib/planning-optimization/types";
import type { PeriodPlanningRequest, PeriodPlanningScheduleEvaluationResult } from "./types";

export interface PeriodCandidateEvidence {
  version: string;
  runId: string;
  candidateId: string;
  projectRevision: number;
  inputFingerprint: string;
  candidateSpaceFingerprint: string;
  sourceHash: string;
  candidateHash: string;
  requestHash: string;
  candidateSemanticHash: string;
  activeBlockLimitPerResource: number;
  explanationHash: string;
  controlStatesHash: string;
  evaluationHash: string;
  searchQualityHash: string;
  hash: string;
}
const evidence = sharedEvidence as unknown as {
  createPeriodCandidateEvidence: (input: { source: ProjectSnapshot; candidate: ProjectSnapshot; request: PeriodPlanningRequest;
    receipt: PlanningOptimizationReceipt<PeriodPlanningScheduleEvaluationResult, PlanningScheduleContinuation>;
    candidateId: string }) => PeriodCandidateEvidence | null;
};
export const createPeriodCandidateEvidence = evidence.createPeriodCandidateEvidence;
