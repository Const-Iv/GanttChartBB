import { adaptProjectSliceToScenarioInput } from "@/lib/period-planning/projectSliceAdapter";
import { buildPeriodFixedBudgetCosts } from "./periodBudget";
import { describeWorkIssue } from "./workDiagnostics";
import { buildPeriodWorkLedger, type PeriodWorkLedger } from "./workLedger";
import { getPeriodPlanSnapshotHash } from "./certificate";
import { PERIOD_PLAN_VALIDATOR_VERSION, periodViolationToScheduleError, validatePeriodPlan } from "./validatePeriodPlan";
import {
  PERIOD_PLANNING_AUTOMATIC_WIP_MAX,
  PLANNING_COMPACTION_PASSES_PER_CANDIDATE,
  PLANNING_REPAIR_ATTEMPTS_PER_CANDIDATE,
} from "@/lib/planning-optimization/limits";
import { applyPeriodPlanScheduleToSnapshot, type ApplyPeriodPlanResult } from "@/lib/period-planning/applyPeriodPlan";
import {
  getComparableRatio,
  getProjectPlanDurationDays,
  getProjectPlanDeadline,
  getProjectPlannedCost,
} from "@/lib/period-planning/projectPlanComparison";
import type {
  PeriodPlanningBudgetDiagnostic,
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
  buildPlanningRiskProfile,
} from "@/lib/planning-optimization/risk";
import type {
  PlanningCandidateEvaluation,
  PlanningOptimizationCheckpoint,
  PlanningOptimizationReceipt,
  PlanningScheduleContinuation,
} from "@/lib/planning-optimization/types";
import { normalizeScenarioActiveBlockLimit } from "@/lib/scenarios/scenarioSchedulingOrder";
import type { ProjectSnapshot } from "@/lib/types";
import { parseProjectDateKey } from "@/lib/schedule/projectTimeZone";
import { formatProjectDateKey } from "@/lib/schedule/projectTimeZone";
import { applyPeriodQueue, buildPeriodQueues, PERIOD_QUEUE_SEARCH_VERSION } from "./queueSearch";
import { PERIOD_OBJECTIVE_VERSION } from "@/lib/planning-optimization/periodObjectives";
import { placePeriodQueue, PERIOD_PLACEMENT_VERSION } from "./placePeriodQueue";
import { calculateProjectForecast, PERIOD_FORECAST_VERSION, type ProjectForecast } from "./periodForecast";
import { buildPeriodComparisonBaselines, preparePeriodPublishedBaseline, PERIOD_BASELINES_VERSION } from "./comparisonBaselines";
import { preparePeriodCandidateExplanations, periodExplanationSemanticIdentity, PERIOD_EXPLANATION_VERSION, type PeriodExplanationPolicy } from "./candidateExplanations";

export const PERIOD_PLANNING_ITERATIVE_OPTIMIZATION_LINE_LIMIT = 500;

export type PeriodPlanningCalculationMode = "empty" | "standard" | "large_slice";

export interface PeriodPlanningScenarioScheduleResult {
  dataIssues?: import("./workDiagnostics").WorkDiagnosticIssue[];
  slice: ReturnType<typeof adaptProjectSliceToScenarioInput>;
  result: PeriodPlanningScheduleEvaluationResult | null;
  calculationMode: PeriodPlanningCalculationMode;
  activeBlockLimitPerResource: number;
  optimizationReceipt: PlanningOptimizationReceipt<PeriodPlanningScheduleEvaluationResult, PlanningScheduleContinuation> | null;
  selectedCandidateId: string | null;
  blockedReason?: string;
}

export const getPeriodPlanningCandidateWipValues = ({
  selectedWip,
  scopeSize,
  currentOnly,
}: {
  selectedWip: number;
  scopeSize: number;
  currentOnly: boolean;
}): number[] => currentOnly
  ? [selectedWip]
  : [
      selectedWip,
      ...getEffectiveWipValues({
        maximum: PERIOD_PLANNING_AUTOMATIC_WIP_MAX,
        scopeSize,
      }).filter(value => value !== selectedWip),
    ];

