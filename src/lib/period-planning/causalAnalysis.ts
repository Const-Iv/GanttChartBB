import { applyPeriodPlanScheduleToSnapshot } from "@/lib/period-planning/applyPeriodPlan";
import { calculatePeriodPlanScenarioSchedule } from "@/lib/period-planning/calculatePeriodPlanScenarioSchedule";
import type {
  PeriodPlanningCausalAnalysis,
  PeriodPlanningCausalInput,
  PeriodPlanningCausalOutcome,
  PeriodPlanningRequest,
} from "@/lib/period-planning/types";
import { normalizeProjectPlanningPolicy } from "@/lib/projectPlanningPolicy";
import { buildPeriodPlanReport } from "@/lib/reports/periodReports";
import type { ProjectSnapshot } from "@/lib/types";

const DAY_MS = 24 * 60 * 60 * 1000;

const parseDateKey = (value: string): Date => {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
};

const getDateDeltaDays = (fromDateKey: string | null, toDateKey: string | null): number | null => {
  if (!fromDateKey || !toDateKey) return null;
  return Math.round((parseDateKey(toDateKey).getTime() - parseDateKey(fromDateKey).getTime()) / DAY_MS);
};

const getProjectPlannedCost = (snapshot: ProjectSnapshot, deadline: string | null): number | null => {
  if (!deadline) return null;
  const startDate = new Date(snapshot.projectStartDate);
  if (Number.isNaN(startDate.getTime())) return null;
  return buildPeriodPlanReport({
    baseline: snapshot,
    range: {
      id: "period-planning-causal-project-total",
      kind: "quarter",
      label: "Весь проект",
      startDate,
      endDate: parseDateKey(deadline),
    },
  }).summary.plannedCost;
};

const getOutcomeFromSnapshot = (
  snapshot: ProjectSnapshot | null,
  deadline: string | null
): PeriodPlanningCausalOutcome => ({
  deadline,
  plannedCost: snapshot ? getProjectPlannedCost(snapshot, deadline) : null,
});

const calculateOutcome = ({
  snapshot,
  request,
}: {
  snapshot: ProjectSnapshot;
  request: PeriodPlanningRequest;
}): PeriodPlanningCausalOutcome => {
  const calculation = calculatePeriodPlanScenarioSchedule({
    snapshot,
    request,
    optimizationScope: "current-only",
  });
  if (!calculation.result) return { deadline: null, plannedCost: null };
  const applied = applyPeriodPlanScheduleToSnapshot({
    snapshot,
    slice: calculation.slice,
    schedule: calculation.result.schedule,
    freezeBoundary: request.freezeBoundary,
    activeBlockLimitPerResource: calculation.activeBlockLimitPerResource,
  });
  if (!applied.ok) return { deadline: null, plannedCost: null };
  return getOutcomeFromSnapshot(applied.snapshot, calculation.result.schedule.forecastFinish);
};

const getResourceName = (snapshot: ProjectSnapshot, resourceId: string): string => {
  const resource = snapshot.resources.find((item) => item.id === resourceId);
  if (!resource) return resourceId;
  const fullName = `${resource.firstName ?? ""} ${resource.lastName ?? ""}`.trim();
  return resource.nickname || fullName || resourceId;
};

const buildChangedInputs = ({
  snapshot,
  request,
}: {
  snapshot: ProjectSnapshot;
  request: PeriodPlanningRequest;
}): PeriodPlanningCausalInput[] => {
  const currentWip = normalizeProjectPlanningPolicy(snapshot.planningPolicy).activeBlockLimitPerResource;
  const draftWip = request.activeBlockLimitPerResource ?? currentWip;
  const inputs: PeriodPlanningCausalInput[] = [];
  if (draftWip !== currentWip) {
    inputs.push({
      id: "wip",
      kind: "wip",
      label: `WIP ${currentWip} → ${draftWip}`,
    });
  }
  request.availabilityDrafts.forEach((draft) => {
    inputs.push({
      id: `availability:${draft.id}`,
      kind: "availability",
      label: draft.description?.trim() || `${getResourceName(snapshot, draft.resourceId)}: ${draft.startDate}—${draft.endDate}`,
    });
  });
  request.budgetRows.forEach((row) => {
    inputs.push({
      id: `budget:${row.id}`,
      kind: "budget",
      label: `${row.label}: ${row.startDate}—${row.endDate}, $${row.budget.toFixed(2)}`,
    });
  });
  return inputs;
};

const buildFactorRequest = ({
  baselineRequest,
  proposalRequest,
  input,
}: {
  baselineRequest: PeriodPlanningRequest;
  proposalRequest: PeriodPlanningRequest;
  input: PeriodPlanningCausalInput;
}): PeriodPlanningRequest => {
  if (input.kind === "wip") {
    return {
      ...baselineRequest,
      activeBlockLimitPerResource: proposalRequest.activeBlockLimitPerResource,
    };
  }
  if (input.kind === "availability") {
    const draftId = input.id.slice("availability:".length);
    return {
      ...baselineRequest,
      availabilityDrafts: proposalRequest.availabilityDrafts.filter((draft) => draft.id === draftId),
    };
  }
  const rowId = input.id.slice("budget:".length);
  return {
    ...baselineRequest,
    budgetRows: proposalRequest.budgetRows.filter((row) => row.id === rowId),
  };
};

