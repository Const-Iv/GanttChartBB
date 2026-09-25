"use strict";

const { buildSemanticHash } = require("./stableHash");
const { snapshotHash } = require("./periodPlanCertificate");
const { verifyPeriodExplanationStates } = require("./periodExplanationVerification");
const { verifyPeriodCheckedCandidates } = require("./periodCheckedCandidates");
const { PERIOD_VALIDATOR_VERSION } = require("./periodPlanValidation");
const { FORECAST_MODEL_VERSION } = require("./periodForecast");
const { PERIOD_OBJECTIVE_VERSION } = require("./periodObjectives");
const { buildPeriodSearchObjectiveEvidence } = require("./periodSearchObjectives");
const { restorePeriodExplanationSnapshot } = require("./periodExplanationMaterialization");

const PERIOD_CANDIDATE_EVIDENCE_VERSION = "period-candidate-evidence-v1";
const evidenceParts = (receipt, candidateId) => {
  const cache = receipt?.periodExplanations;
  const explanation = cache?.explanations?.[cache.candidates?.[candidateId]];
  const evaluation = receipt?.checkpoint?.evaluations?.find(item => item.candidateId === candidateId);
  if (cache?.version !== "period-explanations-v5" || explanation?.status !== "ready" || !evaluation || !receipt.searchQuality ||
    !Array.isArray(explanation.marginalEffects) || !Array.isArray(explanation.chain) || !Array.isArray(evaluation.result?.schedule?.slots) ||
    !Array.isArray(evaluation.result?.unfixableErrors)) return null;
  const keys = new Set([explanation.publishedKey, explanation.candidateKey,
    ...explanation.marginalEffects.flatMap(effect => [effect.withoutKey, effect.withKey]),
    ...explanation.chain.flatMap(step => [step.beforeKey, step.afterKey])]);
  const states = Object.fromEntries([...keys].sort().map(key => [key, cache.states[key]]));
  if (Object.values(states).some(state => !state)) return null;
  return { explanation, evaluation, states };
};

const createPeriodCandidateEvidence = ({ source, candidate, request, receipt, candidateId }) => {
  const parts = evidenceParts(receipt, candidateId);
  if (!parts) return null;
  const body = { version: PERIOD_CANDIDATE_EVIDENCE_VERSION, runId: receipt.runId, candidateId,
    projectRevision: receipt.projectRevision, inputFingerprint: receipt.inputFingerprint,
    candidateSpaceFingerprint: receipt.candidateSpaceFingerprint,
    sourceHash: snapshotHash(source), candidateHash: snapshotHash(candidate), requestHash: buildSemanticHash(request),
    candidateSemanticHash: parts.evaluation.semanticStateHash, activeBlockLimitPerResource: parts.explanation.policy.activeBlockLimitPerResource,
    explanationHash: buildSemanticHash(parts.explanation), controlStatesHash: buildSemanticHash(parts.states),
    evaluationHash: buildSemanticHash(parts.evaluation), searchQualityHash: buildSemanticHash(receipt.searchQuality) };
  return { ...body, hash: buildSemanticHash(body) };
};

