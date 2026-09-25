import { describe, expect, it, vi } from "vitest";
import { createRequire } from "node:module";
import type { ProjectSnapshot, Task } from "@/lib/types";
import { parseProjectDateKey } from "@/lib/schedule/projectTimeZone";
import { calculatePeriodPlanScenarioSchedule } from "./calculatePeriodPlanScenarioSchedule";
import { calculatePeriodPlanPreview } from "./calculatePeriodPlanPreview";
import { preparePeriodCandidateExplanations, readPeriodExplanationTaskChanges } from "./candidateExplanations";
import { preparePeriodPublishedBaseline } from "./comparisonBaselines";
import { applyPeriodPlanScheduleToSnapshot } from "./applyPeriodPlan";
import { adaptProjectSliceToScenarioInput } from "./projectSliceAdapter";
import * as placement from "./placePeriodQueue";
import type { PeriodPlanningRequest } from "./types";
import { deserializeSnapshot, serializeSnapshot } from "@/lib/api";
import { calculateProjectForecast } from "./periodForecast";
import { validatePeriodPlan } from "./validatePeriodPlan";
import type { PeriodControlConflict } from "./explanationEvidence";
import { compactPlanningReceipt } from "@/lib/planning-optimization/receiptTransport";

const { provePeriodControlConflict } = createRequire(import.meta.url)("../../../backend/src/lib/periodControlConflict") as {
  provePeriodControlConflict: (input: { source: ProjectSnapshot; request: PeriodPlanningRequest }) => PeriodControlConflict | null;
};

const { restorePeriodExplanationSnapshot } = createRequire(import.meta.url)("../../../backend/src/lib/periodExplanationMaterialization") as {
  restorePeriodExplanationSnapshot: (input: { source: unknown; materialization: unknown; taskPatchSets?: unknown }) => ProjectSnapshot;
};
const { verifyPeriodExplanationStates } = createRequire(import.meta.url)("../../../backend/src/lib/periodExplanationVerification") as {
  verifyPeriodExplanationStates: (input: { source: unknown; candidate: unknown; request: unknown; explanation: unknown; states: unknown; taskPatchSets?: unknown; taskChangeSets?: unknown; profileSets?: unknown }) => {
    valid: boolean; violations: Array<{ code: string }>; controls: Array<{ key: string; snapshotHash: string }>;
  };
};
const { createPeriodCandidateEvidence, assertPeriodCandidateEvidence } = createRequire(import.meta.url)("../../../backend/src/lib/periodCandidateEvidence") as {
  createPeriodCandidateEvidence: (input: { source: unknown; candidate: unknown; request: unknown; receipt: unknown; candidateId: string }) => unknown;
  assertPeriodCandidateEvidence: (input: { source: unknown; candidate: unknown; request: unknown; receipt: unknown; candidateId: string; evidence: unknown }) => unknown;
};
const { buildPeriodSearchObjectiveEvidence } = createRequire(import.meta.url)("../../../backend/src/lib/periodSearchObjectives") as {
  buildPeriodSearchObjectiveEvidence: (input: { source: unknown; request: unknown; publishedSnapshot: unknown; evaluations: unknown }) => Record<string, unknown>;
};

const request: PeriodPlanningRequest = { kind: "custom", range: { kind: "custom", id: "qa", label: "QA",
  startDate: "2026-09-07", endDate: "2026-09-30" }, freezeMode: "status", freezeBoundary: "2026-09-07",
  activeBlockLimitPerResource: 3, budgetRows: [], availabilityDrafts: [] };
