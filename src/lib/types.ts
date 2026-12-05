export interface Group {
  id: string;
  name: string;
  color: string;
  isCollapsed: boolean;
  order: number;
}

export type DependencyType = "FS" | "SS" | "FF" | "SF";

export interface Dependency {
  predecessorId: string;
  type: DependencyType;
  lag: number;
}

export type ConstraintType =
  | "ASAP"
  | "ALAP"
  | "SNET"
  | "SNLT"
  | "FNET"
  | "FNLT"
  | "MSO"
  | "MFO";

export interface Role {
  id: string;
  name: string;
  color: string;
}

export interface TaskType {
  id: string;
  name: string;
  preferredRoleIds: string[];
  defaultUnits?: number;
}

export interface WorkNorm {
  id: string;
  taskTypeId: string;
  unitLabel?: string;
  unitName?: string;
  unitCount?: number;
  minutesPerUnit: number;
}

export interface EpicTemplateTask {
  id: string;
  title: string;
  taskTypeId: string | null;
}

export interface EpicTemplate {
  id: string;
  name: string;
  tasks: EpicTemplateTask[];
}

export interface Resource {
  id: string;
  firstName: string;
  lastName: string;
  nickname?: string;
  aliases?: string[];
  telegramTag?: string;
  roleId: string | null;
  color: string;
  maxUnits: number;
  hourlyRate: number;
  isActive: boolean;
}

export interface ResourceRateEntry {
  id: string;
  resourceId: string;
  effectiveDate: Date;
  hourlyRate: number;
}

export interface ResourceLoadEntry {
  id: string;
  resourceId: string;
  effectiveDate: Date;
  maxUnits: number;
}

export type AdministrativeWorkloadMode = "percent" | "hours" | "detailed";

export type AdministrativeWorkloadCategory = "daily" | "weekly" | "other";

export interface AdministrativeWorkloadNorm {
  id: string;
  resourceId: string;
  effectiveDate: Date;
  mode: AdministrativeWorkloadMode;
  capacityPercent: number;
  fixedWeeklyHours: number;
  dailyHoursPerWorkingDay: number;
  weeklyCategoryHours: number;
  otherWeeklyHours: number;
}

export interface AdministrativeWorkloadFact {
  id: string;
  resourceId: string;
  date: Date;
  category: AdministrativeWorkloadCategory;
  hours: number;
  provenance?: ActualWorkSourceRef[];
}

export interface ResourcePayment {
  id: string;
  resourceId: string;
  date: Date;
  amount: number;
  note?: string;
}

export type ProjectImportHistoryKind = "time-doctor" | "time-tracker" | "payment-csv";

export type TimeDoctorImportRowReceiptStatus =
  | "applied"
  | "duplicate"
  | "excluded"
  | "blocked"
  | "conflict";

export type TimeDoctorImportRowReceiptOperation = "append" | "sum" | "replace" | "skip" | "remove";

export interface TimeDoctorImportRowReceipt {
  sourceRowId: string;
  rowNumber: number;
  taskId: string | null;
  resourceId: string | null;
  dateKey: string | null;
  seconds: number;
  status: TimeDoctorImportRowReceiptStatus;
  operation: TimeDoctorImportRowReceiptOperation;
  reason?: string | null;
  previousSeconds?: number;
  deltaSeconds?: number;
  previous?: { taskId: string | null; resourceId: string; dateKey: string; category?: AdministrativeWorkloadCategory };
}

export interface TimeDoctorImportReceiptSummary {
  sourceRowCount: number;
  appliedRowCount: number;
  duplicateRowCount: number;
  excludedRowCount: number;
  blockedRowCount: number;
  conflictRowCount: number;
  sourceSeconds: number;
  appliedSeconds: number;
  parity: "verified" | "failed";
  removedRowCount?: number;
  deltaSeconds?: number;
  timeTrackerScope?: { companyId: string; projectId: string; from: string; to: string; timezone: string };
}

export interface ProjectImportHistoryEntry {
  id: string;
  kind: ProjectImportHistoryKind;
  importedAt: Date;
  sourceHash: string | null;
  sourceFileName: string | null;
  previewHours: number | null;
  actualHours: number | null;
  previewAccruedAmount: number | null;
  actualAccruedAmount: number | null;
  previewPaidAmount: number | null;
  actualPaidAmount: number | null;
  appliedRevision: number | null;
  rollbackAvailable: boolean;
  rowReceipts?: TimeDoctorImportRowReceipt[];
  receiptSummary?: TimeDoctorImportReceiptSummary;
}

