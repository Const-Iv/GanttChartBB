import { buildPlanningFrontier, selectPlanningFrontierByMode } from "@/lib/planning-optimization/frontier";
import { selectPeriodPlanningFrontier } from "./periodObjectives";
import { buildPeriodSearchQuality } from "./periodSearchQuality";
import { normalizeAllowedPlanningLevers } from "@/lib/planning-optimization/leverRegistry";
import { buildSemanticHash } from "@/lib/planning-optimization/stableHash";
import { classifyPlanningTermination } from "@/lib/planning-optimization/termination";
import { hasMeasurablePlanningProgress } from "@/lib/planning-optimization/termination";
import {
  DEFAULT_PLANNING_OPTIMIZATION_POLICY,
  PLANNING_OPTIMIZATION_METHOD_VERSION,
  PLANNING_OPTIMIZATION_POLICY_VERSION,
  PLANNING_OPTIMIZATION_PROTOCOL_VERSION,
  PLANNING_OPTIMIZATION_RECEIPT_VERSION,
  PLANNING_OPTIMIZATION_REGISTRY_VERSION,
  type PlanningCandidateEvaluation,
  type PlanningCandidateSpec,
  type PlanningOptimizationCheckpoint,
  type PlanningOptimizationPolicy,
  type PlanningOptimizationProblem,
  type PlanningOptimizationRunResult,
  type PlanningProgressVector,
} from "@/lib/planning-optimization/types";

export type PlanningCandidateEvaluator<TPayload, TResult, TContinuation> = (params: {
  candidate: PlanningCandidateSpec<TPayload>;
  previous: TContinuation | null;
  policy: PlanningOptimizationPolicy;
}) => PlanningCandidateEvaluation<TResult, TContinuation>;

const emptyProgress = (): PlanningProgressVector => ({
  version: 1,
  errorsBefore: 0,
  errorsAfter: 0,
  movedSlots: 0,
  finishDeltaDays: 0,
  costDelta: 0,
  frontierDelta: 0,
});

const buildInputFingerprint = (problem: PlanningOptimizationProblem): string =>
  buildSemanticHash({
    kind: problem.kind,
    projectId: problem.projectId,
    input: problem.input,
    scopeFingerprint: problem.scopeFingerprint,
    allowedLeverCodes: normalizeAllowedPlanningLevers(problem.allowedLeverCodes),
    methodologyVersion: PLANNING_OPTIMIZATION_METHOD_VERSION,
    registryVersion: PLANNING_OPTIMIZATION_REGISTRY_VERSION,
    policyVersion: problem.policyVersion ?? PLANNING_OPTIMIZATION_POLICY_VERSION,
    ...(problem.searchMethod ? { searchMethod: problem.searchMethod } : {}),
  });

const buildCandidateSpaceFingerprint = (candidates: Array<PlanningCandidateSpec>): string =>
  buildSemanticHash(candidates.map(candidate => ({
    id: candidate.id,
    layer: candidate.layer,
    leverCodes: [...candidate.leverCodes].sort(),
    scopeFingerprint: candidate.scopeFingerprint,
    payload: candidate.payload,
  })));

export const createPlanningOptimizationRunId = (params: {
  projectId: string;
  inputFingerprint: string;
  candidateSpaceFingerprint: string;
}): string => {
  // Input fingerprints identify the problem; a fresh attempt owns a separate checkpoint.
  const attemptId = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `planning-${buildSemanticHash({ ...params, attemptId }).slice(7, 31)}`;
};