const source = (): ProjectSnapshot => {
  const task: Task = { id: "task", name: "QA task", startDate: parseProjectDateKey("2026-09-07"), duration: 1,
    work: 8, dependencies: [], status: "todo", progress: 0, groupId: "group", parentId: null, isParent: false,
    isCollapsed: false, level: 0, order: 1, assignedResources: ["r1"] };
  return { tasksData: [task], groups: [], roles: [], taskTypes: [], workNorms: [], epicTemplates: [],
    resources: ["r1", "r2"].map(id => ({ id, firstName: "QA", lastName: id, roleId: null,
      color: "#000", maxUnits: 40, hourlyRate: 10, isActive: true })),
    assignments: [{ taskId: task.id, resourceId: "r1", units: 100, actualHours: 0 }],
    resourceRates: [], resourceLoads: [], resourcePayments: [], resourceCalendars: [], serviceExpenses: [], reportingPeriods: [],
    weeklyProfile: null, weeklyReportHistory: [], weeklyReportLineConfig: [],
    planningPolicy: { activeBlockLimitPerResource: 3, source: "project_default", sourceScenarioId: null,
      deadlineBufferMode: "none", deadlineBufferValue: 0 },
    projectStartDate: parseProjectDateKey("2026-09-07"), projectName: "QA explanations" };
};
const leave = (id: string, resourceId = "r1"): PeriodPlanningRequest["availabilityDrafts"][number] => ({
  id, resourceId, startDate: "2026-09-07", endDate: "2026-09-07", type: "vacation", description: `Отпуск ${id}`,
});
const zeroBudget = { id: "zero", label: "First day", startDate: "2026-09-07", endDate: "2026-09-07", budget: 0 };
const calculate = (snapshot: ProjectSnapshot, planningRequest: PeriodPlanningRequest = request, selectedCandidateId?: string) => {
  const result = calculatePeriodPlanScenarioSchedule({ snapshot, request: planningRequest, selectedCandidateId });
  const cache = result.optimizationReceipt!.periodExplanations!;
  const explanation = cache.explanations[cache.candidates[result.selectedCandidateId!]];
  expect(explanation).toBeDefined();
  return { result, cache, explanation };
};

