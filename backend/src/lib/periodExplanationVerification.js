"use strict";

const { buildSemanticHash } = require("./stableHash");
const { buildPeriodWorkLedger, stableValue } = require("./periodWorkLedger");
const { getTaskWorkingDateKeys, getTaskSegmentWorkingDateKeys } = require("../periodPlans");
const { normalizeProjectPlanningPolicy } = require("./projectPlanningPolicy");
const { calculateProjectForecast, calculatePeriodForecast } = require("./periodForecast");
const { verifyPeriodPlan } = require("./periodPlanVerification");
const { snapshotHash } = require("./periodPlanCertificate");
const { restorePeriodExplanationSnapshot } = require("./periodExplanationMaterialization");
const { measurePeriodAbsenceExposure } = require("./periodAbsenceEvidence");
const { provePeriodControlConflict } = require("./periodControlConflict");
const { buildPeriodJointEffects, reconciledPeriodDeltas } = require("./periodJointEffects");

const same = (left, right) => buildSemanticHash(stableValue(left)) === buildSemanticHash(stableValue(right));
const ledgerFor = (snapshot, request) => buildPeriodWorkLedger({ snapshot, request,
  getWorkingDateKeys: getTaskWorkingDateKeys, getSegmentWorkingDateKeys: getTaskSegmentWorkingDateKeys });
const difference = (before, after) => ({
  calendarDays: before.deadline && after.deadline
    ? Math.round((Date.parse(`${after.deadline}T12:00:00Z`) - Date.parse(`${before.deadline}T12:00:00Z`)) / 86400000) : null,
  plannedCost: before.plannedCost === null || after.plannedCost === null ? null
    : (Math.round(after.plannedCost * 100) - Math.round(before.plannedCost * 100)) / 100,
  fullCost: before.forecastAtCompletion === null || after.forecastAtCompletion === null ? null
    : (Math.round(after.forecastAtCompletion * 100) - Math.round(before.forecastAtCompletion * 100)) / 100,
});
const outcomeFor = (source, snapshot, request, periods) => {
  const costs = calculateProjectForecast({ source, snapshot, request });
  const metrics = (cost) => ({ plannedCost: cost.planned?.totalCost ?? null, actualCost: cost.actual?.totalCost ?? null,
    remainingForecastCost: cost.remainingForecast?.totalCost ?? null, forecastAtCompletion: cost.forecastAtCompletion?.totalCost ?? null });
  return { deadline: costs.deadline, ...metrics(costs), periods: periods.map(period => ({ id: period.id,
    ...metrics(calculatePeriodForecast({ source, snapshot, request, startDate: period.startDate, endDate: period.endDate })) })) };
};

