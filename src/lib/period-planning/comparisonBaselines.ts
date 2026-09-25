import type { ProjectSnapshot } from "@/lib/types";
import type { PlanningCandidateMetrics, PlanningFrontierDecision } from "@/lib/planning-optimization/types";
import type { PeriodPlanningRequest, PeriodPlanningScheduleEvaluationResult } from "./types";
import { getPeriodPlanSnapshotHash } from "./certificate";
import { calculateProjectForecast, type ProjectForecast } from "./periodForecast";
import { getProjectPlanDeadline, getProjectPlannedCost } from "./projectPlanComparison";
import { validatePeriodPlan, type PeriodPlanValidation } from "./validatePeriodPlan";
import { buildPeriodWorkLedger, type PeriodWorkLedger } from "./workLedger";
import { getProjectCalendarDayDiff, parseProjectDateKey } from "@/lib/schedule/projectTimeZone";

export const PERIOD_BASELINES_VERSION = "period-three-baselines-v1";
export interface PeriodPublishedBaseline {
  sourceHash: string;
  canonicalHash: string;
  activeBlockLimitPerResource: number;
  financials: ProjectForecast;
  validation: PeriodPlanValidation;
  reportedBaseline: { source: "raw_snapshot_report"; finishDate: string | null; projectPlannedCost: number | null };
  corrections: Array<{ taskId: string; rawProfileHours: number; accountedHours: number; canonicalHours: number; deltaHours: number }>;
  accountingCostDelta: number | null;
}
export interface PeriodComparisonBaselines {
  version: typeof PERIOD_BASELINES_VERSION;
  publishedBaseline: PeriodPublishedBaseline;
  constraintAdjustedBaselines: Array<{ candidateId: string; activeBlockLimitPerResource: number;
    semanticStateHash: string; validity: "valid" | "invalid" | "pending"; metrics: PlanningCandidateMetrics }>;
  candidates: Array<{ candidateId: string; constraintAdjustedCandidateId: string | null;
    fromPublished: { calendarDays: number | null; fullCost: number | null } | null;
    fromConstraintAdjusted: { calendarDays: number | null; fullCost: number | null } | null }>;
}

export const preparePeriodPublishedBaseline = ({ snapshot, request, activeBlockLimitPerResource, ledger = buildPeriodWorkLedger({ snapshot, request }) }: {
  snapshot: ProjectSnapshot; request: PeriodPlanningRequest; activeBlockLimitPerResource: number; ledger?: PeriodWorkLedger;
}): { snapshot: ProjectSnapshot; baseline: PeriodPublishedBaseline } => {
  const corrections = ledger.entries.filter(entry => entry.drift === "derived_profile_correction" && entry.scope === "full");
  const correctedById = new Map(corrections.map(entry => [entry.taskId, entry]));
  const canonicalSnapshot: ProjectSnapshot = { ...snapshot, tasksData: snapshot.tasksData.map(task => {
    const entry = correctedById.get(task.id);
    return entry ? { ...task, plannedDailyHours: { ...entry.derivedDailyHours } } : task;
  }) };
  const deadline = getProjectPlanDeadline(snapshot);
  const reportedCost = getProjectPlannedCost({ snapshot, deadline });
  const financials = calculateProjectForecast({ source: snapshot, snapshot: canonicalSnapshot, request });
  return { snapshot: canonicalSnapshot, baseline: {
    sourceHash: getPeriodPlanSnapshotHash(snapshot), canonicalHash: getPeriodPlanSnapshotHash(canonicalSnapshot), activeBlockLimitPerResource,
    financials, validation: validatePeriodPlan({ source: snapshot, candidate: canonicalSnapshot, request,
      activeBlockLimitPerResource, baseline: true }),
    reportedBaseline: { source: "raw_snapshot_report", finishDate: deadline, projectPlannedCost: reportedCost },
    corrections: corrections.map(entry => {
      const canonicalUnits = Object.values(entry.derivedDailyHours).reduce((sum, hours) => sum + Math.round(hours * 10000), 0);
      return { taskId: entry.taskId, rawProfileHours: entry.rawProfileHours, accountedHours: entry.accountedHours,
        canonicalHours: canonicalUnits / 10000, deltaHours: (canonicalUnits - Math.round(entry.accountedHours * 10000)) / 10000 };
    }),
    accountingCostDelta: financials.planned && reportedCost !== null
      ? Math.round((financials.planned.totalCost - reportedCost) * 100) / 100 : null,
  } };
};

const difference = (before: { finishDate: string | null; cost: number | null }, after: PlanningCandidateMetrics) => ({
  calendarDays: before.finishDate && after.finishDate
    ? getProjectCalendarDayDiff(parseProjectDateKey(before.finishDate), parseProjectDateKey(after.finishDate)) : null,
  fullCost: before.cost !== null && typeof after.forecastAtCompletion === "number"
    ? Math.round((after.forecastAtCompletion - before.cost) * 100) / 100 : null,
});

export const buildPeriodComparisonBaselines = <TContinuation>({ publishedBaseline, decisions, currentQueueIds }: {
  publishedBaseline: PeriodPublishedBaseline;
  decisions: PlanningFrontierDecision<PeriodPlanningScheduleEvaluationResult, TContinuation>[];
  currentQueueIds: Set<string>;
}): PeriodComparisonBaselines => {
  const adjusted = decisions.filter(item => currentQueueIds.has(item.candidateId)).map(item => ({
    candidateId: item.candidateId, activeBlockLimitPerResource: item.result.activeBlockLimitPerResource!,
    semanticStateHash: item.semanticStateHash,
    validity: item.needsContinuation ? "pending" as const : item.valid ? "valid" as const : "invalid" as const,
    metrics: item.metrics,
  }));
  const byWip = new Map(adjusted.map(item => [item.activeBlockLimitPerResource, item]));
  return { version: PERIOD_BASELINES_VERSION, publishedBaseline, constraintAdjustedBaselines: adjusted,
    candidates: decisions.filter(item => !item.isBaseline).map(item => {
      const control = byWip.get(item.result.activeBlockLimitPerResource!);
      return { candidateId: item.candidateId, constraintAdjustedCandidateId: control?.candidateId ?? null,
        fromPublished: item.valid ? difference({ finishDate: publishedBaseline.financials.deadline,
          cost: publishedBaseline.financials.forecastAtCompletion?.totalCost ?? null }, item.metrics) : null,
        fromConstraintAdjusted: item.valid && control?.validity === "valid"
          ? difference({ finishDate: control.metrics.finishDate, cost: control.metrics.forecastAtCompletion ?? null }, item.metrics) : null,
      };
    }) };
};
