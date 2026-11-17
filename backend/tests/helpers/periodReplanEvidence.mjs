import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { buildSemanticHash } = require("../../src/lib/stableHash");
const { buildPeriodWorkLedger } = require("../../src/lib/periodWorkLedger");
const { getTaskWorkingDateKeys, getTaskSegmentWorkingDateKeys } = require("../../src/periodPlans");
const { calculateProjectForecast, calculatePeriodForecast } = require("../../src/lib/periodForecast");
const { normalizeProjectPlanningPolicy } = require("../../src/lib/projectPlanningPolicy");
const { applyAvailabilityDraftsToCalendars } = require("../../src/lib/periodAvailability");
const { verifyPeriodPlan } = require("../../src/lib/periodPlanVerification");
const { buildPeriodExplanationMaterialization } = require("../../src/lib/periodExplanationMaterialization");
const { createPeriodCandidateEvidence } = require("../../src/lib/periodCandidateEvidence");
const { PERIOD_VALIDATOR_VERSION } = require("../../src/lib/periodPlanValidation");
const { FORECAST_MODEL_VERSION } = require("../../src/lib/periodForecast");
const { measurePeriodAbsenceExposure } = require("../../src/lib/periodAbsenceEvidence");
const { buildPeriodSearchObjectiveEvidence } = require("../../src/lib/periodSearchObjectives");
const { restorePeriodExplanationSnapshot } = require("../../src/lib/periodExplanationMaterialization");

const ledgerFor = (snapshot, request) => buildPeriodWorkLedger({ snapshot, request,
  getWorkingDateKeys: getTaskWorkingDateKeys, getSegmentWorkingDateKeys: getTaskSegmentWorkingDateKeys });
const costFields = cost => ({ plannedCost: cost.planned?.totalCost ?? null, actualCost: cost.actual?.totalCost ?? null,
  remainingForecastCost: cost.remainingForecast?.totalCost ?? null, forecastAtCompletion: cost.forecastAtCompletion?.totalCost ?? null });
const delta = (before, after) => ({ calendarDays: Math.round((Date.parse(after.deadline) - Date.parse(before.deadline)) / 86400000),
  plannedCost: (Math.round(after.plannedCost * 100) - Math.round(before.plannedCost * 100)) / 100,
  fullCost: (Math.round(after.forecastAtCompletion * 100) - Math.round(before.forecastAtCompletion * 100)) / 100 });