const isCheckpointCompatible = <TResult, TContinuation>(params: {
  checkpoint: PlanningOptimizationCheckpoint<TResult, TContinuation>;
  problem: PlanningOptimizationProblem;
  inputFingerprint: string;
  candidateSpaceFingerprint: string;
}): boolean => {
  const { checkpoint, problem } = params;
  return checkpoint.protocolVersion === PLANNING_OPTIMIZATION_PROTOCOL_VERSION &&
    checkpoint.projectId === problem.projectId &&
    checkpoint.projectRevision === problem.projectRevision &&
    checkpoint.inputFingerprint === params.inputFingerprint &&
    checkpoint.candidateSpaceFingerprint === params.candidateSpaceFingerprint &&
    checkpoint.methodologyVersion === PLANNING_OPTIMIZATION_METHOD_VERSION &&
    checkpoint.registryVersion === PLANNING_OPTIMIZATION_REGISTRY_VERSION &&
    checkpoint.policyVersion === (problem.policyVersion ?? PLANNING_OPTIMIZATION_POLICY_VERSION);
};

export const runPlanningOptimization = <TPayload, TResult, TContinuation>(params: {
  problem: PlanningOptimizationProblem;
  baseline: PlanningCandidateEvaluation<TResult, TContinuation>;
  candidates: Array<PlanningCandidateSpec<TPayload>>;
  evaluate: PlanningCandidateEvaluator<TPayload, TResult, TContinuation>;
  checkpoint?: PlanningOptimizationCheckpoint<TResult, TContinuation> | null;
  policy?: Partial<PlanningOptimizationPolicy>;
  generatedAt?: string;
}): PlanningOptimizationRunResult<TResult, TContinuation> => {
  const policy = { ...DEFAULT_PLANNING_OPTIMIZATION_POLICY, ...params.policy };
  const candidates = [...params.candidates]
    .filter(candidate => candidate.leverCodes.every(code => params.problem.allowedLeverCodes.includes(code)))
    .sort((left, right) => left.layer - right.layer || left.id.localeCompare(right.id));
  const inputFingerprint = buildInputFingerprint(params.problem);
  const candidateSpaceFingerprint = buildCandidateSpaceFingerprint(candidates);
  const compatibleCheckpoint = params.checkpoint && isCheckpointCompatible({
    checkpoint: params.checkpoint,
    problem: params.problem,
    inputFingerprint,
    candidateSpaceFingerprint,
  }) ? params.checkpoint : null;
  if (params.checkpoint && !compatibleCheckpoint) {
    throw new Error("Planning optimization checkpoint is stale or incompatible.");
  }
  const runId = compatibleCheckpoint?.runId ?? createPlanningOptimizationRunId({
    projectId: params.problem.projectId,
    inputFingerprint,
    candidateSpaceFingerprint,
  });
  const evaluations = compatibleCheckpoint ? [...compatibleCheckpoint.evaluations] : [];
  let nextCandidateIndex = compatibleCheckpoint?.nextCandidateIndex ?? 0;
  let activeCandidateId = compatibleCheckpoint?.activeCandidateId ?? null;
  let activeContinuation: TContinuation | null = compatibleCheckpoint
    ? compatibleCheckpoint.activeContinuation
    : null;
  let blocksUsed = 0;
  let lastProgress = compatibleCheckpoint?.lastProgress ?? null;
  let lastSemanticStateHash = compatibleCheckpoint?.lastSemanticStateHash ?? null;
  let repeatedState = false;
  let blockMadeProgress = false;
  const previousContinuationCount = compatibleCheckpoint?.runCounters.continuationCount ?? 0;
  const inspectOnly = Boolean(compatibleCheckpoint && policy.candidateBlocksPerRun === 0);

  while (nextCandidateIndex < candidates.length && blocksUsed < policy.candidateBlocksPerRun) {
    const candidate = candidates[nextCandidateIndex];
    const wasContinuingCandidate = activeCandidateId === candidate.id && activeContinuation !== null;
    activeCandidateId = candidate.id;
    let evaluation = params.evaluate({
      candidate,
      previous: activeContinuation,
      policy,
    });
    if (params.problem.kind === "period") {
      const before = buildPlanningFrontier({ baseline: params.baseline, candidates: evaluations, specs: candidates }).frontier;
      const after = buildPlanningFrontier({ baseline: params.baseline,
        candidates: [...evaluations.filter(item => item.candidateId !== evaluation.candidateId), evaluation], specs: candidates }).frontier;
      const identities = (frontier: typeof before) => new Set(frontier.map(item => `${item.candidateId}:${item.semanticStateHash}`));
      const beforeIds = identities(before);
      const afterIds = identities(after);
      const previous = evaluations.find(item => item.candidateId === evaluation.candidateId);
      evaluation = { ...evaluation, progress: { ...evaluation.progress,
        errorsBefore: previous?.progress.errorsAfter ?? params.baseline.progress.errorsAfter,
        frontierDelta: [...afterIds].filter(id => !beforeIds.has(id)).length + [...beforeIds].filter(id => !afterIds.has(id)).length,
      } };
    }
    blocksUsed += 1;
    lastProgress = evaluation.progress;
    blockMadeProgress = blockMadeProgress || hasMeasurablePlanningProgress(evaluation.progress);
    repeatedState = Boolean(
      wasContinuingCandidate &&
      lastSemanticStateHash &&
      lastSemanticStateHash === evaluation.semanticStateHash
    );
    lastSemanticStateHash = evaluation.semanticStateHash;
    const existingIndex = evaluations.findIndex(item => item.candidateId === evaluation.candidateId);
    if (existingIndex >= 0) evaluations[existingIndex] = evaluation;
    else evaluations.push(evaluation);

    if (evaluation.needsContinuation && !repeatedState) {
      activeContinuation = evaluation.continuation;
      break;
    }
    activeContinuation = null;
    activeCandidateId = null;
    lastSemanticStateHash = null;
    nextCandidateIndex += 1;
    blockMadeProgress = true;
    if (repeatedState) break;
  }

  const workRemaining = nextCandidateIndex < candidates.length || activeContinuation !== null;
  const lastEvaluation = activeCandidateId
    ? evaluations.find(item => item.candidateId === activeCandidateId) ?? evaluations.at(-1) ?? null
    : evaluations.at(-1) ?? null;
  const termination = inspectOnly ? {
    executionState: compatibleCheckpoint!.executionState,
    capWasPauseReason: compatibleCheckpoint!.capWasPauseReason,
    stopCode: compatibleCheckpoint!.stopCode,
  } : classifyPlanningTermination({
    valid: evaluations.every(evaluation => evaluation.valid),
    workRemaining,
    progress: blockMadeProgress && workRemaining
      ? { ...(lastProgress ?? emptyProgress()), frontierDelta: Math.max(1, lastProgress?.frontierDelta ?? 0) }
      : lastProgress ?? emptyProgress(),
    repeatedState,
    interrupted: false,
    exhaustedSpace: !workRemaining,
    stopCode: lastEvaluation?.stopCode ?? null,
  });
  const hasValidResult = params.baseline.valid || evaluations.some(evaluation => evaluation.valid);
  const completeness = inspectOnly
    ? compatibleCheckpoint!.completeness
    : termination.executionState === "complete" ? "complete" : "partial";
  const validity = inspectOnly
    ? compatibleCheckpoint!.validity
    : !hasValidResult
    ? "invalid"
    : completeness === "complete"
    ? "complete_valid"
    : "partial_valid";
  const runCounters = inspectOnly ? compatibleCheckpoint!.runCounters : {
    uniqueCandidates: evaluations.length,
    totalRepairAttempts: evaluations.reduce((sum, evaluation) => sum + evaluation.counters.repairAttemptsUsed, 0),
    totalCompactionPasses: evaluations.reduce((sum, evaluation) => sum + evaluation.counters.compactionPassesUsed, 0),
    continuationCount: previousContinuationCount + (compatibleCheckpoint ? 1 : 0),
    cacheHits: compatibleCheckpoint?.runCounters.cacheHits ?? 0,
    displayLimit: policy.displayLimit,
  };
  const checkpoint: PlanningOptimizationCheckpoint<TResult, TContinuation> = inspectOnly
    ? compatibleCheckpoint!
    : {
    protocolVersion: PLANNING_OPTIMIZATION_PROTOCOL_VERSION,
    runId,
    checkpointRevision: (compatibleCheckpoint?.checkpointRevision ?? 0) + 1,
    writerId: null,
    writerLeaseUntil: null,
    projectId: params.problem.projectId,
    projectRevision: params.problem.projectRevision,
    inputFingerprint,
    candidateSpaceFingerprint,
    methodologyVersion: PLANNING_OPTIMIZATION_METHOD_VERSION,
    registryVersion: PLANNING_OPTIMIZATION_REGISTRY_VERSION,
    policyVersion: params.problem.policyVersion ?? PLANNING_OPTIMIZATION_POLICY_VERSION,
    nextCandidateIndex,
    activeCandidateId,
    activeContinuation,
    evaluations,
    runCounters,
    lastProgress,
    lastSemanticStateHash,
    ...(params.problem.kind === "period" ? { searchPolicy: {
      ...(compatibleCheckpoint?.searchPolicy ?? policy),
      candidateBlocksPerRun: Math.max(compatibleCheckpoint?.searchPolicy?.candidateBlocksPerRun ?? 0, policy.candidateBlocksPerRun),
    } } : {}),
    executionState: termination.executionState,
    validity,
    completeness,
    capWasPauseReason: termination.capWasPauseReason,
    stopCode: termination.stopCode,
      };
  const frontierResult = buildPlanningFrontier({
    baseline: params.baseline,
    candidates: evaluations,
    specs: candidates,
  });
  const selectedByMode = params.problem.kind === "period"
    ? selectPeriodPlanningFrontier(frontierResult.frontier)
    : selectPlanningFrontierByMode(frontierResult.frontier);
  const searchQuality = params.problem.kind === "period" ? buildPeriodSearchQuality({
    inputFingerprint, candidateSpaceFingerprint, algorithmVersions: params.problem.searchMethod?.algorithmVersions ?? [],
    seed: params.problem.searchMethod?.seed ?? 0, policy: checkpoint.searchPolicy ?? policy, specs: candidates, decisions: frontierResult.decisions,
    frontier: frontierResult.frontier, selectedByMode, complete: completeness === "complete",
  }) : undefined;
  const semanticResultHash = buildSemanticHash({
    inputFingerprint,
    candidateSpaceFingerprint,
    executionState: checkpoint.executionState,
    validity,
    completeness,
    frontier: frontierResult.frontier.map(candidate => ({
      id: candidate.candidateId,
      metrics: candidate.metrics,
      semanticStateHash: candidate.semanticStateHash,
    })),
    selectedByMode,
    stopCode: checkpoint.stopCode,
    ...(searchQuality ? { searchQuality } : {}),
  });

  return {
    baseline: frontierResult.baseline,
    frontier: frontierResult.frontier,
    checkedCandidates: frontierResult.decisions,
    selectedByMode,
    receipt: {
      receiptVersion: PLANNING_OPTIMIZATION_RECEIPT_VERSION,
      methodologyVersion: PLANNING_OPTIMIZATION_METHOD_VERSION,
      optimizerVersion: PLANNING_OPTIMIZATION_METHOD_VERSION,
      registryVersion: PLANNING_OPTIMIZATION_REGISTRY_VERSION,
      policyVersion: params.problem.policyVersion ?? PLANNING_OPTIMIZATION_POLICY_VERSION,
      runId,
      projectId: params.problem.projectId,
      projectRevision: params.problem.projectRevision,
      inputFingerprint,
      candidateSpaceFingerprint,
      executionState: checkpoint.executionState,
      validity,
      completeness,
      capWasPauseReason: checkpoint.capWasPauseReason,
      stopCode: checkpoint.stopCode,
      activeCandidateId,
      activeCandidateCounters: lastEvaluation?.counters ?? null,
      runCounters,
      lastProgress,
      frontierIds: frontierResult.frontier.map(candidate => candidate.candidateId),
      selectedByMode,
      semanticResultHash,
      generatedAt: params.generatedAt ?? new Date().toISOString(),
      checkpoint,
      ...(searchQuality ? { searchQuality } : {}),
    },
  };
};