export type ServiceExpenseKind = "plan" | "actual";

export interface ServiceExpense {
  id: string;
  name: string;
  date: Date;
  amount: number;
  kind: ServiceExpenseKind;
  note?: string;
}

export interface TaskAssignment {
  taskId: string;
  resourceId: string;
  units: number;
  actualHours: number;
  actualDaily?: Record<string, number>;
  actualProvenance?: Record<string, ActualWorkSourceRef[]>;
}

export interface TimeTrackerSourceSlice {
  id: string;
  sourceId: string;
  startSec: number;
  endSec: number;
  originalStartSec: number;
  originalEndSec: number;
  seconds: number;
  timeSource: "tracked" | "manual" | "restored";
  platformOrigin: "windows" | "macos" | "linux" | "android" | "ios" | "web_manual" | "timedoctor";
  revision?: number;
}

export interface ActualWorkSourceRef {
  source: "time-doctor" | "time-tracker";
  sourceFileName: string;
  sourceHash: string;
  batchId: string;
  sourceRowId: string;
  importedAt: string;
  operation: "append" | "sum" | "replace";
  seconds: number;
  sourceCompanyId?: string;
  sourceProjectId?: string;
  sourceTimezone?: string;
  sourceMemberId?: string;
  sourceTaskId?: string;
  sourceMemberName?: string;
  sourceTaskName?: string;
  sourceSlices?: TimeTrackerSourceSlice[];
}

export type TaskSegmentStatus = "todo" | "in-progress" | "done";

export type TaskWorkPlan =
  | { source: "manual" }
  | { source: "norm"; norm: Pick<WorkNorm, "id" | "unitCount" | "minutesPerUnit"> };

export interface TaskSegment {
  id: string;
  startDate: Date;
  duration: number;
  status: TaskSegmentStatus;
  loadHours?: number;
  unitCount?: number;
  remainingHours?: number;
}

export interface CalendarException {
  id: string;
  startDate: Date;
  endDate: Date;
  type: "vacation" | "sick" | "dayoff";
  description?: string;
}

export interface ResourceCalendar {
  resourceId: string;
  workingDays: number[];
  workingHoursPerDay: number;
  exceptions: CalendarException[];
}

export interface Task {
  id: string;
  name: string;
  startDate: Date;
  duration: number;
  dependencies: Dependency[];
  status: "todo" | "in-progress" | "done";
  groupId: string;
  parentId: string | null;
  isParent: boolean;
  isMilestone?: boolean;
  isCollapsed: boolean;
  level: number;
  order: number;
  taskTypeId?: string | null;
  workUnits?: number;
  work?: number;
  workPlan?: TaskWorkPlan | null;
  planningHistory?: {
    version: 1;
    placement?: "automatic";
    beforeReplan?: Record<string, unknown>;
    assignedDays?: { units: Record<string, number>; hours: Record<string, Record<string, number>> };
    activeFrom?: string;
    acceptedIssues?: Array<{ code: string; fingerprint: string; acceptedAt: string }>;
  } | null;
  remainingHours?: number | null;
  remainingUnits?: number | null;
  assignedResources?: string[];
  earlyStart?: Date;
  earlyFinish?: Date;
  lateStart?: Date;
  lateFinish?: Date;
  float?: number;
  isCritical?: boolean;
  constraintMetadata?: { finishDayConvention?: "inclusive"; version: 1; kind: "planning" | "external"; origin: string; reason: string } | null;
  constraintType?: ConstraintType;
  constraintDate?: Date | null;
  manualStartDay?: string | null;
  progress: number;
  actualStart?: Date | null;
  actualFinish?: Date | null;
  breakDates?: string[];
  manualWorkingDates?: string[];
  segments?: TaskSegment[];
  plannedDailyHours?: Record<string, number>;
}

export interface ResourceOverloadDetail {
  resourceId: string;
  name: string;
  requiredHours: number;
  availableHours: number;
}

export type TaskViolation =
  | {
      kind: "dependency";
      predecessorId: string;
      dependencyType: DependencyType;
      lag: number;
      requiredStart: Date;
      actualStart: Date;
    }
  | {
      kind: "constraint";
      constraintType: ConstraintType;
      constraintDate: Date;
      actualStart: Date;
      actualFinish: Date;
    }
  | {
      kind: "resource_overload";
      date: Date;
      isBlocking: boolean; // true для сценариев, false для рабочего проекта
      details: ResourceOverloadDetail[];
    }
  | {
      kind: "calendar";
      date: Date;
      reason: "weekend";
    };

