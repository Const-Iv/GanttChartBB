import type { ProjectSnapshot } from "@/lib/types";
import { normalizeProjectPlanningPolicy } from "@/lib/projectPlanningPolicy";
import { buildSemanticHash } from "@/lib/planning-optimization/stableHash";
import type { PeriodPlanningRequest, PeriodPlanningScheduleEvaluationResult } from "./types";
import type { PeriodPublishedBaseline } from "./comparisonBaselines";
import { validatePeriodPlan } from "./validatePeriodPlan";
import { applyAvailabilityDraftsToCalendars } from "./availabilityDrafts";
import { buildPeriodWorkLedger } from "./workLedger";
import { capturePeriodConcreteEvidence, type PeriodConcreteEvidence } from "./concreteExplanation";
import sharedConflict from "../../../backend/src/lib/periodControlConflict";
import sharedJointEffects from "../../../backend/src/lib/periodJointEffects";
import { buildPeriodExplanationTaskChanges, measurePeriodAbsenceExposure, measurePeriodExplanationState,
  periodExplanationDelta, type PeriodControlConflict, type PeriodExplanationDelta, type PeriodExplanationState,
  type MeasuredPeriodExplanationState, type PeriodExplanationProfiles, type PeriodExplanationTaskChange } from "./explanationEvidence";

export const PERIOD_EXPLANATION_VERSION = "period-explanations-v5";
const conflictModel = sharedConflict as unknown as {
  provePeriodControlConflict: (input: { source: ProjectSnapshot; request: PeriodPlanningRequest }) => PeriodControlConflict | null;
};
export interface PeriodJointEffect {
  firstStep: number; lastStep: number; inputIds: string[];
  beforeKey: string; afterKey: string; conflictKeys: string[]; delta: PeriodExplanationDelta;
}
export interface PeriodExplanationPolicy {
  activeBlockLimitPerResource: number;
  lineIds: string[];
  strategy: "whole-project" | "legacy" | "incumbent";
  seed: 0;
  repairAttempts: number;
  compactionPasses: number;
  controlPlacementAttempts: 1;
  objective: "finish_then_full_cost";
}
export interface PeriodExplanationInput {
  id: string;
  kind: "wip" | "availability" | "budget";
  label: string;
  before: unknown;
  after: unknown;
}
export interface PeriodCandidateExplanation {
  key: string;
  inputFingerprint: string;
  candidateSemanticHash: string;
  policy: PeriodExplanationPolicy;
  status: "ready" | "blocked";
  blockers: string[];
  publishedKey: string;
  candidateKey: string;
  changedInputs: PeriodExplanationInput[];
  marginalEffects: Array<{ inputId: string; withoutKey: string; withKey: string; delta: PeriodExplanationDelta | null;
    affectedTaskIds: string[]; absence?: ReturnType<typeof measurePeriodAbsenceExposure> }>;
  chain: Array<{ kind: "rebuild" | "input" | "optimization"; inputIds: string[]; beforeKey: string; afterKey: string;
    delta: PeriodExplanationDelta | null }>;
  jointEffects: PeriodJointEffect[];
  reconciliation: { total: PeriodExplanationDelta; sum: PeriodExplanationDelta; matches: boolean };
  accountingCorrection: Pick<PeriodPublishedBaseline, "corrections" | "accountingCostDelta">;
  taskChanges?: PeriodExplanationTaskChange[];
  taskChangesKey?: string;
  work: ReturnType<typeof buildPeriodWorkLedger>["totals"];
  addedTaskIds: string[];
  removedTaskIds: string[];
  concreteEvidence?: PeriodConcreteEvidence;
}
export interface PeriodExplanationCache {
  version: typeof PERIOD_EXPLANATION_VERSION;
  inputFingerprint: string;
  candidates: Record<string, string>;
  explanations: Record<string, PeriodCandidateExplanation>;
  states: Record<string, PeriodExplanationState>;
  taskPatchSets: Record<string, NonNullable<PeriodExplanationState["materialization"]["taskPatches"]>>;
  taskChangeSets: Record<string, PeriodExplanationTaskChange[]>;
  profileSets: Record<string, PeriodExplanationProfiles>;
  solverCalls: number;
}
export const readPeriodExplanationTaskChanges = (cache: PeriodExplanationCache, explanation: PeriodCandidateExplanation): PeriodExplanationTaskChange[] => {
  const rows = explanation.taskChanges ?? cache.taskChangeSets?.[explanation.taskChangesKey ?? ""];
  if (!rows || explanation.taskChangesKey && buildSemanticHash(rows) !== explanation.taskChangesKey) {
    throw new Error("Stored period task-change evidence is missing or inconsistent.");
  }
  return rows;
};
// The run identity composes already measured outcomes. CandidateEvidence binds
// and independently verifies the full proof body before any application.
export const periodExplanationSemanticIdentity = (cache: PeriodExplanationCache) => ({
  version: cache.version, inputFingerprint: cache.inputFingerprint, candidates: cache.candidates,
  states: Object.fromEntries(Object.entries(cache.states).map(([key, state]) => [key, {
    stateHash: state.stateHash, requestHash: state.requestHash, valid: state.valid, complete: state.complete,
    quality: state.quality, conflict: state.conflict ?? null,
  }])),
  explanations: Object.fromEntries(Object.entries(cache.explanations).map(([key, item]) => [key, {
    status: item.status, blockers: item.blockers, candidateKey: item.candidateKey, publishedKey: item.publishedKey,
    taskChangesKey: item.taskChangesKey,
    marginalEffects: item.marginalEffects.map(({ inputId, withoutKey, withKey, delta }) => ({ inputId, withoutKey, withKey, delta })),
    chain: item.chain, jointEffects: item.jointEffects, reconciliation: item.reconciliation,
    work: item.work, accountingCorrection: item.accountingCorrection,
    ...(item.concreteEvidence ? { concreteEvidence: item.concreteEvidence } : {}),
  }])),
});
export interface PeriodExplanationCandidate {
  id: string;
  semanticStateHash: string;
  valid: boolean;
  complete: boolean;
  policy: PeriodExplanationPolicy;
  result: PeriodPlanningScheduleEvaluationResult;
}
type ControlResult = { result: PeriodPlanningScheduleEvaluationResult; snapshot: ProjectSnapshot | null; complete: boolean };
const jointModel = sharedJointEffects as unknown as {
  buildPeriodJointEffects: (chain: PeriodCandidateExplanation["chain"], states: PeriodExplanationCache["states"]) => PeriodJointEffect[];
  reconciledPeriodDeltas: (chain: PeriodCandidateExplanation["chain"], effects: PeriodJointEffect[]) => Array<PeriodExplanationDelta | null>;
};