export const buildPeriodPlanningBaselineMetrics = ({
  snapshot,
  rangeStartDate,
}: {
  snapshot: ProjectSnapshot;
  rangeStartDate: string;
}): {
  projectFinishDate: string | null;
  projectDurationDays: number | null;
  projectPlannedCost: number | null;
} => {
  const projectFinishDate = getProjectPlanDeadline(snapshot);
  return {
    projectFinishDate,
    projectDurationDays: getProjectPlanDurationDays({
      startDate: rangeStartDate,
      deadline: projectFinishDate,
    }),
    projectPlannedCost: getProjectPlannedCost({
      snapshot,
      deadline: projectFinishDate,
    }),
  };
};

const parseDateKey = parseProjectDateKey;

export const buildPeriodPlanningContext = ({
  snapshot,
  request,
  ledger,
  fixedBudgetCosts,
}: {
  snapshot: ProjectSnapshot;
  request: PeriodPlanningRequest;
  ledger?: PeriodWorkLedger;
  fixedBudgetCosts?: PeriodPlanningBudgetDiagnostic[];
}): ScenarioPlanningContext => {
  const hasBudgetConstraint = request.budgetRows.length > 0;
  const fixedCosts = hasBudgetConstraint
    ? fixedBudgetCosts ?? buildPeriodFixedBudgetCosts({ snapshot, request, ledger: ledger ?? buildPeriodWorkLedger({ snapshot, request }) }) : [];
  const activeBlockLimitPerResource = normalizeScenarioActiveBlockLimit(
    request.activeBlockLimitPerResource ?? snapshot.planningPolicy?.activeBlockLimitPerResource
  );

  return {
    planningConstraint: {
      mode: hasBudgetConstraint ? "cycle_budget" : "none",
      cycleBudget: null,
      budgetLimits: hasBudgetConstraint
        ? request.budgetRows.map((row, index) => ({
            id: row.id,
            label: row.label,
            startDate: row.startDate,
            endDate: row.endDate,
            budget: Math.max(0, row.budget - (fixedCosts[index].totalCost ?? Number.POSITIVE_INFINITY)),
          }))
        : [],
      cycleSource: "project_reporting_periods",
      // Dated services and fixed labor are reserved from each period limit above.
      includeServices: false,
      activeBlockLimitPerResource,
      interchangeableRoleIds: [],
    },
    reportingPeriods: snapshot.reportingPeriods,
    serviceExpenses: [],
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
  const fixedBudgetCosts = buildPeriodFixedBudgetCosts({ snapshot, request, ledger: slice.workLedger });
  const planningContext = buildPeriodPlanningContext({ snapshot, request, ledger: slice.workLedger, fixedBudgetCosts });
  const activeBlockLimitPerResource = normalizeScenarioActiveBlockLimit(
    planningContext.planningConstraint?.activeBlockLimitPerResource
  );
  if (!slice.workLedger.consistent) {
    const issues = slice.workLedger.issues.filter(issue => issue.severity !== "warning");
    return { slice, result: null, calculationMode: "standard", activeBlockLimitPerResource,
      optimizationReceipt: null, selectedCandidateId: null,
      blockedReason: issues.map(issue => describeWorkIssue(issue, snapshot)).join("\n") };
  }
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
  const unknownFixedCost = fixedBudgetCosts.find((row) => !Number.isFinite(row.totalCost));
  if (unknownFixedCost) {
    const dataIssues = fixedBudgetCosts.filter(row => !Number.isFinite(row.totalCost)).flatMap(row => row.issues ?? []);
    return { dataIssues, slice, result: null, calculationMode, activeBlockLimitPerResource, optimizationReceipt: null, selectedCandidateId: null,
      blockedReason: `Для проверки бюджета «${unknownFixedCost.label}» нужны данные: ${(unknownFixedCost.issues ?? []).map(issue => describeWorkIssue(issue, snapshot)).join("\n") || "уточните фактические и оставшиеся расходы периода."}` };
  }
  const fixedDeficit = fixedBudgetCosts.find((row) => row.totalCost !== null && Math.round(row.totalCost * 100) > Math.round(row.budgetLimit * 100));
  if (fixedDeficit && fixedDeficit.totalCost !== null) {
    return { slice, result: null, calculationMode, activeBlockLimitPerResource, optimizationReceipt: null, selectedCandidateId: null,
      blockedReason: `Бюджет ${fixedDeficit.label} превышен зафиксированными расходами: ${fixedDeficit.totalCost.toFixed(2)} при лимите ${fixedDeficit.budgetLimit.toFixed(2)}. Перенос будущих работ не уменьшает эту сумму.` };
  }
  const scopeFingerprint = buildSemanticHash(slice.lines.map(line => ({
    id: line.id,
    taskTypeId: line.taskTypeId,
    units: line.units,
    customHoursPerUnit: line.customHoursPerUnit ?? null,
    roleId: line.roleId ?? null,
    dependencies: line.dependencies ?? [],
  })));
  const published = preparePeriodPublishedBaseline({ snapshot, request, activeBlockLimitPerResource, ledger: slice.workLedger });
  const baselineComparison = buildPeriodPlanningBaselineMetrics({
    snapshot: published.snapshot,
    rangeStartDate: request.range.startDate,
  });
  const baselineFinishDate = baselineComparison.projectFinishDate;
  const baselineDuration = baselineComparison.projectDurationDays;
  const baselineScheduleDuration = baselineDuration ?? 0;
  const baselineProjectPlannedCost = baselineComparison.projectPlannedCost;
  const baselineForecast = published.baseline.financials;
  const baselineCompletionCost = baselineForecast.forecastAtCompletion?.totalCost ?? null;
  const sourcePlacement = new Map(slice.workLedger.entries.filter(entry => entry.scope !== "fixed" && entry.remainingHours > 0).map(entry => [entry.taskId,
    buildSemanticHash(Object.entries(entry.derivedDailyHours).filter(([, hours]) => hours > 0).sort(([a], [b]) => a.localeCompare(b)))]));
  const materializations = new WeakMap<PeriodPlanningScheduleEvaluationResult, ApplyPeriodPlanResult>();
  const materialize = (evaluated: PeriodPlanningScheduleEvaluationResult): ApplyPeriodPlanResult => {
    const existing = materializations.get(evaluated);
    if (existing) return existing;
    const result = applyPeriodPlanScheduleToSnapshot({ snapshot, slice, schedule: evaluated.schedule,
      freezeBoundary: request.freezeBoundary, activeBlockLimitPerResource: evaluated.activeBlockLimitPerResource });
    materializations.set(evaluated, result);
    return result;
  };
  const getComparisonMetrics = (
    candidateId: string,
    evaluated: PeriodPlanningScheduleEvaluationResult,
  ): {
    projectFinishDate: string | null;
    projectDurationDays: number | null;
    projectPlannedCost: number | null;
    financials: ProjectForecast | null;
    forecastAtCompletion: number | null;
    balanceScore: number | null;
  } => {
    const comparison = candidateId === "baseline"
      ? {
          projectFinishDate: baselineFinishDate,
          projectPlannedCost: baselineProjectPlannedCost,
          financials: baselineForecast,
        }
      : (() => {
          const dryRun = materialize(evaluated);
          if (!dryRun.ok) return {
            projectFinishDate: null,
            projectPlannedCost: null,
            financials: null,
          };
          const projectFinishDate = getProjectPlanDeadline(dryRun.snapshot) ?? null;
          return {
            projectFinishDate,
            projectPlannedCost: getProjectPlannedCost({
              snapshot: dryRun.snapshot,
              deadline: projectFinishDate,
            }),
            financials: calculateProjectForecast({ source: snapshot, snapshot: dryRun.snapshot, request }),
          };
        })();
    const projectDurationDays = getProjectPlanDurationDays({
      startDate: request.range.startDate,
      deadline: comparison.projectFinishDate,
    });
    const durationRatio = getComparableRatio(
      projectDurationDays,
      baselineDuration,
    );
    const budgetRatio = getComparableRatio(
      comparison.financials?.forecastAtCompletion?.totalCost ?? null,
      baselineCompletionCost,
    );
    return {
      ...comparison,
      projectDurationDays,
      forecastAtCompletion: comparison.financials?.forecastAtCompletion?.totalCost ?? null,
      balanceScore:
        durationRatio === null || budgetRatio === null
          ? null
          : durationRatio + budgetRatio,
    };
  };
  const toEvaluation = (
    candidateId: string,
    evaluated: PeriodPlanningScheduleEvaluationResult,
    previous: PlanningScheduleContinuation | null = null,
  ): PlanningCandidateEvaluation<PeriodPlanningScheduleEvaluationResult, PlanningScheduleContinuation> => {
    const materialized: ApplyPeriodPlanResult = candidateId === "baseline"
      ? { ok: true, snapshot: published.snapshot, changedTaskIds: [] } : materialize(evaluated);
    if (!materialized.ok) {
      evaluated = { ...evaluated, unfixableErrors: [...evaluated.unfixableErrors, {
        type: "constraint_violation", lineId: "", message: materialized.reason, fixable: false, details: {},
      }] };
    } else {
      const validation = candidateId === "baseline" ? published.baseline.validation : validatePeriodPlan({ source: snapshot, candidate: materialized.snapshot, request,
        activeBlockLimitPerResource: evaluated.activeBlockLimitPerResource ?? activeBlockLimitPerResource,
        baseline: candidateId === "baseline" });
      evaluated = { ...evaluated, validation,
        unfixableErrors: [...evaluated.unfixableErrors, ...validation.violations.map(periodViolationToScheduleError)] };
    }
    materializations.set(evaluated, materialized);
    const iterations = evaluated.schedule.iterationDiagnostics?.iterations ?? [];
    const lastIteration = iterations.at(-1) ?? null;
    const errorCount = evaluated.unfixableErrors.length;
    const totalBudget = getScheduleEstimatedCost(evaluated.schedule, slice.catalog);
    const comparisonMetrics = getComparisonMetrics(candidateId, evaluated);
    const movedTaskCount = materialized.ok ? materialized.snapshot.tasksData.reduce((count, task) => {
      if (!task.plannedDailyHours || candidateId === "baseline" || !sourcePlacement.has(task.id)) return count;
      const identity = buildSemanticHash(Object.entries(task.plannedDailyHours).filter(([, hours]) => hours > 0).sort(([a], [b]) => a.localeCompare(b)));
      return count + (sourcePlacement.get(task.id) !== identity ? 1 : 0);
    }, 0) : undefined;
    const metrics = {
      durationDays: comparisonMetrics.projectDurationDays ?? evaluated.schedule.totalDurationDays,
      totalBudget,
      projectPlannedCost: comparisonMetrics.projectPlannedCost,
      forecastAtCompletion: comparisonMetrics.forecastAtCompletion,
      finishDate: comparisonMetrics.projectFinishDate ?? "",
      balanceScore: comparisonMetrics.balanceScore,
      movedTaskCount,
    };
    const resourceHours = new Map<string, number>();
    evaluated.schedule.slots.forEach(slot => {
      if (!slot.resourceId) return;
      resourceHours.set(slot.resourceId, (resourceHours.get(slot.resourceId) ?? 0) + slot.totalHours);
    });
    const allHours = [...resourceHours.values()].reduce((sum, hours) => sum + hours, 0);
    const maxResourceHours = Math.max(0, ...resourceHours.values());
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
      semanticStateHash: buildSemanticHash({ slots: evaluated.schedule.slots, errors: evaluated.unfixableErrors, policy: evaluated.activeBlockLimitPerResource }),
      metrics,
      valid: errorCount === 0,
      result: { ...evaluated, financials: comparisonMetrics.financials ?? undefined },
      continuation: needsContinuation ? {
        schedule: evaluated.schedule,
        repairAttemptsUsed,
        compactionPassesUsed,
      } : null,
      needsContinuation,
      stopCode: null,
      counters: {
        repairAttemptsUsed,
        repairAttemptsLimit: evaluated.schedule.repairDiagnostics?.attemptsLimit ??
          PLANNING_REPAIR_ATTEMPTS_PER_CANDIDATE,
        compactionPassesUsed,
        compactionPassesLimit: PLANNING_COMPACTION_PASSES_PER_CANDIDATE,
      },
      progress: {
        version: 1,
        errorsBefore: errorCount,
        errorsAfter: errorCount,
        movedSlots: movedTaskCount ?? lastIteration?.movedSlotCount ?? 0,
        finishDeltaDays: comparisonMetrics.projectDurationDays === null || baselineDuration === null
          ? 0
          : comparisonMetrics.projectDurationDays - baselineDuration,
        costDelta: comparisonMetrics.forecastAtCompletion === null || baselineCompletionCost === null
          ? null : comparisonMetrics.forecastAtCompletion - baselineCompletionCost,
        frontierDelta: 0,
      },
      risk: buildPlanningRiskProfile({
        hardBlockerCount: errorCount,
        deadlineSlackDays: null,
        budgetReserve,
        resourceConcentrationPercent: allHours > 0 ? (maxResourceHours / allHours) * 100 : null,
      }),
      // Measured period causes live in periodExplanations; total change is not a PM-only contribution.
      contribution: [],
      diagnostics: buildPlanningStopDiagnostics(evidence),
    };
  };
  const baselineResult: PeriodPlanningScheduleEvaluationResult = {
    schedule: {
      calculatedAt: "",
      inputHash: scopeFingerprint,
      slots: [],
      totalDurationDays: baselineScheduleDuration,
      totalCalendarDays: baselineScheduleDuration,
      forecastStart: request.range.startDate,
      forecastFinish: baselineFinishDate ?? "",
    },
    unfixableErrors: [],
  };
  const candidateWipValues = getPeriodPlanningCandidateWipValues({
    selectedWip: activeBlockLimitPerResource,
    scopeSize: Math.max(1, slice.lines.length),
    currentOnly: optimizationScope === "current-only",
  });
  const taskById = new Map(snapshot.tasksData.map(task => [task.id, task]));
  const queues = buildPeriodQueues({ lines: slice.lines,
    latestStartByLineId: new Map(slice.taskMap.flatMap(item => {
      const task = taskById.get(item.taskId)!;
      return task.constraintMetadata?.kind !== "planning" && task.constraintDate && ["SNLT", "FNLT", "MSO", "MFO"].includes(task.constraintType ?? "")
        ? [[item.lineId, formatProjectDateKey(task.constraintDate)]] : [];
    })),
  }).filter(queue => optimizationScope !== "current-only" || queue.id === "current");
  const candidateSpecs = candidateWipValues.flatMap((value, wipIndex) => queues.map((queue, queueIndex) => ({
    id: queue.id === "current"
      ? value === activeBlockLimitPerResource ? "period-current-policy" : `period-wip-${value}`
      : `period-${queue.id}-wip-${value}`,
    label: queue.id === "current"
      ? value === activeBlockLimitPerResource ? "Расчёт по выбранным ограничениям" : `WIP ${value}`
      : `${queue.label}; WIP ${value}`,
    layer: wipIndex * queues.length + queueIndex,
    leverCodes: value === activeBlockLimitPerResource ? ["schedule_policy"] : ["wip", "schedule_policy"],
    scopeFingerprint,
    payload: { activeBlockLimitPerResource: value, queueId: queue.id, lineIds: queue.lineIds, strategy: "whole-project" },
  })));
  if (optimizationScope !== "current-only" && published.baseline.validation.valid) candidateSpecs.push({
    id: "period-published-incumbent", label: "Опубликованное размещение; выбранные условия", layer: -1,
    leverCodes: ["schedule_policy"], scopeFingerprint,
    payload: { activeBlockLimitPerResource, queueId: "published", lineIds: slice.lines.map(line => line.id), strategy: "incumbent" },
  });
  if (optimizationScope !== "current-only") candidateSpecs.push({
    id: "period-legacy-current-policy", label: "Исходный алгоритм; выбранный WIP",
    layer: candidateSpecs.length, leverCodes: ["schedule_policy"], scopeFingerprint,
    payload: { activeBlockLimitPerResource, queueId: "current", lineIds: slice.lines.map(line => line.id), strategy: "legacy" },
  });
  const protocolResult = runPlanningOptimization({
    problem: {
      kind: "period",
      projectId,
      projectRevision,
      input: {
        request,
        sourceFingerprint: getPeriodPlanSnapshotHash(snapshot),
        lines: slice.lines,
        fixedTaskFinishDates: [...slice.fixedTaskFinishDates],
        optimizationScope,
        workLedgerVersion: slice.workLedger.version,
        validatorVersion: PERIOD_PLAN_VALIDATOR_VERSION,
        queueSearchVersion: PERIOD_QUEUE_SEARCH_VERSION,
        placementVersion: PERIOD_PLACEMENT_VERSION,
        objectiveVersion: PERIOD_OBJECTIVE_VERSION,
        forecastVersion: PERIOD_FORECAST_VERSION,
        baselinesVersion: PERIOD_BASELINES_VERSION,
        explanationsVersion: PERIOD_EXPLANATION_VERSION,
      },
      scopeFingerprint,
      allowedLeverCodes: ["wip", "schedule_policy"],
      searchMethod: { seed: 0, algorithmVersions: [PERIOD_QUEUE_SEARCH_VERSION, PERIOD_PLACEMENT_VERSION,
        PERIOD_PLAN_VALIDATOR_VERSION, PERIOD_OBJECTIVE_VERSION, PERIOD_FORECAST_VERSION] },
    },
    baseline: toEvaluation("baseline", baselineResult),
    candidates: candidateSpecs,
    evaluate: ({ candidate, previous }) => {
      const candidateWip = Number(candidate.payload.activeBlockLimitPerResource);
      const orderedLines = candidate.payload.queueId === "current" ? slice.lines : applyPeriodQueue(slice.lines, candidate.payload.lineIds);
      if (candidate.payload.strategy === "incumbent") {
        const workById = new Map(slice.workLedger.entries.map(entry => [entry.taskId, entry]));
        const lineById = new Map(slice.lines.map(line => [line.id, line]));
        const slots = slice.taskMap.map(item => {
          const daily = Object.fromEntries(Object.entries(workById.get(item.taskId)!.derivedDailyHours)
            .filter(([date, hours]) => hours > 0 && (item.scope === "full" || date >= request.freezeBoundary)));
          const dates = Object.keys(daily).sort();
          return { lineId: item.lineId, unitIndex: 0, resourceId: lineById.get(item.lineId)!.assignments![0].resourceId,
            startDate: dates[0], endDate: dates.at(-1)!, hoursPerDay: daily, totalHours: item.remainingHours };
        });
        return toEvaluation(candidate.id, { ...baselineResult, activeBlockLimitPerResource: candidateWip,
          schedule: { ...baselineResult.schedule, slots } });
      }
      if (candidate.payload.strategy === "whole-project") {
        return toEvaluation(candidate.id, placePeriodQueue({ snapshot, slice, lines: orderedLines, activeBlockLimitPerResource: candidateWip }));
      }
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
        orderedLines,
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
    checkpoint: checkpoint
      ? {
          ...checkpoint,
          evaluations: checkpoint.evaluations.map((evaluation) => {
            if (Object.prototype.hasOwnProperty.call(evaluation.metrics, "projectPlannedCost")) {
              return evaluation;
            }
            const comparison = getComparisonMetrics(evaluation.candidateId, evaluation.result);
            return {
              ...evaluation,
              metrics: {
                ...evaluation.metrics,
                durationDays: comparison.projectDurationDays ?? 0,
                finishDate: comparison.projectFinishDate ?? "",
                projectPlannedCost: comparison.projectPlannedCost,
                balanceScore: comparison.balanceScore,
              },
            };
          }),
        }
      : null,
    policy: {
      candidateBlocksPerRun: inspectCheckpointOnly
        ? 0
        : optimizationScope === "current-only"
        ? 1
        : !checkpoint && slice.lines.length > PERIOD_PLANNING_ITERATIVE_OPTIMIZATION_LINE_LIMIT
          ? 1
          : 8,
    },
  });
  const previewMaterializationCandidateId = candidateSpecs.find((candidate) =>
    Number(candidate.payload.activeBlockLimitPerResource) === activeBlockLimitPerResource
  )?.id ?? null;
  const recommendedCandidateId = protocolResult.selectedByMode.balance;
  const preferredCandidateId = selectedCandidateId ??
    (recommendedCandidateId === "baseline" && candidateSpecs.some(spec => spec.payload.strategy === "incumbent")
      ? "period-published-incumbent" : recommendedCandidateId !== "baseline" ? recommendedCandidateId : null) ?? previewMaterializationCandidateId;
  const selectedDecision = preferredCandidateId
    ? protocolResult.checkedCandidates.find(
        candidate => candidate.candidateId === preferredCandidateId && !candidate.isBaseline
      ) ?? null
    : null;
  const evaluated = selectedDecision?.result ?? null;
  const comparisonBaselines = buildPeriodComparisonBaselines({ publishedBaseline: published.baseline,
    decisions: protocolResult.checkedCandidates,
    currentQueueIds: new Set(candidateSpecs.filter(spec => spec.payload.queueId === "current" && spec.payload.strategy === "whole-project").map(spec => spec.id)),
  });
  const specsById = new Map(candidateSpecs.map(spec => [spec.id, spec]));
  const periodExplanations = preparePeriodCandidateExplanations({ source: snapshot, request, published,
    inputFingerprint: protocolResult.receipt.inputFingerprint,
    currentLineIds: slice.lines.map(line => line.id), previous: checkpoint?.periodExplanations, inspectOnly: inspectCheckpointOnly,
    candidates: protocolResult.checkedCandidates.filter(item => !item.isBaseline).map(item => {
      const spec = specsById.get(item.candidateId)!;
      return { id: item.candidateId, semanticStateHash: item.semanticStateHash, valid: item.valid,
        complete: !item.needsContinuation, result: item.result, policy: {
          activeBlockLimitPerResource: spec.payload.activeBlockLimitPerResource,
          lineIds: spec.payload.lineIds, strategy: spec.payload.strategy as PeriodExplanationPolicy["strategy"], seed: 0,
          repairAttempts: PLANNING_REPAIR_ATTEMPTS_PER_CANDIDATE, compactionPasses: PLANNING_COMPACTION_PASSES_PER_CANDIDATE,
          controlPlacementAttempts: 1, objective: "finish_then_full_cost",
        } };
    }),
    materialize: evaluated => {
      const applied = materialize(evaluated);
      return applied.ok ? applied.snapshot : null;
    },
    calculateControl: (controlRequest, policy) => {
      const controlSlice = adaptProjectSliceToScenarioInput({ snapshot, request: controlRequest });
      const lines = applyPeriodQueue(controlSlice.lines, policy.lineIds);
      const result = policy.strategy === "legacy"
        ? calculateScenarioScheduleIteratively(lines, parseDateKey(controlRequest.range.startDate), controlSlice.catalog, null,
          buildPeriodPlanningContext({ snapshot, request: controlRequest, ledger: controlSlice.workLedger }), null)
        : placePeriodQueue({ snapshot, slice: controlSlice, lines, activeBlockLimitPerResource: policy.activeBlockLimitPerResource });
      if (!result) throw new Error("Period control returned no result for a non-empty slice.");
      const applied = applyPeriodPlanScheduleToSnapshot({ snapshot, slice: controlSlice, schedule: result.schedule,
        freezeBoundary: controlRequest.freezeBoundary, activeBlockLimitPerResource: policy.activeBlockLimitPerResource });
      return { result: { ...result, activeBlockLimitPerResource: policy.activeBlockLimitPerResource },
        snapshot: applied.ok ? applied.snapshot : null,
        complete: !result.schedule.repairDiagnostics?.capWasPauseReason && !result.schedule.iterationDiagnostics?.capWasPauseReason };
    },
  });
  const explanationsBlocked = protocolResult.checkedCandidates.some(item => !item.isBaseline && item.valid && !item.needsContinuation &&
    periodExplanations.explanations[periodExplanations.candidates[item.candidateId]]?.status !== "ready");
  const preparationState = explanationsBlocked ? "blocked" : protocolResult.receipt.completeness === "complete" ? "complete" : "searching";
  const receipt: NonNullable<PeriodPlanningScenarioScheduleResult["optimizationReceipt"]> = {
    ...protocolResult.receipt, comparisonBaselines, periodExplanations, preparationState,
    ...(explanationsBlocked && protocolResult.receipt.executionState === "complete"
      ? { executionState: "stalled_no_progress", validity: "partial_valid", completeness: "partial" } as const : {}),
    checkpoint: { ...protocolResult.receipt.checkpoint, periodExplanations },
    semanticResultHash: buildSemanticHash({ optimizationResultHash: protocolResult.receipt.semanticResultHash,
      comparisonBaselines, periodExplanations: periodExplanationSemanticIdentity(periodExplanations), preparationState }),
  };

  return {
    slice,
    result: evaluated,
    calculationMode,
    activeBlockLimitPerResource: evaluated?.activeBlockLimitPerResource ?? activeBlockLimitPerResource,
    optimizationReceipt: receipt,
    selectedCandidateId: selectedDecision?.candidateId ?? null,
  };
};