export type ReportingPeriodKind = "year" | "quarter" | "cycle" | "week";

export type PeriodPlanKind = "day" | "week" | "cycle" | "quarter" | "custom";

export type PeriodPlanVersionStatus = "draft" | "published" | "archived";

export interface ReportingPeriod {
  id: string;
  kind: ReportingPeriodKind;
  label: string;
  startDate: Date;
  endDate: Date;
  order: number;
  parentId?: string | null;
}

export interface PeriodPlanRange {
  id: string;
  kind: PeriodPlanKind;
  label: string;
  startDate: Date;
  endDate: Date;
}

export interface PeriodPlanPayloadSummary {
  plannedHours: number;
  plannedLaborCost: number;
  plannedServiceCost: number;
  plannedCost: number;
  plannedProgressStart: number | null;
  plannedProgressEnd: number | null;
  plannedProgressDelta: number | null;
  plannedCostPer1Percent: number | null;
}

export interface PeriodPlanGroupRow {
  groupId: string;
  groupLabel: string;
  isServiceRow: boolean;
  plannedHours: number;
  plannedCost: number;
  plannedProgressStart: number | null;
  plannedProgressEnd: number | null;
  plannedProgressDelta: number | null;
  plannedCostPer1Percent: number | null;
}

export interface PeriodPlanTaskRow {
  resourceId: string | null;
  resourceLabel: string;
  taskId: string;
  taskLabel: string;
  groupId: string;
  groupLabel: string;
  date: string;
  dateLabel: string;
  plannedHours: number;
  plannedCost: number;
  isUnassigned: boolean;
}

export interface PeriodPlanEmployeeRow {
  resourceId: string | null;
  resourceLabel: string;
  telegramTag?: string;
  isUnassigned: boolean;
  plannedHours: number;
  plannedCost: number;
  taskRows: PeriodPlanTaskRow[];
}

export interface PeriodPlanDateRow {
  date: string;
  dateLabel: string;
  plannedHours: number;
  plannedCost: number;
  employeeCount: number;
}

export interface PeriodPlanVersionSummary {
  id: string;
  kind: PeriodPlanKind;
  rangeId: string;
  label: string;
  status: PeriodPlanVersionStatus;
  baselineId: string;
  source: string;
  startDate: Date;
  endDate: Date;
  createdAt: Date;
  updatedAt: Date;
  publishedAt: Date | null;
}

export interface PeriodPlanVersion extends PeriodPlanVersionSummary {
  payload: {
    range: PeriodPlanRange;
    summary: PeriodPlanPayloadSummary;
    employeeRows: PeriodPlanEmployeeRow[];
    dateRows: PeriodPlanDateRow[];
    groupRows: PeriodPlanGroupRow[];
    markdown: string;
    snapshot?: ProjectSnapshot;
    versionKind?: "manual" | "initial" | "before_replan" | "after_replan" | string;
    baselineVersionId?: string | null;
    manifest?: Record<string, unknown>;
  };
  markdown: string;
}

export type PmPlanScopeKind = "project" | "day" | "week" | "cycle" | "quarter" | "custom";
export type PmPlanVersionStatus = "draft" | "approved" | "archived";

export interface PmPlanManifestTask {
  id: string;
  name: string;
  isMilestone: boolean;
  plannedFinish: string | null;
  plannedHours: number;
  provenance: "approved_plan";
}

export interface ManualPmPlanRange {
  id: string;
  kind: Exclude<PmPlanScopeKind, "project" | "day">;
  label: string;
  startDate: string;
  endDate: string;
}

export interface ManualPmPlanBudgetRow {
  id: string;
  label: string;
  startDate: string;
  endDate: string;
  budget: number;
}

export interface ManualPmPlanBudgetCheck extends ManualPmPlanBudgetRow {
  plannedCost: number;
  remainingBudget: number;
}

export interface ManualPmPlanAbsence {
  id: string;
  resourceId: string;
  startDate: string;
  endDate: string;
  type: "vacation" | "sick" | "dayoff";
  description?: string;
}

export interface ManualPmPlanConstraints {
  activeBlockLimitPerResource: number;
  availabilityDrafts: ManualPmPlanAbsence[];
  budgetRows: ManualPmPlanBudgetRow[];
  budgetChecks: ManualPmPlanBudgetCheck[];
}

export interface ManualPmPlanIssue {
  id: string;
  kind:
    | "absence_conflict"
    | "budget_exceeded"
    | "wip_exceeded"
    | "unassigned_tasks"
    | "empty_promise";
  message: string;
  details: Record<string, unknown>;
}