const inputFactors = (snapshot: ProjectSnapshot, request: PeriodPlanningRequest): PeriodExplanationInput[] => {
  const oldWip = normalizeProjectPlanningPolicy(snapshot.planningPolicy).activeBlockLimitPerResource;
  const result: PeriodExplanationInput[] = request.activeBlockLimitPerResource === oldWip ? [] : [{ id: "wip", kind: "wip",
    label: `WIP ${oldWip} → ${request.activeBlockLimitPerResource}`, before: oldWip, after: request.activeBlockLimitPerResource }];
  request.availabilityDrafts.forEach(draft => {
    const prior = snapshot.resourceCalendars.find(calendar => calendar.resourceId === draft.resourceId)?.exceptions.find(item => item.id === draft.id);
    result.push({ id: `availability:${draft.id}`, kind: "availability", label: draft.description?.trim() ||
      `${draft.resourceId}: ${draft.startDate}—${draft.endDate}`, before: prior ? JSON.parse(JSON.stringify(prior)) : null, after: draft });
  });
  request.budgetRows.forEach(row => result.push({ id: `budget:${row.id}`, kind: "budget",
    label: `${row.label}: лимит не задан → $${row.budget.toFixed(2)}`, before: null, after: row }));
  return result;
};

const requestWithFactors = (source: ProjectSnapshot, full: PeriodPlanningRequest, factors: Set<string>): PeriodPlanningRequest => ({
  ...full, activeBlockLimitPerResource: factors.has("wip") ? full.activeBlockLimitPerResource
    : normalizeProjectPlanningPolicy(source.planningPolicy).activeBlockLimitPerResource,
  availabilityDrafts: full.availabilityDrafts.filter(draft => factors.has(`availability:${draft.id}`)),
  budgetRows: full.budgetRows.filter(row => factors.has(`budget:${row.id}`)),
});

