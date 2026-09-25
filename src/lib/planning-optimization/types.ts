import type { ScenarioCalculatedSchedule } from "@/lib/types";
import {
  PLANNING_COMPACTION_PASSES_PER_CANDIDATE,
  PLANNING_REPAIR_ATTEMPTS_PER_CANDIDATE,
} from "@/lib/planning-optimization/limits";

export const PLANNING_OPTIMIZATION_METHOD_VERSION = "planning-optimization-v2";
export const PLANNING_OPTIMIZATION_PROTOCOL_VERSION = 1;
export const PLANNING_OPTIMIZATION_RECEIPT_VERSION = 1;
export const PLANNING_OPTIMIZATION_POLICY_VERSION = "planning-policy-v2";
export const PLANNING_OPTIMIZATION_REGISTRY_VERSION = "planning-levers-v1";
export const PLANNING_OPTIMIZATION_PROGRESS_VERSION = 1;

export type PlanningOptimizationKind = "scenario" | "period";
export type PlanningOptimizationMode = "duration" | "budget" | "balance";

export type PlanningExecutionState =
  | "running"
  | "paused_progress"
  | "stalled_no_progress"
  | "repeated_state"
  | "interrupted"
  | "complete"
  | "stale";

export type PlanningResultValidity = "partial_valid" | "complete_valid" | "invalid" | "stale";
export type PlanningResultCompleteness = "partial" | "complete";

export type PlanningStopCode =
  | "resource_capacity_shortage"
  | "required_role_unavailable"
  | "deadline_unreachable_in_checked_space"
  | "budget_deficit"
  | "wip_too_low"
  | "wip_contention"
  | "dependency_cycle"
  | "calendar_no_working_intervals"
  | "fixed_scope_conflict"
  | "objective_plateau";

export type PlanningProgressVector = {
  version: typeof PLANNING_OPTIMIZATION_PROGRESS_VERSION;
  errorsBefore: number;
  errorsAfter: number;
  movedSlots: number;
  finishDeltaDays: number;
  costDelta: number | null;
  frontierDelta: number;
};

export type PlanningCandidateCounters = {
  repairAttemptsUsed: number;
  repairAttemptsLimit: number;
  compactionPassesUsed: number;
  compactionPassesLimit: number;
};

export type PlanningScheduleContinuation = {
  schedule: ScenarioCalculatedSchedule;
  repairAttemptsUsed: number;
  compactionPassesUsed: number;
};

export type PlanningRunCounters = {
  uniqueCandidates: number;
  totalRepairAttempts: number;
  totalCompactionPasses: number;
  continuationCount: number;
  cacheHits: number;
  displayLimit: number;
};

export type PlanningCandidateMetrics = {
  durationDays: number;
  totalBudget: number;
  projectPlannedCost?: number | null;
  forecastAtCompletion?: number | null;
  movedTaskCount?: number;
  finishDate: string;
  balanceScore: number | null;
};

export type PlanningCandidateSpec<TPayload = unknown> = {
  id: string;
  label: string;
  layer: number;
  leverCodes: string[];
  scopeFingerprint: string;
  payload: TPayload;
};

export type PlanningRiskFactor = {
  code:
    | "hard_blockers"
    | "deadline_slack"
    | "budget_reserve"
    | "constraint_load"
    | "constraint_idle"
    | "resource_concentration"
    | "sensitivity";
  label: string;
  value: number | string | null;
  unit: string | null;
  assessed: boolean;
  explanation: string;
};

export type PlanningContribution = {
  pmInputs: number;
  optimizerLevers: number;
  interactionResidual: number;
  unit: "days" | "currency";
};

export type PlanningStopDiagnostic = {
  code: PlanningStopCode;
  affectedObjectIds: string[];
  currentValue: number | string | null;
  requiredChange: number | string | null;
  direction: "increase" | "decrease" | "change" | "none";
  provenRange: { min: number | null; max: number | null } | null;
  expectedEffect: string;
  risk: string;
  targetControl: string;
  evidence: string[];
};

export type PlanningCandidateEvaluation<TResult = unknown, TContinuation = unknown> = {
  candidateId: string;
  semanticStateHash: string;
  metrics: PlanningCandidateMetrics;
  valid: boolean;
  result: TResult;
  continuation: TContinuation | null;
  needsContinuation: boolean;
  stopCode: PlanningStopCode | null;
  counters: PlanningCandidateCounters;
  progress: PlanningProgressVector;
  risk: PlanningRiskFactor[];
  contribution: PlanningContribution[];
  diagnostics: PlanningStopDiagnostic[];
};

