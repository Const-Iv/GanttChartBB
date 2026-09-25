import type { ProjectSnapshot } from "@/lib/types";
import { buildSemanticHash } from "@/lib/planning-optimization/stableHash";
import { getProjectCalendarDayDiff, parseProjectDateKey } from "@/lib/schedule/projectTimeZone";
import { calculatePeriodForecast, calculateProjectForecast } from "./periodForecast";
import { buildPeriodWorkLedger } from "./workLedger";
import type { PeriodPlanningAvailabilityDraft, PeriodPlanningRequest } from "./types";
import type { PeriodPlanValidation } from "./validatePeriodPlan";
import sharedMaterialization from "../../../backend/src/lib/periodExplanationMaterialization";
import sharedAbsence from "../../../backend/src/lib/periodAbsenceEvidence";

export interface PeriodExplanationMaterialization {
  request: PeriodPlanningRequest;
  planningPolicy: NonNullable<ProjectSnapshot["planningPolicy"]>;
  taskPatches?: Array<{ taskId: string; values: Record<string, unknown>; unset: string[] }>;
  taskPatchSetKey?: string;
}
const materialization = sharedMaterialization as unknown as {
  buildPeriodExplanationMaterialization: (input: { source: ProjectSnapshot; snapshot: ProjectSnapshot; request: PeriodPlanningRequest }) => PeriodExplanationMaterialization;
};

export interface PeriodExplanationOutcome {
  deadline: string | null;
  plannedCost: number | null;
  actualCost: number | null;
  remainingForecastCost: number | null;
  forecastAtCompletion: number | null;
  periods: Array<{ id: string; plannedCost: number | null; actualCost: number | null;
    remainingForecastCost: number | null; forecastAtCompletion: number | null }>;
}
export type PeriodExplanationProfiles = Record<string, Record<string, number>>;
export type MeasuredPeriodExplanationState = PeriodExplanationState & { profiles: PeriodExplanationProfiles };
export interface PeriodExplanationState {
  key: string;
  requestHash: string;
  materialization: PeriodExplanationMaterialization;
  stateHash: string;
  valid: boolean;
  complete: boolean;
  validation: PeriodPlanValidation;
  outcome: PeriodExplanationOutcome;
  profiles?: PeriodExplanationProfiles;
  profileSetKey?: string;
  issues: string[];
  conflict?: PeriodControlConflict | null;
  quality: { method: "published" | "candidate" | "bounded_control"; seed: 0;
    checkedPlacements: number; retainedIncumbent: boolean; globalOptimumProven: false; infeasibilityProven: boolean };
}
export interface PeriodControlConflict {
  version: "period-control-conflict-v2";
  scope: "single_assignment_deadline_capacity";
  code: "task_deadline_capacity_conflict";
  taskId: string; resourceId: string; startDate: string; endDate: string;
  requiredHours: number; availableHours: number;
  dates: Array<{ date: string; availableHours: number }>;
}
export interface PeriodExplanationDelta {
  calendarDays: number | null;
  plannedCost: number | null;
  fullCost: number | null;
}
export interface PeriodExplanationTaskChange {
  taskId: string;
  name: string;
  resourceIds: string[];
  change: "moved" | "resplit" | "unchanged";
  before: Record<string, number>;
  after: Record<string, number>;
  estimateHours: number;
  actualHours: number;
  remainingHours: number;
  periods: Array<{ id: string; beforeHours: number; afterHours: number }>;
  provenance: "existing_task_author_not_recorded";
}

const moneyDelta = (before: number | null, after: number | null) => before === null || after === null
  ? null : (Math.round(after * 100) - Math.round(before * 100)) / 100;
export const periodExplanationDelta = (before: PeriodExplanationOutcome, after: PeriodExplanationOutcome): PeriodExplanationDelta => ({
  calendarDays: before.deadline && after.deadline
    ? getProjectCalendarDayDiff(parseProjectDateKey(before.deadline), parseProjectDateKey(after.deadline)) : null,
  plannedCost: moneyDelta(before.plannedCost, after.plannedCost),
  fullCost: moneyDelta(before.forecastAtCompletion, after.forecastAtCompletion),
});