const sumDeltas = (deltas: Array<PeriodExplanationDelta | null>): PeriodExplanationDelta => {
  const sum = (key: keyof PeriodExplanationDelta, scale: number) => deltas.every(delta => delta?.[key] !== null && delta?.[key] !== undefined)
    ? deltas.reduce((total, delta) => total + Math.round(delta![key]! * scale), 0) / scale : null;
  return { calendarDays: sum("calendarDays", 1), plannedCost: sum("plannedCost", 100), fullCost: sum("fullCost", 100) };
};

// Controls evaluate one saved queue/policy. They never recursively enumerate WIP candidates.
export const preparePeriodCandidateExplanations = ({ source, request, published, inputFingerprint, candidates, materialize,
  calculateControl, currentLineIds, previous, inspectOnly = false }: {
  source: ProjectSnapshot; request: PeriodPlanningRequest;
  published: { snapshot: ProjectSnapshot; baseline: PeriodPublishedBaseline }; inputFingerprint: string;
  candidates: PeriodExplanationCandidate[]; currentLineIds: string[];
  materialize: (result: PeriodPlanningScheduleEvaluationResult) => ProjectSnapshot | null;
  calculateControl: (request: PeriodPlanningRequest, policy: PeriodExplanationPolicy) => ControlResult;
  previous?: PeriodExplanationCache; inspectOnly?: boolean;
}): PeriodExplanationCache => {
  const compatible = previous?.version === PERIOD_EXPLANATION_VERSION && previous.inputFingerprint === inputFingerprint;
  const cache: PeriodExplanationCache = compatible ? { ...previous, candidates: { ...previous.candidates },
    explanations: { ...previous.explanations }, states: { ...previous.states },
    taskPatchSets: { ...previous.taskPatchSets }, taskChangeSets: { ...previous.taskChangeSets }, profileSets: { ...previous.profileSets } } : {
    version: PERIOD_EXPLANATION_VERSION, inputFingerprint, candidates: {}, explanations: {}, states: {},
    taskPatchSets: {}, taskChangeSets: {}, profileSets: {}, solverCalls: 0 };
  if (inspectOnly) return cache;
  const patchIdentities = new Map(Object.entries(cache.taskPatchSets).map(([key, rows]) => [JSON.stringify(rows), key]));
  const profileIdentities = new Map(Object.entries(cache.profileSets).map(([key, rows]) => [JSON.stringify(rows), key]));
  const verifiedProfiles = new Set<string>();
  const readState = (key: string): MeasuredPeriodExplanationState => {
    const state = cache.states[key];
    const profileKey = state.profileSetKey;
    const profiles = profileKey ? cache.profileSets[profileKey] : state.profiles;
    if (!profiles || profileKey && (state.profiles !== undefined ||
      !verifiedProfiles.has(profileKey) && buildSemanticHash(profiles) !== profileKey)) {
      throw new Error("Stored period profile evidence is missing or inconsistent.");
    }
    if (profileKey) verifiedProfiles.add(profileKey);
    return { ...state, profiles };
  };
  const taskChangesByPatchSet = new Map(Object.values(cache.explanations).flatMap(explanation => {
    const patchKey = cache.states[explanation.candidateKey]?.materialization.taskPatchSetKey;
    return patchKey && explanation.taskChangesKey ? [[patchKey, explanation.taskChangesKey] as const] : [];
  }));
  const storeState = (state: MeasuredPeriodExplanationState) => {
    const taskPatches = state.materialization.taskPatches!;
    const serializedPatches = JSON.stringify(taskPatches);
    let taskPatchSetKey = patchIdentities.get(serializedPatches);
    if (!taskPatchSetKey) {
      taskPatchSetKey = buildSemanticHash(taskPatches);
      patchIdentities.set(serializedPatches, taskPatchSetKey);
    }
    cache.taskPatchSets[taskPatchSetKey] ??= taskPatches;
    const serializedProfiles = JSON.stringify(state.profiles);
    let profileSetKey = profileIdentities.get(serializedProfiles);
    if (!profileSetKey) {
      profileSetKey = buildSemanticHash(state.profiles);
      profileIdentities.set(serializedProfiles, profileSetKey);
    }
    cache.profileSets[profileSetKey] ??= state.profiles;
    verifiedProfiles.add(profileSetKey);
    const { taskPatches: inlinePatches, ...materialization } = state.materialization;
    const { profiles: inlineProfiles, ...storedState } = state;
    void inlinePatches;
    void inlineProfiles;
    cache.states[state.key] = { ...storedState, profileSetKey, materialization: { ...materialization, taskPatchSetKey } };
  };
  const publishedRequest = requestWithFactors(source, request, new Set());
  const publishedKey = buildSemanticHash({ inputFingerprint, version: PERIOD_EXPLANATION_VERSION, published: published.baseline.canonicalHash });
  if (!cache.states[publishedKey]) storeState(measurePeriodExplanationState({ key: publishedKey, source,
    snapshot: published.snapshot, request: publishedRequest, reportedPeriods: request.budgetRows, complete: true,
    validation: validatePeriodPlan({ source, candidate: published.snapshot, request: publishedRequest,
      activeBlockLimitPerResource: publishedRequest.activeBlockLimitPerResource!, baseline: true }),
    quality: { method: "published", seed: 0, checkedPlacements: 1, retainedIncumbent: false,
      globalOptimumProven: false, infeasibilityProven: false } }));
  const publishedState = readState(publishedKey);

  for (const candidate of candidates) {
    if (!candidate.valid || !candidate.complete) continue;
    const cached = cache.explanations[cache.candidates[candidate.id]];
    if (cached && cached.candidateSemanticHash === candidate.semanticStateHash &&
      Object.keys(cached.policy).length === Object.keys(candidate.policy).length &&
      (Object.keys(candidate.policy) as Array<keyof PeriodExplanationPolicy>).every(field => field === "lineIds"
        ? cached.policy.lineIds.length === candidate.policy.lineIds.length && cached.policy.lineIds.every((id, i) => id === candidate.policy.lineIds[i])
        : cached.policy[field] === candidate.policy[field])) continue;
    const key = buildSemanticHash({ inputFingerprint, candidate: candidate.semanticStateHash, policy: candidate.policy, version: PERIOD_EXPLANATION_VERSION });
    cache.candidates[candidate.id] = key;
    if (cache.explanations[key]) continue;
    const candidateSnapshot = materialize(candidate.result);
    if (!candidateSnapshot) continue;
    const full = { ...request, activeBlockLimitPerResource: candidate.policy.activeBlockLimitPerResource };
    const changedInputs = inputFactors(source, full);
    const allIds = new Set(changedInputs.map(input => input.id));
    const candidateKey = buildSemanticHash({ key, state: "candidate" });
    const candidateState = measurePeriodExplanationState({ key: candidateKey, source, snapshot: candidateSnapshot,
      request: full, reportedPeriods: request.budgetRows, validation: validatePeriodPlan({ source, candidate: candidateSnapshot,
        request: full, activeBlockLimitPerResource: candidate.policy.activeBlockLimitPerResource }), complete: true,
      quality: { method: "candidate", seed: 0, checkedPlacements: 1, retainedIncumbent: false,
        globalOptimumProven: false, infeasibilityProven: false } });
    storeState(candidateState);

    const control = (controlRequest: PeriodPlanningRequest, policy: PeriodExplanationPolicy, retainIncumbent: boolean) => {
      const controlKey = buildSemanticHash({ inputFingerprint, request: controlRequest, policy,
        incumbent: retainIncumbent ? candidate.semanticStateHash : null, version: PERIOD_EXPLANATION_VERSION });
      if (cache.states[controlKey]) return readState(controlKey);
      const equivalent = candidates.find(item => item.valid && item.complete &&
        buildSemanticHash(item.policy) === buildSemanticHash(policy) &&
        buildSemanticHash({ ...request, activeBlockLimitPerResource: item.policy.activeBlockLimitPerResource }) === buildSemanticHash(controlRequest));
      const calculated = equivalent ? { result: equivalent.result, snapshot: materialize(equivalent.result), complete: true }
        : calculateControl(controlRequest, policy);
      if (!equivalent) cache.solverCalls += 1;
      const controlSnapshot = calculated.snapshot ?? { ...source,
        planningPolicy: { ...normalizeProjectPlanningPolicy(source.planningPolicy), activeBlockLimitPerResource: policy.activeBlockLimitPerResource },
        resourceCalendars: applyAvailabilityDraftsToCalendars({ ...source, availabilityDrafts: controlRequest.availabilityDrafts }) };
      const validation = validatePeriodPlan({ source, candidate: controlSnapshot, request: controlRequest,
        activeBlockLimitPerResource: policy.activeBlockLimitPerResource });
      let state = measurePeriodExplanationState({ key: controlKey, source, snapshot: controlSnapshot,
        request: controlRequest, reportedPeriods: request.budgetRows, validation: {
          ...validation, valid: validation.valid && calculated.result.unfixableErrors.length === 0 }, complete: calculated.complete,
        quality: { method: "bounded_control", seed: 0, checkedPlacements: 1, retainedIncumbent: false,
          globalOptimumProven: false, infeasibilityProven: false } });
      state.issues.push(...calculated.result.unfixableErrors.map(error => error.message));
      if (retainIncumbent) {
        const incumbentSnapshot: ProjectSnapshot = { ...candidateSnapshot,
          planningPolicy: { ...normalizeProjectPlanningPolicy(candidateSnapshot.planningPolicy), activeBlockLimitPerResource: policy.activeBlockLimitPerResource },
          resourceCalendars: applyAvailabilityDraftsToCalendars({ ...source, availabilityDrafts: controlRequest.availabilityDrafts }) };
        const incumbentValidation = validatePeriodPlan({ source, candidate: incumbentSnapshot, request: controlRequest,
          activeBlockLimitPerResource: policy.activeBlockLimitPerResource });
        if (incumbentValidation.valid) {
          const incumbent = measurePeriodExplanationState({ key: controlKey, source, snapshot: incumbentSnapshot,
            request: controlRequest, reportedPeriods: request.budgetRows, validation: incumbentValidation, complete: calculated.complete,
            quality: { ...state.quality, checkedPlacements: 2, retainedIncumbent: true } });
          const deadline = state.outcome.deadline;
          const oldDeadline = incumbent.outcome.deadline;
          if (!state.valid || !deadline || (oldDeadline && (oldDeadline < deadline || oldDeadline === deadline &&
            (incumbent.outcome.forecastAtCompletion ?? Infinity) <= (state.outcome.forecastAtCompletion ?? Infinity)))) state = incumbent;
          else state = { ...state, quality: { ...state.quality, checkedPlacements: 2, retainedIncumbent: true } };
        }
      }
      if (!state.valid) {
        const conflict = state.complete ? conflictModel.provePeriodControlConflict({ source, request: controlRequest }) : null;
        state = { ...state, conflict, quality: { ...state.quality, infeasibilityProven: conflict !== null },
          outcome: { deadline: null, plannedCost: null, actualCost: null,
        remainingForecastCost: null, forecastAtCompletion: null, periods: state.outcome.periods.map(period => ({
          id: period.id, plannedCost: null, actualCost: null, remainingForecastCost: null, forecastAtCompletion: null })) } };
      }
      storeState(state);
      return state;
    };
    const marginalEffects = changedInputs.map(input => {
      const withoutRequest = requestWithFactors(source, full, new Set([...allIds].filter(id => id !== input.id)));
      const without = control(withoutRequest, { ...candidate.policy, activeBlockLimitPerResource: withoutRequest.activeBlockLimitPerResource! }, true);
      const valid = without.valid && without.complete && candidateState.valid;
      const affectedTaskIds = valid ? Object.keys(candidateState.profiles).filter(id =>
        buildSemanticHash(candidateState.profiles[id]) !== buildSemanticHash(without.profiles[id])) : [];
      const draft = full.availabilityDrafts.find(item => `availability:${item.id}` === input.id);
      return { inputId: input.id, withoutKey: without.key, withKey: candidateKey,
        delta: valid ? periodExplanationDelta(without.outcome, candidateState.outcome) : null, affectedTaskIds,
        ...(valid && draft ? { absence: measurePeriodAbsenceExposure({ source, withRequest: full, withoutRequest, draft,
          withState: candidateState, withoutState: without }) } : {}) };
    });
    const chain: PeriodCandidateExplanation["chain"] = [];
    const chainPolicy: PeriodExplanationPolicy = { ...candidate.policy, strategy: "whole-project", lineIds: currentLineIds,
      activeBlockLimitPerResource: publishedRequest.activeBlockLimitPerResource! };
    let previousState = control(publishedRequest, chainPolicy, false);
    chain.push({ kind: "rebuild", inputIds: [], beforeKey: publishedKey, afterKey: previousState.key,
      delta: previousState.valid && previousState.complete ? periodExplanationDelta(publishedState.outcome, previousState.outcome) : null });
    const enabled = new Set<string>();
    for (const input of changedInputs) {
      enabled.add(input.id);
      const stepRequest = requestWithFactors(source, full, enabled);
      const next = control(stepRequest, { ...chainPolicy, activeBlockLimitPerResource: stepRequest.activeBlockLimitPerResource! }, false);
      chain.push({ kind: "input", inputIds: [input.id], beforeKey: previousState.key, afterKey: next.key,
        delta: previousState.valid && previousState.complete && next.valid && next.complete ? periodExplanationDelta(previousState.outcome, next.outcome) : null });
      previousState = next;
    }
    chain.push({ kind: "optimization", inputIds: [], beforeKey: previousState.key, afterKey: candidateKey,
      delta: previousState.valid && previousState.complete && candidateState.valid ? periodExplanationDelta(previousState.outcome, candidateState.outcome) : null });
    const total = periodExplanationDelta(publishedState.outcome, candidateState.outcome);
    const jointEffects = jointModel.buildPeriodJointEffects(chain, cache.states);
    const sum = sumDeltas(jointModel.reconciledPeriodDeltas(chain, jointEffects));
    const matches = total.calendarDays !== null && (full.budgetRows.length === 0 || total.fullCost !== null)
      && buildSemanticHash(total) === buildSemanticHash(sum);
    const checkedStates = new Set([candidateKey, ...marginalEffects.map(effect => effect.withoutKey), ...chain.map(step => step.afterKey)]);
    const blockers = [...checkedStates].flatMap(stateKey => {
      const state = cache.states[stateKey];
      if (!state.valid && state.complete && state.quality.infeasibilityProven && state.conflict) return [];
      return [...(!state.valid ? [`control_invalid:${stateKey}`] : []), ...(!state.complete ? [`control_incomplete:${stateKey}`] : []),
        ...(full.budgetRows.length > 0 && state.outcome.forecastAtCompletion === null ? [`full_cost_unknown:${stateKey}`] : [])];
    });
    if (allIds.size !== changedInputs.length) blockers.push("duplicate_factor_identity");
    if (!matches) blockers.push("additive_chain_not_reconciled");
    const sourceIds = new Set(source.tasksData.map(task => task.id));
    const afterIds = new Set(candidateSnapshot.tasksData.map(task => task.id));
    const addedTaskIds = [...afterIds].filter(id => !sourceIds.has(id));
    const removedTaskIds = [...sourceIds].filter(id => !afterIds.has(id));
    if (addedTaskIds.length || removedTaskIds.length) blockers.push("task_set_changed");
    // Within one input fingerprint, the same exact schedule patch has the same
    // work diff. Costs, policy and causal controls remain independently measured.
    const patchSetKey = cache.states[candidateKey].materialization.taskPatchSetKey!;
    let taskChangesKey = taskChangesByPatchSet.get(patchSetKey);
    if (!taskChangesKey) {
      const taskChanges = buildPeriodExplanationTaskChanges(source, full, publishedState, candidateState);
      taskChangesKey = buildSemanticHash(taskChanges);
      cache.taskChangeSets[taskChangesKey] ??= taskChanges;
      taskChangesByPatchSet.set(patchSetKey, taskChangesKey);
    }
    cache.explanations[key] = { key, inputFingerprint, candidateSemanticHash: candidate.semanticStateHash, policy: candidate.policy,
      status: blockers.length ? "blocked" : "ready", blockers, publishedKey, candidateKey, changedInputs, marginalEffects, chain, jointEffects,
      reconciliation: { total, sum, matches }, accountingCorrection: { corrections: published.baseline.corrections,
        accountingCostDelta: published.baseline.accountingCostDelta },
      taskChangesKey,
      work: buildPeriodWorkLedger({ snapshot: source, request: full }).totals, addedTaskIds, removedTaskIds };
    cache.explanations[key].concreteEvidence = capturePeriodConcreteEvidence(source, cache, cache.explanations[key]);
  }
  return cache;
};