// A successful client flag or hash is not evidence of valid controls. Rebuild
// their snapshots from the authoritative source and recompute the invariants.
const verifyPeriodExplanationStates = ({ source, candidate, request, explanation, states, taskPatchSets = {}, taskChangeSets = {}, profileSets = {} }) => {
  const violations = [];
  const fail = (code, detail = {}) => violations.push({ code, ...detail });
  if (!explanation || explanation.status !== "ready" || !states || !Array.isArray(explanation.changedInputs) ||
    !Array.isArray(explanation.marginalEffects) || !Array.isArray(explanation.chain) || !explanation.policy) {
    return { valid: false, violations: [{ code: "explanation_not_ready" }], controls: [] };
  }
  const oldWip = normalizeProjectPlanningPolicy(source.planningPolicy).activeBlockLimitPerResource;
  const newWip = normalizeProjectPlanningPolicy(candidate.planningPolicy).activeBlockLimitPerResource;
  const full = { ...request, activeBlockLimitPerResource: newWip };
  const factors = [
    ...(oldWip === newWip ? [] : [{ id: "wip", kind: "wip", before: oldWip, after: newWip }]),
    ...request.availabilityDrafts.map(draft => ({ id: `availability:${draft.id}`, kind: "availability",
      before: source.resourceCalendars.find(calendar => calendar.resourceId === draft.resourceId)?.exceptions.find(item => item.id === draft.id) ?? null,
      after: draft })),
    ...request.budgetRows.map(row => ({ id: `budget:${row.id}`, kind: "budget", before: null, after: row })),
  ];
  if (!same(explanation.changedInputs.map(({ id, kind, before, after }) => ({ id, kind, before, after })), factors)) fail("explanation_inputs_mismatch");
  if (explanation.policy.activeBlockLimitPerResource !== newWip) fail("explanation_policy_mismatch");
  const requestWith = (ids) => ({ ...full, activeBlockLimitPerResource: ids.has("wip") ? newWip : oldWip,
    budgetRows: full.budgetRows.filter(row => ids.has(`budget:${row.id}`)),
    availabilityDrafts: full.availabilityDrafts.filter(draft => ids.has(`availability:${draft.id}`)) });
  const baseRequest = requestWith(new Set());
  const checked = new Map();
  const checkState = (key, expectedRequest, published = false, allowConflict = true) => {
    const state = states[key];
    if (!state || state.key !== key || !state.materialization || !same(state.materialization.request, expectedRequest) ||
      state.requestHash !== buildSemanticHash(expectedRequest)) { fail("control_request_mismatch", { key }); return null; }
    if (checked.has(key)) return checked.get(key);
    let snapshot;
    try { snapshot = restorePeriodExplanationSnapshot({ source, materialization: state.materialization, taskPatchSets }); }
    catch { fail("control_materialization_invalid", { key }); return null; }
    if (snapshot.planningPolicy.activeBlockLimitPerResource !== expectedRequest.activeBlockLimitPerResource) fail("control_policy_mismatch", { key });
    const validation = verifyPeriodPlan({ source, candidate: snapshot, request: expectedRequest,
      activeBlockLimitPerResource: expectedRequest.activeBlockLimitPerResource, baseline: published });
    const conflict = !published && !validation.valid ? provePeriodControlConflict({ source, request: expectedRequest }) : null;
    const proven = allowConflict && conflict !== null && same(state.conflict, conflict) && state.quality?.infeasibilityProven === true;
    if ((!published && !validation.valid && !proven) || state.valid !== validation.valid || !same(state.validation, validation)) {
      fail("control_validation_mismatch", { key, violations: validation.violations });
    }
    if (state.quality?.globalOptimumProven !== false || state.quality?.seed !== 0 ||
      state.quality?.infeasibilityProven !== (conflict !== null) || !same(state.conflict ?? null, conflict)) {
      fail("control_conflict_proof_mismatch", { key });
    }
    if (!state.complete) fail("control_incomplete", { key });
    const measured = outcomeFor(source, snapshot, expectedRequest, request.budgetRows);
    const outcome = proven ? { deadline: null, plannedCost: null, actualCost: null, remainingForecastCost: null,
      forecastAtCompletion: null, periods: measured.periods.map(period => ({ id: period.id,
        plannedCost: null, actualCost: null, remainingForecastCost: null, forecastAtCompletion: null })) } : measured;
    if (!same(outcome, state.outcome)) fail("control_metrics_mismatch", { key });
    if (!proven && (request.budgetRows.length > 0 && outcome.forecastAtCompletion === null || outcome.deadline === null)) fail("control_metrics_unknown", { key });
    const ledger = ledgerFor(snapshot, expectedRequest);
    const profiles = Object.fromEntries(ledger.entries.map(entry => [entry.taskId, entry.derivedDailyHours]));
    const profileKey = state.profileSetKey;
    const storedProfiles = profileKey ? profileSets[profileKey] : state.profiles;
    if (!same(profiles, storedProfiles) || profileKey && (state.profiles !== undefined ||
      !storedProfiles || buildSemanticHash(storedProfiles) !== profileKey)) fail("control_profile_mismatch", { key });
    const result = { key, snapshot, snapshotHash: snapshotHash(snapshot), outcome, profiles, valid: validation.valid };
    checked.set(key, result);
    return result;
  };
  const published = checkState(explanation.publishedKey, baseRequest, true);
  const selected = checkState(explanation.candidateKey, full, false, false);
  if (selected && selected.snapshotHash !== snapshotHash(candidate)) fail("explanation_candidate_mismatch");
  const sourceLedger = ledgerFor(source, full);
  const workById = new Map(sourceLedger.entries.map(entry => [entry.taskId, entry]));
  const taskById = new Map(source.tasksData.map(task => [task.id, task]));
  const corrections = new Map(sourceLedger.entries.filter(entry => entry.drift === "derived_profile_correction" && entry.scope === "full").map(entry => [entry.taskId, entry]));
  const canonical = { ...source, tasksData: source.tasksData.map(task => corrections.has(task.id)
    ? { ...task, plannedDailyHours: corrections.get(task.id).derivedDailyHours } : task) };
  if (published && published.snapshotHash !== snapshotHash(canonical)) fail("explanation_published_mismatch");
  if (explanation.marginalEffects.length !== factors.length || !same(explanation.marginalEffects.map(effect => effect.inputId), factors.map(factor => factor.id))) {
    fail("explanation_marginals_incomplete");
  }
  for (const effect of explanation.marginalEffects) {
    const without = checkState(effect.withoutKey, requestWith(new Set(factors.filter(factor => factor.id !== effect.inputId).map(factor => factor.id))));
    const delta = without?.valid && selected?.valid ? difference(without.outcome, selected.outcome) : null;
    if (effect.withKey !== explanation.candidateKey || !without || !selected || !same(effect.delta, delta)) {
      fail("marginal_effect_mismatch", { inputId: effect.inputId });
    }
    if (without?.valid && selected?.valid) {
      const affected = Object.keys(selected.profiles).filter(id => !same(selected.profiles[id], without.profiles[id]));
      if (!same([...affected].sort(), [...effect.affectedTaskIds ?? []].sort())) fail("marginal_tasks_mismatch", { inputId: effect.inputId });
      const draft = request.availabilityDrafts.find(item => `availability:${item.id}` === effect.inputId);
      if (draft) {
        const exposure = measurePeriodAbsenceExposure({ source, withRequest: full,
          withoutRequest: states[effect.withoutKey].materialization.request, draft, withState: selected, withoutState: without });
        if (!same(exposure, effect.absence)) fail("absence_exposure_mismatch", { inputId: effect.inputId });
      }
    } else if (!same(effect.affectedTaskIds, []) || effect.absence !== undefined) {
      fail("unavailable_marginal_has_fabricated_details", { inputId: effect.inputId });
    }
  }
  if (explanation.chain.length !== factors.length + 2) fail("explanation_chain_incomplete");
  let previous = published;
  const enabled = new Set();
  for (let index = 0; index < explanation.chain.length; index += 1) {
    const step = explanation.chain[index];
    const expectedKind = index === 0 ? "rebuild" : index === factors.length + 1 ? "optimization" : "input";
    const factor = expectedKind === "input" ? factors[index - 1] : null;
    if (factor) enabled.add(factor.id);
    if (step.kind !== expectedKind || !same(step.inputIds, factor ? [factor.id] : [])) fail("explanation_chain_order_mismatch", { index });
    const next = expectedKind === "optimization" ? selected : checkState(step.afterKey, requestWith(enabled));
    const delta = previous && next && (expectedKind === "rebuild" || previous.valid) && next.valid
      ? difference(previous.outcome, next.outcome) : null;
    if (!previous || !next || step.beforeKey !== previous.key || step.afterKey !== next.key || !same(step.delta, delta)) {
      fail("explanation_chain_delta_mismatch", { index });
    }
    previous = next;
  }
  if (published && selected) {
    const jointEffects = buildPeriodJointEffects(explanation.chain, states);
    if (!same(explanation.jointEffects, jointEffects)) fail("joint_effects_mismatch");
    const deltas = reconciledPeriodDeltas(explanation.chain, jointEffects);
    const sum = Object.fromEntries(["calendarDays", "plannedCost", "fullCost"].map(metric => {
      const scale = metric === "calendarDays" ? 1 : 100;
      return [metric, deltas.some(delta => delta === null || delta[metric] === null) ? null : deltas.reduce((total, delta) => total + Math.round(delta[metric] * scale), 0) / scale];
    }));
    const total = difference(published.outcome, selected.outcome);
    if (!same(total, sum) || !same(explanation.reconciliation, { total, sum, matches: true })) fail("explanation_reconciliation_mismatch");
    const taskRows = explanation.taskChangesKey ? taskChangeSets[explanation.taskChangesKey] : explanation.taskChanges;
    if (explanation.taskChangesKey && (explanation.taskChanges !== undefined || !taskRows || buildSemanticHash(taskRows) !== explanation.taskChangesKey)) {
      fail("explanation_task_set_hash_mismatch");
    }
    if (!Array.isArray(taskRows) || !same(taskRows.map(row => row.taskId).sort(), sourceLedger.entries.map(row => row.taskId).sort())) fail("explanation_task_set_mismatch");
    else for (const row of taskRows) {
      const work = workById.get(row.taskId);
      if (!same(row.before, published.profiles[row.taskId]) || !same(row.after, selected.profiles[row.taskId]) ||
        row.estimateHours !== work.estimateHours || row.actualHours !== work.actualHours || row.remainingHours !== work.remainingHours) {
        fail("explanation_task_work_mismatch", { taskId: row.taskId });
      }
      const left = published.profiles[row.taskId];
      const right = selected.profiles[row.taskId];
      const leftDates = Object.keys(left).filter(date => left[date] > 0).sort();
      const rightDates = Object.keys(right).filter(date => right[date] > 0).sort();
      const change = same(left, right) ? "unchanged" : leftDates[0] !== rightDates[0] || leftDates.at(-1) !== rightDates.at(-1) ? "moved" : "resplit";
      const periodHours = (profile, period) => Object.entries(profile).reduce((sum, [date, hours]) =>
        sum + (date >= period.startDate && date <= period.endDate ? Math.round(hours * 10000) : 0), 0) / 10000;
      const periods = request.budgetRows.map(period => ({ id: period.id, beforeHours: periodHours(left, period), afterHours: periodHours(right, period) }));
      if (row.name !== taskById.get(row.taskId).name || row.change !== change || !same(row.periods, periods) ||
        !same([...row.resourceIds ?? []].sort(), [...work.resourceIds].sort())) {
        fail("explanation_task_detail_mismatch", { taskId: row.taskId });
      }
    }
    const correctionRows = [...corrections.values()].map(entry => {
      const units = Object.values(entry.derivedDailyHours).reduce((sum, hours) => sum + Math.round(hours * 10000), 0);
      return { taskId: entry.taskId, rawProfileHours: entry.rawProfileHours, accountedHours: entry.accountedHours,
        canonicalHours: units / 10000, deltaHours: (units - Math.round(entry.accountedHours * 10000)) / 10000 };
    });
    const rawPlanned = calculateProjectForecast({ source, request: baseRequest }).planned?.totalCost ?? null;
    const accountingCostDelta = rawPlanned === null || published.outcome.plannedCost === null ? null
      : Math.round((published.outcome.plannedCost - rawPlanned) * 100) / 100;
    if (!same(explanation.accountingCorrection, { corrections: correctionRows, accountingCostDelta })) fail("accounting_correction_mismatch");
  }
  if (!same(explanation.work, sourceLedger.totals) || !Array.isArray(explanation.addedTaskIds) || explanation.addedTaskIds.length !== 0 ||
    !Array.isArray(explanation.removedTaskIds) || explanation.removedTaskIds.length !== 0) fail("explanation_work_mismatch");
  return { valid: violations.length === 0, violations, controls: [...checked.values()].map(({ key, snapshotHash }) => ({ key, snapshotHash })) };
};

module.exports = { verifyPeriodExplanationStates };