export const measurePeriodExplanationState = ({ key, source, snapshot, request, reportedPeriods, validation, complete, quality }: {
  key: string; source: ProjectSnapshot; snapshot: ProjectSnapshot; request: PeriodPlanningRequest;
  reportedPeriods: PeriodPlanningRequest["budgetRows"]; validation: PeriodPlanValidation; complete: boolean;
  quality: PeriodExplanationState["quality"];
}): MeasuredPeriodExplanationState => {
  const financials = calculateProjectForecast({ source, snapshot, request });
  const work = buildPeriodWorkLedger({ snapshot, request });
  const profiles = Object.fromEntries(work.entries.map(entry => [entry.taskId, entry.derivedDailyHours]));
  const periods = reportedPeriods.map(period => {
    const cost = calculatePeriodForecast({ source, snapshot, request, startDate: period.startDate, endDate: period.endDate });
    return { id: period.id, plannedCost: cost.planned?.totalCost ?? null, actualCost: cost.actual?.totalCost ?? null,
      remainingForecastCost: cost.remainingForecast?.totalCost ?? null, forecastAtCompletion: cost.forecastAtCompletion?.totalCost ?? null };
  });
  const outcome = { deadline: financials.deadline, plannedCost: financials.planned?.totalCost ?? null,
    actualCost: financials.actual?.totalCost ?? null, remainingForecastCost: financials.remainingForecast?.totalCost ?? null,
    forecastAtCompletion: financials.forecastAtCompletion?.totalCost ?? null, periods };
  return { key, requestHash: buildSemanticHash(request), materialization: materialization.buildPeriodExplanationMaterialization({ source, snapshot, request }),
    stateHash: buildSemanticHash({ profiles, outcome,
    calendars: snapshot.resourceCalendars, policy: snapshot.planningPolicy }), outcome, profiles, validation,
    valid: validation.valid, complete, quality, issues: financials.issues.map(issue => issue.code) };
};

export const buildPeriodExplanationTaskChanges = (source: ProjectSnapshot, request: PeriodPlanningRequest,
  before: MeasuredPeriodExplanationState, after: MeasuredPeriodExplanationState): PeriodExplanationTaskChange[] => {
  const entries = new Map(buildPeriodWorkLedger({ snapshot: source, request }).entries.map(entry => [entry.taskId, entry]));
  const hoursIn = (profile: Record<string, number>, start: string, end: string) => Object.entries(profile)
    .reduce((sum, [date, hours]) => sum + (date >= start && date <= end ? Math.round(hours * 10000) : 0), 0) / 10000;
  return source.tasksData.filter(task => !task.isParent).map(task => {
    const left = before.profiles[task.id] ?? {};
    const right = after.profiles[task.id] ?? {};
    const leftDates = Object.keys(left).filter(date => left[date] > 0).sort();
    const rightDates = Object.keys(right).filter(date => right[date] > 0).sort();
    const entry = entries.get(task.id)!;
    return { taskId: task.id, name: task.name, resourceIds: entry.resourceIds,
      change: buildSemanticHash(left) === buildSemanticHash(right) ? "unchanged"
        : leftDates[0] !== rightDates[0] || leftDates.at(-1) !== rightDates.at(-1) ? "moved" : "resplit",
      before: left, after: right, estimateHours: entry.estimateHours, actualHours: entry.actualHours, remainingHours: entry.remainingHours,
      periods: request.budgetRows.map(period => ({ id: period.id,
        beforeHours: hoursIn(left, period.startDate, period.endDate), afterHours: hoursIn(right, period.startDate, period.endDate) })),
      provenance: "existing_task_author_not_recorded" };
  });
};

type AbsenceInput = {
  source: ProjectSnapshot; withRequest: PeriodPlanningRequest; withoutRequest: PeriodPlanningRequest;
  draft: PeriodPlanningAvailabilityDraft; withState: PeriodExplanationState; withoutState: PeriodExplanationState;
};
export interface PeriodAbsenceExposure {
  resourceId: string; startDate: string; endDate: string; lostCapacityHours: number;
  capacityByDate: Array<{ date: string; beforeHours: number; afterHours: number }>;
  tasks: Array<{ taskId: string; beforeHours: number; afterHours: number }>;
}
export const measurePeriodAbsenceExposure = (sharedAbsence as unknown as {
  measurePeriodAbsenceExposure: (input: AbsenceInput) => PeriodAbsenceExposure;
}).measurePeriodAbsenceExposure;
