"use strict";

const { buildSemanticHash } = require("./stableHash");
const { buildPeriodWorkLedger } = require("./periodWorkLedger");
const { getTaskWorkingDateKeys, getTaskSegmentWorkingDateKeys } = require("../periodPlans");
const { restorePeriodExplanationSnapshot } = require("./periodExplanationMaterialization");
const { verifyPeriodPlan } = require("./periodPlanVerification");
const { calculateProjectForecast } = require("./periodForecast");

const positiveProfile = profile => Object.entries(profile || {}).filter(([, hours]) => hours > 0)
  .sort(([left], [right]) => left.localeCompare(right));

// A recommendation compares the checked set, so every feasible evaluation must
// describe its own saved schedule. Reuse identical materializations per request.
const verifyPeriodCheckedCandidates = ({ source, request, receipt }) => {
  const violations = [];
  const calendar = { getWorkingDateKeys: getTaskWorkingDateKeys, getSegmentWorkingDateKeys: getTaskSegmentWorkingDateKeys };
  const sourceLedger = buildPeriodWorkLedger({ snapshot: source, request, ...calendar });
  const movable = sourceLedger.entries.filter(entry => entry.scope !== "fixed" && (entry.movableRemainingHours ?? entry.remainingHours) > 0);
  const sourcePlacement = new Map(movable.map(entry => [entry.taskId, buildSemanticHash(positiveProfile(entry.derivedDailyHours))]));
  const expectedLines = movable.map(entry => `period-task-${entry.taskId}`).sort();
  const cache = receipt.periodExplanations;
  const measured = new Map();
  for (const evaluation of receipt.checkpoint.evaluations) {
    if (!evaluation.valid || evaluation.needsContinuation) continue;
    const fail = code => violations.push({ code, candidateId: evaluation.candidateId });
    const explanation = cache.explanations?.[cache.candidates?.[evaluation.candidateId]];
    const state = cache.states?.[explanation?.candidateKey];
    const wip = evaluation.result?.activeBlockLimitPerResource;
    const fullRequest = { ...request, activeBlockLimitPerResource: wip };
    if (!state?.materialization || buildSemanticHash(state.materialization.request) !== buildSemanticHash(fullRequest) ||
      explanation.policy?.activeBlockLimitPerResource !== wip || !Array.isArray(explanation.policy?.lineIds) ||
      buildSemanticHash([...explanation.policy.lineIds].sort()) !== buildSemanticHash(expectedLines)) {
      fail("checked_candidate_source_mismatch");
      continue;
    }
    const materializationKey = buildSemanticHash(state.materialization);
    let result = measured.get(materializationKey);
    if (!result) {
      let snapshot;
      try { snapshot = restorePeriodExplanationSnapshot({ source, materialization: state.materialization, taskPatchSets: cache.taskPatchSets }); }
      catch { fail("checked_candidate_materialization_invalid"); continue; }
      const validation = verifyPeriodPlan({ source, candidate: snapshot, request: fullRequest, activeBlockLimitPerResource: wip });
      const costs = calculateProjectForecast({ source, snapshot, request: fullRequest });
      const movedTaskCount = snapshot.tasksData.reduce((count, task) => count + (
        task.plannedDailyHours && sourcePlacement.has(task.id) &&
        sourcePlacement.get(task.id) !== buildSemanticHash(positiveProfile(task.plannedDailyHours)) ? 1 : 0), 0);
      result = { validation, policy: snapshot.planningPolicy?.activeBlockLimitPerResource,
        ledger: new Map(buildPeriodWorkLedger({ snapshot, request: fullRequest, ...calendar }).entries.map(entry => [entry.taskId, entry])),
        metrics: { finishDate: costs.deadline ?? "", projectPlannedCost: costs.planned?.totalCost ?? null,
          forecastAtCompletion: costs.forecastAtCompletion?.totalCost ?? null,
          durationDays: costs.deadline ? Math.max(1, Math.round((Date.parse(costs.deadline) - Date.parse(request.range.startDate)) / 86400000) + 1) : 0,
          movedTaskCount } };
      measured.set(materializationKey, result);
    }
    if (!result.validation.valid || state.valid !== result.validation.valid || result.policy !== wip ||
      buildSemanticHash(state.validation) !== buildSemanticHash(result.validation)) fail("checked_candidate_validation_mismatch");
    if (Object.entries(result.metrics).some(([field, value]) => evaluation.metrics?.[field] !== value)) fail("checked_candidate_metrics_mismatch");
    const slots = evaluation.result?.schedule?.slots;
    const errors = evaluation.result?.unfixableErrors;
    if (!Array.isArray(slots) || !Array.isArray(errors) || errors.length ||
      evaluation.semanticStateHash !== buildSemanticHash({ slots, errors, policy: wip }) ||
      explanation.candidateSemanticHash !== evaluation.semanticStateHash) {
      fail("checked_candidate_evaluation_mismatch");
      continue;
    }
    const byLineId = new Map(slots.map(slot => [slot.lineId, slot]));
    if (byLineId.size !== slots.length || byLineId.size !== movable.length) fail("checked_candidate_scope_mismatch");
    for (const entry of movable) {
      const slot = byLineId.get(`period-task-${entry.taskId}`);
      const placed = result.ledger.get(entry.taskId);
      const profile = placed && Object.fromEntries(Object.entries(placed.derivedDailyHours)
        .filter(([date, hours]) => hours > 0 && (entry.scope === "full" || date >= request.freezeBoundary)));
      const slotProfile = slot && Object.fromEntries(positiveProfile(slot.hoursPerDay));
      const dates = profile && Object.keys(profile).sort();
      if (!slot || !profile || buildSemanticHash(profile) !== buildSemanticHash(slotProfile) ||
        Math.round(slot.totalHours * 10000) !== Math.round((entry.movableRemainingHours ?? entry.remainingHours) * 10000) ||
        slot.startDate !== dates[0] || slot.endDate !== dates.at(-1) || !entry.resourceIds.includes(slot.resourceId)) {
        fail("checked_candidate_slot_mismatch");
        break;
      }
    }
  }
  return violations;
};

module.exports = { verifyPeriodCheckedCandidates };
