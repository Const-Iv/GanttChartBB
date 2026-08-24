import { adaptProjectSliceToScenarioInput } from "@/lib/period-planning/projectSliceAdapter";
import type {
  PeriodPlanningRequest,
  PeriodPlanningScheduleEvaluationResult,
} from "@/lib/period-planning/types";
import {
  calculateScenarioScheduleIteratively,
} from "@/lib/scenarios/scenarioPageSeams";
import type { ScenarioPlanningContext } from "@/lib/scenarios/planningConstraints";
import { getScheduleEstimatedCost } from "@/lib/scenarios/scenarioIterationOptimizer";
import { runPlanningOptimization } from "@/lib/planning-optimization/protocol";
import { buildSemanticHash } from "@/lib/planning-optimization/stableHash";
import { getEffectiveWipValues } from "@/lib/planning-optimization/leverRegistry";
import {
  buildPlanningStopDiagnostics,
  type PlanningDiagnosticEvidence,
} from "@/lib/planning-optimization/diagnostics";
import {
  buildPlanningContribution,
  buildPlanningRiskProfile,
} from "@/lib/planning-optimization/risk";
import type {
  PlanningCandidateEvaluation,
  PlanningOptimizationCheckpoint,
  PlanningOptimizationReceipt,
  PlanningScheduleContinuation,
} from "@/lib/planning-optimization/types";
import { normalizeScenarioActiveBlockLimit } from "@/lib/scenarios/scenarioSchedulingOrder";
import type { ProjectSnapshot, ScenarioCalculatedSchedule, ScheduleValidationError } from "@/lib/types";
import { parseProjectDateKey } from "@/lib/schedule/projectTimeZone";

export const PERIOD_PLANNING_ITERATIVE_OPTIMIZATION_LINE_LIMIT = 500;

export type PeriodPlanningCalculationMode = "empty" | "standard" | "large_slice";

export interface PeriodPlanningScenarioScheduleResult {
  slice: ReturnType<typeof adaptProjectSliceToScenarioInput>;
  result: { schedule: ScenarioCalculatedSchedule; unfixableErrors: ScheduleValidationError[] } | null;
  calculationMode: PeriodPlanningCalculationMode;
  activeBlockLimitPerResource: number;
  optimizationReceipt: PlanningOptimizationReceipt<PeriodPlanningScheduleEvaluationResult, PlanningScheduleContinuation> | null;
  selectedCandidateId: string | null;
}

const parseDateKey = parseProjectDateKey;

const formatDateKey = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

export const buildPeriodPlanningContext = ({
  snapshot,
  request,
}: {
  snapshot: ProjectSnapshot;
  request: PeriodPlanningRequest;
}): ScenarioPlanningContext => {
  const hasBudgetConstraint = request.budgetRows.some((row) => row.budget > 0);
  const activeBlockLimitPerResource = normalizeScenarioActiveBlockLimit(
    request.activeBlockLimitPerResource ?? snapshot.planningPolicy?.activeBlockLimitPerResource
  );

  return {
    planningConstraint: {
      mode: hasBudgetConstraint ? "cycle_budget" : "none",
      cycleBudget: null,
      budgetLimits: hasBudgetConstraint
        ? request.budgetRows.map((row) => ({
            id: row.id,
            label: row.label,
            startDate: row.startDate,
            endDate: row.endDate,
            budget: row.budget,
          }))
        : [],
      cycleSource: "project_reporting_periods",
      includeServices: true,
      activeBlockLimitPerResource,
      interchangeableRoleIds: [],
    },
    reportingPeriods: snapshot.reportingPeriods,
    serviceExpenses: snapshot.serviceExpenses,
  };
};