export interface ManualPmPlanSummary {
  completionTaskCount: number;
  scheduledTaskCount: number;
  plannedHours: number;
  employeeCount: number;
  plannedCost: number;
  plannedProgressPercent: number | null;
  plannedCostPerProgressPercent: number | null;
}

export interface ManualPmPlanEmployeeSummary {
  resourceId: string;
  resourceLabel: string;
  taskCount: number;
  plannedHours: number;
}

export interface ManualPmPlanRequest {
  periodKind: ManualPmPlanRange["kind"];
  rangeId: string;
  periodLabel: string;
  startDate: string;
  endDate: string;
  expectedProjectRevision: number;
  activeBlockLimitPerResource: number;
  availabilityDrafts: ManualPmPlanAbsence[];
  budgetRows: ManualPmPlanBudgetRow[];
}

export interface ManualPmPlanReview {
  formulaVersion: "manual-pm-plan/v1";
  sourceProjectRevision: number;
  validationHash: string;
  ready: boolean;
  range: ManualPmPlanRange;
  constraints: ManualPmPlanConstraints;
  summary: ManualPmPlanSummary;
  employees: ManualPmPlanEmployeeSummary[];
  blockers: ManualPmPlanIssue[];
  warnings: ManualPmPlanIssue[];
}

export interface ManualPmPlanCapture {
  formulaVersion: "manual-pm-plan/v1";
  sourceProjectRevision: number;
  validationHash: string;
  range: ManualPmPlanRange;
  constraints: ManualPmPlanConstraints;
  summary: ManualPmPlanSummary;
  employees: ManualPmPlanEmployeeSummary[];
  warnings: ManualPmPlanIssue[];
}

export interface PmPlanManifest {
  schemaVersion: "pm-plan-manifest/v1";
  scopeKind: PmPlanScopeKind;
  scopeKey: string;
  rangeStart: string;
  rangeEnd: string;
  tasks: PmPlanManifestTask[];
  plannedHours: number;
  plannedLaborCost: number;
  plannedServiceCost: number;
  scopeHash: string | null;
  manualCapture?: ManualPmPlanCapture;
}

export interface PmPlanVersion {
  id: string;
  scopeKind: PmPlanScopeKind;
  scopeKey: string;
  name: string;
  status: PmPlanVersionStatus;
  baselineId: string;
  rangeStart: string | null;
  rangeEnd: string | null;
  manifest: PmPlanManifest;
  reason: string;
  effectiveFrom: string | null;
  formulaVersion: "pm-kpi/v1";
  createdAt: string;
  approvedAt: string | null;
  archivedAt: string | null;
  isCorrect: boolean;
  isReferenced: boolean;
}

export interface PmCostLaborRow {
  resourceId: string | null;
  resourceLabel: string;
  hourlyRate: number;
  rateSource: "resource_rate" | "resource_base" | "missing";
  rateEffectiveDate: string | null;
  dateFrom: string;
  dateTo: string;
  hours: number;
  cost: number;
  taskCount: number;
  sharePercent: number | null;
  isRateOutlier: boolean;
  hasUndatedHours: boolean;
}

export interface PmCostServiceRow {
  id: string;
  name: string;
  date: string | null;
  amount: number;
  note: string;
}

export interface PmCostBreakdown {
  laborHours: number;
  laborCost: number;
  serviceCost: number;
  totalCost: number;
  progressDelta: number | null;
  costPerProgressPercent: number | null;
  laborRows: PmCostLaborRow[];
  serviceRows: PmCostServiceRow[];
  attributionMethod: "approved_schedule" | "dated_actuals" | "current_weighted_progress" | "restated_by_actual_daily" | "completion_events";
  completeness?: "complete" | "partial" | "legacy-undated";
  diagnostics?: { missingRateCount: number; usedLegacyUndatedHours: boolean };
}

export interface PmPlanCostBreakdownResponse {
  versionId: string;
  versionName: string;
  baselineId: string;
  scopeKind: PmPlanScopeKind;
  scopeKey: string;
  rangeStart: string | null;
  rangeEnd: string | null;
  manifestLaborCost: number;
  manifestServiceCost: number;
  breakdown: PmCostBreakdown;
}