describe("saved period candidate explanations", () => {
  it("preserves the saved normative plan and passes authoritative evidence against a changed catalog", () => {
    const snapshot = source();
    snapshot.workNorms = [{ id: "norm", taskTypeId: "type", unitCount: 1, minutesPerUnit: 3 }];
    snapshot.tasksData[0] = { ...snapshot.tasksData[0], work: 2 / 60, workUnits: 1, taskTypeId: "type",
      workPlan: { source: "norm", norm: { id: "norm", unitCount: 1, minutesPerUnit: 2 } },
      plannedDailyHours: { "2026-09-07": 2 / 60 } };
    const before = structuredClone(snapshot);
    const { result, cache, explanation } = calculate(snapshot);
    expect(explanation.status, JSON.stringify(explanation.blockers)).toBe("ready");
    const candidate = restorePeriodExplanationSnapshot({ source: snapshot,
      materialization: cache.states[explanation.candidateKey].materialization, taskPatchSets: cache.taskPatchSets });
    expect(candidate.tasksData[0].work).toBe(2 / 60);
    expect(candidate.tasksData[0].workPlan).toEqual(snapshot.tasksData[0].workPlan);
    const input = { source: serializeSnapshot(snapshot), candidate: serializeSnapshot(candidate), request,
      receipt: result.optimizationReceipt, candidateId: result.selectedCandidateId! };
    expect(() => assertPeriodCandidateEvidence({ ...input, evidence: createPeriodCandidateEvidence(input) })).not.toThrow();
    expect(snapshot).toEqual(before);
  });
  it("proves only a necessary capacity shortfall and respects manual working days", () => {
    const snapshot = source();
    snapshot.tasksData[0] = { ...snapshot.tasksData[0], work: 16, constraintType: "FNLT",
      constraintDate: parseProjectDateKey("2026-09-07") };
    expect(provePeriodControlConflict({ source: snapshot, request })).toMatchObject({
      taskId: "task", requiredHours: 16, availableHours: 8, scope: "single_assignment_deadline_capacity" });
    snapshot.tasksData[0].work = 8;
    expect(provePeriodControlConflict({ source: snapshot, request })).toBeNull();
    snapshot.tasksData[0].work = 16;
    snapshot.assignments.push({ taskId: "task", resourceId: "r2", units: 100, actualHours: 0 });
    expect(provePeriodControlConflict({ source: snapshot, request })).toBeNull();
    snapshot.assignments.pop();
    snapshot.tasksData[0] = { ...snapshot.tasksData[0], work: 0.0001, constraintDate: parseProjectDateKey("2026-09-12") };
    const weekend = { ...request, range: { ...request.range, startDate: "2026-09-12" }, freezeBoundary: "2026-09-12" };
    expect(provePeriodControlConflict({ source: snapshot, request: weekend })).toMatchObject({ requiredHours: 0.0001, availableHours: 0 });
    snapshot.tasksData[0].manualWorkingDates = ["2026-09-12"];
    expect(provePeriodControlConflict({ source: snapshot, request: weekend })).toBeNull();
  });
  it("explains two interacting absence edits across a proven deadline-capacity conflict", () => {
    const snapshot = source();
    snapshot.tasksData[0].constraintType = "FNLT";
    snapshot.tasksData[0].constraintDate = parseProjectDateKey("2026-09-08");
    snapshot.resourceCalendars = [{ resourceId: "r1", workingDays: [1, 2, 3, 4, 5], workingHoursPerDay: 8,
      exceptions: ["a", "b"].map((id, index) => ({ id, type: "vacation" as const,
        startDate: parseProjectDateKey(index === 0 ? "2026-09-09" : "2026-09-08"),
        endDate: parseProjectDateKey(index === 0 ? "2026-09-09" : "2026-09-08") })) }];
    const planningRequest = { ...request, availabilityDrafts: [leave("a"),
      { ...leave("b"), startDate: "2026-09-09", endDate: "2026-09-09" }] };
    const { result, cache, explanation } = calculate(snapshot, planningRequest, "period-current-policy");
    expect(explanation.status, JSON.stringify(explanation.blockers)).toBe("ready");
    expect(explanation.reconciliation.matches).toBe(true);
    expect(explanation.reconciliation.total.calendarDays).toBe(1);
    expect(explanation.jointEffects).toEqual([expect.objectContaining({ firstStep: 1, lastStep: 2,
      inputIds: ["availability:a", "availability:b"], delta: { calendarDays: 1, plannedCost: 0, fullCost: 0 } })]);
    const withoutB = cache.states[explanation.marginalEffects.find(item => item.inputId === "availability:b")!.withoutKey];
    expect(withoutB.outcome.deadline).toBeNull();
    expect(withoutB.quality.infeasibilityProven).toBe(true);
    const restoredControl = restorePeriodExplanationSnapshot({ source: snapshot, materialization: withoutB.materialization, taskPatchSets: cache.taskPatchSets });
    expect(validatePeriodPlan({ source: snapshot, candidate: restoredControl, request: withoutB.materialization.request,
      activeBlockLimitPerResource: withoutB.materialization.planningPolicy.activeBlockLimitPerResource })).toEqual(withoutB.validation);
    const selected = restorePeriodExplanationSnapshot({ source: snapshot,
      materialization: cache.states[explanation.candidateKey].materialization, taskPatchSets: cache.taskPatchSets });
    const verified = verifyPeriodExplanationStates({ source: serializeSnapshot(snapshot), candidate: serializeSnapshot(selected),
      request: planningRequest, explanation, states: cache.states, taskPatchSets: cache.taskPatchSets, taskChangeSets: cache.taskChangeSets, profileSets: cache.profileSets });
    expect(verified.violations).toEqual([]);
    const evidenceInput = { source: serializeSnapshot(snapshot), candidate: serializeSnapshot(selected),
      request: planningRequest, receipt: result.optimizationReceipt, candidateId: result.selectedCandidateId! };
    const evidence = createPeriodCandidateEvidence(evidenceInput);
    expect(() => assertPeriodCandidateEvidence({ ...evidenceInput, evidence })).not.toThrow();
    for (const alter of [
      (copy: typeof cache) => { copy.states[withoutB.key].conflict!.availableHours = 8; },
      (copy: typeof cache) => { copy.states[withoutB.key].quality.infeasibilityProven = false; },
      (copy: typeof cache) => { copy.states[withoutB.key].outcome.deadline = "2026-09-08"; },
      (copy: typeof cache) => { copy.explanations[explanation.key].jointEffects = []; },
    ]) {
      const copy = JSON.parse(JSON.stringify(cache)) as typeof cache;
      alter(copy);
      expect(verifyPeriodExplanationStates({ source: serializeSnapshot(snapshot), candidate: serializeSnapshot(selected),
        request: planningRequest, explanation: copy.explanations[explanation.key], states: copy.states,
        taskPatchSets: copy.taskPatchSets, taskChangeSets: copy.taskChangeSets, profileSets: copy.profileSets }).valid).toBe(false);
    }
  });
  it("keeps an unchanged source compatible across the real API date transport", () => {
    const snapshot = source();
    const { result } = calculate(snapshot);
    const checkpoint = JSON.parse(JSON.stringify(result.optimizationReceipt!.checkpoint));
    const reloaded = deserializeSnapshot(JSON.parse(JSON.stringify(serializeSnapshot(snapshot))));
    const solver = vi.spyOn(placement, "placePeriodQueue");
    try {
      const restored = calculatePeriodPlanScenarioSchedule({ snapshot: reloaded, request, checkpoint,
        selectedCandidateId: result.selectedCandidateId, inspectCheckpointOnly: true });
      expect(restored.optimizationReceipt!.inputFingerprint).toBe(result.optimizationReceipt!.inputFingerprint);
      expect(restored.optimizationReceipt!.semanticResultHash).toBe(result.optimizationReceipt!.semanticResultHash);
      expect(solver).not.toHaveBeenCalled();
      reloaded.tasksData[0].work = 9;
      expect(() => calculatePeriodPlanScenarioSchedule({ snapshot: reloaded, request, checkpoint, inspectCheckpointOnly: true })).toThrow(/stale|incompatible/);
    } finally { solver.mockRestore(); }
  });

  it("does not sum overlapping leave and zero-budget marginal effects as independent causes", () => {
    const snapshot = source();
    const before = structuredClone(snapshot);
    const { cache, explanation } = calculate(snapshot, { ...request, activeBlockLimitPerResource: 10,
      availabilityDrafts: [leave("a"), leave("b")], budgetRows: [zeroBudget] }, "period-wip-1");
    expect(explanation.status).toBe("ready");
    expect(explanation.policy.activeBlockLimitPerResource).toBe(1);
    expect(explanation.changedInputs.find(input => input.kind === "wip")).toMatchObject({ before: 3, after: 1 });
    expect(explanation.marginalEffects.map(effect => effect.delta)).toEqual(Array(4).fill({ calendarDays: 0, plannedCost: 0, fullCost: 0 }));
    expect(explanation.chain.map(step => step.inputIds)).toEqual([[], ["wip"], ["availability:a"], ["availability:b"], ["budget:zero"], []]);
    expect(explanation.reconciliation).toEqual({ matches: true, total: { calendarDays: 1, plannedCost: 0, fullCost: 0 },
      sum: { calendarDays: 1, plannedCost: 0, fullCost: 0 } });
    expect(explanation.marginalEffects.find(effect => effect.inputId === "availability:a")?.absence?.lostCapacityHours).toBe(0);
    expect(cache.solverCalls).toBeLessThanOrEqual(Object.values(cache.explanations).reduce((sum, item) => sum + 2 * item.changedInputs.length + 1, 0));
    expect(readPeriodExplanationTaskChanges(cache, explanation)[0]).toMatchObject({ taskId: "task", change: "moved", estimateHours: 8, actualHours: 0,
      remainingHours: 8, before: { "2026-09-07": 8 }, after: { "2026-09-08": 8 } });
    expect(explanation.addedTaskIds).toEqual([]);
    expect(explanation.removedTaskIds).toEqual([]);
    expect(snapshot).toEqual(before);
  });
  it("measures dated lost capacity and assigned work, including a confirmed zero deadline effect", () => {
    const busy = calculate(source(), { ...request, availabilityDrafts: [leave("busy")] });
    const effect = busy.explanation.marginalEffects.find(item => item.inputId === "availability:busy")!;
    expect(effect.delta).toMatchObject({ calendarDays: 1, fullCost: 0 });
    expect(effect.absence).toMatchObject({ lostCapacityHours: 8, tasks: [{ taskId: "task", beforeHours: 8, afterHours: 0 }],
      capacityByDate: [{ date: "2026-09-07", beforeHours: 8, afterHours: 0 }] });
    expect(busy.cache.states[effect.withoutKey].outcome.deadline).toBe("2026-09-07");
    expect(busy.cache.states[effect.withKey].outcome.deadline).toBe("2026-09-08");
    expect(busy.cache.states[effect.withoutKey].quality).toMatchObject({ retainedIncumbent: true,
      globalOptimumProven: false, infeasibilityProven: false });
    const unused = calculate(source(), { ...request, availabilityDrafts: [leave("unused", "r2")] });
    const zero = unused.explanation.marginalEffects.find(item => item.inputId === "availability:unused")!;
    expect(zero.delta).toMatchObject({ calendarDays: 0, fullCost: 0 });
    expect(zero.absence).toMatchObject({ lostCapacityHours: 8, tasks: [] });
    expect(unused.explanation.status).toBe("ready");
  });
  it("treats a zero limit as a real factor and retains its before/after period costs", () => {
    const { cache, explanation } = calculate(source(), { ...request, budgetRows: [zeroBudget] });
    const effect = explanation.marginalEffects.find(item => item.inputId === "budget:zero")!;
    expect(explanation.status).toBe("ready");
    expect(explanation.changedInputs.find(item => item.id === effect.inputId)).toMatchObject({ before: null, after: { budget: 0 } });
    expect(effect.delta).toMatchObject({ calendarDays: 1, fullCost: 0 });
    expect(cache.states[effect.withoutKey].outcome.periods[0].forecastAtCompletion).toBe(80);
    expect(cache.states[effect.withKey].outcome.periods[0].forecastAtCompletion).toBe(0);
  });
  it("keys identical placements separately when their applied WIP policies differ", () => {
    const { cache } = calculate(source(), { ...request, activeBlockLimitPerResource: 10 });
    const high = cache.explanations[cache.candidates["period-current-policy"]];
    const low = cache.explanations[cache.candidates["period-wip-1"]];
    expect(cache.profileSets[cache.states[high.candidateKey].profileSetKey!]).toEqual(cache.profileSets[cache.states[low.candidateKey].profileSetKey!]);
    expect(Object.values(cache.states).every(state => state.profiles === undefined && state.profileSetKey)).toBe(true);
    expect(high.key).not.toBe(low.key);
    expect(high.changedInputs[0].after).toBe(10);
    expect(low.changedInputs[0].after).toBe(1);
  });
  it("restores explanations from a serialized checkpoint without solver calls or changing the saved result", () => {
    const snapshot = source();
    const planningRequest = { ...request, activeBlockLimitPerResource: 10, availabilityDrafts: [leave("a")] };
    const { result, cache } = calculate(snapshot, planningRequest);
    const checkpoint = JSON.parse(JSON.stringify(result.optimizationReceipt!.checkpoint));
    const solver = vi.spyOn(placement, "placePeriodQueue");
    try {
      for (const id of ["period-wip-1", "period-current-policy", "period-wip-1"]) {
        const preview = calculatePeriodPlanPreview({ snapshot, request: planningRequest, checkpoint,
          selectedCandidateId: id, inspectCheckpointOnly: true });
        expect(preview.optimizationCandidateId).toBe(id);
        expect(preview.causalAnalysis?.proposal.deadline).toBe("2026-09-08");
        expect(preview.optimizationReceipt!.periodExplanations).toEqual(cache);
        expect(preview.optimizationReceipt!.semanticResultHash).toBe(result.optimizationReceipt!.semanticResultHash);
      }
      expect(solver).not.toHaveBeenCalled();
    } finally { solver.mockRestore(); }
  });
  it("keeps schedules available without a required budget while unknown costs stay unavailable", () => {
    const snapshot = source();
    snapshot.assignments[0].actualHours = 4;
    snapshot.tasksData[0].remainingHours = 4;
    const preview = calculatePeriodPlanPreview({ snapshot, request });
    const cache = preview.optimizationReceipt!.periodExplanations!;
    const explanation = cache.explanations[cache.candidates[preview.optimizationCandidateId!]];
    expect(explanation.status).toBe("ready");
    expect(cache.states[explanation.candidateKey].outcome.forecastAtCompletion).toBeNull();
    expect(explanation.blockers).toEqual([]);
    expect(preview.applyAllowed).toBe(true);
    expect(preview.application).not.toBeNull();
    const candidate = restorePeriodExplanationSnapshot({ source: snapshot,
      materialization: cache.states[explanation.candidateKey].materialization, taskPatchSets: cache.taskPatchSets });
    const input = { source: serializeSnapshot(snapshot), candidate: serializeSnapshot(candidate), request,
      receipt: preview.optimizationReceipt, candidateId: preview.optimizationCandidateId! };
    expect(() => assertPeriodCandidateEvidence({ ...input, evidence: createPeriodCandidateEvidence(input) })).not.toThrow();
    const budget = calculatePeriodPlanPreview({ snapshot, request: { ...request,
      budgetRows: [{ id: "required", label: "Required", startDate: request.range.startDate, endDate: request.range.endDate, budget: 1000 }] } });
    expect(budget.applyAllowed).toBe(false);
  });
  it("keeps a paused control blocked even if the full candidate remains feasible without the factor", () => {
    const snapshot = source();
    const planningRequest = { ...request, availabilityDrafts: [leave("a")] };
    const { result, cache, explanation } = calculate(snapshot, planningRequest);
    const slice = adaptProjectSliceToScenarioInput({ snapshot, request: planningRequest });
    const candidate = result.optimizationReceipt!.checkpoint.evaluations.find(item => item.candidateId === result.selectedCandidateId)!;
    const controlled = preparePeriodCandidateExplanations({ source: snapshot, request: planningRequest,
      published: preparePeriodPublishedBaseline({ snapshot, request: planningRequest, activeBlockLimitPerResource: 3 }),
      inputFingerprint: cache.inputFingerprint, currentLineIds: slice.lines.map(line => line.id),
      candidates: [{ id: candidate.candidateId, result: candidate.result, semanticStateHash: candidate.semanticStateHash,
        policy: explanation.policy, valid: true, complete: true }],
      materialize: evaluated => {
        const applied = applyPeriodPlanScheduleToSnapshot({ snapshot, slice, schedule: evaluated.schedule,
          freezeBoundary: request.freezeBoundary, activeBlockLimitPerResource: explanation.policy.activeBlockLimitPerResource });
        return applied.ok ? applied.snapshot : null;
      }, calculateControl: () => ({ result: candidate.result, snapshot, complete: false }),
    });
    const blocked = controlled.explanations[controlled.candidates[candidate.candidateId]];
    expect(blocked.status).toBe("blocked");
    expect(blocked.blockers.some(code => code.startsWith("control_incomplete:"))).toBe(true);
    expect(blocked.marginalEffects[0].delta).toBeNull();
  });
  it("reconstructs and independently validates saved controls after API serialization without trusting their flags", () => {
    const snapshot = source();
    const { cache } = calculate(snapshot, { ...request, budgetRows: [zeroBudget], availabilityDrafts: [leave("a")] });
    const serializedSource = serializeSnapshot(snapshot);
    for (const state of Object.values(cache.states)) {
      if (!state.valid) continue;
      const proof = JSON.parse(JSON.stringify(state.materialization));
      const restored = restorePeriodExplanationSnapshot({ source: serializedSource, materialization: proof, taskPatchSets: cache.taskPatchSets });
      const validated = validatePeriodPlan({ source: serializedSource as unknown as ProjectSnapshot, candidate: restored,
        request: proof.request, activeBlockLimitPerResource: proof.planningPolicy.activeBlockLimitPerResource,
        baseline: state.quality.method === "published" });
      expect(validated.valid, JSON.stringify(validated.violations)).toBe(true);
      expect(calculateProjectForecast({ source: serializedSource as unknown as ProjectSnapshot, snapshot: restored, request: proof.request })
        .forecastAtCompletion?.totalCost).toBe(state.outcome.forecastAtCompletion);
    }
    const state = Object.values(cache.states).find(item => item.valid && cache.taskPatchSets[item.materialization.taskPatchSetKey!].length)!;
    const forged = { ...structuredClone(state.materialization), taskPatchSetKey: undefined,
      taskPatches: structuredClone(cache.taskPatchSets[state.materialization.taskPatchSetKey!]) };
    forged.taskPatches[0].values.work = 1;
    expect(() => restorePeriodExplanationSnapshot({ source: serializedSource, materialization: forged })).toThrow(/invalid estimate patch/);
  });
  it("independently verifies the measured chain and rejects forged metrics, factors and control profiles", () => {
    const snapshot = source();
    const planningRequest = { ...request, activeBlockLimitPerResource: 10, budgetRows: [zeroBudget], availabilityDrafts: [leave("a"), leave("b")] };
    const { cache } = calculate(snapshot, planningRequest, "period-wip-1");
    const serializedSource = serializeSnapshot(snapshot);
    for (const explanation of Object.values(cache.explanations)) {
      if (explanation.status !== "ready") continue;
      const state = cache.states[explanation.candidateKey];
      const candidate = restorePeriodExplanationSnapshot({ source: serializedSource, materialization: state.materialization, taskPatchSets: cache.taskPatchSets });
      const input = JSON.parse(JSON.stringify({ source: serializedSource, candidate, request: planningRequest, explanation, states: cache.states,
        taskPatchSets: cache.taskPatchSets, taskChangeSets: cache.taskChangeSets, profileSets: cache.profileSets }));
      const result = verifyPeriodExplanationStates(input);
      expect(result.valid, JSON.stringify(result.violations)).toBe(true);
      const forgedDelta = structuredClone(input);
      forgedDelta.explanation.marginalEffects[0].delta.fullCost = -100;
      expect(verifyPeriodExplanationStates(forgedDelta).violations).toContainEqual(expect.objectContaining({ code: "marginal_effect_mismatch" }));
      const forgedFactor = structuredClone(input);
      forgedFactor.explanation.changedInputs.pop();
      expect(verifyPeriodExplanationStates(forgedFactor).violations).toContainEqual(expect.objectContaining({ code: "explanation_inputs_mismatch" }));
      const forgedProfile = structuredClone(input);
      const controlKey = explanation.marginalEffects[0].withoutKey;
      forgedProfile.profileSets[forgedProfile.states[controlKey].profileSetKey].task = { "2026-09-30": 8 };
      expect(verifyPeriodExplanationStates(forgedProfile).violations).toContainEqual(expect.objectContaining({ code: "control_profile_mismatch" }));
      const forgedAbsence = structuredClone(input);
      forgedAbsence.explanation.marginalEffects.find((effect: { inputId: string }) => effect.inputId === "availability:a").absence.lostCapacityHours = 999;
      expect(verifyPeriodExplanationStates(forgedAbsence).violations).toContainEqual(expect.objectContaining({ code: "absence_exposure_mismatch" }));
      const forgedAccounting = structuredClone(input);
      forgedAccounting.explanation.accountingCorrection.accountingCostDelta = 100;
      expect(verifyPeriodExplanationStates(forgedAccounting).violations).toContainEqual(expect.objectContaining({ code: "accounting_correction_mismatch" }));
    }
  });
  it("binds the selected policy, exact slots, controls and honest quality to the candidate certificate", () => {
    const snapshot = source();
    const planningRequest = { ...request, activeBlockLimitPerResource: 10, budgetRows: [zeroBudget] };
    const preview = calculatePeriodPlanPreview({ snapshot, request: planningRequest, selectedCandidateId: "period-wip-1" });
    expect(preview.application).not.toBeNull();
    const input = JSON.parse(JSON.stringify({ source: serializeSnapshot(snapshot), candidate: serializeSnapshot(preview.application!.afterProjectState),
      request: planningRequest, receipt: preview.optimizationReceipt, candidateId: preview.optimizationCandidateId,
      evidence: preview.application!.manifest.candidateEvidence }));
    expect(assertPeriodCandidateEvidence(input)).toEqual(input.evidence);
    const compact = compactPlanningReceipt(preview.optimizationReceipt!);
    expect(compact.checkpoint.periodExplanations).toBeUndefined();
    expect(assertPeriodCandidateEvidence({ ...input, receipt: JSON.parse(JSON.stringify(compact)) })).toEqual(input.evidence);
    for (const field of ["projectPlannedCost", "forecastAtCompletion", "durationDays", "finishDate", "movedTaskCount"]) {
      const otherMetrics = structuredClone(input);
      const otherEvaluation = otherMetrics.receipt.checkpoint.evaluations.find((item: { candidateId: string; valid: boolean }) =>
        item.candidateId !== input.candidateId && item.valid);
      expect(otherEvaluation).toBeDefined();
      otherEvaluation.metrics[field] = field === "finishDate" ? "2026-10-01" : otherEvaluation.metrics[field] + 1;
      const cache = otherMetrics.receipt.periodExplanations;
      const explanation = cache.explanations[cache.candidates[input.candidateId]];
      const publishedSnapshot = restorePeriodExplanationSnapshot({ source: input.source,
        materialization: cache.states[explanation.publishedKey].materialization, taskPatchSets: cache.taskPatchSets });
      const objectives = buildPeriodSearchObjectiveEvidence({ source: input.source, request: input.request,
        publishedSnapshot, evaluations: otherMetrics.receipt.checkpoint.evaluations });
      Object.assign(otherMetrics.receipt.searchQuality, objectives);
      Object.assign(otherMetrics.receipt, { frontierIds: objectives.frontierIds, selectedByMode: objectives.selectedByMode });
      otherMetrics.evidence = createPeriodCandidateEvidence(otherMetrics);
      expect(() => assertPeriodCandidateEvidence(otherMetrics), `Another checked candidate must keep its measured ${field}`).toThrow();
    }
    const wrongId = { ...input, candidateId: "period-current-policy" };
    expect(() => assertPeriodCandidateEvidence(wrongId)).toThrow();
    const forgedSlots = structuredClone(input);
    forgedSlots.receipt.checkpoint.evaluations.find((item: { candidateId: string }) => item.candidateId === input.candidateId).result.schedule.slots[0].hoursPerDay = { "2026-09-30": 8 };
    forgedSlots.evidence = createPeriodCandidateEvidence(forgedSlots);
    expect(() => assertPeriodCandidateEvidence(forgedSlots)).toThrow();
    const forgedQuality = structuredClone(input);
    forgedQuality.receipt.searchQuality.globalOptimumProven = true;
    forgedQuality.evidence = createPeriodCandidateEvidence(forgedQuality);
    expect(() => assertPeriodCandidateEvidence(forgedQuality)).toThrow();
    for (const kind of ["schedule", "work", "missing", "profile", "missing_profile", "ambiguous_profile"]) {
      const changed = structuredClone(input);
      const cache = changed.receipt.periodExplanations;
      const explanation = cache.explanations[cache.candidates[input.candidateId]];
      if (kind === "schedule") {
        const key = cache.states[explanation.candidateKey].materialization.taskPatchSetKey;
        cache.taskPatchSets[key][0].values.duration += 1;
      } else if (kind === "profile") cache.profileSets[cache.states[explanation.candidateKey].profileSetKey].task = { "2026-09-30": 8 };
      else if (kind === "missing_profile") delete cache.profileSets[cache.states[explanation.candidateKey].profileSetKey];
      else if (kind === "ambiguous_profile") cache.states[explanation.candidateKey].profiles = cache.profileSets[cache.states[explanation.candidateKey].profileSetKey];
      else if (kind === "work") cache.taskChangeSets[explanation.taskChangesKey][0].remainingHours += 1;
      else delete cache.taskChangeSets[explanation.taskChangesKey];
      changed.evidence = createPeriodCandidateEvidence(changed);
      expect(() => assertPeriodCandidateEvidence(changed), kind).toThrow();
    }
    for (const field of ["objectiveSet", "balanceScale", "selectedByMode", "frontierIds"] as const) {
      const changed = structuredClone(input);
      if (field === "objectiveSet") changed.receipt.searchQuality.objectiveSet[0].cost += 1;
      if (field === "balanceScale") changed.receipt.searchQuality.balanceScale.maximumCost += 1;
      if (field === "selectedByMode") changed.receipt.searchQuality.selectedByMode.balance = "unverified-plan";
      if (field === "frontierIds") changed.receipt.frontierIds = [];
      changed.evidence = createPeriodCandidateEvidence(changed);
      expect(() => assertPeriodCandidateEvidence(changed), field).toThrow();
    }
  });
});
