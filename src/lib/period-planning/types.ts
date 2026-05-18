import type { CalendarException, ReportingPeriod, ScheduleValidationError } from "@/lib/types";

export type PeriodPlanningKind = "week" | "cycle" | "quarter" | "custom";

export type PeriodPlanningFreezeMode = "boundary" | "status";

export type PeriodPlanningAvailabilityType = CalendarException["type"];

export interface PeriodPlanningBudgetRow {
  id: string;
  label: string;
  startDate: string;
  endDate: string;
  budget: number;
}

export interface PeriodPlanningRange {
  kind: PeriodPlanningKind;
  id: string;
  label: string;
  startDate: string;
  endDate: string;
}

export interface PeriodPlanningAvailabilityDraft {
  id: string;
  resourceId: string;
  startDate: string;
  endDate: string;
  type: PeriodPlanningAvailabilityType;
  description?: string;
}

export interface PeriodPlanningRequest {
  kind: PeriodPlanningKind;
  range: PeriodPlanningRange;
  freezeMode: PeriodPlanningFreezeMode;
  freezeBoundary: string;
  budgetRows: PeriodPlanningBudgetRow[];
  availabilityDrafts: PeriodPlanningAvailabilityDraft[];
}

export interface PeriodPlanningTaskChange {
  taskId: string;
  taskName: string;
  previousStartDate: string | null;
  previousEndDate: string | null;
  nextStartDate: string | null;
  nextEndDate: string | null;
  reason: string;
}

export interface PeriodPlanningBudgetDiagnostic {
  id: string;
  label: string;
  startDate: string;
  endDate: string;
  budgetLimit: number;
  laborCost: number;
  serviceCost: number;
  totalCost: number;
  remainingBudget: number;
}

export interface PeriodPlanningPreview {
  previewHash: string;
  oldDeadline: string | null;
  newDeadline: string | null;
  budgetDiagnostics: PeriodPlanningBudgetDiagnostic[];
  bottleneck: string | null;
  recommendations: string[];
  warnings: string[];
  taskChanges: PeriodPlanningTaskChange[];
  applyAllowed: boolean;
  applyBlockedReason: string | null;
  blockingErrors: ScheduleValidationError[];
}

export interface PeriodPlanningReportingPeriodState {
  kind: PeriodPlanningKind;
  availablePeriods: ReportingPeriod[];
  selectedPeriodId: string;
  emptyStateReason: string | null;
}