export interface PmKpiMetrics {
  formulaVersion: "pm-kpi/v1" | "pm-kpi/v2" | "pm-kpi/v3";
  tasks: {
    plan: number;
    fact: number | null;
    completedInPlanTaskIds: string[];
    approvedChangeTaskIds: string[];
    unplannedActualTaskIds: string[];
  };
  taskCompletionPercent: { plan: 100; fact: number | null };
  weightedProgressPercent: number | null;
  progress: {
    plan: number | null;
    fact: number | null;
    totalProjectPlannedHours: number;
    earnedPlannedHours: number;
    unattributedEarnedPlannedHours: number;
    attributionMethod: "current_weighted_progress" | "restated_by_actual_daily" | "completion_events";
    historicalFactAvailable: boolean;
  };
  costPerProgressPercent: { plan: number | null; fact: number | null };
  costBreakdown: { plan: PmCostBreakdown; fact: PmCostBreakdown };
  totals: {
    plannedHours: number;
    earnedPlannedHours: number;
    plannedLaborCost: number;
    plannedServiceCost: number;
    actualLaborCost: number;
    actualServiceCost: number;
  };
  actualCostCompleteness: "complete" | "partial" | "legacy-undated";
  actualCostDiagnostics: { missingRateCount: number; usedLegacyUndatedHours: boolean };
}

export type PmKpiResponse =
  | {
      available: false;
      missing: string[];
      scope: { scopeKind: PmPlanScopeKind; scopeKey: string };
      cutoff: string;
      revision: PmKpiRevision;
    }
  | {
      available: true;
      scope: {
        scopeKind: PmPlanScopeKind;
        scopeKey: string;
        rangeStart: string | null;
        rangeEnd: string | null;
      };
      cutoff: string;
      revision: PmKpiRevision;
      mode: "as-reported" | "restated";
      metrics: PmKpiMetrics;
      sources: {
        taskPlan: PmKpiSource;
        projectPlan: PmKpiSource;
      };
    };

export interface PmKpiSource {
  id: string;
  name: string;
  baselineId: string;
  approvedAt: string | null;
  effectiveFrom: string | null;
  scopeHash: string | null;
  formulaVersion: "pm-kpi/v1";
  sourceProjectRevision: number | null;
}

export interface PmKpiRevision {
  projectId: string;
  projectRevision: number;
  updatedAt: string | null;
}

export type WeeklyReportSourceType = "group" | "milestone";

export type WeeklyReportEntrySource = "generated" | "legacy";

export type WeeklyReportRollupStatus = "todo" | "in-progress" | "done";

export interface WeeklyReportProfile {
  id: string;
  kickoffDate: Date | null;
  finishLabel: string;
  deadlineDate: Date | null;
  overallProgressLabel: string;
  projectManagerName: string;
  idealConceptLabel: string;
  idealConceptUrl: string;
  projectLinkLabel: string;
  projectLinkUrl: string;
}

export interface WeeklyReportLineConfig {
  id: string;
  title: string;
  sourceType: WeeklyReportSourceType;
  sourceId: string;
  order: number;
}

export interface WeeklyReportNarrativeBlocks {
  goodNews: string;
  challenges: string;
  nextGoals: string;
  conclusions: string;
}

export interface WeeklyReportSourceRollup {
  sourceType: WeeklyReportSourceType;
  sourceId: string;
  sourceLabel: string;
  progressPercent: number;
  completedTaskCount: number;
  totalTaskCount: number;
  status: WeeklyReportRollupStatus;
  comment: string;
}

export interface WeeklyReportLineSnapshot extends WeeklyReportSourceRollup {
  configId: string;
  title: string;
}

export interface WeeklyReportLineTaskFact {
  taskId: string;
  taskName: string;
  taskTypeName: string;
  status: Task["status"];
  progressPercent: number;
  weeklyPlannedHours: number;
  weeklyActualHours: number;
  stage: string | null;
}

export interface WeeklyReportLineFact {
  configId: string;
  title: string;
  sourceType: WeeklyReportSourceType;
  sourceId: string;
  weeklyPlannedHours: number;
  weeklyActualHours: number;
  hasWeeklyPlan: boolean;
  hasWeeklyActual: boolean;
  stage: string | null;
  taskFacts: WeeklyReportLineTaskFact[];
}

export interface WeeklyReportActualScopeEvidence {
  includedTaskCount: number;
  excludedTaskCount: number;
  includedFactCount: number;
  excludedFactCount: number;
  actualSeconds: number;
}

export interface WeeklyReportActualLedgerEvidence {
  formulaVersion: "actual-work-ledger-v1";
  cutoverDate: string;
  completeness: "complete" | "partial" | "missing";
  asReportedTotalHours: number;
  reportLines: WeeklyReportActualScopeEvidence;
  projectTotal: WeeklyReportActualScopeEvidence;
}

