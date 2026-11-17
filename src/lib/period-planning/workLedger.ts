import sharedLedger from "../../../backend/src/lib/periodWorkLedger";
import { collectSegmentWorkingDates } from "@/lib/gantt/segments";
import { getTaskWorkingDates, isWorkingDay } from "@/lib/schedule/dates";
import { formatProjectDateKey } from "@/lib/schedule/projectTimeZone";
import type { ProjectSnapshot, Task, TaskAssignment, WorkNorm } from "@/lib/types";
import type { PeriodPlanningRequest } from "./types";

export interface PeriodWorkIssue {
  code: string;
  taskId: string | null;
  resourceId?: string;
  date?: string;
  expected?: number;
  actual?: number;
  overflowHours?: number;
  severity?: "warning";
  affects?: string[];
  field?: string;
  expectedDate?: string;
  constraintType?: string;
}

export interface PeriodWorkEntry {
  taskId: string;
  scope: "fixed" | "remainder" | "full";
  remainingHours: number;
  resolvedRemainingHours: number | null;
  protectedRemainingHours?: number;
  movableRemainingHours?: number;
  remainingSource: string;
  remainingIssue: string | null;
  fixedReason: string | null;
  estimateHours: number;
  actualHours: number;
  estimateSource: "norm" | "manual" | "stored" | "unresolved";
  planningWorkPlan?: Task["workPlan"];
  resolvedEstimateHours: number | null;
  assignmentKeys: string[];
  resourceIds: string[];
  rawDailyHours: Record<string, number>;
  rawProfileHours: number;
  accountedHours: number;
  overflowHours: number;
  derivedDailyHours: Record<string, number>;
  protectedDailyHours: Record<string, number>;
  drift: "none" | "derived_profile_correction" | "protected_profile";
}

export interface PeriodWorkLedger {
  version: string;
  hourScale: number;
  consistent: boolean;
  entries: PeriodWorkEntry[];
  issues: PeriodWorkIssue[];
  totals: { estimateHours: number; actualHours: number; remainingHours: number; accountedHours: number; overflowHours: number };
}

export interface PeriodWorkReconciliation {
  version: string;
  consistent: boolean;
  ledger: PeriodWorkLedger;
  violations: PeriodWorkIssue[];
}

export const periodWorkCalendar = {
  getWorkingDateKeys: (task: Task) => getTaskWorkingDates(task).map(formatProjectDateKey),
  getSegmentWorkingDateKeys: (task: Task, segment: NonNullable<Task["segments"]>[number]) =>
    collectSegmentWorkingDates(segment, new Set(task.manualWorkingDates), !isWorkingDay(segment.startDate))
      .map(formatProjectDateKey),
};

type ClassificationInput = {
  task: Task;
  assignments?: TaskAssignment[];
  freezeMode: PeriodPlanningRequest["freezeMode"];
  freezeBoundary: string;
  norm?: WorkNorm | null;
};
type LedgerInput = { snapshot: ProjectSnapshot; request: PeriodPlanningRequest };
type ReconciliationInput = { source: ProjectSnapshot; candidate: ProjectSnapshot; request: PeriodPlanningRequest };
type Classification = Pick<PeriodWorkEntry, "taskId" | "scope" | "remainingHours" | "fixedReason">;

// Keep the CommonJS boundary typed without importing frontend types into the server.
const ledger = sharedLedger as unknown as {
  classifyPeriodWork: (input: ClassificationInput & typeof periodWorkCalendar) => Classification;
  buildPeriodWorkLedger: (input: LedgerInput & typeof periodWorkCalendar) => PeriodWorkLedger;
  reconcilePeriodWork: (input: ReconciliationInput & typeof periodWorkCalendar) => PeriodWorkReconciliation;
};

export const classifyPeriodWork = (input: ClassificationInput): Classification =>
  ledger.classifyPeriodWork({ ...input, ...periodWorkCalendar });

export const buildPeriodWorkLedger = (input: LedgerInput): PeriodWorkLedger =>
  ledger.buildPeriodWorkLedger({ ...input, ...periodWorkCalendar });

export const reconcilePeriodWork = (input: ReconciliationInput): PeriodWorkReconciliation =>
  ledger.reconcilePeriodWork({ ...input, ...periodWorkCalendar });