const getMoneyDelta = (from: number | null, to: number | null): number | null =>
  from === null || to === null ? null : Number((to - from).toFixed(2));

const formatSignedDays = (value: number | null): string => {
  if (value === null) return "не удалось измерить";
  if (value === 0) return "0 дней";
  return `${value > 0 ? "+" : ""}${value} дн`;
};

export const buildPeriodPlanningCausalAnalysis = ({
  snapshot,
  request,
  proposalSnapshot,
  proposalDeadline,
}: {
  snapshot: ProjectSnapshot;
  request: PeriodPlanningRequest;
  proposalSnapshot: ProjectSnapshot | null;
  proposalDeadline: string | null;
}): PeriodPlanningCausalAnalysis => {
  const currentWip = normalizeProjectPlanningPolicy(snapshot.planningPolicy).activeBlockLimitPerResource;
  const baselineRequest: PeriodPlanningRequest = {
    ...request,
    activeBlockLimitPerResource: currentWip,
    budgetRows: [],
    availabilityDrafts: [],
  };
  const changedInputs = buildChangedInputs({ snapshot, request });
  const proposal = getOutcomeFromSnapshot(proposalSnapshot, proposalDeadline);
  const scheduleChangingInputs = changedInputs.filter(input => {
    if (input.kind !== "budget") return true;
    const rowId = input.id.slice("budget:".length);
    return (request.budgetRows.find(row => row.id === rowId)?.budget ?? 0) > 0;
  });
  if (scheduleChangingInputs.length === 0) {
    return {
      changedInputs,
      baseline: proposal,
      proposal,
      marginalEffects: changedInputs.map(input => ({
        inputId: input.id,
        deadlineDeltaDays: 0,
        plannedCostDelta: 0,
      })),
      interactionEffect: { deadlineDeltaDays: 0, plannedCostDelta: 0 },
      summary: changedInputs.length === 0
        ? "Изменённых period-входов нет: proposal совпадает с causal baseline, эффект 0 дней и $0."
        : "Изменённые ограничения не меняют рассчитанные даты и стоимость; их действие учитывается отдельно в проверке применимости.",
    };
  }
  const baseline = calculateOutcome({ snapshot, request: baselineRequest });
  const marginalEffects = changedInputs.map((input) => {
    const outcome = calculateOutcome({
      snapshot,
      request: buildFactorRequest({ baselineRequest, proposalRequest: request, input }),
    });
    return {
      inputId: input.id,
      deadlineDeltaDays: getDateDeltaDays(baseline.deadline, outcome.deadline),
      plannedCostDelta: getMoneyDelta(baseline.plannedCost, outcome.plannedCost),
    };
  });
  const totalDeadlineDeltaDays = getDateDeltaDays(baseline.deadline, proposal.deadline);
  const totalPlannedCostDelta = getMoneyDelta(baseline.plannedCost, proposal.plannedCost);
  const marginalDeadlineSum = marginalEffects.every((effect) => effect.deadlineDeltaDays !== null)
    ? marginalEffects.reduce((sum, effect) => sum + (effect.deadlineDeltaDays ?? 0), 0)
    : null;
  const marginalCostSum = marginalEffects.every((effect) => effect.plannedCostDelta !== null)
    ? marginalEffects.reduce((sum, effect) => sum + (effect.plannedCostDelta ?? 0), 0)
    : null;
  const interactionEffect = {
    deadlineDeltaDays:
      totalDeadlineDeltaDays === null || marginalDeadlineSum === null
        ? null
        : totalDeadlineDeltaDays - marginalDeadlineSum,
    plannedCostDelta:
      totalPlannedCostDelta === null || marginalCostSum === null
        ? null
        : Number((totalPlannedCostDelta - marginalCostSum).toFixed(2)),
  };
  const strongestEffect = [...marginalEffects].sort((left, right) =>
    Math.abs(right.deadlineDeltaDays ?? 0) - Math.abs(left.deadlineDeltaDays ?? 0) ||
    Math.abs(right.plannedCostDelta ?? 0) - Math.abs(left.plannedCostDelta ?? 0)
  )[0];
  const strongestInput = strongestEffect
    ? changedInputs.find((input) => input.id === strongestEffect.inputId) ?? null
    : null;
  const summary = changedInputs.length === 0
    ? "Изменённых period-входов нет: proposal совпадает с causal baseline, эффект 0 дней и $0."
    : strongestEffect && strongestInput
      ? `Главный изолированный эффект: ${strongestInput.label} — ${formatSignedDays(strongestEffect.deadlineDeltaDays)}. Взаимодействие входов: ${formatSignedDays(interactionEffect.deadlineDeltaDays)}.`
      : "Изменённые входы найдены, но их изолированный эффект не удалось измерить.";

  return {
    changedInputs,
    baseline,
    proposal,
    marginalEffects,
    interactionEffect,
    summary,
  };
};