export interface WeeklyReportComputedSnapshot {
  projectName: string;
  periodId: string;
  periodLabel: string;
  rangeStartDate: Date;
  rangeEndDate: Date;
  kickoffDate: Date | null;
  finishLabel: string;
  deadlineDate: Date | null;
  overallProgressLabel: string;
  overallProgressPercent: number;
  elapsedToDeadlinePercent: number | null;
  weeklyPlannedHours: number;
  weeklyActualHours: number;
  totalActualHours: number;
  projectManagerName: string;
  idealConceptLabel: string;
  idealConceptUrl: string;
  projectLinkLabel: string;
  projectLinkUrl: string;
  groupRollups: WeeklyReportSourceRollup[];
  milestoneRollups: WeeklyReportSourceRollup[];
  lineSnapshots: WeeklyReportLineSnapshot[];
  lineFacts: WeeklyReportLineFact[];
  actualLedger?: WeeklyReportActualLedgerEvidence;
}

export interface WeeklyReportHistoryEntry {
  id: string;
  periodId: string;
  periodLabel: string;
  rangeStartDate: Date;
  rangeEndDate: Date;
  source: WeeklyReportEntrySource;
  generatedAt: Date;
  updatedAt: Date;
  snapshot: WeeklyReportComputedSnapshot | null;
  recommendations: WeeklyReportNarrativeBlocks;
  narrative: WeeklyReportNarrativeBlocks;
  markdown: string;
}

export type ProjectPlanningPolicySource =
  | "project_default"
  | "legacy_default"
  | "scenario"
  | "period_replan";

export interface ProjectPlanningPolicy {
  budgetReservePercent?: number;
  activeBlockLimitPerResource: number;
  source: ProjectPlanningPolicySource;
  sourceScenarioId: string | null;
  deadlineBufferMode: "none" | "percent" | "days";
  deadlineBufferValue: number;
}

export type ProjectSnapshot = {
  tasksData: Task[];
  groups: Group[];
  roles: Role[];
  taskTypes: TaskType[];
  workNorms: WorkNorm[];
  epicTemplates: EpicTemplate[];
  resources: Resource[];
  resourceRates: ResourceRateEntry[];
  resourceLoads: ResourceLoadEntry[];
  administrativeWorkloadNorms?: AdministrativeWorkloadNorm[];
  administrativeWorkloadFacts?: AdministrativeWorkloadFact[];
  resourcePayments: ResourcePayment[];
  importHistory?: ProjectImportHistoryEntry[];
  serviceExpenses: ServiceExpense[];
  assignments: TaskAssignment[];
  resourceCalendars: ResourceCalendar[];
  reportingPeriods: ReportingPeriod[];
  weeklyProfile: WeeklyReportProfile | null;
  weeklyReportHistory: WeeklyReportHistoryEntry[];
  weeklyReportLineConfig: WeeklyReportLineConfig[];
  planningPolicy?: ProjectPlanningPolicy;
  projectStartDate: Date;
  projectName: string;
  reportingTimezone?: "Indian/Antananarivo";
};

export interface ProjectRollup {
  startDate: Date | null;
  deadlineDate: Date | null;
  baseDeadlineDate: Date | null;
  taskCountLeaf: number;
  projectDaysCalendar: number | null;
  criticalCountLeaf: number;
  criticalPercentLeaf: number;
  calculatedAt: Date;
  isStale: boolean;
  projectRevision: number | null;
  scheduleRevision: number | null;
}

// ============ Scenario Estimation Module ============

export interface ScenarioCatalog {
  roles: Role[];
  taskTypes: TaskType[];
  workNorms: WorkNorm[];
  resources: Resource[];
  resourceRates: ResourceRateEntry[];
  resourceLoads: ResourceLoadEntry[];
  administrativeWorkloadNorms?: AdministrativeWorkloadNorm[];
  resourcePayments: ResourcePayment[];
  resourceCalendars: ResourceCalendar[];
}

export interface ScenarioDependency {
  predecessorLineId: string;
  type: DependencyType;
  lag: number;
}

export interface ScenarioAssignment {
  resourceId: string;
  // loadHours и units удалены - загрузка берется из ResourceLoadEntry в каталоге
}

