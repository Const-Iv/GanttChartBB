import type { CalendarException, ProjectSnapshot, ReportingPeriod, ScheduleValidationError, Task } from "@/lib/types";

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
  scope: "fixed" | "remainder" | "full";
  taskStatus: Task["status"];
  workHours: number;
  dependencyCount: number;
  resourceName: string | null;
  reason: string;
}

export interface PeriodPlanningDeadlineDriver {
  taskId: string;
  taskName: string;
  previousEndDate: string | null;
  nextEndDate: string | null;
  savedCalendarDays: number;
  delayedCalendarDays: number;
  scope: PeriodPlanningTaskChange["scope"];
  taskStatus: PeriodPlanningTaskChange["taskStatus"];
  workHours: number;
  dependencyCount: number;
  resourceName: string | null;
  explanation: string;
  reason: string;
}

export interface PeriodPlanningDeadlineExplanation {
  status: "shortened" | "extended" | "unchanged" | "unknown";
  oldDeadline: string | null;
  newDeadline: string | null;
  deltaCalendarDays: number | null;
  savedCalendarDays: number;
  delayedCalendarDays: number;
  recalculatedTaskCount: number;
  movedEarlierCount: number;
  movedLaterCount: number;
  unchangedCount: number;
  topEarlierTasks: PeriodPlanningDeadlineDriver[];
  topDelayedTasks: PeriodPlanningDeadlineDriver[];
  deadlineHolderTasks: PeriodPlanningDeadlineDriver[];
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

export interface PeriodPlanningPreviewManifest {
  previewHash: string;
  request: PeriodPlanningRequest;
  inputHash: string;
  scheduleHash: string;
  budgetConstraints: PeriodPlanningBudgetDiagnostic[];
  generatedAt: string;
}

export interface PeriodPlanningPreviewApplication {
  afterProjectState: ProjectSnapshot;
  changedTaskIds: string[];
  manifest: PeriodPlanningPreviewManifest;
}

export type PeriodPlanningDecisionReviewItemStatus = "ok" | "warning" | "blocked" | "info";

export type PeriodPlanningCalculationMode = "empty" | "standard" | "large_slice";

export interface PeriodPlanningDecisionReviewItem {
  id: "deadline" | "budget" | "scope";
  label: string;
  status: PeriodPlanningDecisionReviewItemStatus;
  detail: string;
}

export interface PeriodPlanningDecisionReview {
  agreementText: string;
  items: PeriodPlanningDecisionReviewItem[];
}

export interface PeriodPlanningPreview {
  previewHash: string;
  oldDeadline: string | null;
  newDeadline: string | null;
  calculationMode: PeriodPlanningCalculationMode;
  calculationLineCount: number;
  calculationIterationCount: number | null;
  deadlineExplanation: PeriodPlanningDeadlineExplanation;
  decisionReview: PeriodPlanningDecisionReview;
  budgetDiagnostics: PeriodPlanningBudgetDiagnostic[];
  bottleneck: string | null;
  recommendations: string[];
  warnings: string[];
  taskChanges: PeriodPlanningTaskChange[];
  application: PeriodPlanningPreviewApplication | null;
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