export type PlanningOptimizationProblem<TInput = unknown> = {
  kind: PlanningOptimizationKind;
  projectId: string;
  projectRevision: number;
  input: TInput;
  scopeFingerprint: string;
  allowedLeverCodes: string[];
  policyVersion?: string;
  searchMethod?: { seed: number; algorithmVersions: string[] };
};

export type PlanningOptimizationPolicy = {
  repairAttemptsPerCandidate: number;
  compactionPassesPerCandidate: number;
  candidateBlocksPerRun: number;
  displayLimit: number;
  runtimeQuotaBlocks: number;
  autoContinue: boolean;
};

export type PlanningFrontierDecision<TResult = unknown, TContinuation = unknown> =
  PlanningCandidateEvaluation<TResult, TContinuation> & {
    label: string;
    isBaseline: boolean;
    isParetoOptimal: boolean;
    dominatedById: string | null;
  };

export type PlanningOptimizationCheckpoint<TResult = unknown, TContinuation = unknown> = {
  protocolVersion: typeof PLANNING_OPTIMIZATION_PROTOCOL_VERSION;
  runId: string;
  checkpointRevision: number;
  writerId: string | null;
  writerLeaseUntil: string | null;
  projectId: string;
  projectRevision: number;
  inputFingerprint: string;
  candidateSpaceFingerprint: string;
  methodologyVersion: string;
  registryVersion: string;
  policyVersion: string;
  nextCandidateIndex: number;
  activeCandidateId: string | null;
  activeContinuation: TContinuation | null;
  evaluations: Array<PlanningCandidateEvaluation<TResult, TContinuation>>;
  runCounters: PlanningRunCounters;
  lastProgress: PlanningProgressVector | null;
  lastSemanticStateHash: string | null;
  searchPolicy?: PlanningOptimizationPolicy;
  periodExplanations?: import("../period-planning/candidateExplanations").PeriodExplanationCache;
  executionState: PlanningExecutionState;
  validity: PlanningResultValidity;
  completeness: PlanningResultCompleteness;
  capWasPauseReason: boolean;
  stopCode: PlanningStopCode | null;
};

export type PlanningOptimizationReceipt<TResult = unknown, TContinuation = unknown> = {
  receiptVersion: typeof PLANNING_OPTIMIZATION_RECEIPT_VERSION;
  methodologyVersion: string;
  optimizerVersion: string;
  registryVersion: string;
  policyVersion: string;
  runId: string;
  projectId: string;
  projectRevision: number;
  inputFingerprint: string;
  candidateSpaceFingerprint: string;
  executionState: PlanningExecutionState;
  validity: PlanningResultValidity;
  completeness: PlanningResultCompleteness;
  capWasPauseReason: boolean;
  stopCode: PlanningStopCode | null;
  activeCandidateId: string | null;
  activeCandidateCounters: PlanningCandidateCounters | null;
  runCounters: PlanningRunCounters;
  lastProgress: PlanningProgressVector | null;
  frontierIds: string[];
  selectedByMode?: Partial<Record<PlanningOptimizationMode, string | null>>;
  semanticResultHash: string;
  generatedAt: string;
  checkpoint: PlanningOptimizationCheckpoint<TResult, TContinuation>;
  searchQuality?: import("./periodSearchQuality").PeriodSearchQuality;
  comparisonBaselines?: import("../period-planning/comparisonBaselines").PeriodComparisonBaselines;
  periodExplanations?: import("../period-planning/candidateExplanations").PeriodExplanationCache;
  preparationState?: "searching" | "complete" | "blocked";
};

export type PlanningOptimizationRunResult<TResult = unknown, TContinuation = unknown> = {
  baseline: PlanningFrontierDecision<TResult, TContinuation>;
  frontier: Array<PlanningFrontierDecision<TResult, TContinuation>>;
  checkedCandidates: Array<PlanningFrontierDecision<TResult, TContinuation>>;
  selectedByMode: Record<PlanningOptimizationMode, string | null>;
  receipt: PlanningOptimizationReceipt<TResult, TContinuation>;
};

export const DEFAULT_PLANNING_OPTIMIZATION_POLICY: PlanningOptimizationPolicy = {
  repairAttemptsPerCandidate: PLANNING_REPAIR_ATTEMPTS_PER_CANDIDATE,
  compactionPassesPerCandidate: PLANNING_COMPACTION_PASSES_PER_CANDIDATE,
  candidateBlocksPerRun: 8,
  displayLimit: 8,
  runtimeQuotaBlocks: 64,
  autoContinue: false,
};