export interface ScenarioLine {
  id: string;
  taskTypeId: string;
  units: number;
  roleId?: string | null; // Optional role constraint when a line is not locked to a concrete resource.
  workNormId?: string; // ID конкретной нормы из каталога (если нужно выбрать не по taskTypeId)
  customHoursPerUnit?: number; // Часы на единицу для этой строки (если не хотим создавать норму)
  title?: string;
  earliestStartDate?: string;
  assignments?: ScenarioAssignment[];
  dependencies?: ScenarioDependency[];
  epicId?: string; // ID эпика, к которому принадлежит строка (если есть)
  epicName?: string; // Base epic title used in transfer naming.
  epicGroupId?: string; // Scenario-level group id for epic transfer.
  epicGroupName?: string; // Scenario-level group name for epic transfer.
  epicGroupOrder?: number; // Display/transfer order for scenario group.
  epicTypeOrder?: number; // Order of epic type inside scenario group.
  isMilestone?: boolean; // Строка является вехой (0 длительность, маркер на таймлайне)
  // hoursOverride и rateOverride удалены - данные берутся из каталога
}

export interface ScenarioEpic {
  id: string;
  name: string;
  templateId?: string; // ID шаблона эпика из каталога (если создан из шаблона)
  isCollapsed?: boolean;
  groupId?: string;
  groupName?: string;
  groupOrder?: number;
  typeOrder?: number;
}

export interface Scenario {
  id: string;
  name: string;
  lines: ScenarioLine[];
  createdAt: Date;
  startDate?: Date | string | null;
  calculatedSchedule?: ScenarioCalculatedSchedule | null;
  planningConstraint?: ScenarioPlanningConstraint | null;
  // catalog удален - сценарии используют данные напрямую из каталога проекта
}

export type ScenarioPlanningMode = "none" | "cycle_budget" | "deadline" | "budget_deadline";

export interface ScenarioBudgetLimit {
  id: string;
  label: string;
  startDate: string;
  endDate: string;
  budget: number;
}

export interface ScenarioPlanningConstraint {
  trialWeeklyHours?: Record<string, number>;
  mode: ScenarioPlanningMode;
  cycleBudget?: number | null;
  budgetLimits?: ScenarioBudgetLimit[];
  targetDeadline?: string | null;
  cycleSource?: "project_reporting_periods";
  includeServices?: boolean;
  activeBlockLimitPerResource?: number | null;
  interchangeableRoleIds?: string[];
}

export interface ScenarioCycleBudgetDiagnostic {
  cycleId: string;
  cycleLabel: string;
  startDate: string;
  endDate: string;
  budgetLimit: number;
  serviceCost: number;
  laborCost: number;
  totalCost: number;
  remainingBudget: number;
  isSynthetic: boolean;
}

export interface ScenarioDeadlineRecommendation {
  roleId: string;
  roleName: string;
  additionalWeeklyHours: number;
  currentWeeklyCapacityHours: number;
  requiredWeeklyCapacityHours: number;
  message: string;
}

export interface ScenarioDeadlineApplyPatch {
  resources: Resource[];
  resourceRates: ResourceRateEntry[];
  resourceLoads: ResourceLoadEntry[];
  resourceCalendars: ResourceCalendar[];
  lineAssignments: Array<{
    lineId: string;
    resourceId: string;
  }>;
}

export interface ScenarioDeadlineDiagnostics {
  targetDate: string;
  feasible: boolean;
  forecastFinish: string;
  recommendations: ScenarioDeadlineRecommendation[];
  applyPatch: ScenarioDeadlineApplyPatch | null;
  budgetDeltaPerWeek: number;
  blockingReason?: string;
}

export type ScenarioOptimizationDiagnosticKind =
  | "auto_assignment"
  | "idle_window"
  | "locked_assignment"
  | "budget_limit"
  | "deadline_limit"
  | "role_capacity"
  | "dependency_chain"
  | "unassigned";

export interface ScenarioOptimizationDiagnostic {
  kind: ScenarioOptimizationDiagnosticKind;
  severity: "info" | "warning" | "blocking";
  message: string;
  lineId?: string;
  resourceId?: string | null;
  roleId?: string | null;
  date?: string;
}

export interface ScenarioOptimizationRecommendation {
  type:
    | "increase_budget"
    | "extend_deadline"
    | "add_capacity"
    | "unlock_assignment"
    | "assign_resource"
    | "review_dependencies";
  message: string;
  roleId?: string | null;
  resourceId?: string | null;
  lineId?: string;
  additionalWeeklyHours?: number;
  budgetDeltaPerCycle?: number;
  deadlineDeltaDays?: number;
}