const evidenceError = (code, violations = []) => Object.assign(new Error("Period candidate evidence is missing, stale or inconsistent."), { code, violations });
const assertPeriodCandidateEvidence = (input) => {
  const { source, candidate, request, receipt, candidateId, evidence } = input;
  const fresh = createPeriodCandidateEvidence(input);
  if (!fresh || evidence?.version !== PERIOD_CANDIDATE_EVIDENCE_VERSION) throw evidenceError("PERIOD_REPLAN_EVIDENCE_REQUIRED");
  if (buildSemanticHash(fresh) !== buildSemanticHash(evidence)) throw evidenceError("PERIOD_REPLAN_EVIDENCE_MISMATCH");
  const { explanation, evaluation, states } = evidenceParts(receipt, candidateId);
  const quality = receipt.searchQuality;
  const violations = [];
  const fail = code => violations.push({ code });
  const wip = candidate.planningPolicy?.activeBlockLimitPerResource;
  const candidateHash = buildSemanticHash({ slots: evaluation.result.schedule.slots,
    errors: evaluation.result.unfixableErrors, policy: evaluation.result.activeBlockLimitPerResource });
  if (!evaluation.valid || evaluation.needsContinuation || evaluation.result.unfixableErrors.length ||
    evaluation.semanticStateHash !== candidateHash || explanation.candidateSemanticHash !== candidateHash ||
    evaluation.result.activeBlockLimitPerResource !== wip || explanation.policy.activeBlockLimitPerResource !== wip) fail("candidate_evaluation_mismatch");
  if (receipt.checkpoint.inputFingerprint !== receipt.inputFingerprint || receipt.periodExplanations.inputFingerprint !== receipt.inputFingerprint ||
    explanation.inputFingerprint !== receipt.inputFingerprint || receipt.checkpoint.runId !== receipt.runId ||
    receipt.checkpoint.projectRevision !== receipt.projectRevision || receipt.checkpoint.projectId !== receipt.projectId ||
    [receipt.executionState, receipt.checkpoint.executionState, receipt.validity, receipt.checkpoint.validity].includes("stale")) fail("candidate_input_mismatch");
  const checked = quality.checked;
  if (quality.version !== "period-search-quality-v1" || quality.globalOptimumProven !== false || quality.infeasibilityProven !== false ||
    quality.seed !== 0 || quality.inputFingerprint !== receipt.inputFingerprint || quality.candidateSpaceFingerprint !== receipt.candidateSpaceFingerprint ||
    quality.costMetric !== "forecastAtCompletion" || !Array.isArray(checked) ||
    quality.checkedCandidateCount !== checked?.length || quality.checkedCandidateCount !== receipt.checkpoint.evaluations.length ||
    quality.plannedCandidateCount < quality.checkedCandidateCount ||
    quality.lowerBounds?.finishDate !== null || quality.lowerBounds?.cost !== null) fail("search_quality_mismatch");
  if (Array.isArray(checked)) {
    const byId = new Map(checked.map(item => [item.candidateId, item]));
    if (byId.size !== checked.length) fail("search_quality_duplicate_candidate");
    for (const item of receipt.checkpoint.evaluations) {
      const check = byId.get(item.candidateId);
      if (!check || check.semanticStateHash !== item.semanticStateHash || check.valid !== item.valid || check.complete !== !item.needsContinuation ||
        check.activeBlockLimitPerResource !== item.result.activeBlockLimitPerResource) fail("search_quality_evaluation_mismatch");
    }
    if (quality.complete && (quality.plannedCandidateCount !== checked.length || checked.some(item => !item.complete))) fail("search_quality_incomplete");
    if (byId.get(candidateId)?.strategy !== explanation.policy.strategy) fail("search_quality_policy_mismatch");
  }
  const expectedAlgorithms = ["period-queues-v1", "period-placement-v4", PERIOD_VALIDATOR_VERSION, PERIOD_OBJECTIVE_VERSION, FORECAST_MODEL_VERSION];
  if (buildSemanticHash(quality.algorithmVersions) !== buildSemanticHash(expectedAlgorithms) || quality.objectiveVersion !== PERIOD_OBJECTIVE_VERSION ||
    quality.status !== (quality.complete ? "best_in_checked_space" : "feasible_not_exhaustive") ||
    quality.stopReason !== (quality.complete ? "checked_space_exhausted" : "work_remaining") ||
    quality.lowerBounds.reason !== "no_bound_for_full_model" || !quality.budget || !receipt.checkpoint.searchPolicy ||
    buildSemanticHash(quality.budget) !== buildSemanticHash(receipt.checkpoint.searchPolicy)) fail("search_method_mismatch");
  violations.push(...verifyPeriodCheckedCandidates({ source, request, receipt }));
  const { taskPatchSets, taskChangeSets, profileSets } = receipt.periodExplanations;
  const proof = verifyPeriodExplanationStates({ source, candidate, request, explanation, states, taskPatchSets, taskChangeSets, profileSets });
  if (!proof.valid) violations.push(...proof.violations);
  else {
    const publishedSnapshot = restorePeriodExplanationSnapshot({ source, materialization: states[explanation.publishedKey].materialization, taskPatchSets });
    const objectives = buildPeriodSearchObjectiveEvidence({ source, request, publishedSnapshot, evaluations: receipt.checkpoint.evaluations });
    for (const field of ["objectiveSet", "balanceScale", "selectedByMode"]) {
      if (buildSemanticHash(quality[field] ?? null) !== buildSemanticHash(objectives[field])) fail(`search_${field}_mismatch`);
    }
    if (buildSemanticHash(receipt.frontierIds ?? null) !== buildSemanticHash(objectives.frontierIds) ||
      buildSemanticHash(receipt.selectedByMode ?? null) !== buildSemanticHash(objectives.selectedByMode)) fail("search_recommendations_mismatch");
  }
  const metrics = states[explanation.candidateKey].outcome;
  if (evaluation.metrics.finishDate !== metrics.deadline || evaluation.metrics.forecastAtCompletion !== metrics.forecastAtCompletion ||
    evaluation.metrics.projectPlannedCost !== metrics.plannedCost) fail("candidate_metrics_mismatch");
  if (violations.length) throw evidenceError("PERIOD_REPLAN_EVIDENCE_INVALID", violations);
  return fresh;
};

module.exports = { PERIOD_CANDIDATE_EVIDENCE_VERSION, createPeriodCandidateEvidence, assertPeriodCandidateEvidence };