// Transaction tests use a small, explicitly described candidate and controls.
// The frontend suite separately exercises real search -> proof -> server verification.
export const attachPeriodReplanEvidenceFixture = (payload, source, projectId, projectRevision, { controlSnapshot = source } = {}) => {
  const candidate = { ...source, tasksData: payload.afterProjectState.tasksData, assignments: payload.afterProjectState.assignments,
    planningPolicy: payload.afterProjectState.planningPolicy, resourceCalendars: payload.afterProjectState.resourceCalendars };
  const request = payload.manifest.request;
  const oldWip = normalizeProjectPlanningPolicy(source.planningPolicy).activeBlockLimitPerResource;
  const wip = normalizeProjectPlanningPolicy(candidate.planningPolicy).activeBlockLimitPerResource;
  const full = { ...request, activeBlockLimitPerResource: wip };
  const factors = [
    ...(oldWip === wip ? [] : [{ id: "wip", kind: "wip", label: "WIP", before: oldWip, after: wip }]),
    ...request.availabilityDrafts.map(draft => ({ id: `availability:${draft.id}`, kind: "availability", label: draft.id,
      before: source.resourceCalendars.find(calendar => calendar.resourceId === draft.resourceId)?.exceptions.find(item => item.id === draft.id) ?? null, after: draft })),
    ...request.budgetRows.map(row => ({ id: `budget:${row.id}`, kind: "budget", label: row.id, before: null, after: row })),
  ];
  const requestWith = ids => ({ ...full, activeBlockLimitPerResource: ids.has("wip") ? wip : oldWip,
    budgetRows: full.budgetRows.filter(row => ids.has(`budget:${row.id}`)),
    availabilityDrafts: full.availabilityDrafts.filter(row => ids.has(`availability:${row.id}`)) });
  const baseRequest = requestWith(new Set());
  const states = {};
  const measure = (key, snapshot, stateRequest, method) => {
    const validation = verifyPeriodPlan({ source, candidate: snapshot, request: stateRequest,
      activeBlockLimitPerResource: stateRequest.activeBlockLimitPerResource, baseline: method === "published" });
    const costs = calculateProjectForecast({ source, snapshot, request: stateRequest });
    const outcome = { deadline: costs.deadline, ...costFields(costs), periods: request.budgetRows.map(period => ({ id: period.id,
      ...costFields(calculatePeriodForecast({ source, snapshot, request: stateRequest, startDate: period.startDate, endDate: period.endDate })) })) };
    const profiles = Object.fromEntries(ledgerFor(snapshot, stateRequest).entries.map(entry => [entry.taskId, entry.derivedDailyHours]));
    const state = { key, requestHash: buildSemanticHash(stateRequest), stateHash: buildSemanticHash({ profiles, outcome,
      calendars: snapshot.resourceCalendars, policy: snapshot.planningPolicy }), valid: validation.valid, complete: true,
      materialization: buildPeriodExplanationMaterialization({ source, snapshot, request: stateRequest }),
      validation, outcome, profiles, issues: costs.issues.map(item => item.code), quality: { method, seed: 0, checkedPlacements: 1,
        retainedIncumbent: false, globalOptimumProven: false, infeasibilityProven: false } };
    states[key] = state;
    return state;
  };
  const under = (snapshot, stateRequest) => ({ ...snapshot,
    planningPolicy: { ...normalizeProjectPlanningPolicy(snapshot.planningPolicy), activeBlockLimitPerResource: stateRequest.activeBlockLimitPerResource },
    resourceCalendars: applyAvailabilityDraftsToCalendars({ ...source, availabilityDrafts: stateRequest.availabilityDrafts }) });
  const ledger = ledgerFor(source, request);
  const corrections = ledger.entries.filter(entry => entry.drift === "derived_profile_correction" && entry.scope === "full");
  const correctedById = new Map(corrections.map(entry => [entry.taskId, entry]));
  const canonical = { ...source, tasksData: source.tasksData.map(task => correctedById.has(task.id)
    ? { ...task, plannedDailyHours: correctedById.get(task.id).derivedDailyHours } : task) };
  const published = measure("published", canonical, baseRequest, "published");
  const selected = measure("candidate", candidate, full, "candidate");
  const marginalEffects = factors.map(factor => {
    const withoutRequest = requestWith(new Set(factors.filter(item => item.id !== factor.id).map(item => item.id)));
    const without = measure(`without:${factor.id}`, under(candidate, withoutRequest), withoutRequest, "bounded_control");
    const draft = request.availabilityDrafts.find(item => `availability:${item.id}` === factor.id);
    return { inputId: factor.id, withoutKey: without.key, withKey: selected.key, delta: delta(without.outcome, selected.outcome), affectedTaskIds: [],
      ...(draft ? { absence: measurePeriodAbsenceExposure({ source, withRequest: full, withoutRequest, draft, withState: selected, withoutState: without }) } : {}) };
  });
  const base = measure("base", under(controlSnapshot, baseRequest), baseRequest, "bounded_control");
  const chain = [{ kind: "rebuild", inputIds: [], beforeKey: published.key, afterKey: base.key, delta: delta(published.outcome, base.outcome) }];
  let previous = base;
  const enabled = new Set();
  for (const factor of factors) {
    enabled.add(factor.id);
    const currentRequest = requestWith(enabled);
    const next = measure(`step:${factor.id}`, under(controlSnapshot, currentRequest), currentRequest, "bounded_control");
    chain.push({ kind: "input", inputIds: [factor.id], beforeKey: previous.key, afterKey: next.key, delta: delta(previous.outcome, next.outcome) });
    previous = next;
  }
  chain.push({ kind: "optimization", inputIds: [], beforeKey: previous.key, afterKey: selected.key, delta: delta(previous.outcome, selected.outcome) });
  const slots = ledger.entries.filter(entry => entry.scope !== "fixed" && entry.remainingHours > 0).map(entry => {
    const hoursPerDay = Object.fromEntries(Object.entries(selected.profiles[entry.taskId]).filter(([date, hours]) => hours > 0 && (entry.scope === "full" || date >= request.freezeBoundary)));
    const dates = Object.keys(hoursPerDay).sort();
    return { lineId: `period-task-${entry.taskId}`, unitIndex: 0, resourceId: entry.resourceIds[0],
      startDate: dates[0], endDate: dates.at(-1), hoursPerDay, totalHours: entry.remainingHours };
  });
  const result = { schedule: { calculatedAt: "2026-09-03T00:00:00Z", inputHash: "qa-fixture", slots,
    forecastStart: request.range.startDate, forecastFinish: selected.outcome.deadline, totalDurationDays: 1, totalCalendarDays: 1 },
    activeBlockLimitPerResource: wip, unfixableErrors: [], validation: selected.validation };
  const candidateId = "qa-explicit-candidate";
  const semanticStateHash = buildSemanticHash({ slots, errors: [], policy: wip });
  const policy = { activeBlockLimitPerResource: wip, lineIds: slots.map(slot => slot.lineId), strategy: "whole-project",
    seed: 0, repairAttempts: 50, compactionPasses: 8, controlPlacementAttempts: 1, objective: "finish_then_full_cost" };
  const priorReceipt = payload.optimizationReceipt ?? {};
  const inputFingerprint = priorReceipt.inputFingerprint ?? buildSemanticHash({ source, request });
  const total = delta(published.outcome, selected.outcome);
  const explanation = { key: "qa-explanation", inputFingerprint, candidateSemanticHash: semanticStateHash, policy,
    status: "ready", blockers: [], publishedKey: published.key, candidateKey: selected.key, changedInputs: factors, marginalEffects, chain,
    reconciliation: { total, sum: total, matches: true }, accountingCorrection: {
      corrections: corrections.map(entry => ({ taskId: entry.taskId, rawProfileHours: entry.rawProfileHours,
        accountedHours: entry.accountedHours, canonicalHours: entry.remainingHours, deltaHours: entry.remainingHours - entry.accountedHours })),
      accountingCostDelta: Math.round((published.outcome.plannedCost - calculateProjectForecast({ source, request: baseRequest }).planned.totalCost) * 100) / 100,
    },
    taskChanges: ledger.entries.map(entry => {
      const before = published.profiles[entry.taskId];
      const after = selected.profiles[entry.taskId];
      const dates = profile => Object.keys(profile).filter(date => profile[date] > 0).sort();
      const left = dates(before);
      const right = dates(after);
      const periodHours = (profile, period) => Object.entries(profile).reduce((sum, [date, hours]) =>
        sum + (date >= period.startDate && date <= period.endDate ? Math.round(hours * 10000) : 0), 0) / 10000;
      return { taskId: entry.taskId, name: source.tasksData.find(task => task.id === entry.taskId).name,
        resourceIds: entry.resourceIds, change: buildSemanticHash(before) === buildSemanticHash(after) ? "unchanged"
          : left[0] !== right[0] || left.at(-1) !== right.at(-1) ? "moved" : "resplit", before, after,
        estimateHours: entry.estimateHours, actualHours: entry.actualHours, remainingHours: entry.remainingHours,
        periods: request.budgetRows.map(period => ({ id: period.id, beforeHours: periodHours(before, period), afterHours: periodHours(after, period) })),
        provenance: "existing_task_author_not_recorded" };
    }),
    work: ledger.totals, addedTaskIds: [], removedTaskIds: [], jointEffects: [] };
  const profileIdentity = profile => buildSemanticHash(Object.entries(profile || {}).filter(([, hours]) => hours > 0)
    .sort(([left], [right]) => left.localeCompare(right)));
  const sourcePlacement = new Map(ledger.entries.filter(entry => entry.scope !== "fixed" && entry.remainingHours > 0)
    .map(entry => [entry.taskId, profileIdentity(entry.derivedDailyHours)]));
  const movedTaskCount = candidate.tasksData.filter(task => task.plannedDailyHours && sourcePlacement.has(task.id) &&
    sourcePlacement.get(task.id) !== profileIdentity(task.plannedDailyHours)).length;
  const durationDays = selected.outcome.deadline ? Math.max(1, Math.round((Date.parse(selected.outcome.deadline) - Date.parse(request.range.startDate)) / 86400000) + 1) : 0;
  const evaluation = { candidateId, semanticStateHash, valid: selected.validation.valid, result, needsContinuation: false, continuation: null,
    metrics: { durationDays, finishDate: selected.outcome.deadline, totalBudget: selected.outcome.plannedCost,
      projectPlannedCost: selected.outcome.plannedCost, forecastAtCompletion: selected.outcome.forecastAtCompletion, balanceScore: 0, movedTaskCount },
    counters: { repairAttemptsUsed: 0, repairAttemptsLimit: 50, compactionPassesUsed: 0, compactionPassesLimit: 8 },
    progress: { version: 1, errorsBefore: 0, errorsAfter: 0, movedSlots: slots.length, finishDeltaDays: 0, costDelta: 0, frontierDelta: 0 },
    risk: [], contribution: [], diagnostics: [], stopCode: null };
  const cache = { version: "period-explanations-v5", inputFingerprint, candidates: { [candidateId]: explanation.key },
    explanations: { [explanation.key]: explanation }, states, solverCalls: 0 };
  const header = { runId: `planning-${payload.previewHash}`, projectId, projectRevision, inputFingerprint,
    executionState: "complete", validity: "complete_valid", completeness: "complete", ...priorReceipt };
  const candidateSpaceFingerprint = buildSemanticHash(policy);
  const searchPolicy = { repairAttemptsPerCandidate: 50, compactionPassesPerCandidate: 8, candidateBlocksPerRun: 1,
    displayLimit: 8, runtimeQuotaBlocks: 64, autoContinue: false };
  payload.optimizationReceipt = { ...header, candidateSpaceFingerprint, semanticResultHash: buildSemanticHash({ evaluation, explanation }),
    checkpoint: { ...header, ...priorReceipt.checkpoint, evaluations: [evaluation], periodExplanations: cache, searchPolicy },
    periodExplanations: cache, searchQuality: { version: "period-search-quality-v1", status: "best_in_checked_space",
      globalOptimumProven: false, infeasibilityProven: false, inputFingerprint, candidateSpaceFingerprint,
      algorithmVersions: ["period-queues-v1", "period-placement-v6", PERIOD_VALIDATOR_VERSION, "period-minimax-v1", FORECAST_MODEL_VERSION],
      objectiveVersion: "period-minimax-v1", budget: searchPolicy, seed: 0,
      costMetric: "forecastAtCompletion", plannedCandidateCount: 1, checkedCandidateCount: 1, complete: true, stopReason: "checked_space_exhausted",
      checked: [{ candidateId, semanticStateHash, valid: evaluation.valid, complete: true, queueId: "current", activeBlockLimitPerResource: wip, strategy: "whole-project" }],
      lowerBounds: { finishDate: null, cost: null, reason: "no_bound_for_full_model" } } };
  const objectiveEvidence = buildPeriodSearchObjectiveEvidence({ source, request, evaluations: [evaluation],
    publishedSnapshot: restorePeriodExplanationSnapshot({ source, materialization: published.materialization }) });
  Object.assign(payload.optimizationReceipt, { frontierIds: objectiveEvidence.frontierIds, selectedByMode: objectiveEvidence.selectedByMode });
  Object.assign(payload.optimizationReceipt.searchQuality, objectiveEvidence);
  payload.manifest.candidateEvidence = createPeriodCandidateEvidence({ source, candidate, request,
    receipt: payload.optimizationReceipt, candidateId });
  return payload;
};