export interface ScenarioOptimizationDiagnostics {
  feasible: boolean;
  budgetFeasible: boolean;
  deadlineFeasible: boolean;
  forecastFinish: string;
  targetDeadline?: string | null;
  bottlenecks: ScenarioOptimizationDiagnostic[];
  idleWindows: ScenarioOptimizationDiagnostic[];
  lockedAssignmentBlockers: ScenarioOptimizationDiagnostic[];
  recommendations: ScenarioOptimizationRecommendation[];
}

export interface ScenarioCalculationIteration {
  iteration: number;
  activeBlockLimitPerResource: number | null;
  forecastFinish: string;
  totalDurationDays: number;
  totalCalendarDays: number;
  estimatedCost: number;
  feasible: boolean;
  budgetFeasible: boolean;
  deadlineFeasible: boolean;
  unfixableErrorCount: number;
  movedSlotCount: number;
  iterationReductionDays: number;
  totalReductionDays: number;
  changes: ScenarioCalculationIterationChange[];
}

export interface ScenarioCalculationIterationChange {
  lineId: string;
  unitIndex: number;
  taskTitle: string;
  previousStartDate: string;
  previousEndDate: string;
  nextStartDate: string;
  nextEndDate: string;
  previousResourceId: string | null;
  nextResourceId: string | null;
  previousResourceName: string;
  nextResourceName: string;
  resourceChanged: boolean;
}

export interface ScenarioCalculationIterationDiagnostics {
  iterations: ScenarioCalculationIteration[];
  selectedIteration: number;
  stopReason: "fixed_constraints_optimized" | "single_pass";
  passesUsed: number;
  passesLimit: number;
  capWasPauseReason: boolean;
}

export interface ScenarioRepairDiagnostics {
  attemptsUsed: number;
  attemptsLimit: number;
  errorsBefore: number;
  errorsAfter: number;
  stopReason: "valid" | "unfixable" | "no_progress" | "repeated_state" | "cap_reached";
  capWasPauseReason: boolean;
}

// Результат расчёта распределения задач по дням с учётом загрузки сотрудников
export interface ScenarioCalculatedSlot {
  lineId: string;
  unitIndex: number; // Индекс юнита в линии (0-based)
  resourceId: string | null;
  startDate: string; // ISO date string
  endDate: string; // ISO date string
  hoursPerDay: Record<string, number>; // "2026-01-28" -> 0.5 (часы работы в этот день)
  totalHours: number;
}

// ============ Schedule Validation ============

export type ScheduleValidationErrorType =
  | "dependency_violation"
  | "overload"
  | "constraint_violation"
  | "unscheduled_task"
  | "cyclic_dependency"
  | "deadline_exceeded";

export interface ScheduleValidationError {
  type: ScheduleValidationErrorType;
  lineId: string;
  unitIndex?: number;
  resourceId?: string | null;
  message: string;
  fixable: boolean; // true = автоисправление, false = показать в PopUp
  details: {
    expectedDate?: string;
    actualDate?: string;
    predecessorLineId?: string;
    dailyHours?: number;
    maxDailyHours?: number;
    projectDeadline?: string;
    dependencyType?: DependencyType;
    lag?: number;
  };
}

export interface ScheduleValidationResult {
  isValid: boolean;
  errors: ScheduleValidationError[];
  fixableErrors: ScheduleValidationError[];
  unfixableErrors: ScheduleValidationError[];
}

export interface ScenarioCalculatedSchedule {
  calculatedAt: string; // ISO timestamp
  inputHash: string; // Hash от lines + startDate для определения устаревания
  slots: ScenarioCalculatedSlot[];
  totalDurationDays: number; // Рабочих дней
  totalCalendarDays: number; // Календарных дней
  forecastStart: string; // ISO date
  forecastFinish: string; // ISO date
  unfixableErrors?: ScheduleValidationError[]; // Только неисправимые ошибки для отображения
  planningMode?: ScenarioPlanningMode;
  cycleBudgetDiagnostics?: ScenarioCycleBudgetDiagnostic[];
  planningWarnings?: string[];
  deadlineDiagnostics?: ScenarioDeadlineDiagnostics | null;
  optimizationDiagnostics?: ScenarioOptimizationDiagnostics | null;
  iterationDiagnostics?: ScenarioCalculationIterationDiagnostics;
  repairDiagnostics?: ScenarioRepairDiagnostics;
  optimizationProvenance?: {
    runId: string;
    projectId: string;
    projectRevision: number;
    inputFingerprint: string;
    semanticResultHash: string;
    methodologyVersion: string;
    registryVersion: string;
    policyVersion: string;
    candidateId: string;
  };
}
