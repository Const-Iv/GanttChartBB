import type {
  CalendarException,
  ProjectSnapshot,
  ReportingPeriod,
  ScenarioCalculatedSchedule,
  ScheduleValidationError,
  Task,
} from "@/lib/types";
import type { PlanningOptimizationReceipt, PlanningScheduleContinuation } from "@/lib/planning-optimization/types";
import type { ProjectPlanCostComparison } from "@/lib/period-planning/projectPlanComparison";
import type { PeriodPlanValidation } from "./validatePeriodPlan";
import type { PeriodPlanCertificate } from "./certificate";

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
  activeBlockLimitPerResource?: number | null;
  budgetRows: PeriodPlanningBudgetRow[];
  availabilityDrafts: PeriodPlanningAvailabilityDraft[];
}

export interface PeriodPlanningScheduleEvaluationResult {
  schedule: ScenarioCalculatedSchedule;
  unfixableErrors: ScheduleValidationError[];
  activeBlockLimitPerResource?: number;
  validation?: PeriodPlanValidation;
  financials?: import("./periodForecast").ProjectForecast;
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
  scheduleChange?: "unchanged" | "moved" | "resplit";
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
  costBasis?: "forecastAtCompletion";
  plannedCost?: number | null;
  actualCost?: number | null;
  remainingForecastCost?: number | null;
  reserveBaseCost?: number;
  issues?: import("./periodForecast").PeriodForecast["issues"];
  id: string;
  label: string;
  startDate: string;
  endDate: string;
  budgetLimit: number;
  laborCost: number | null;
  serviceCost: number | null;
  totalCost: number | null;
  remainingBudget: number | null;
}

export interface PeriodPlanningPreviewManifest {
  previewHash: string;
  request: PeriodPlanningRequest;
  inputHash: string;
  scheduleHash: string;
  budgetConstraints: PeriodPlanningBudgetDiagnostic[];
  generatedAt: string;
  certificate?: PeriodPlanCertificate;
  candidateEvidence?: import("./candidateEvidence").PeriodCandidateEvidence | null;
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

export type PeriodPlanningCausalInputKind = "wip" | "availability" | "budget";

export interface PeriodPlanningCausalInput {
  id: string;
  kind: PeriodPlanningCausalInputKind;
  label: string;
}

export interface PeriodPlanningCausalOutcome {
  deadline: string | null;
  plannedCost: number | null;
}

export interface PeriodPlanningCausalEffect {
  inputId: string;
  deadlineDeltaDays: number | null;
  plannedCostDelta: number | null;
}

export interface PeriodPlanningCausalAnalysis {
  changedInputs: PeriodPlanningCausalInput[];
  baseline: PeriodPlanningCausalOutcome;
  proposal: PeriodPlanningCausalOutcome;
  marginalEffects: PeriodPlanningCausalEffect[];
  interactionEffect: Omit<PeriodPlanningCausalEffect, "inputId">;
  summary: string;
}

export interface PeriodPlanningPreview {
  dataIssues?: import("./workDiagnostics").WorkDiagnosticIssue[];
  otherWarnings?: string[];
  previewHash: string;
  oldDeadline: string | null;
  newDeadline: string | null;
  calculationMode: PeriodPlanningCalculationMode;
  calculationLineCount: number;
  calculationIterationCount: number | null;
  deadlineExplanation: PeriodPlanningDeadlineExplanation;
  decisionReview: PeriodPlanningDecisionReview;
  projectCostComparison?: ProjectPlanCostComparison | null;
  budgetDiagnostics: PeriodPlanningBudgetDiagnostic[];
  bottleneck: string | null;
  recommendations: string[];
  warnings: string[];
  taskChanges: PeriodPlanningTaskChange[];
  causalAnalysis?: PeriodPlanningCausalAnalysis;
  application: PeriodPlanningPreviewApplication | null;
  applyAllowed: boolean;
  applyBlockedReason: string | null;
  blockingErrors: ScheduleValidationError[];
  optimizationReceipt?: PlanningOptimizationReceipt<PeriodPlanningScheduleEvaluationResult, PlanningScheduleContinuation> | null;
  optimizationCandidateId?: string | null;
}

export interface PeriodPlanningReportingPeriodState {
  kind: PeriodPlanningKind;
  availablePeriods: ReportingPeriod[];
  selectedPeriodId: string;
  emptyStateReason: string | null;
}