export const calculatePeriodPlanScenarioSchedule = ({
  snapshot,
  request,
  projectId = "default",
  projectRevision = 0,
  checkpoint = null,
  selectedCandidateId = null,
  optimizationScope = "full",
  inspectCheckpointOnly = false,
}: {
  snapshot: ProjectSnapshot;
  request: PeriodPlanningRequest;
  projectId?: string;
  projectRevision?: number;
  checkpoint?: PlanningOptimizationCheckpoint<PeriodPlanningScheduleEvaluationResult, PlanningScheduleContinuation> | null;
  selectedCandidateId?: string | null;
  optimizationScope?: "full" | "current-only";
  inspectCheckpointOnly?: boolean;
}): PeriodPlanningScenarioScheduleResult => {
  const slice = adaptProjectSliceToScenarioInput({ snapshot, request });
  const planningContext = buildPeriodPlanningContext({ snapshot, request });
  const activeBlockLimitPerResource = normalizeScenarioActiveBlockLimit(
    planningContext.planningConstraint?.activeBlockLimitPerResource
  );
  if (slice.lines.length === 0) {
    return {
      slice,
      result: null,
      calculationMode: "empty",
      activeBlockLimitPerResource,
      optimizationReceipt: null,
      selectedCandidateId: null,
    };
  }

  const startDate = parseDateKey(request.range.startDate);
  const calculationMode: PeriodPlanningCalculationMode =
    slice.lines.length > PERIOD_PLANNING_ITERATIVE_OPTIMIZATION_LINE_LIMIT ? "large_slice" : "standard";
  const scopeFingerprint = buildSemanticHash(slice.lines.map(line => ({
    id: line.id,
    taskTypeId: line.taskTypeId,
    units: line.units,
    customHoursPerUnit: line.customHoursPerUnit ?? null,
    roleId: line.roleId ?? null,
    dependencies: line.dependencies ?? [],
  })));
  const projectFinish = snapshot.tasksData.reduce<Date | null>((latest, task) => {
    const finish = new Date(task.startDate);
    finish.setDate(finish.getDate() + Math.max(1, task.duration || 1) - 1);
    return !latest || finish.getTime() > latest.getTime() ? finish : latest;
  }, null) ?? startDate;
  const baselineDuration = Math.max(
    1,
    Math.round((projectFinish.getTime() - startDate.getTime()) / (24 * 60 * 60 * 1000)) + 1
  );
  const toEvaluation = (
    candidateId: string,
    evaluated: PeriodPlanningScheduleEvaluationResult,
    previous: PlanningScheduleContinuation | null = null,
  ): PlanningCandidateEvaluation<PeriodPlanningScheduleEvaluationResult, PlanningScheduleContinuation> => {
    const iterations = evaluated.schedule.iterationDiagnostics?.iterations ?? [];
    const lastIteration = iterations.at(-1) ?? null;
    const errorCount = evaluated.unfixableErrors.length;
    const totalBudget = getScheduleEstimatedCost(evaluated.schedule, slice.catalog);
    const metrics = {
      durationDays: evaluated.schedule.totalDurationDays,
      totalBudget,
      finishDate: evaluated.schedule.forecastFinish,
      balanceScore:
        evaluated.schedule.totalDurationDays / Math.max(1, baselineDuration) +
        totalBudget / Math.max(1, totalBudget),
    };
    const resourceHours = new Map<string, number>();
    evaluated.schedule.slots.forEach(slot => {
      if (!slot.resourceId) return;
      resourceHours.set(slot.resourceId, (resourceHours.get(slot.resourceId) ?? 0) + slot.totalHours);
    });
    const allHours = [...resourceHours.values()].reduce((sum, hours) => sum + hours, 0);
    const maxResourceHours = Math.max(0, ...resourceHours.values());
    const deadlineSlackDays = Math.round(
      (parseDateKey(request.range.endDate).getTime() - parseDateKey(evaluated.schedule.forecastFinish).getTime()) /
      (24 * 60 * 60 * 1000)
    );
    const budgetReserve = evaluated.schedule.cycleBudgetDiagnostics?.length
      ? Math.min(...evaluated.schedule.cycleBudgetDiagnostics.map(item => item.remainingBudget))
      : null;
    const evidence: PlanningDiagnosticEvidence = {};
    const cycles = evaluated.unfixableErrors.filter(error => error.type === "cyclic_dependency");
    if (cycles.length > 0) {
      evidence.dependency_cycle = {
        affectedObjectIds: cycles.map(error => error.lineId),
        currentValue: cycles.length,
        requiredChange: "разорвать цикл",
        direction: "change",
        evidence: cycles.map(error => error.message),
      };
    }
    const overloads = evaluated.unfixableErrors.filter(error => error.type === "overload");
    if (overloads.length > 0) {
      evidence.resource_capacity_shortage = {
        affectedObjectIds: overloads.map(error => error.resourceId ?? error.lineId),
        currentValue: overloads[0]?.details.dailyHours ?? null,
        requiredChange: overloads[0]?.details.maxDailyHours ?? null,
        direction: "increase",
        evidence: overloads.map(error => error.message),
      };
    }
    const unassigned = evaluated.schedule.optimizationDiagnostics?.bottlenecks
      .filter(item => item.kind === "unassigned") ?? [];
    if (unassigned.length > 0) {
      evidence.required_role_unavailable = {
        affectedObjectIds: unassigned.map(item => item.lineId ?? item.roleId ?? "unknown"),
        currentValue: "нет доступного исполнителя",
        requiredChange: null,
        direction: "change",
        evidence: unassigned.map(item => item.message),
      };
    }
    if (deadlineSlackDays < 0) {
      evidence.deadline_unreachable_in_checked_space = {
        affectedObjectIds: [request.range.id],
        currentValue: evaluated.schedule.forecastFinish,
        requiredChange: Math.abs(deadlineSlackDays),
        direction: "increase",
        provenRange: { min: Math.abs(deadlineSlackDays), max: null },
        evidence: [`Расчёт выходит за конец периода на ${Math.abs(deadlineSlackDays)} дн.`],
      };
    }
    if (budgetReserve !== null && budgetReserve < 0) {
      evidence.budget_deficit = {
        affectedObjectIds: evaluated.schedule.cycleBudgetDiagnostics
          ?.filter(item => item.remainingBudget < 0).map(item => item.cycleId) ?? [],
        currentValue: budgetReserve,
        requiredChange: Math.abs(budgetReserve),
        direction: "increase",
        provenRange: { min: Math.abs(budgetReserve), max: null },
        evidence: evaluated.schedule.cycleBudgetDiagnostics
          ?.filter(item => item.remainingBudget < 0)
          .map(item => `${item.cycleLabel}: дефицит ${Math.abs(item.remainingBudget)}`) ?? [],
      };
    }
    const fixedConflicts = evaluated.unfixableErrors.filter(error =>
      error.type === "dependency_violation" && slice.fixedTaskFinishDates.size > 0
    );
    if (fixedConflicts.length > 0) {
      evidence.fixed_scope_conflict = {
        affectedObjectIds: fixedConflicts.map(error => error.lineId),
        currentValue: request.freezeBoundary,
        requiredChange: null,
        direction: "change",
        evidence: fixedConflicts.map(error => error.message),
      };
    }
    const repairAttemptsUsed = (previous?.repairAttemptsUsed ?? 0) +
      (evaluated.schedule.repairDiagnostics?.attemptsUsed ?? 0);
    const compactionPassesUsed = (previous?.compactionPassesUsed ?? 0) +
      (evaluated.schedule.iterationDiagnostics?.passesUsed ?? Math.max(0, iterations.length - 1));
    const needsContinuation = Boolean(
      evaluated.schedule.repairDiagnostics?.capWasPauseReason ||
      evaluated.schedule.iterationDiagnostics?.capWasPauseReason
    );
    return {
      candidateId,
      semanticStateHash: buildSemanticHash({ slots: evaluated.schedule.slots, errors: evaluated.unfixableErrors }),
      metrics,
      valid: errorCount === 0,
      result: evaluated,
      continuation: needsContinuation ? {
        schedule: evaluated.schedule,
        repairAttemptsUsed,
        compactionPassesUsed,
      } : null,
      needsContinuation,
      stopCode: null,
      counters: {
        repairAttemptsUsed,
        repairAttemptsLimit: evaluated.schedule.repairDiagnostics?.attemptsLimit ?? 50,
        compactionPassesUsed,
        compactionPassesLimit: 8,
      },
      progress: {
        version: 1,
        errorsBefore: errorCount,
        errorsAfter: errorCount,
        movedSlots: lastIteration?.movedSlotCount ?? 0,
        finishDeltaDays: evaluated.schedule.totalDurationDays - baselineDuration,
        costDelta: 0,
        frontierDelta: 0,
      },
      risk: buildPlanningRiskProfile({
        hardBlockerCount: errorCount,
        deadlineSlackDays,
        budgetReserve,
        resourceConcentrationPercent: allHours > 0 ? (maxResourceHours / allHours) * 100 : null,
      }),
      contribution: buildPlanningContribution({
        baseline: {
          durationDays: baselineDuration,
          totalBudget,
          finishDate: formatDateKey(projectFinish),
          balanceScore: 2,
        },
        candidate: metrics,
        source: "pm",
      }),
      diagnostics: buildPlanningStopDiagnostics(evidence),
    };
  };
  const baselineResult: PeriodPlanningScheduleEvaluationResult = {
    schedule: {
      calculatedAt: "",
      inputHash: scopeFingerprint,
      slots: [],
      totalDurationDays: baselineDuration,
      totalCalendarDays: baselineDuration,
      forecastStart: request.range.startDate,
      forecastFinish: formatDateKey(projectFinish),
    },
    unfixableErrors: [],
  };
  const candidateWipValues = optimizationScope === "current-only"
    ? [activeBlockLimitPerResource]
    : [
        activeBlockLimitPerResource,
        ...getEffectiveWipValues({
          maximum: 50,
          scopeSize: Math.max(1, slice.lines.length),
        }).filter(value => value !== activeBlockLimitPerResource),
      ];
  const candidateSpecs = candidateWipValues.map(value => ({
    id: value === activeBlockLimitPerResource ? "period-current-policy" : `period-wip-${value}`,
    label: value === activeBlockLimitPerResource
      ? "Расчёт по выбранным ограничениям"
      : `WIP ${value}`,
    layer: 0,
    leverCodes: value === activeBlockLimitPerResource ? ["schedule_policy"] : ["wip"],
    scopeFingerprint,
    payload: { activeBlockLimitPerResource: value },
  }));
  const protocolResult = runPlanningOptimization({
    problem: {
      kind: "period",
      projectId,
      projectRevision,
      input: {
        request,
        lines: slice.lines,
        fixedTaskFinishDates: [...slice.fixedTaskFinishDates],
        optimizationScope,
      },
      scopeFingerprint,
      allowedLeverCodes: ["wip", "schedule_policy"],
    },
    baseline: toEvaluation("baseline", baselineResult),
    candidates: candidateSpecs,
    evaluate: ({ candidate, previous }) => {
      const candidateWip = Number(candidate.payload.activeBlockLimitPerResource);
      const candidateContext: ScenarioPlanningContext = {
        ...planningContext,
        planningConstraint: planningContext.planningConstraint
          ? {
              ...planningContext.planningConstraint,
              activeBlockLimitPerResource: candidateWip,
            }
          : null,
      };
      const evaluated = calculateScenarioScheduleIteratively(
        slice.lines,
        startDate,
        slice.catalog,
        null,
        candidateContext,
        previous?.schedule ?? null,
      );
      if (!evaluated) throw new Error("Period planning schedule returned no result for a non-empty slice.");
      return toEvaluation(candidate.id, {
        ...evaluated,
        activeBlockLimitPerResource: candidateWip,
      }, previous);
    },
    checkpoint,
    policy: {
      candidateBlocksPerRun: inspectCheckpointOnly
        ? 0
        : optimizationScope === "current-only"
        ? 1
        : slice.lines.length > PERIOD_PLANNING_ITERATIVE_OPTIMIZATION_LINE_LIMIT
          ? 1
          : 8,
    },
  });
  const preferredCandidateId = selectedCandidateId ?? "period-current-policy";
  const selectedDecision = protocolResult.checkedCandidates.find(
    candidate => candidate.candidateId === preferredCandidateId && !candidate.isBaseline
  ) ?? protocolResult.checkedCandidates.find(
    candidate => candidate.candidateId === "period-current-policy"
  ) ?? protocolResult.checkedCandidates.find(candidate => !candidate.isBaseline) ?? null;
  const evaluated = selectedDecision?.result ?? null;

  return {
    slice,
    result: evaluated,
    calculationMode,
    activeBlockLimitPerResource: evaluated?.activeBlockLimitPerResource ?? activeBlockLimitPerResource,
    optimizationReceipt: protocolResult.receipt,
    selectedCandidateId: selectedDecision?.candidateId ?? null,
  };
};
