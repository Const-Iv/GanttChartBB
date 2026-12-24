import { compactPlanningReceipt } from "@/lib/planning-optimization/receiptTransport";
import { configureDiagnostics, diagnosticFetch, diagnosticHeaders, diagnosticWriteLink, recordDiagnostic, recordDiagnosticAction } from "@/lib/diagnostics";
import { summarizeChanges } from "../../backend/src/diagnostics/schema";
import { accessSessionKey, parseClientAccess, PROJECT_ACCESS_EVENT, type AccountAccess } from "@/lib/projectAccess";
import { parseStorageMeasurement, STORAGE_WARNING_FRESH_MS, STORAGE_WARNING_THRESHOLD_BYTES, type StorageWarningClaim, type StorageWarningStatus } from "@/lib/storageWarning";
import proofTransport from "../../backend/src/lib/planningProofTransport";
import type {
  AdministrativeWorkloadFact,
  AdministrativeWorkloadNorm,
  EpicTemplate,
  Group,
  ManualPmPlanRequest,
  ManualPmPlanReview,
  PeriodPlanDateRow,
  PeriodPlanEmployeeRow,
  PeriodPlanGroupRow,
  PeriodPlanKind,
  PeriodPlanPayloadSummary,
  PeriodPlanRange,
  PeriodPlanVersion,
  PeriodPlanVersionSummary,
  PmKpiResponse,
  PmPlanCostBreakdownResponse,
  PmPlanScopeKind,
  PmPlanVersion,
  ProjectSnapshot,
  ProjectImportHistoryEntry,
  ProjectImportHistoryKind,
  TimeDoctorImportRowReceipt,
  ReportingPeriod,
  ResourceCalendar,
  ResourceLoadEntry,
  ResourcePayment,
  ResourceRateEntry,
  Resource,
  Role,
  Scenario,
  ScenarioCatalog,
  ScenarioLine,
  ServiceExpense,
  Task,
  TaskAssignment,
  TaskSegment,
  TaskType,
  WeeklyReportComputedSnapshot,
  WeeklyReportHistoryEntry,
  WeeklyReportLineConfig,
  WeeklyReportProfile,
  WeeklyReportSourceRollup,
  WorkNorm,
} from "@/lib/types";
import { normalizeProjectPlanningPolicy } from "@/lib/projectPlanningPolicy";
import type { PersistedProjectViewState } from "@/lib/projectViewState";
import {
  DEFAULT_PROJECT_REPORTING_TIMEZONE,
  normalizeProjectDate,
  parseProjectDateKey,
} from "@/lib/schedule/projectTimeZone";
import type { ResourceRateNormalizationNotice } from "@/lib/resourceRateNormalization";
import type { PlanningOptimizationReceipt } from "@/lib/planning-optimization/types";

const normalizeBaseUrl = (value: string) => value.replace(/\/+$/, "");

// DEV: по умолчанию стучимся в локальный backend :4000, но QA smoke может переопределить URL через env.
// PROD/build: если задан NEXT_PUBLIC_API_URL — он вшивается, иначе используем basePath (например /gant)
const BASE_PATH = normalizeBaseUrl(process.env.NEXT_PUBLIC_BASE_PATH || "");
const DEV_API_URL = normalizeBaseUrl(process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000");
const API_URL =
  process.env.NODE_ENV === "development"
    ? DEV_API_URL
    : normalizeBaseUrl(process.env.NEXT_PUBLIC_API_URL || BASE_PATH);
configureDiagnostics(API_URL);

export type RestoreProjectWorkspaceResult =
  | { ok: true; rateNormalizations: ResourceRateNormalizationNotice[] }
  | { ok: false; error: string };

export type WorkspaceImportManifest = {
  version: number;
  projectName: string;
  taskCount: number;
  groupCount: number;
  resourceCount: number;
  assignmentCount: number;
  scenarioCount: number;
  planBaselineCount: number;
  periodPlanVersionCount: number;
  rateNormalizations: ResourceRateNormalizationNotice[];
};

export type WorkspaceImportPreflightResult =
  | {
      ok: true;
      sourceHash: string;
      sizeBytes: number;
      manifest: WorkspaceImportManifest;
    }
  | { ok: false; error: string };

type TaskDto = Omit<Task, "startDate" | "constraintDate" | "actualStart" | "actualFinish" | "earlyStart" | "earlyFinish" | "lateStart" | "lateFinish" | "segments"> & {
  startDate: string | null;
  constraintDate?: string | null;
  actualStart?: string | null;
  actualFinish?: string | null;
  earlyStart?: string | null;
  earlyFinish?: string | null;
  lateStart?: string | null;
  lateFinish?: string | null;
  segments?: Array<Omit<TaskSegment, "startDate"> & { startDate: string | null }>;
};

type CalendarExceptionDto = {
  id: string;
  startDate: string | null;
  endDate: string | null;
  type: "vacation" | "sick" | "dayoff";
  description?: string;
};

type ResourceCalendarDto = Omit<ResourceCalendar, "exceptions"> & {
  exceptions: CalendarExceptionDto[];
};

type ResourceRateEntryDto = Omit<ResourceRateEntry, "effectiveDate"> & {
  effectiveDate: string | null;
};

type ResourcePaymentDto = Omit<ResourcePayment, "date"> & {
  date: string | null;
};

type ProjectImportHistoryEntryDto = Omit<ProjectImportHistoryEntry, "importedAt"> & {
  importedAt: string | null;
};

type ResourceLoadEntryDto = Omit<ResourceLoadEntry, "effectiveDate"> & {
  effectiveDate: string | null;
};

type AdministrativeWorkloadNormDto = Omit<AdministrativeWorkloadNorm, "effectiveDate"> & {
  effectiveDate: string | null;
};

type AdministrativeWorkloadFactDto = Omit<AdministrativeWorkloadFact, "date"> & {
  date: string | null;
};

type ScenarioCatalogDto = {
  roles: Role[];
  taskTypes: TaskType[];
  workNorms: WorkNorm[];
  resources: Resource[];
  resourceRates: ResourceRateEntryDto[];
  resourceLoads: ResourceLoadEntryDto[];
  resourcePayments: ResourcePaymentDto[];
  resourceCalendars: ResourceCalendarDto[];
};

type ServiceExpenseDto = Omit<ServiceExpense, "date"> & {
  date: string | null;
};

type ReportingPeriodDto = Omit<ReportingPeriod, "startDate" | "endDate"> & {
  startDate: string | null;
  endDate: string | null;
};

type WeeklyReportProfileDto = Omit<WeeklyReportProfile, "kickoffDate" | "deadlineDate"> & {
  kickoffDate: string | null;
  deadlineDate: string | null;
};

type WeeklyReportLineConfigDto = WeeklyReportLineConfig;

type WeeklyReportSourceRollupDto = WeeklyReportSourceRollup;

type WeeklyReportComputedSnapshotDto = Omit<
  WeeklyReportComputedSnapshot,
  "rangeStartDate" | "rangeEndDate" | "kickoffDate" | "deadlineDate" | "lineFacts"
> & {
  rangeStartDate: string | null;
  rangeEndDate: string | null;
  kickoffDate: string | null;
  deadlineDate: string | null;
  lineFacts?: WeeklyReportComputedSnapshot["lineFacts"];
  groupRollups: WeeklyReportSourceRollupDto[];
  milestoneRollups: WeeklyReportSourceRollupDto[];
};

type WeeklyReportHistoryEntryDto = Omit<
  WeeklyReportHistoryEntry,
  "rangeStartDate" | "rangeEndDate" | "generatedAt" | "updatedAt" | "snapshot"
> & {
  rangeStartDate: string | null;
  rangeEndDate: string | null;
  generatedAt: string | null;
  updatedAt: string | null;
  snapshot: WeeklyReportComputedSnapshotDto | null;
};

type PeriodPlanRangeDto = Omit<PeriodPlanRange, "startDate" | "endDate"> & {
  startDate: string | null;
  endDate: string | null;
};

type PeriodPlanDateRowDto = PeriodPlanDateRow;
type PeriodPlanGroupRowDto = PeriodPlanGroupRow;
type PeriodPlanPayloadSummaryDto = PeriodPlanPayloadSummary;

type PeriodPlanVersionSummaryDto = Omit<
  PeriodPlanVersionSummary,
  "startDate" | "endDate" | "createdAt" | "updatedAt" | "publishedAt"
> & {
  startDate: string | null;
  endDate: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  publishedAt: string | null;
};

type PeriodPlanVersionDto = PeriodPlanVersionSummaryDto & {
  payload: {
    range: PeriodPlanRangeDto;
    summary: PeriodPlanPayloadSummaryDto;
    employeeRows: PeriodPlanEmployeeRow[];
    dateRows: PeriodPlanDateRowDto[];
    groupRows: PeriodPlanGroupRowDto[];
    markdown: string;
    snapshot?: ProjectSnapshotDto;
    versionKind?: PeriodPlanVersion["payload"]["versionKind"];
    baselineVersionId?: string | null;
    manifest?: Record<string, unknown> | null;
  };
  markdown: string;
};

type ProjectSnapshotDto = Omit<
  ProjectSnapshot,
  | "tasksData"
  | "resourceCalendars"
  | "projectStartDate"
  | "resourceRates"
  | "resourceLoads"
  | "administrativeWorkloadNorms"
  | "administrativeWorkloadFacts"
  | "resourcePayments"
  | "importHistory"
  | "serviceExpenses"
  | "reportingPeriods"
  | "weeklyProfile"
  | "weeklyReportHistory"
  | "weeklyReportLineConfig"
> & {
  tasksData: TaskDto[];
  resourceCalendars: ResourceCalendarDto[];
  projectStartDate: string | null;
  resourceRates: ResourceRateEntryDto[];
  resourceLoads: ResourceLoadEntryDto[];
  administrativeWorkloadNorms?: AdministrativeWorkloadNormDto[];
  administrativeWorkloadFacts?: AdministrativeWorkloadFactDto[];
  resourcePayments: ResourcePaymentDto[];
  importHistory?: ProjectImportHistoryEntryDto[];
  serviceExpenses: ServiceExpenseDto[];
  reportingPeriods: ReportingPeriodDto[];
  weeklyProfile: WeeklyReportProfileDto | null;
  weeklyReportHistory: WeeklyReportHistoryEntryDto[];
  weeklyReportLineConfig: WeeklyReportLineConfigDto[];
};

type PersistedProjectViewStateDto = PersistedProjectViewState;

export type ProjectStateBundle = {
  state: ProjectSnapshot | null;
  viewState: PersistedProjectViewState | null;
  revision: {
    projectRevision: number;
    viewRevision: number;
    updatedAt: string | null;
    viewUpdatedAt: string | null;
  };
};

export const PROJECT_STATE_SECTION_NAMES = [
  "shell",
  "schedule",
  "catalog",
  "budget",
  "reporting",
] as const;
export type ProjectStateSectionName = (typeof PROJECT_STATE_SECTION_NAMES)[number];
export type ProjectStateSectionsBundle = {
  sections: Partial<Record<ProjectStateSectionName, {
    state: Partial<ProjectSnapshotDto> | null;
    viewState?: PersistedProjectViewStateDto | null;
  }>>;
  revision: ProjectStateBundle["revision"];
};

export type ProjectStateShell = {
  projectName: string;
  projectStartDate: string | null;
  projectRevision: number;
};

export type ProjectWorkspacePlanBaseline = {
  id: string;
  name: string;
  createdAt: string;
  state: ProjectSnapshot;
  metadata?: PlanBaselineMetadata;
};

export type ProjectWorkspaceDocument = {
  version: 2;
  state: ProjectSnapshot;
  viewState: PersistedProjectViewState | null;
  scenarios: Scenario[];
  planBaselines: ProjectWorkspacePlanBaseline[];
  periodPlanVersions: PeriodPlanVersion[];
};

type ProjectWorkspacePlanBaselineDto = {
  id: string;
  name: string;
  createdAt: string;
  state: ProjectSnapshotDto;
  metadata?: PlanBaselineMetadata;
};

const parseDateKeyString = (value: string): Date => {
  return parseProjectDateKey(value);
};

const toIso = (value?: Date | string | number | null) => {
  if (!value) return null;
  const date =
    typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
      ? parseDateKeyString(value)
      : value instanceof Date
        ? value
        : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};
const toBusinessDateIso = (value?: Date | string | number | null) => {
  if (!value) return null;
  const normalized = normalizeProjectDate(
    typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
      ? parseDateKeyString(value)
      : value
  );
  return normalized?.toISOString() ?? null;
};
const fromIso = (value?: string | null) => (value ? new Date(value) : null);
const fromIsoRequired = (value?: string | null) => (value ? new Date(value) : new Date());
const fromBusinessDateIso = (value?: string | null) => {
  if (!value) return null;
  const parsed = normalizeProjectDate(value);
  if (!parsed) throw new RangeError("Invalid business date.");
  return parsed;
};
const fromBusinessDateIsoRequired = (value?: string | null) => {
  const parsed = value ? normalizeProjectDate(value) : null;
  if (!parsed) throw new RangeError("Invalid required business date.");
  return parsed;
};
const normalizeSegmentStatus = (value: string | null | undefined): TaskSegment["status"] => {
  if (value === "done" || value === "in-progress") return value;
  return "todo";
};

type RolePatch = Role & { sortOrder: number };

export type AssignmentKey = { taskId: string; resourceId: string };

export type EntityPatch<T, D = string> = {
  upsert?: T[];
  delete?: D[];
};

export type ProjectImportOperation =
  | {
      type: "apply";
      kind: ProjectImportHistoryKind;
      entry: ProjectImportHistoryEntry;
      reviewDigest?: string;
      rowReceipts?: TimeDoctorImportRowReceipt[];
    }
  | {
      type: "rollback";
      importId: string;
    };

export type ProjectResourceOperation =
  | { type: "delete"; resourceId: string }
  | { type: "merge"; sourceResourceId: string; targetResourceId: string };

export type ResourceUsageSummary = {
  assignedTaskCount: number;
  assignedTaskNames: string[];
  completedTaskCount: number;
  actualHours: number;
  paymentCount: number;
  paymentTotal: number;
  administrativeNormCount: number;
  administrativeFactCount: number;
  administrativeActualHours: number;
};

export type ResourceDeletePreflight = {
  kind: "delete";
  canApply: boolean;
  code: string | null;
  resource: { id: string; name: string; isActive: boolean };
  usage: ResourceUsageSummary;
  cleanup: { rateCount: number; loadCount: number; calendarCount: number };
};

export type ResourceMergeConflict = {
  kind: "assignment" | "rate" | "load" | "calendar" | "administrative-workload";
  key: string;
  message: string;
};

export type ResourceMergePreflight = {
  kind: "merge";
  canApply: boolean;
  code: string | null;
  source: { id: string; name: string };
  target: { id: string; name: string };
  usage: ResourceUsageSummary;
  targetUsage: ResourceUsageSummary;
  transfer: {
    taskCount: number;
    assignmentCount: number;
    paymentCount: number;
    rateCount: number;
    loadCount: number;
    calendarCount: number;
  };
  conflicts: ResourceMergeConflict[];
};

export type ResourceSafetyPreflight = ResourceDeletePreflight | ResourceMergePreflight;

export type ProjectChangesInput = {
  write?: {
    changeId: string;
    baseProjectRevision?: number;
    baseViewRevision?: number;
    businessTouched?: boolean;
    replacesManualMoveId?: string;
  };
  project: {
    name: string;
    startDate: Date | null;
    planningPolicy?: ProjectSnapshot["planningPolicy"];
    viewState?: PersistedProjectViewState | null;
  };
  changes: {
    tasks?: EntityPatch<Task>;
    groups?: EntityPatch<Group>;
    roles?: EntityPatch<RolePatch>;
    taskTypes?: EntityPatch<TaskType>;
    workNorms?: EntityPatch<WorkNorm>;
    resources?: EntityPatch<Resource>;
    resourceRates?: EntityPatch<ResourceRateEntry>;
    resourceLoads?: EntityPatch<ResourceLoadEntry>;
    administrativeWorkloadNorms?: EntityPatch<AdministrativeWorkloadNorm>;
    administrativeWorkloadFacts?: EntityPatch<AdministrativeWorkloadFact>;
    resourcePayments?: EntityPatch<ResourcePayment>;
    importHistory?: EntityPatch<ProjectImportHistoryEntry>;
    serviceExpenses?: EntityPatch<ServiceExpense>;
    assignments?: EntityPatch<TaskAssignment, AssignmentKey>;
    resourceCalendars?: EntityPatch<ResourceCalendar>;
    reportingPeriods?: EntityPatch<ReportingPeriod>;
    epicTemplates?: EntityPatch<EpicTemplate>;
    weeklyProfile?: EntityPatch<WeeklyReportProfile>;
    weeklyReportHistory?: EntityPatch<WeeklyReportHistoryEntry>;
    weeklyReportLineConfig?: EntityPatch<WeeklyReportLineConfig>;
  };
  importOperation?: ProjectImportOperation;
  resourceOperation?: ProjectResourceOperation;
};

type ProjectChangesDto = {
  write: {
    changeId: string;
    baseProjectRevision?: number;
    baseViewRevision?: number;
    businessTouched?: boolean;
    replacesManualMoveId?: string;
  };
  project: {
    name: string;
    startDate: string | null;
    planningPolicy?: ProjectSnapshot["planningPolicy"];
    viewState?: PersistedProjectViewStateDto | null;
  };
  changes: {
    tasks?: EntityPatch<TaskDto>;
    groups?: EntityPatch<Group>;
    roles?: EntityPatch<RolePatch>;
    taskTypes?: EntityPatch<TaskType>;
    workNorms?: EntityPatch<WorkNorm>;
    resources?: EntityPatch<Resource>;
    resourceRates?: EntityPatch<ResourceRateEntryDto>;
    resourceLoads?: EntityPatch<ResourceLoadEntryDto>;
    administrativeWorkloadNorms?: EntityPatch<AdministrativeWorkloadNormDto>;
    administrativeWorkloadFacts?: EntityPatch<AdministrativeWorkloadFactDto>;
    resourcePayments?: EntityPatch<ResourcePaymentDto>;
    importHistory?: EntityPatch<ProjectImportHistoryEntryDto>;
    serviceExpenses?: EntityPatch<ServiceExpenseDto>;
    assignments?: EntityPatch<TaskAssignment, AssignmentKey>;
    resourceCalendars?: EntityPatch<ResourceCalendarDto>;
    reportingPeriods?: EntityPatch<ReportingPeriodDto>;
    epicTemplates?: EntityPatch<EpicTemplate>;
    weeklyProfile?: EntityPatch<WeeklyReportProfileDto>;
    weeklyReportHistory?: EntityPatch<WeeklyReportHistoryEntryDto>;
    weeklyReportLineConfig?: EntityPatch<WeeklyReportLineConfigDto>;
  };
  importOperation?:
    | {
        type: "apply";
        kind: ProjectImportHistoryKind;
        entry: ProjectImportHistoryEntryDto;
      }
    | {
        type: "rollback";
        importId: string;
      };
  resourceOperation?: ProjectResourceOperation;
};

const serializeTask = (task: Task): TaskDto => ({
  ...task,
  startDate: toBusinessDateIso(task.startDate),
  constraintDate: toBusinessDateIso(task.constraintDate ?? null),
  actualStart: toBusinessDateIso(task.actualStart ?? null),
  actualFinish: toBusinessDateIso(task.actualFinish ?? null),
  earlyStart: toBusinessDateIso(task.earlyStart ?? null),
  earlyFinish: toBusinessDateIso(task.earlyFinish ?? null),
  lateStart: toBusinessDateIso(task.lateStart ?? null),
  lateFinish: toBusinessDateIso(task.lateFinish ?? null),
  segments: task.segments
    ? task.segments.map(segment => ({
        ...segment,
        status: normalizeSegmentStatus(segment.status),
        startDate: toBusinessDateIso(segment.startDate),
      }))
    : undefined,
});

const serializeResourceRate = (entry: ResourceRateEntry): ResourceRateEntryDto => ({
  ...entry,
  effectiveDate: toBusinessDateIso(entry.effectiveDate),
});

const serializeResourceLoad = (entry: ResourceLoadEntry): ResourceLoadEntryDto => ({
  ...entry,
  effectiveDate: toBusinessDateIso(entry.effectiveDate),
});

const serializeResourcePayment = (payment: ResourcePayment): ResourcePaymentDto => ({
  ...payment,
  date: toBusinessDateIso(payment.date),
});

const serializeServiceExpense = (expense: ServiceExpense): ServiceExpenseDto => ({
  ...expense,
  date: toBusinessDateIso(expense.date),
});

const serializeCalendarException = (exception: ResourceCalendar["exceptions"][number]): CalendarExceptionDto => ({
  ...exception,
  startDate: toBusinessDateIso(exception.startDate),
  endDate: toBusinessDateIso(exception.endDate),
});

const serializeResourceCalendar = (calendar: ResourceCalendar): ResourceCalendarDto => ({
  ...calendar,
  exceptions: calendar.exceptions.map(serializeCalendarException),
});

const serializeReportingPeriod = (period: ReportingPeriod): ReportingPeriodDto => ({
  ...period,
  startDate: toBusinessDateIso(period.startDate),
  endDate: toBusinessDateIso(period.endDate),
});

const serializeWeeklyReportProfile = (
  profile: WeeklyReportProfile | null | undefined
): WeeklyReportProfileDto | null => {
  if (!profile) return null;
  return {
    ...profile,
    kickoffDate: toBusinessDateIso(profile.kickoffDate),
    deadlineDate: toBusinessDateIso(profile.deadlineDate),
  };
};

const serializeWeeklyComputedSnapshot = (
  snapshot: WeeklyReportComputedSnapshot | null | undefined
): WeeklyReportComputedSnapshotDto | null => {
  if (!snapshot) return null;
  return {
    ...snapshot,
    lineFacts: Array.isArray(snapshot.lineFacts) ? snapshot.lineFacts : [],
    rangeStartDate: toBusinessDateIso(snapshot.rangeStartDate),
    rangeEndDate: toBusinessDateIso(snapshot.rangeEndDate),
    kickoffDate: toBusinessDateIso(snapshot.kickoffDate),
    deadlineDate: toBusinessDateIso(snapshot.deadlineDate),
  };
};

const serializeWeeklyHistoryEntry = (entry: WeeklyReportHistoryEntry): WeeklyReportHistoryEntryDto => ({
  ...entry,
  rangeStartDate: toBusinessDateIso(entry.rangeStartDate),
  rangeEndDate: toBusinessDateIso(entry.rangeEndDate),
  generatedAt: toIso(entry.generatedAt),
  updatedAt: toIso(entry.updatedAt),
  snapshot: serializeWeeklyComputedSnapshot(entry.snapshot),
});

const serializeProjectImportHistoryEntry = (
  entry: ProjectImportHistoryEntry
): ProjectImportHistoryEntryDto => ({
  ...entry,
  importedAt: toIso(entry.importedAt),
});

export const serializeSnapshot = (snapshot: ProjectSnapshot): ProjectSnapshotDto => ({
  tasksData: snapshot.tasksData.map(serializeTask),
  groups: snapshot.groups,
  roles: snapshot.roles,
  taskTypes: snapshot.taskTypes,
  workNorms: snapshot.workNorms,
  epicTemplates: snapshot.epicTemplates ?? [],
  resources: snapshot.resources,
  resourceRates: snapshot.resourceRates.map(serializeResourceRate),
  resourceLoads: (snapshot.resourceLoads || []).map(serializeResourceLoad),
  administrativeWorkloadNorms: (snapshot.administrativeWorkloadNorms ?? []).map((norm) => ({
    ...norm,
    effectiveDate: toBusinessDateIso(norm.effectiveDate),
  })),
  administrativeWorkloadFacts: (snapshot.administrativeWorkloadFacts ?? []).map((fact) => ({
    ...fact,
    date: toBusinessDateIso(fact.date),
    provenance: fact.provenance?.map((ref) => ({ ...ref })),
  })),
  resourcePayments: snapshot.resourcePayments.map(serializeResourcePayment),
  importHistory: (snapshot.importHistory ?? []).map(serializeProjectImportHistoryEntry),
  serviceExpenses: (snapshot.serviceExpenses || []).map(serializeServiceExpense),
  assignments: snapshot.assignments,
  resourceCalendars: snapshot.resourceCalendars.map(serializeResourceCalendar),
  reportingPeriods: snapshot.reportingPeriods.map(serializeReportingPeriod),
  weeklyProfile: serializeWeeklyReportProfile(snapshot.weeklyProfile),
  weeklyReportHistory: (snapshot.weeklyReportHistory || []).map(serializeWeeklyHistoryEntry),
  weeklyReportLineConfig: (snapshot.weeklyReportLineConfig || []).map(item => ({ ...item })),
  planningPolicy: normalizeProjectPlanningPolicy(snapshot.planningPolicy),
  projectStartDate: toBusinessDateIso(snapshot.projectStartDate),
  projectName: snapshot.projectName,
  reportingTimezone: snapshot.reportingTimezone ?? DEFAULT_PROJECT_REPORTING_TIMEZONE,
});

const deserializeWeeklyReportProfile = (
  profile: WeeklyReportProfileDto | null | undefined
): WeeklyReportProfile | null => {
  if (!profile) return null;
  return {
    ...profile,
    kickoffDate: fromBusinessDateIso(profile.kickoffDate),
    deadlineDate: fromBusinessDateIso(profile.deadlineDate),
  };
};

const deserializeWeeklyComputedSnapshot = (
  snapshot: WeeklyReportComputedSnapshotDto | null | undefined
): WeeklyReportComputedSnapshot | null => {
  if (!snapshot) return null;
  return {
    ...snapshot,
    lineFacts: Array.isArray(snapshot.lineFacts) ? snapshot.lineFacts : [],
    rangeStartDate: fromBusinessDateIsoRequired(snapshot.rangeStartDate),
    rangeEndDate: fromBusinessDateIsoRequired(snapshot.rangeEndDate),
    kickoffDate: fromBusinessDateIso(snapshot.kickoffDate),
    deadlineDate: fromBusinessDateIso(snapshot.deadlineDate),
  };
};

const deserializeWeeklyHistoryEntry = (
  entry: WeeklyReportHistoryEntryDto
): WeeklyReportHistoryEntry => ({
  ...entry,
  rangeStartDate: fromBusinessDateIsoRequired(entry.rangeStartDate),
  rangeEndDate: fromBusinessDateIsoRequired(entry.rangeEndDate),
  generatedAt: fromIsoRequired(entry.generatedAt),
  updatedAt: fromIsoRequired(entry.updatedAt),
  snapshot: deserializeWeeklyComputedSnapshot(entry.snapshot),
});

const deserializeShellSection = (snapshot: Partial<ProjectSnapshotDto>) => ({
  planningPolicy: normalizeProjectPlanningPolicy(snapshot.planningPolicy),
  projectStartDate: fromBusinessDateIsoRequired(snapshot.projectStartDate),
  projectName: snapshot.projectName ?? "",
  reportingTimezone: snapshot.reportingTimezone ?? DEFAULT_PROJECT_REPORTING_TIMEZONE,
});

const deserializeScheduleSection = (snapshot: Partial<ProjectSnapshotDto>) => ({
  tasksData: (snapshot.tasksData ?? []).map(task => ({
    ...task,
    startDate: fromBusinessDateIsoRequired(task.startDate),
    constraintDate: fromBusinessDateIso(task.constraintDate ?? null),
    actualStart: fromBusinessDateIso(task.actualStart ?? null),
    actualFinish: fromBusinessDateIso(task.actualFinish ?? null),
    earlyStart: fromBusinessDateIso(task.earlyStart ?? null) ?? undefined,
    earlyFinish: fromBusinessDateIso(task.earlyFinish ?? null) ?? undefined,
    lateStart: fromBusinessDateIso(task.lateStart ?? null) ?? undefined,
    lateFinish: fromBusinessDateIso(task.lateFinish ?? null) ?? undefined,
    segments: task.segments
      ? task.segments.map(segment => ({
          ...segment,
          status: normalizeSegmentStatus(segment.status),
          startDate: fromBusinessDateIsoRequired(segment.startDate),
        }))
      : undefined,
  })),
  groups: snapshot.groups ?? [],
  workNorms: snapshot.workNorms ?? [],
  resources: snapshot.resources ?? [],
  resourceLoads: (snapshot.resourceLoads ?? []).map(entry => ({
    ...entry,
    effectiveDate: fromBusinessDateIsoRequired(entry.effectiveDate),
  })),
  administrativeWorkloadNorms: (snapshot.administrativeWorkloadNorms ?? []).map((norm) => ({
    ...norm,
    effectiveDate: fromBusinessDateIsoRequired(norm.effectiveDate),
  })),
  administrativeWorkloadFacts: (snapshot.administrativeWorkloadFacts ?? []).map((fact) => ({
    ...fact,
    date: fromBusinessDateIsoRequired(fact.date),
    provenance: fact.provenance?.map((ref) => ({ ...ref })),
  })),
  assignments: snapshot.assignments ?? [],
  resourceCalendars: (snapshot.resourceCalendars ?? []).map(calendar => ({
    ...calendar,
    exceptions: calendar.exceptions.map(exception => ({
      ...exception,
      startDate: fromBusinessDateIsoRequired(exception.startDate),
      endDate: fromBusinessDateIsoRequired(exception.endDate),
    })),
  })),
});

const deserializeCatalogSection = (snapshot: Partial<ProjectSnapshotDto>) => ({
  roles: snapshot.roles ?? [],
  taskTypes: snapshot.taskTypes ?? [],
  epicTemplates: snapshot.epicTemplates ?? [],
  resourceRates: (snapshot.resourceRates ?? []).map(entry => ({
    ...entry,
    effectiveDate: fromBusinessDateIsoRequired(entry.effectiveDate),
  })),
});

const deserializeBudgetSection = (snapshot: Partial<ProjectSnapshotDto>) => ({
  resourcePayments: (snapshot.resourcePayments ?? []).map(payment => ({
    ...payment,
    date: fromBusinessDateIsoRequired(payment.date),
  })),
  importHistory: (snapshot.importHistory ?? []).map(entry => ({
    ...entry,
    importedAt: fromIsoRequired(entry.importedAt),
    appliedRevision: Number.isInteger(entry.appliedRevision) ? entry.appliedRevision : null,
    rollbackAvailable: entry.rollbackAvailable === true,
  })),
  serviceExpenses: (snapshot.serviceExpenses ?? []).map(expense => ({
    ...expense,
    date: fromBusinessDateIsoRequired(expense.date),
  })),
});

const deserializeReportingSection = (snapshot: Partial<ProjectSnapshotDto>) => ({
  reportingPeriods: (snapshot.reportingPeriods ?? []).map(period => ({
    ...period,
    startDate: fromBusinessDateIsoRequired(period.startDate),
    endDate: fromBusinessDateIsoRequired(period.endDate),
  })),
  weeklyProfile: deserializeWeeklyReportProfile(snapshot.weeklyProfile),
  weeklyReportHistory: (snapshot.weeklyReportHistory ?? []).map(deserializeWeeklyHistoryEntry),
  weeklyReportLineConfig: (snapshot.weeklyReportLineConfig ?? []).map(item => ({ ...item })),
});

export const deserializeSnapshot = (snapshot: ProjectSnapshotDto): ProjectSnapshot => ({
  ...deserializeShellSection(snapshot),
  ...deserializeScheduleSection(snapshot),
  ...deserializeCatalogSection(snapshot),
  ...deserializeBudgetSection(snapshot),
  ...deserializeReportingSection(snapshot),
});

const deserializePeriodPlanRange = (range: PeriodPlanRangeDto): PeriodPlanRange => ({
  ...range,
  startDate: fromBusinessDateIsoRequired(range.startDate),
  endDate: fromBusinessDateIsoRequired(range.endDate),
});

const deserializePeriodPlanVersionSummary = (
  item: PeriodPlanVersionSummaryDto
): PeriodPlanVersionSummary => ({
  ...item,
  startDate: fromBusinessDateIsoRequired(item.startDate),
  endDate: fromBusinessDateIsoRequired(item.endDate),
  createdAt: fromIsoRequired(item.createdAt),
  updatedAt: fromIsoRequired(item.updatedAt),
  publishedAt: fromIso(item.publishedAt),
});

const deserializePeriodPlanVersion = (item: PeriodPlanVersionDto): PeriodPlanVersion => ({
  ...deserializePeriodPlanVersionSummary(item),
  payload: {
    ...item.payload,
    range: deserializePeriodPlanRange(item.payload.range),
    snapshot: item.payload.snapshot ? deserializeSnapshot(item.payload.snapshot) : undefined,
    manifest: item.payload.manifest ?? undefined,
  },
  markdown: item.markdown,
});

const serializeEntityPatch = <T, D, U>(
  patch: EntityPatch<T, D> | undefined,
  serializeItem: (item: T) => U
): EntityPatch<U, D> | undefined => {
  if (!patch) return undefined;
  const upsert = patch.upsert && patch.upsert.length > 0 ? patch.upsert.map(serializeItem) : undefined;
  const remove = patch.delete && patch.delete.length > 0 ? patch.delete : undefined;
  if (!upsert && !remove) return undefined;
  return {
    ...(upsert ? { upsert } : {}),
    ...(remove ? { delete: remove } : {}),
  };
};

const serializeProjectChanges = (input: ProjectChangesInput): ProjectChangesDto => ({
  write: input.write ?? { changeId: createProjectChangeId() },
  project: {
    name: input.project.name,
    startDate: toBusinessDateIso(input.project.startDate),
    ...(input.project.planningPolicy !== undefined
      ? { planningPolicy: normalizeProjectPlanningPolicy(input.project.planningPolicy) }
      : {}),
    ...(input.project.viewState !== undefined ? { viewState: input.project.viewState } : {}),
  },
  changes: {
    tasks: serializeEntityPatch(input.changes.tasks, serializeTask),
    groups: serializeEntityPatch(input.changes.groups, group => group),
    roles: serializeEntityPatch(input.changes.roles, role => role),
    taskTypes: serializeEntityPatch(input.changes.taskTypes, type => type),
    workNorms: serializeEntityPatch(input.changes.workNorms, norm => norm),
    resources: serializeEntityPatch(input.changes.resources, resource => resource),
    resourceRates: serializeEntityPatch(input.changes.resourceRates, serializeResourceRate),
    resourceLoads: serializeEntityPatch(input.changes.resourceLoads, serializeResourceLoad),
    administrativeWorkloadNorms: serializeEntityPatch(
      input.changes.administrativeWorkloadNorms,
      (norm) => ({ ...norm, effectiveDate: toBusinessDateIso(norm.effectiveDate) }),
    ),
    administrativeWorkloadFacts: serializeEntityPatch(
      input.changes.administrativeWorkloadFacts,
      (fact) => ({
        ...fact,
        date: toBusinessDateIso(fact.date),
        provenance: fact.provenance?.map((ref) => ({ ...ref })),
      }),
    ),
    resourcePayments: serializeEntityPatch(input.changes.resourcePayments, serializeResourcePayment),
    importHistory: serializeEntityPatch(input.changes.importHistory, serializeProjectImportHistoryEntry),
    serviceExpenses: serializeEntityPatch(input.changes.serviceExpenses, serializeServiceExpense),
    assignments: serializeEntityPatch(input.changes.assignments, assignment => assignment),
    resourceCalendars: serializeEntityPatch(input.changes.resourceCalendars, serializeResourceCalendar),
    reportingPeriods: serializeEntityPatch(input.changes.reportingPeriods, serializeReportingPeriod),
    epicTemplates: serializeEntityPatch(input.changes.epicTemplates, template => template),
    weeklyProfile: serializeEntityPatch(input.changes.weeklyProfile, (profile) => {
      const serialized = serializeWeeklyReportProfile(profile);
      if (!serialized) {
        throw new Error("Weekly profile serialization returned null.");
      }
      return serialized;
    }),
    weeklyReportHistory: serializeEntityPatch(input.changes.weeklyReportHistory, serializeWeeklyHistoryEntry),
    weeklyReportLineConfig: serializeEntityPatch(input.changes.weeklyReportLineConfig, item => ({ ...item })),
  },
  ...(input.importOperation
    ? {
        importOperation: input.importOperation.type === "apply"
          ? {
              ...input.importOperation,
              entry: serializeProjectImportHistoryEntry(input.importOperation.entry),
            }
          : input.importOperation,
      }
    : {}),
  ...(input.resourceOperation ? { resourceOperation: input.resourceOperation } : {}),
});

const createProjectChangeId = () => {
  const randomId = globalThis.crypto?.randomUUID?.();
  if (randomId) return randomId;
  return `change-${Date.now()}-${Math.random().toString(36).slice(2)}`;
};

export const createSavedStateCaptureId = (): string => {
  const randomId = globalThis.crypto?.randomUUID?.();
  if (randomId) return randomId;

  const bytes = new Uint8Array(16);
  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (value) => value.toString(16).padStart(2, "0"));
  return [
    hex.slice(0, 4).join(""),
    hex.slice(4, 6).join(""),
    hex.slice(6, 8).join(""),
    hex.slice(8, 10).join(""),
    hex.slice(10, 16).join(""),
  ].join("-");
};

export type ProjectWriteAcknowledgment = {
  ok: true;
  changeId: string;
  applied: boolean;
  projectRevision: number;
  viewRevision: number;
  replayed?: boolean;
};

export type ProjectWriteBaseRevisions = {
  baseProjectRevision: number;
  baseViewRevision: number;
};

export class ProjectWriteError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code = "WRITE_FAILED") {
    super(message);
    this.name = "ProjectWriteError";
    this.status = status;
    this.code = code;
  }
}

const parseProjectWriteAcknowledgment = async (
  response: Response,
  expectedChangeId: string
): Promise<ProjectWriteAcknowledgment> => {
  const payload = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  if (!response.ok) {
    const message = typeof payload?.error === "string" ? payload.error : `Write failed with status ${response.status}.`;
    const code = typeof payload?.code === "string" ? payload.code : "WRITE_FAILED";
    throw new ProjectWriteError(message, response.status, code);
  }
  return validateProjectWriteAcknowledgment(payload, response.status, expectedChangeId);
};

const validateProjectWriteAcknowledgment = (
  payload: Record<string, unknown> | null,
  status: number,
  expectedChangeId: string,
): ProjectWriteAcknowledgment => {
  if (
    payload?.ok !== true ||
    payload.changeId !== expectedChangeId ||
    typeof payload.applied !== "boolean" ||
    !Number.isInteger(payload.projectRevision) ||
    Number(payload.projectRevision) < 0 ||
    !Number.isInteger(payload.viewRevision) ||
    Number(payload.viewRevision) < 0
  ) {
    throw new ProjectWriteError("Invalid project write acknowledgment.", status, "INVALID_WRITE_ACK");
  }
  return payload as ProjectWriteAcknowledgment;
};

export type SavedStateSummary = {
  id: string;
  name: string;
  createdAt: string;
  isPinned: boolean;
  pinnedAt: string | null;
};

export type SavedStatePolicy = {
  status: "active" | "retention_pending";
  enabledAt: string | null;
  ordinaryLimit: number;
  pinnedLimit: number;
  ordinaryCount: number;
  pinnedCount: number;
  totalCount: number;
};

export type SavedStateCatalog = {
  items: SavedStateSummary[];
  policy: SavedStatePolicy;
};

export type SavedStateMutationResult = {
  item: SavedStateSummary;
  displacedItem: SavedStateSummary | null;
  deletedItem: SavedStateSummary | null;
  policy: SavedStatePolicy;
};

type SavedStateBoundaryResponse = {
  boundary: {
    code: string;
    message: string;
    details: Record<string, unknown> | null;
  };
};

export type CreateSavedStateResult = {
  item: SavedStateSummary;
  replacedItem: SavedStateSummary | null;
  policy: SavedStatePolicy;
};

export type SavedStateCapture = {
  id: string;
  projectRevision: number;
  viewRevision: number;
  capturedAt: string;
  replayed: boolean;
};

export type CreateCurrentSavedStateResult = CreateSavedStateResult & {
  capture: SavedStateCapture;
};

export class SavedStateClientError extends Error {
  status: number;
  code: string;
  details: Record<string, unknown> | null;

  constructor(
    message: string,
    status: number,
    code = "SAVED_STATE_WRITE_FAILED",
    details: Record<string, unknown> | null = null,
  ) {
    super(message);
    this.name = "SavedStateClientError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
};

export type PlanBaselineMetadata = {
  schemaVersion: "metric-baseline/v1" | "metric-baseline/v2";
  reportingMode: "legacy" | "as-reported" | "restated";
  effectiveFrom: string | null;
  reason: string;
  scopeHash: string | null;
  formulaVersion: string;
  sourceBaselineId: string | null;
  immutable: boolean;
};

export type PlanBaselineSummary = PlanBaselineMetadata & {
  id: string;
  name: string;
  createdAt: string;
};

export type ProjectSummary = {
  id: string;
  name: string;
  startDate: string | null;
  archivedAt: string | null;
  updatedAt: string | null;
};

export type CreateProjectInput = {
  id: string;
  name: string;
  startDate: Date | null;
};

export type PeriodReplanSummary = {
  id: string;
  projectId: string;
  createdAt: string;
  appliedBy: string | null;
  periodKind: string;
  periodLabel: string;
  startDate: string;
  endDate: string;
  freezeMode: string;
  freezeBoundary: string | null;
  budgetTotal: number;
  oldDeadline: string | null;
  newDeadline: string | null;
  previewHash: string | null;
  warnings: string[];
  summary: Record<string, unknown>;
  status: "applied" | "rolled_back";
  rolledBackAt: string | null;
  projectRevision?: number;
  currentProjectRevision?: number;
  terminalReceipt?: PeriodReplanTerminalReceipt;
  replayed?: boolean;
};

export type PeriodReplanTerminalReceipt = {
  version: "period-operation-v1";
  operation: "apply" | "rollback";
  operationId: string;
  idempotencyKey: string;
  requestHash: string;
  completedAt: string;
  resultingProjectRevision: number;
  resultingSnapshotHash: string;
  versionId: string;
  assignmentId: string | null;
  beforeSnapshotHash?: string;
};
export type PeriodReplanRollbackAvailability = {
  projectId: string;
  replanId: string;
  canRollback: boolean;
  reason: string | null;
  reasonCode: string | null;
  expectedProjectRevision: number;
  currentAssignmentId: string | null;
  beforeSnapshotHash: string | null;
  previousAssignmentId: string | null;
  previousDeadline: string | null;
  appliedAt: string | null;
};
export type PeriodReplanRollbackInput = {
  idempotencyKey: string;
  expectedProjectRevision: number;
  beforeSnapshotHash: string;
  expectedAssignmentId?: string | null;
};
export type PeriodReplanOperationResult = {
  projectId: string;
  replanId: string;
  terminalReceipt: PeriodReplanTerminalReceipt;
  snapshot: ProjectSnapshot;
  projectRevision: number;
  currentProjectRevision: number;
  historical: boolean;
};

export type PeriodPlanComparisonTaskDelta = {
  taskId: string;
  taskName: string;
  changeType: "added" | "removed" | "rescheduled" | "workload";
  baselineStartDate: string | null;
  baselineEndDate: string | null;
  candidateStartDate: string | null;
  candidateEndDate: string | null;
  startDeltaDays: number | null;
  endDeltaDays: number | null;
};

export type PeriodPlanApprovalPreview = {
  formulaVersion: "period-plan-comparison/v1";
  previewHash: string;
  sourceProjectRevision: number;
  baseline: {
    source: "correct_version" | "current_gantt";
    versionId: string | null;
    versionName: string | null;
    baselineId: string | null;
    approvedAt: string | null;
    effectiveFrom: string | null;
  };
  sourceStateHash: string;
  candidateStateHash: string;
  comparisonHash: string;
  comparison: {
    formulaVersion: "period-plan-comparison/v1";
    range: { id: string; kind: string; label: string; startDate: string; endDate: string };
    baselineDeadline: string | null;
    candidateDeadline: string | null;
    deadlineDeltaDays: number | null;
    baselineTaskCount: number;
    candidateTaskCount: number;
    changedTaskCount: number;
    addedTaskCount: number;
    removedTaskCount: number;
    movedEarlierCount: number;
    movedLaterCount: number;
    unchangedTaskCount: number;
    baselinePlannedCost: number;
    candidatePlannedCost: number;
    plannedCostDelta: number;
    baselineResourceCount: number;
    candidateResourceCount: number;
    affectedResourceCount: number;
    taskDeltas: PeriodPlanComparisonTaskDelta[];
  };
};

export type ApplyPeriodReplanInput = {
  baselineVersionId?: string | null;
  rangeId: string;
  periodKind: string;
  periodLabel: string;
  startDate: string;
  endDate: string;
  freezeMode: string;
  freezeBoundary: string | null;
  budgetTotal: number;
  oldDeadline: string | null;
  newDeadline: string | null;
  previewHash: string;
  warnings: string[];
  summary: Record<string, unknown>;
  manifest?: Record<string, unknown> | null;
  beforeSnapshot: ProjectSnapshot;
  afterProjectState: ProjectSnapshot;
  expectedProjectRevision?: number;
  optimizationReceipt?: PlanningOptimizationReceipt<unknown, unknown> | null;
  approval?: {
    name: string;
    reason: string;
    idempotencyKey: string;
    comparisonHash: string;
  };
};

const buildProjectUrl = (path: string, projectId?: string) => {
  if (!projectId) return `${API_URL}${path}`;
  const query = new URLSearchParams({ projectId }).toString();
  return `${API_URL}${path}?${query}`;
};

export const buildGlobalUrl = (path: string) => `${API_URL}${path}`;

export const AUTH_REQUIRED_EVENT = "gantt:auth-required";
let activeAccessSessionKey: string | null = null;
export const getActiveAccessSessionKey = () => activeAccessSessionKey;

export type AuthSession = {
  authenticated: true;
  authEnabled: boolean;
  username: string | null;
  access?: AccountAccess;
};

export class AuthRequestError extends Error {
  readonly status: number;
  readonly retryAfterSeconds: number | null;

  constructor(message: string, status: number, retryAfterSeconds: number | null = null) {
    super(message);
    this.name = "AuthRequestError";
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export const fetchWithSession = async (
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> => {
  const response = await diagnosticFetch(input, {
    ...init,
    credentials: "include",
  });
  const requestUrl = typeof input === "string" ? input : input.toString();
  if (
    response.status === 401 &&
    !requestUrl.includes("/api/auth/") &&
    typeof window !== "undefined"
  ) {
    window.dispatchEvent(new Event(AUTH_REQUIRED_EVENT));
  }
  if (response.status === 403 && typeof window !== "undefined") {
    const denial = await response.clone().json().catch(() => null);
    const projectId = new URL(requestUrl, window.location.href).searchParams.get("projectId");
    window.dispatchEvent(new CustomEvent(PROJECT_ACCESS_EVENT, { detail: { code: denial?.code, projectId, method: init?.method ?? "GET" } }));
  }
  return response;
};

const parseAuthSession = async (response: Response): Promise<AuthSession> => {
  const payload: unknown = await response.json();
  if (!payload || typeof payload !== "object") {
    throw new AuthRequestError("Сервер вернул некорректный ответ.", response.status);
  }
  const record = payload as Record<string, unknown>;
  if (
    record.authenticated !== true ||
    typeof record.authEnabled !== "boolean" ||
    !(typeof record.username === "string" || record.username === null)
  ) {
    throw new AuthRequestError("Сервер вернул некорректную сессию.", response.status);
  }
  const access = record.authEnabled ? parseClientAccess(record.access) : { kind: "full" as const };
  activeAccessSessionKey = accessSessionKey(record.username, access);
  return { authenticated: true, authEnabled: record.authEnabled, username: record.username, access };
};

export const getAuthSession = async (): Promise<AuthSession | null> => {
  const response = await fetchWithSession(buildGlobalUrl("/api/auth/session"), {
    cache: "no-store",
  });
  if (response.status === 401) { activeAccessSessionKey = null; return null; }
  if (!response.ok) {
    throw new AuthRequestError("Не удалось проверить вход.", response.status);
  }
  return parseAuthSession(response);
};

export const loginWithPassword = async (
  username: string,
  password: string,
): Promise<AuthSession> => {
  const response = await fetchWithSession(buildGlobalUrl("/api/auth/login"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  if (!response.ok) {
    const retryAfter = Number.parseInt(response.headers.get("Retry-After") || "", 10);
    const retryAfterSeconds = Number.isFinite(retryAfter) ? retryAfter : null;
    const message = response.status === 429
      ? "Слишком много попыток. Подождите и попробуйте снова."
      : response.status === 401
        ? "Неверный логин или пароль."
        : "Не удалось выполнить вход.";
    throw new AuthRequestError(message, response.status, retryAfterSeconds);
  }
  return parseAuthSession(response);
};

export const logoutFromSession = async (): Promise<void> => {
  const response = await fetchWithSession(buildGlobalUrl("/api/auth/logout"), {
    method: "POST",
  });
  if (!response.ok) {
    throw new AuthRequestError("Не удалось завершить сессию.", response.status);
  }
  activeAccessSessionKey = null;
};

export const getStorageWarningStatus = async (signal?: AbortSignal): Promise<StorageWarningStatus | null> => {
  const response = await fetchWithSession(buildGlobalUrl("/api/system/storage-warning"), { signal, cache: "no-store" });
  if (!response.ok) throw new Error("Storage check unavailable");
  const payload = await response.json();
  if (payload?.available === false) return null;
  const measurement = parseStorageMeasurement(payload);
  if (!measurement || payload.available !== true || typeof payload.low !== "boolean" || typeof payload.eligible !== "boolean"
    || payload.low !== (measurement.freeBytes < STORAGE_WARNING_THRESHOLD_BYTES) || (payload.eligible && !payload.low)) throw new Error("Invalid storage check");
  return { ...measurement, available: true, low: payload.low, eligible: payload.eligible };
};

export const claimStorageWarning = async (principal: string, signal?: AbortSignal): Promise<StorageWarningClaim | null> => {
  const response = await fetchWithSession(buildGlobalUrl("/api/system/storage-warning/claim"), {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ principal }), signal, cache: "no-store",
  });
  if (!response.ok) throw new Error("Storage warning unavailable");
  const payload = await response.json();
  if (payload?.show === false) return null;
  const measurement = parseStorageMeasurement(payload);
  if (!measurement || payload.show !== true || payload.code !== "SERVER_DISK_LOW" || measurement.principal !== principal
    || typeof payload.claimToken !== "string" || !/^[0-9a-f-]{36}$/i.test(payload.claimToken) || payload.validForMs !== STORAGE_WARNING_FRESH_MS
    || measurement.freeBytes >= STORAGE_WARNING_THRESHOLD_BYTES) throw new Error("Invalid storage warning");
  return { ...measurement, show: true, code: "SERVER_DISK_LOW", claimToken: payload.claimToken, validForMs: payload.validForMs };
};

export const releaseStorageWarning = async (principal: string, claimToken: string): Promise<void> => {
  const response = await fetchWithSession(buildGlobalUrl("/api/system/storage-warning/release"), {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ principal, claimToken }), cache: "no-store", keepalive: true,
  });
  if (!response.ok) throw new Error("Storage warning release unavailable");
};

const appendQueryParam = (url: string, key: string, value: string) => {
  const separator = url.includes("?") ? "&" : "?";
  return `${url}${separator}${encodeURIComponent(key)}=${encodeURIComponent(value)}`;
};

const METHOD_OVERRIDE_HEADER = "X-HTTP-Method-Override";
const METHOD_OVERRIDE_QUERY_PARAM = "_method";
const METHOD_OVERRIDE_RETRY_STATUSES = new Set([404, 405, 501]);

type MethodOverrideTarget = "PATCH" | "PUT" | "DELETE";

type MethodOverrideRequest = {
  method: MethodOverrideTarget;
  body?: BodyInit | null;
  headers?: HeadersInit;
};

const withMethodOverrideQuery = (url: string, method: MethodOverrideTarget) => {
  const separator = url.includes("?") ? "&" : "?";
  return `${url}${separator}${METHOD_OVERRIDE_QUERY_PARAM}=${encodeURIComponent(method)}`;
};

const withMethodOverrideHeaders = (headers: HeadersInit | undefined, method: MethodOverrideTarget) => {
  const normalizedHeaders = new Headers(headers);
  normalizedHeaders.set(METHOD_OVERRIDE_HEADER, method);
  return normalizedHeaders;
};

const shouldRetryWithMethodOverride = (response: Response) =>
  METHOD_OVERRIDE_RETRY_STATUSES.has(response.status);

const fetchWithMethodOverride = async (url: string, request: MethodOverrideRequest): Promise<Response> => {
  const { method, body } = request;
  const headers = diagnosticHeaders(request.headers);
  try {
    const response = await fetchWithSession(url, {
      method,
      headers,
      body,
    });
    if (!shouldRetryWithMethodOverride(response)) {
      return response;
    }
  } catch {
    // Fall back to POST override on transport/method-level rejection.
  }

  return fetchWithSession(withMethodOverrideQuery(url, method), {
    method: "POST",
    headers: withMethodOverrideHeaders(headers, method),
    body,
  });
};

const canUseLocalScenarioStore = () =>
  process.env.NODE_ENV === "development" && typeof window !== "undefined";

const LOCAL_SCENARIO_DRAFT_PREFIX = "Черновик · только этот браузер · ";
const getLocalScenarioDraftName = (name: string) =>
  `${LOCAL_SCENARIO_DRAFT_PREFIX}${name.startsWith(LOCAL_SCENARIO_DRAFT_PREFIX)
    ? name.slice(LOCAL_SCENARIO_DRAFT_PREFIX.length)
    : name}`;

type ScenarioStored = {
  id: string;
  name: string;
  createdAt: string;
  startDate?: string | null;
  lines: unknown[];
  catalog?: ScenarioCatalogDto | null;
  calculatedSchedule?: Scenario["calculatedSchedule"];
  planningConstraint?: Scenario["planningConstraint"];
};

const isScenarioLine = (value: unknown): value is ScenarioLine => {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.id === "string" &&
    typeof record.taskTypeId === "string" &&
    typeof record.units === "number" &&
    Number.isFinite(record.units)
  );
};

const normalizeScenarioLines = (lines: unknown): ScenarioLine[] => {
  if (!Array.isArray(lines)) return [];
  return lines.filter(isScenarioLine);
};

const getScenarioStoreKey = (projectId?: string) => {
  const resolved = typeof projectId === "string" && projectId.trim().length > 0 ? projectId.trim() : "default";
  return `gantt-bb:scenarios:${resolved}`;
};

const readScenarioStore = (projectId?: string): ScenarioStored[] => {
  if (!canUseLocalScenarioStore()) return [];
  try {
    const raw = window.localStorage.getItem(getScenarioStoreKey(projectId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ScenarioStored[]) : [];
  } catch {
    return [];
  }
};

const writeScenarioStore = (items: ScenarioStored[], projectId?: string) => {
  if (!canUseLocalScenarioStore()) return;
  window.localStorage.setItem(getScenarioStoreKey(projectId), JSON.stringify(items));
};

const summarizeScenarioStore = (items: ScenarioStored[]) =>
  items
    .slice()
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .map(item => ({ id: item.id, name: getLocalScenarioDraftName(item.name), createdAt: item.createdAt }));

export const loadProjectState = async (projectId?: string): Promise<ProjectStateBundle | null> => {
  const url = buildProjectUrl("/api/state", projectId);
  try {
    const response = await fetchWithSession(url);
    if (!response.ok) return null;
    let payload: unknown;
    try {
      payload = await response.json();
    } catch (parseError) {
      throw parseError;
    }
    const payloadRecord =
      payload && typeof payload === "object" ? (payload as Record<string, unknown>) : null;
    if (!payloadRecord?.state) return null;
    const revisionRecord =
      payloadRecord.revision && typeof payloadRecord.revision === "object"
        ? (payloadRecord.revision as Record<string, unknown>)
        : null;
    return {
      state: deserializeSnapshot(payloadRecord.state as ProjectSnapshotDto),
      viewState:
        payloadRecord.viewState && typeof payloadRecord.viewState === "object"
          ? (payloadRecord.viewState as PersistedProjectViewStateDto)
          : null,
      revision: {
        projectRevision: Number.isInteger(revisionRecord?.projectRevision)
          ? Number(revisionRecord?.projectRevision)
          : 0,
        viewRevision: Number.isInteger(revisionRecord?.viewRevision)
          ? Number(revisionRecord?.viewRevision)
          : 0,
        updatedAt: typeof revisionRecord?.updatedAt === "string" ? revisionRecord.updatedAt : null,
        viewUpdatedAt:
          typeof revisionRecord?.viewUpdatedAt === "string" ? revisionRecord.viewUpdatedAt : null,
      },
    };
  } catch (error) {
     
    console.warn("Не удалось загрузить состояние проекта.", error);
    return null;
  }
};

const parseProjectStateRevision = (value: unknown): ProjectStateBundle["revision"] | null => {
  if (!value || typeof value !== "object") return null;
  const revision = value as Record<string, unknown>;
  if (!Number.isInteger(revision.projectRevision)) return null;
  return {
    projectRevision: Number(revision.projectRevision),
    viewRevision: Number.isInteger(revision.viewRevision) ? Number(revision.viewRevision) : 0,
    updatedAt: typeof revision.updatedAt === "string" ? revision.updatedAt : null,
    viewUpdatedAt: typeof revision.viewUpdatedAt === "string" ? revision.viewUpdatedAt : null,
  };
};

const projectStateSectionsInFlight = new Map<string, Promise<ProjectStateSectionsBundle | null>>();
let projectStateStagedRequestSequence = 0;

type ProjectStateSectionsRequestOptions = {
  requestIdentity?: string;
  signal?: AbortSignal;
};

const fetchProjectStateSections = async (
  projectId: string | undefined,
  sections: ProjectStateSectionName[],
  options: ProjectStateSectionsRequestOptions = {},
): Promise<ProjectStateSectionsBundle | null> => {
  const normalizedSections = [...new Set(sections)].sort();
  if (normalizedSections.length === 0) return null;
  const url = appendQueryParam(
    buildProjectUrl("/api/state", projectId),
    "sections",
    normalizedSections.join(","),
  );
  try {
    const response = await fetchWithSession(url, { signal: options.signal });
    if (!response.ok) return null;
    const bodyStartedAt = performance.now();
    const payload = await response.json() as Record<string, unknown>;
    performance.measure("ganttbb:state-body", { start: bodyStartedAt, end: performance.now(),
      detail: { sections: normalizedSections.join(",") } });
    const revision = parseProjectStateRevision(payload.revision);
    if (!revision || !payload.sections || typeof payload.sections !== "object") return null;
    const rawSections = payload.sections as Record<string, unknown>;
    const parsedSections: ProjectStateSectionsBundle["sections"] = {};
    normalizedSections.forEach((sectionName) => {
      const rawSection = rawSections[sectionName];
      if (!rawSection || typeof rawSection !== "object") return;
      const sectionRecord = rawSection as Record<string, unknown>;
      parsedSections[sectionName] = {
        state:
          sectionRecord.state && typeof sectionRecord.state === "object"
            ? sectionRecord.state as Partial<ProjectSnapshotDto>
            : null,
        viewState:
          sectionRecord.viewState && typeof sectionRecord.viewState === "object"
            ? sectionRecord.viewState as PersistedProjectViewStateDto
            : null,
      };
    });
    return { sections: parsedSections, revision };
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return null;
    console.warn("Не удалось загрузить секции состояния проекта.", error);
    return null;
  }
};

export const loadProjectStateSections = (
  projectId: string | undefined,
  sections: ProjectStateSectionName[],
  options: ProjectStateSectionsRequestOptions = {},
): Promise<ProjectStateSectionsBundle | null> => {
  const normalizedSections = [...new Set(sections)].sort();
  const requestKey = [
    activeAccessSessionKey ?? "anonymous",
    projectId?.trim() || "default",
    normalizedSections.join(","),
    options.requestIdentity ?? "shared",
  ].join(":");
  const existing = projectStateSectionsInFlight.get(requestKey);
  if (existing) return existing;
  const request = fetchProjectStateSections(projectId, normalizedSections, options).finally(() => {
    if (projectStateSectionsInFlight.get(requestKey) === request) {
      projectStateSectionsInFlight.delete(requestKey);
    }
  });
  projectStateSectionsInFlight.set(requestKey, request);
  return request;
};

export const getProjectStateShell = (
  bundle: ProjectStateSectionsBundle | null,
): ProjectStateShell | null => {
  const state = bundle?.sections.shell?.state;
  if (!state || typeof state.projectName !== "string") return null;
  return {
    projectName: state.projectName,
    projectStartDate: typeof state.projectStartDate === "string" ? state.projectStartDate : null,
    projectRevision: bundle.revision.projectRevision,
  };
};

export const mergeProjectStateSectionBundles = (
  bundles: ProjectStateSectionsBundle[],
  requiredSections: ProjectStateSectionName[] = [...PROJECT_STATE_SECTION_NAMES],
): ProjectStateBundle | null => {
  const first = bundles[0];
  if (!first) return null;
  const hasRevisionMismatch = bundles.some((bundle) =>
    bundle.revision.projectRevision !== first.revision.projectRevision
  );
  if (hasRevisionMismatch) return null;
  const shellBundles = bundles.filter((bundle) => bundle.sections.shell);
  if (
    shellBundles.length > 1 &&
    shellBundles.some((bundle) => bundle.revision.viewRevision !== shellBundles[0].revision.viewRevision)
  ) {
    return null;
  }

  const sectionNames = new Set<ProjectStateSectionName>();
  const mergedState: Partial<ProjectSnapshotDto> = {};
  let viewState: PersistedProjectViewStateDto | null = null;
  bundles.forEach((bundle) => {
    PROJECT_STATE_SECTION_NAMES.forEach((sectionName) => {
      const section = bundle.sections[sectionName];
      if (!section?.state) return;
      sectionNames.add(sectionName);
      Object.assign(mergedState, section.state);
      if (sectionName === "shell") viewState = section.viewState ?? null;
    });
  });
  if (requiredSections.some((sectionName) => !sectionNames.has(sectionName))) return null;

  if (sectionNames.has("schedule")) {
    const fallbackViewState: Partial<PersistedProjectViewStateDto> = viewState
      ? { ...(viewState as PersistedProjectViewStateDto) }
      : {};
    if (!Object.prototype.hasOwnProperty.call(fallbackViewState, "collapsedGroupIds")) {
      fallbackViewState.collapsedGroupIds = (mergedState.groups ?? [])
        .filter((group) => group.isCollapsed)
        .map((group) => group.id)
        .sort();
    }
    if (!Object.prototype.hasOwnProperty.call(fallbackViewState, "collapsedTopLevelEpicIds")) {
      fallbackViewState.collapsedTopLevelEpicIds = (mergedState.tasksData ?? [])
        .filter((task) => task.isParent && task.level === 0 && task.isCollapsed)
        .map((task) => task.id)
        .sort();
    }
    viewState = fallbackViewState as PersistedProjectViewStateDto;
  }

  const deserializeStartedAt = performance.now();
  const state: ProjectSnapshot = {
    ...deserializeShellSection(mergedState),
    ...deserializeScheduleSection(mergedState),
    ...deserializeCatalogSection(mergedState),
    ...deserializeBudgetSection(mergedState),
    ...deserializeReportingSection(mergedState),
  };
  performance.measure("ganttbb:state-deserialize", { start: deserializeStartedAt, end: performance.now() });

  return {
    state,
    viewState,
    revision: first.revision,
  };
};

export const mergeProjectStateBackgroundBundle = (
  critical: ProjectStateBundle,
  background: ProjectStateSectionsBundle,
): ProjectStateBundle | null => {
  if (!critical.state || background.revision.projectRevision !== critical.revision.projectRevision) {
    return null;
  }
  const budget = background.sections.budget?.state;
  const reporting = background.sections.reporting?.state;
  if (!budget || !reporting) return null;
  const backgroundState = { ...budget, ...reporting };
  return {
    state: {
      ...critical.state,
      ...deserializeBudgetSection(backgroundState),
      ...deserializeReportingSection(backgroundState),
    },
    viewState: critical.viewState,
    revision: critical.revision,
  };
};

export type ProjectStateStagedLoadResult = {
  status: "ready" | "shell-error" | "critical-error" | "background-error" | "revision-error";
  critical: ProjectStateBundle | null;
  complete: ProjectStateBundle | null;
};

export type ProjectStateStagedCallbacks = {
  onShell?: (shell: ProjectStateShell, attempt: number) => void;
  onCritical?: (critical: ProjectStateBundle, attempt: number) => void;
};

export const loadProjectStateStaged = async (
  projectId?: string,
  callbacksOrOnShell?: ProjectStateStagedCallbacks | ((shell: ProjectStateShell, attempt: number) => void),
): Promise<ProjectStateStagedLoadResult> => {
  const callbacks = typeof callbacksOrOnShell === "function"
    ? { onShell: callbacksOrOnShell }
    : callbacksOrOnShell ?? {};
  let lastCritical: ProjectStateBundle | null = null;
  const stagedRequestId = ++projectStateStagedRequestSequence;
  let revisionOperation: string | undefined;
  const revisionMismatch = (attempt: number) => {
    if (!revisionOperation) revisionOperation = recordDiagnosticAction({ event: "client.action", action: "partialLoad",
      outcome: "skipped", phase: "readback", code: "REVISION_CHANGED", attempt }, projectId);
    else recordDiagnostic({ event: "client.error", action: "partialLoad", operationId: revisionOperation,
      level: "error", outcome: "error", phase: "readback", code: "REVISION_CHANGED", attempt }, projectId);
  };
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const controller = new AbortController();
    const requestIdentity = `staged-${stagedRequestId}-${attempt}`;
    const requestOptions = { requestIdentity, signal: controller.signal };
    const shellBundle = await loadProjectStateSections(projectId, ["shell"], requestOptions);
    const shell = getProjectStateShell(shellBundle);
    if (!shellBundle || !shell) {
      controller.abort();
      recordDiagnostic({ event: "client.error", action: "partialLoad", code: "SHELL_LOAD_FAILED", level: "error", outcome: "error", attempt }, projectId);
      return { status: "shell-error", critical: null, complete: null };
    }
    callbacks.onShell?.(shell, attempt);

    const criticalPromise = loadProjectStateSections(
      projectId,
      ["schedule", "catalog"],
      requestOptions,
    );
    const backgroundPromise = loadProjectStateSections(
      projectId,
      ["budget", "reporting"],
      requestOptions,
    );
    const criticalSections = await criticalPromise;
    if (!criticalSections) {
      controller.abort();
      recordDiagnostic({ event: "client.error", action: "partialLoad", code: "SECTION_LOAD_FAILED", level: "error", outcome: "error", attempt }, projectId);
      return { status: "critical-error", critical: null, complete: null };
    }
    const critical = mergeProjectStateSectionBundles(
      [shellBundle, criticalSections],
      ["shell", "schedule", "catalog"],
    );
    if (!critical) {
      controller.abort();
      revisionMismatch(attempt);
      if (attempt < 2) continue;
      return { status: "revision-error", critical: lastCritical, complete: null };
    }
    lastCritical = critical;
    callbacks.onCritical?.(critical, attempt);

    const backgroundSections = await backgroundPromise;
    if (!backgroundSections) {
      recordDiagnostic({ event: "client.error", action: "partialLoad", code: "BACKGROUND_LOAD_FAILED", level: "error", outcome: "partial", attempt }, projectId);
      return { status: "background-error", critical, complete: null };
    }
    const complete = mergeProjectStateBackgroundBundle(critical, backgroundSections);
    if (complete) {
      if (revisionOperation) recordDiagnostic({ event: "client.action", action: "partialLoad", operationId: revisionOperation,
        outcome: "success", phase: "readback", projectRevision: complete.revision.projectRevision, attempt }, projectId);
      return { status: "ready", critical, complete };
    }
    controller.abort();
    revisionMismatch(attempt);
    if (attempt < 2) continue;
    return { status: "revision-error", critical, complete: null };
  }
  return { status: "revision-error", critical: lastCritical, complete: null };
};

export const loadProjectRevision = async (projectId?: string): Promise<ProjectStateBundle["revision"] | null> => {
  try {
    const response = await fetchWithSession(buildProjectUrl("/api/state/revision", projectId));
    if (!response.ok) return null;
    const payload = await response.json() as { revision?: Partial<ProjectStateBundle["revision"]> };
    const revision = payload.revision;
    if (!revision || !Number.isInteger(revision.projectRevision)) return null;
    return {
      projectRevision: Number(revision.projectRevision),
      viewRevision: Number.isInteger(revision.viewRevision) ? Number(revision.viewRevision) : 0,
      updatedAt: typeof revision.updatedAt === "string" ? revision.updatedAt : null,
      viewUpdatedAt: typeof revision.viewUpdatedAt === "string" ? revision.viewUpdatedAt : null,
    };
  } catch {
    return null;
  }
};

export async function readManualMoveOutcome(projectId: string, id: string): Promise<"saved" | "rejected" | "closed" | "unknown"> {
  const response = await fetchWithSession(buildProjectUrl("/api/state/manual-move/" + encodeURIComponent(id), projectId), { cache: "no-store", headers: diagnosticHeaders() });
  if (!response.ok) return "unknown";
  const { outcome } = await response.json();
  return outcome === "saved" || outcome === "rejected" || outcome === "closed" ? outcome : "unknown";
}

export async function closeManualMoveAttempt(projectId: string, id: string): Promise<"saved" | "closed"> {
  const response = await fetchWithSession(buildProjectUrl("/api/state/manual-move/" + encodeURIComponent(id) + "/close",projectId),{method:"POST"});
  if (!response.ok) throw new Error("Не удалось завершить попытку.");
  const {outcome}=await response.json();
  if (outcome!=="saved" && outcome!=="closed") throw new Error("Исход попытки неизвестен.");
  return outcome;
}

async function prepareImportJson(payload: unknown) {
  const { body, contentEncoding } = await prepareCompressedJsonRequestBody(JSON.stringify(payload));
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (contentEncoding) headers["Content-Encoding"] = contentEncoding;
  return { body, headers };
}

export async function hoursDraftRequest<T>(projectId: string | undefined, method: "GET" | "PUT" | "DELETE", id?: string, body?: unknown): Promise<T> {
  const path = "/api/state/hours-drafts" + (id ? "/" + encodeURIComponent(id) : "");
  const response = await fetchWithSession(buildProjectUrl(path, projectId), {
    method, ...(method === "PUT" ? await prepareImportJson(body) : {}), cache: "no-store",
  });
  if (!response.ok) throw new Error("Не удалось открыть или сохранить личный черновик.");
  return response.json();
}

export async function previewHoursImport(input: ProjectChangesInput, projectId?: string) {
  if (input.write?.baseProjectRevision == null) throw new Error("Нет версии проекта для проверки.");
  const response = await fetchWithSession(buildProjectUrl("/api/state/import-review", projectId), {
    method: "POST", ...await prepareImportJson(serializeProjectChanges(input)),
  });
  const data = await response.json();
  if (!response.ok) throw new ProjectWriteError(data.error || "Проверка не выполнена", response.status, data.code);
  if (!data.before || !data.after || !/^[a-f0-9]{64}$/.test(data.digest) || data.revision !== input.write.baseProjectRevision + 1) {
    throw new Error("Сервер не подтвердил результат проверки.");
  }
  return { before: deserializeSnapshot(data.before), after: deserializeSnapshot(data.after),
    digest: String(data.digest), revision: Number(data.revision) };
}

export const saveProjectChanges = async (
  changes: ProjectChangesInput,
  projectId?: string,
  options?: { transportFallback?: boolean },
): Promise<ProjectWriteAcknowledgment> => {
  const url = buildProjectUrl("/api/state", projectId);
  const payload = serializeProjectChanges(changes);
  const send = options?.transportFallback === false ? fetchWithSession : fetchWithMethodOverride;
  const link = diagnosticWriteLink(projectId ?? null, payload.write.changeId);
  const action = changes.importOperation ? (changes.importOperation.type === "rollback" ? "importRollback" : "importApply")
    : changes.resourceOperation ? (changes.resourceOperation.type === "merge" ? "resourceMerge" : "resourceDelete") : "projectSave";
  const receipt = changes.importOperation?.type === "apply" ? changes.importOperation.entry.receiptSummary : undefined;
  const metadata = { ...link, action, importKind: changes.importOperation?.type === "apply" ? changes.importOperation.kind : undefined,
    appliedCount: receipt?.appliedRowCount, conflicts: receipt?.conflictRowCount,
    duplicateCount: receipt?.duplicateRowCount, blockedCount: receipt?.blockedRowCount,
    excludedCount: receipt?.excludedRowCount, removedCount: receipt?.removedRowCount,
    skippedCount: receipt ? receipt.duplicateRowCount + receipt.excludedRowCount + receipt.blockedRowCount : undefined,
    baseProjectRevision: payload.write.baseProjectRevision,
    baseViewRevision: payload.write.baseViewRevision, counts: summarizeChanges(changes.changes) };
  recordDiagnostic({ event: "autosave.started", outcome: "started", ...metadata }, projectId);
  if (changes.importOperation) recordDiagnostic({ event: "import.started", phase: "apply", outcome: "started", ...metadata }, projectId);
  try {
    const request = changes.importOperation
      ? await prepareImportJson(payload)
      : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) };
    const response = await send(url, {
      method: "PATCH",
      headers: { ...request.headers, ...(link ? { "X-Diagnostic-Operation": link.operationId } : {}) },
      body: request.body,
    });
    const acknowledgment = await parseProjectWriteAcknowledgment(response, payload.write.changeId);
    recordDiagnostic({ event: "autosave.finished", operationId: link?.operationId, attempt: link?.attempt,
      requestId: response.headers.get("X-Request-ID") ?? undefined,
      projectRevision: acknowledgment.projectRevision, viewRevision: acknowledgment.viewRevision,
      outcome: acknowledgment.replayed ? "replayed" : acknowledgment.applied ? "success" : "noop" }, projectId);
    if (changes.importOperation) recordDiagnostic({ event: "import.finished", phase: "apply", ...metadata,
      outcome: acknowledgment.replayed ? "replayed" : acknowledgment.applied ? "success" : "noop",
      projectRevision: acknowledgment.projectRevision }, projectId);
    return acknowledgment;
  } catch (error) {
    if (changes.importOperation) recordDiagnostic({ event: "import.error", phase: "apply", level: "error", ...metadata,
      outcome: error instanceof ProjectWriteError && error.status >= 400 && error.status < 500 ? "rejected" : "unknown",
      code: error instanceof ProjectWriteError ? error.code : "NETWORK_ERROR" }, projectId);
    recordDiagnostic({ event: "autosave.error", level: "error", ...metadata,
      outcome: error instanceof ProjectWriteError && error.status >= 400 && error.status < 500 ? "rejected" : "unknown",
      code: error instanceof ProjectWriteError ? error.code : "NETWORK_ERROR" }, projectId);
    throw error;
  }
};

export const loadResourceSafetyPreflight = async (
  resourceId: string,
  projectId?: string,
  targetResourceId?: string,
): Promise<ResourceSafetyPreflight> => {
  const baseUrl = buildProjectUrl(`/api/state/resource-safety/${encodeURIComponent(resourceId)}`, projectId);
  const url = targetResourceId
    ? `${baseUrl}${baseUrl.includes("?") ? "&" : "?"}targetResourceId=${encodeURIComponent(targetResourceId)}`
    : baseUrl;
  const response = await fetchWithSession(url);
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new ProjectWriteError(
      typeof payload?.error === "string" ? payload.error : "Не удалось проверить связи сотрудника.",
      response.status,
      typeof payload?.code === "string" ? payload.code : "RESOURCE_PREFLIGHT_FAILED"
    );
  }
  return response.json() as Promise<ResourceSafetyPreflight>;
};

export const saveProjectState = async (
  snapshot: ProjectSnapshot,
  viewState: PersistedProjectViewState | null = null,
  projectId?: string
): Promise<ProjectWriteAcknowledgment> => {
  const url = buildProjectUrl("/api/state", projectId);
  const changeId = createProjectChangeId();
  const response = await fetchWithMethodOverride(url, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      state: serializeSnapshot(snapshot),
      viewState,
      write: { changeId },
    }),
  });
  return parseProjectWriteAcknowledgment(response, changeId);
};

export const buildCurrentProjectWorkspaceDocument = async (
  snapshot: ProjectSnapshot,
  viewState: PersistedProjectViewState | null = null,
  projectId?: string,
): Promise<Record<string, unknown>> => {
  const response = await fetchWithSession(buildProjectUrl("/api/state/workspace", projectId));
  if (!response.ok) {
    throw new ProjectWriteError(
      await readApiErrorMessage(response, "Не удалось подготовить локальную копию проекта."),
      response.status,
      "PROJECT_WORKSPACE_EXPORT_FAILED",
    );
  }
  const payload = await response.json();
  if (!payload || typeof payload !== "object" || payload.version !== 3) {
    throw new ProjectWriteError(
      "Не удалось подготовить локальную копию: backend вернул неполный workspace.",
      response.status,
      "PROJECT_WORKSPACE_EXPORT_INVALID",
    );
  }
  return {
    ...payload,
    state: serializeSnapshot(snapshot),
    viewState,
  };
};

export const listProjects = async (): Promise<ProjectSummary[]> => {
  try {
    const response = await fetchWithSession(buildGlobalUrl("/api/projects"));
    if (!response.ok) return [];
    const payload = await response.json();
    return Array.isArray(payload?.items) ? (payload.items as ProjectSummary[]) : [];
  } catch (error) {
     
    console.warn("Не удалось загрузить список проектов.", error);
    return [];
  }
};

export const createProject = async (input: CreateProjectInput): Promise<ProjectSummary | null> => {
  try {
    const response = await fetchWithSession(buildGlobalUrl("/api/projects"), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        id: input.id,
        name: input.name,
        startDate: toBusinessDateIso(input.startDate),
      }),
    });
    if (!response.ok) return null;
    const payload = await response.json();
    return (payload?.item as ProjectSummary) ?? null;
  } catch (error) {
     
    console.warn("Не удалось создать проект.", error);
    return null;
  }
};

export const setProjectArchived = async (
  id: string,
  archived: boolean
): Promise<ProjectSummary | null> => {
  try {
    const url = buildGlobalUrl(`/api/projects/${encodeURIComponent(id)}`);
    const response = await fetchWithMethodOverride(url, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ archived }),
    });
    if (!response.ok) return null;
    const payload = await response.json();
    return (payload?.item as ProjectSummary) ?? null;
  } catch (error) {
     
    console.warn("Не удалось обновить статус проекта.", error);
    return null;
  }
};

export const deleteProject = async (id: string): Promise<boolean> => {
  try {
    const url = buildGlobalUrl(`/api/projects/${encodeURIComponent(id)}`);
    const response = await fetchWithMethodOverride(url, { method: "DELETE" });
    return response.ok;
  } catch (error) {
     
    console.warn("Не удалось удалить проект.", error);
    return false;
  }
};

export const fetchCrossProjectWorkload = async (
  from: string,
  to: string,
): Promise<unknown> => {
  try {
    const params = new URLSearchParams({ from, to });
    const response = await fetchWithSession(buildGlobalUrl(`/api/cross-workload?${params.toString()}`));
    if (!response.ok) return null;
    return await response.json();
  } catch (error) {
    console.warn("Не удалось загрузить кросс-проектную загрузку.", error);
    return null;
  }
};

const EMPTY_SAVED_STATE_POLICY: SavedStatePolicy = {
  status: "retention_pending",
  enabledAt: null,
  ordinaryLimit: 20,
  pinnedLimit: 10,
  ordinaryCount: 0,
  pinnedCount: 0,
  totalCount: 0,
};

const readSavedStateResponse = async <T>(
  response: Response,
  fallbackMessage: string,
): Promise<T> => {
  const payload = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  if (!response.ok) {
    const message = typeof payload?.error === "string" ? payload.error : fallbackMessage;
    const code = typeof payload?.code === "string" ? payload.code : "SAVED_STATE_WRITE_FAILED";
    const details = payload?.details && typeof payload.details === "object"
      ? payload.details as Record<string, unknown>
      : null;
    throw new SavedStateClientError(message, response.status, code, details);
  }
  if (!payload) {
    throw new SavedStateClientError(
      "Сервер вернул пустой ответ.",
      response.status,
      "SAVED_STATE_INVALID_RESPONSE",
    );
  }
  return payload as T;
};

const normalizeSavedStatePolicy = (policy: Partial<SavedStatePolicy> | null | undefined): SavedStatePolicy => ({
  ...EMPTY_SAVED_STATE_POLICY,
  ...(policy || {}),
});

const isSavedStateSummaryPayload = (value: unknown): value is SavedStateSummary => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const item = value as Partial<SavedStateSummary>;
  return (
    typeof item.id === "string" &&
    typeof item.name === "string" &&
    typeof item.createdAt === "string" &&
    typeof item.isPinned === "boolean" &&
    (typeof item.pinnedAt === "string" || item.pinnedAt === null)
  );
};

const isSavedStatePolicyPayload = (value: unknown): value is SavedStatePolicy => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const policy = value as Partial<SavedStatePolicy>;
  return (
    (policy.status === "active" || policy.status === "retention_pending") &&
    (typeof policy.enabledAt === "string" || policy.enabledAt === null) &&
    [
      policy.ordinaryLimit,
      policy.pinnedLimit,
      policy.ordinaryCount,
      policy.pinnedCount,
      policy.totalCount,
    ].every(count => Number.isInteger(count) && Number(count) >= 0)
  );
};

export const listSavedStates = async (projectId?: string): Promise<SavedStateCatalog> => {
  try {
    const response = await fetchWithSession(buildProjectUrl("/api/saves", projectId));
    const payload = await readSavedStateResponse<Partial<SavedStateCatalog>>(
      response,
      "Не удалось загрузить список сохранений.",
    );
    return {
      items: Array.isArray(payload.items) ? payload.items : [],
      policy: normalizeSavedStatePolicy(payload.policy),
    };
  } catch (error) {
    if (error instanceof SavedStateClientError) throw error;
    throw new SavedStateClientError(
      "Не удалось загрузить список сохранений.",
      0,
      "SAVED_STATE_NETWORK_ERROR",
    );
  }
};

const isSavedStateCapturePayload = (
  value: unknown,
  expectedCaptureId: string,
  expectedProjectRevision: number,
): value is SavedStateCapture => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const capture = value as Partial<SavedStateCapture>;
  return (
    capture.id === expectedCaptureId &&
    capture.projectRevision === expectedProjectRevision &&
    Number.isInteger(capture.projectRevision) &&
    Number(capture.projectRevision) >= 0 &&
    Number.isInteger(capture.viewRevision) &&
    Number(capture.viewRevision) >= 0 &&
    typeof capture.capturedAt === "string" &&
    Number.isFinite(Date.parse(capture.capturedAt)) &&
    typeof capture.replayed === "boolean"
  );
};

export const createCurrentSavedState = async ({
  name,
  captureId,
  expectedProjectRevision,
  projectId,
}: {
  name: string;
  captureId: string;
  expectedProjectRevision: number;
  projectId?: string;
}): Promise<CreateCurrentSavedStateResult> => {
  try {
    const response = await fetchWithSession(buildProjectUrl("/api/saves", projectId), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        captureId,
        expectedProjectRevision,
      }),
    });
    const payload = await readSavedStateResponse<CreateCurrentSavedStateResult>(
      response,
      "Не удалось сохранить состояние проекта.",
    );
    if (
      !isSavedStateSummaryPayload(payload.item) ||
      !(payload.replacedItem === null || isSavedStateSummaryPayload(payload.replacedItem)) ||
      !isSavedStatePolicyPayload(payload.policy) ||
      !isSavedStateCapturePayload(payload.capture, captureId, expectedProjectRevision)
    ) {
      throw new SavedStateClientError(
        "Сервер вернул неполный результат сохранения.",
        response.status,
        "SAVED_STATE_INVALID_RESPONSE",
      );
    }
    return {
      ...payload,
      policy: normalizeSavedStatePolicy(payload.policy),
    };
  } catch (error) {
    if (error instanceof SavedStateClientError) throw error;
    throw new SavedStateClientError(
      "Не удалось сохранить состояние проекта.",
      0,
      "SAVED_STATE_NETWORK_ERROR",
    );
  }
};

export const setSavedStatePin = async (
  id: string,
  pinned: boolean,
  projectId?: string,
  options: {
    replaceOldestPinned?: boolean;
    expectedOldestPinnedId?: string;
    deleteOldestOrdinary?: boolean;
    expectedDeleteId?: string;
  } = {},
): Promise<SavedStateMutationResult> => {
  try {
    const response = await fetchWithSession(
      buildProjectUrl(`/api/saves/${encodeURIComponent(id)}/pin`, projectId),
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pinned, ...options }),
      },
    );
    const payload = await readSavedStateResponse<SavedStateMutationResult | SavedStateBoundaryResponse>(
      response,
      "Не удалось изменить закрепление сохранения.",
    );
    if ("boundary" in payload) {
      throw new SavedStateClientError(
        payload.boundary.message,
        response.status,
        payload.boundary.code,
        payload.boundary.details,
      );
    }
    return { ...payload, policy: normalizeSavedStatePolicy(payload.policy) };
  } catch (error) {
    if (error instanceof SavedStateClientError) throw error;
    throw new SavedStateClientError(
      "Не удалось изменить закрепление сохранения.",
      0,
      "SAVED_STATE_NETWORK_ERROR",
    );
  }
};

export const deleteSavedState = async (
  id: string,
  projectId?: string,
): Promise<{ deletedItem: SavedStateSummary; policy: SavedStatePolicy }> => {
  try {
    const response = await fetchWithSession(
      buildProjectUrl(`/api/saves/${encodeURIComponent(id)}`, projectId),
      { method: "DELETE" },
    );
    const payload = await readSavedStateResponse<{
      deletedItem: SavedStateSummary;
      policy: SavedStatePolicy;
    }>(response, "Не удалось удалить сохранение.");
    return { ...payload, policy: normalizeSavedStatePolicy(payload.policy) };
  } catch (error) {
    if (error instanceof SavedStateClientError) throw error;
    throw new SavedStateClientError(
      "Не удалось удалить сохранение.",
      0,
      "SAVED_STATE_NETWORK_ERROR",
    );
  }
};

const isSavedWorkspacePayload = (value: unknown): value is Record<string, unknown> => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  if (
    (record.version === 2 || record.version === 3) &&
    record.state !== null &&
    typeof record.state === "object" &&
    !Array.isArray(record.state)
  ) {
    return true;
  }
  return (
    typeof record.projectName === "string" &&
    (Array.isArray(record.tasksData) || Array.isArray(record.groups))
  );
};

export const buildSavedStateDownloadUrl = (id: string, projectId?: string): string =>
  buildProjectUrl(`/api/saves/${encodeURIComponent(id)}/download`, projectId);

export const preflightSavedStateDownload = async (
  id: string,
  projectId?: string,
): Promise<void> => {
  try {
    const response = await fetchWithSession(buildSavedStateDownloadUrl(id, projectId), {
      method: "HEAD",
    });
    if (response.ok) return;
    const payload = (await response.json().catch(() => null)) as Record<string, unknown> | null;
    const responseCode = response.headers.get("x-saved-state-error-code");
    throw new SavedStateClientError(
      typeof payload?.error === "string"
        ? payload.error
        : response.status === 404
          ? "Сохранение не найдено. Обновите список и повторите попытку."
          : "Не удалось подготовить скачивание сохранения.",
      response.status,
      typeof payload?.code === "string"
        ? payload.code
        : responseCode || "SAVED_STATE_DOWNLOAD_FAILED",
    );
  } catch (error) {
    if (error instanceof SavedStateClientError) throw error;
    throw new SavedStateClientError(
      "Не удалось подготовить скачивание сохранения.",
      0,
      "SAVED_STATE_NETWORK_ERROR",
    );
  }
};

export const loadSavedState = async (id: string, projectId?: string): Promise<unknown> => {
  try {
    const response = await fetchWithSession(
      buildProjectUrl(`/api/saves/${encodeURIComponent(id)}/workspace`, projectId),
    );
    if (!response.ok) {
      const payload = (await response.json().catch(() => null)) as Record<string, unknown> | null;
      throw new SavedStateClientError(
        typeof payload?.error === "string" ? payload.error : "Не удалось загрузить сохранение.",
        response.status,
        typeof payload?.code === "string" ? payload.code : "SAVED_STATE_WRITE_FAILED",
        payload?.details && typeof payload.details === "object"
          ? payload.details as Record<string, unknown>
          : null,
      );
    }
    const text = await response.text();
    let savedState: unknown;
    try {
      savedState = JSON.parse(text);
    } catch {
      throw new SavedStateClientError(
        "Сохранение повреждено и не может быть загружено.",
        response.status,
        "SAVED_STATE_PAYLOAD_INVALID",
      );
    }
    if (!isSavedWorkspacePayload(savedState)) {
      throw new SavedStateClientError(
        "Сервер вернул некорректное сохранение.",
        response.status,
        "SAVED_STATE_INVALID_RESPONSE",
      );
    }
    return savedState;
  } catch (error) {
    if (error instanceof SavedStateClientError) throw error;
    throw new SavedStateClientError(
      "Не удалось загрузить сохранение.",
      0,
      "SAVED_STATE_NETWORK_ERROR",
    );
  }
};

const readApiErrorMessage = async (response: Response, fallbackMessage: string): Promise<string> => {
  const contentType = response.headers.get("content-type") || "";
  if (!contentType.toLowerCase().includes("application/json")) {
    return fallbackMessage;
  }
  try {
    const payload = await response.json();
    const errorMessage =
      payload &&
      typeof payload === "object" &&
      "error" in payload &&
      typeof payload.error === "string"
        ? payload.error.trim()
        : "";
    return errorMessage || fallbackMessage;
  } catch (error) {
     
    console.warn("Не удалось прочитать сообщение об ошибке restore-workspace.", error);
    return fallbackMessage;
  }
};

export const restoreProjectWorkspace = async (
  payload: unknown,
  projectId?: string,
  operationId?: string,
): Promise<RestoreProjectWorkspaceResult> => {
  const fallbackMessage = "Не удалось восстановить workspace проекта.";
  try {
    const response = await fetchWithSession(buildProjectUrl("/api/state/restore-workspace", projectId), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(operationId ? { "X-Diagnostic-Operation": operationId } : {}),
      },
      body: JSON.stringify({ payload }),
    });
    if (!response.ok) {
      return {
        ok: false,
        error: await readApiErrorMessage(response, fallbackMessage),
      };
    }
    const result = await response.json();
    return {
      ok: true,
      rateNormalizations: Array.isArray(result?.rateNormalizations) ? result.rateNormalizations : [],
    };
  } catch (error) {
     
    console.warn("Не удалось восстановить workspace проекта.", error);
    return {
      ok: false,
      error: `${fallbackMessage} Проверьте доступность backend и повторите попытку.`,
    };
  }
};

const JSON_REQUEST_GZIP_THRESHOLD_BYTES = 512 * 1024;

export const prepareCompressedJsonRequestBody = async (text: string): Promise<{
  body: BodyInit;
  contentEncoding: "gzip" | null;
}> => {
  const sourceBody = new Blob([text], { type: "application/json" });
  if (
    sourceBody.size < JSON_REQUEST_GZIP_THRESHOLD_BYTES ||
    typeof CompressionStream === "undefined"
  ) {
    return { body: text, contentEncoding: null };
  }

  try {
    const compressedStream = sourceBody.stream().pipeThrough(new CompressionStream("gzip"));
    const compressedBody = await new Response(compressedStream).arrayBuffer();
    if (compressedBody.byteLength >= sourceBody.size) {
      return { body: text, contentEncoding: null };
    }
    return {
      body: compressedBody,
      contentEncoding: "gzip",
    };
  } catch (error) {
    console.warn("Не удалось сжать JSON-запрос; используется исходное содержимое.", error);
    return { body: text, contentEncoding: null };
  }
};

const requestProjectWorkspaceImport = async ({
  text,
  mode,
  sourceHash,
  projectId,
  parentOperationId,
}: {
  parentOperationId?: string;
  text: string;
  mode: "preflight" | "apply";
  sourceHash?: string;
  projectId?: string;
}): Promise<WorkspaceImportPreflightResult> => {
  const fallbackMessage = mode === "preflight"
    ? "Не удалось проверить файл workspace."
    : "Не удалось импортировать workspace.";
  const operationId = parentOperationId ?? recordDiagnosticAction({ event: "import.started", action: mode === "apply" ? "fileApply" : "fileCheck", phase: mode, outcome: "started" }, projectId);
  let diagnosticOutcome = "unknown";
  try {
    const requestBody = await prepareCompressedJsonRequestBody(text);
    const headers = new Headers({
      "Content-Type": "application/json",
      "X-Workspace-Import-Mode": mode,
    });
    if (sourceHash) headers.set("X-Workspace-Source-Sha256", sourceHash);
    if (requestBody.contentEncoding) headers.set("Content-Encoding", requestBody.contentEncoding);
    if (operationId) headers.set("X-Diagnostic-Operation", operationId);
    const response = await fetchWithSession(buildProjectUrl("/api/workspace-import", projectId), {
      method: "POST",
      headers,
      body: requestBody.body,
    });
    if (!response.ok) {
      diagnosticOutcome = response.status < 500 ? "rejected" : "unknown";
      return { ok: false, error: await readApiErrorMessage(response, fallbackMessage) };
    }
    const payload = await response.json();
    if (
      !payload ||
      typeof payload.sourceHash !== "string" ||
      typeof payload.sizeBytes !== "number" ||
      !payload.manifest ||
      typeof payload.manifest !== "object"
    ) {
      return { ok: false, error: `${fallbackMessage} Backend вернул неполный manifest.` };
    }
    diagnosticOutcome = "success";
    return {
      ok: true,
      sourceHash: payload.sourceHash,
      sizeBytes: payload.sizeBytes,
      manifest: {
        ...(payload.manifest as WorkspaceImportManifest),
        rateNormalizations: Array.isArray(payload.manifest.rateNormalizations)
          ? payload.manifest.rateNormalizations
          : [],
      },
    };
  } catch (error) {
    console.warn("Не удалось выполнить workspace import.", error);
    return { ok: false, error: `${fallbackMessage} Проверьте доступность backend и повторите попытку.` };
  } finally {
    recordDiagnostic({ event: diagnosticOutcome === "success" ? "import.finished" : "import.error", phase: mode, operationId,
      outcome: diagnosticOutcome, level: diagnosticOutcome === "success" ? "info" : "warn" }, projectId);
  }
};

export const preflightProjectWorkspaceText = (text: string, projectId?: string) =>
  requestProjectWorkspaceImport({ text, mode: "preflight", projectId });

export const applyPreflightedProjectWorkspaceText = (
  text: string,
  sourceHash: string,
  projectId?: string,
  parentOperationId?: string,
) => requestProjectWorkspaceImport({ text, mode: "apply", sourceHash, projectId, parentOperationId });

export const loadSavedWorkspaceDocument = async (
  id: string,
  projectId?: string
): Promise<ProjectWorkspaceDocument | ProjectSnapshot | null> => {
  const payload = await loadSavedState(id, projectId);
  if (!payload) return null;
  const workspace = deserializeProjectWorkspaceDocument(payload);
  if (workspace) return workspace;
  if (payload && typeof payload === "object" && "state" in (payload as Record<string, unknown>)) {
    const legacyWrapped = payload as { state?: ProjectSnapshotDto };
    if (legacyWrapped.state) {
      return deserializeSnapshot(legacyWrapped.state);
    }
  }
  return deserializeSnapshot(payload as ProjectSnapshotDto);
};

// ============ Plan Baselines (Plan-vs-Fact) ============

export const listPlanBaselines = async (projectId?: string): Promise<PlanBaselineSummary[]> => {
  try {
    const response = await fetchWithSession(buildProjectUrl("/api/plans", projectId));
    if (!response.ok) return [];
    const payload = await response.json();
    return Array.isArray(payload?.items) ? payload.items : [];
  } catch (error) {
     
    console.warn("Не удалось загрузить список планов.", error);
    return [];
  }
};

export const createPlanBaseline = async (
  name: string,
  snapshot: ProjectSnapshot,
  projectId?: string,
  metadata?: Partial<Pick<PlanBaselineMetadata, "reportingMode" | "effectiveFrom" | "reason" | "sourceBaselineId">>,
): Promise<PlanBaselineSummary | null> => {
  try {
    const url = buildProjectUrl("/api/plans", projectId);
    const response = await fetchWithSession(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name, state: serializeSnapshot(snapshot), metadata }),
    });
    if (!response.ok) return null;
    const payload = await response.json();
    return payload?.item ?? null;
  } catch (error) {
     
    console.warn("Не удалось сохранить план.", error);
    return null;
  }
};

export const loadPlanBaseline = async (id: string, projectId?: string): Promise<ProjectSnapshot | null> => {
  try {
    const response = await fetchWithSession(buildProjectUrl(`/api/plans/${id}`, projectId));
    if (!response.ok) return null;
    const payload = await response.json();
    if (!payload?.state) return null;
    return deserializeSnapshot(payload.state as ProjectSnapshotDto);
  } catch (error) {
     
    console.warn("Не удалось загрузить план.", error);
    return null;
  }
};

export const deletePlanBaseline = async (id: string, projectId?: string): Promise<boolean> => {
  try {
    const response = await fetchWithSession(buildProjectUrl(`/api/plans/${id}`, projectId), { method: "DELETE" });
    return response.ok;
  } catch (error) {
     
    console.warn("Не удалось удалить план.", error);
    return false;
  }
};

// ============ Period Plan Versions ============

export const listPeriodPlanVersions = async (
  kind?: PeriodPlanKind,
  projectId?: string
): Promise<PeriodPlanVersionSummary[]> => {
  try {
    const url = buildProjectUrl(`/api/period-plans`, projectId);
    const response = await fetchWithSession(kind ? `${url}${url.includes("?") ? "&" : "?"}kind=${encodeURIComponent(kind)}` : url);
    if (!response.ok) return [];
    const payload = await response.json();
    return Array.isArray(payload?.items)
      ? (payload.items as PeriodPlanVersionSummaryDto[]).map(deserializePeriodPlanVersionSummary)
      : [];
  } catch (error) {
    console.warn("Не удалось загрузить версии планов команды.", error);
    return [];
  }
};

export const createPeriodPlanSnapshotVersion = async (
  input: {
    kind: PeriodPlanKind;
    rangeId: string;
    label: string;
    startDate: string;
    endDate: string;
    baselineVersionId?: string | null;
    snapshot?: ProjectSnapshot;
    source?: "manual_snapshot" | "scenario_snapshot";
    versionKind?: string;
    manifest?: Record<string, unknown> | null;
  },
  projectId?: string
): Promise<PeriodPlanVersion | null> => {
  try {
    const { snapshot, ...rest } = input;
    const response = await fetchWithSession(buildProjectUrl("/api/period-plans/snapshot", projectId), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        ...rest,
        snapshot: snapshot ? serializeSnapshot(snapshot) : undefined,
      }),
    });
    if (!response.ok) return null;
    const payload = await response.json();
    return payload?.item ? deserializePeriodPlanVersion(payload.item as PeriodPlanVersionDto) : null;
  } catch (error) {
    console.warn("Не удалось сохранить версию текущего плана.", error);
    return null;
  }
};

export type CommitScenarioTransferPlanResult = {
  acknowledgment: ProjectWriteAcknowledgment;
  item: PeriodPlanVersion;
  baseline: PlanBaselineSummary;
};

export const commitScenarioTransferPlan = async (
  input: {
    kind: PeriodPlanKind;
    rangeId: string;
    label: string;
    startDate: string;
    endDate: string;
    snapshot: ProjectSnapshot;
    baselineName: string;
    manifest?: Record<string, unknown> | null;
  },
  revisions: ProjectWriteBaseRevisions,
  projectId?: string,
): Promise<CommitScenarioTransferPlanResult> => {
  const changeId = createProjectChangeId();
  const response = await fetchWithSession(buildProjectUrl("/api/period-plans/scenario-transfer", projectId), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      ...input,
      source: "scenario_snapshot",
      versionKind: "scenario",
      snapshot: serializeSnapshot(input.snapshot),
      write: {
        changeId,
        baseProjectRevision: revisions.baseProjectRevision,
        baseViewRevision: revisions.baseViewRevision,
      },
    }),
  });
  const payload = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  if (!response.ok) {
    throw new ProjectWriteError(
      typeof payload?.error === "string" ? payload.error : `Write failed with status ${response.status}.`,
      response.status,
      typeof payload?.code === "string" ? payload.code : "SCENARIO_TRANSFER_FAILED",
    );
  }
  const acknowledgmentPayload = payload?.acknowledgment;
  const itemPayload = payload?.item;
  const baselinePayload = payload?.baseline;
  if (
    !acknowledgmentPayload ||
    typeof acknowledgmentPayload !== "object" ||
    !itemPayload ||
    typeof itemPayload !== "object" ||
    !baselinePayload ||
    typeof baselinePayload !== "object"
  ) {
    throw new ProjectWriteError("Invalid scenario transfer response.", response.status, "INVALID_SCENARIO_TRANSFER_ACK");
  }
  const acknowledgment = validateProjectWriteAcknowledgment(
    acknowledgmentPayload as Record<string, unknown>,
    response.status,
    changeId,
  );
  if (!acknowledgment.applied) {
    throw new ProjectWriteError(
      "Scenario transfer was not applied.",
      response.status,
      "INVALID_SCENARIO_TRANSFER_ACK",
    );
  }
  return {
    acknowledgment,
    item: deserializePeriodPlanVersion(itemPayload as PeriodPlanVersionDto),
    baseline: baselinePayload as PlanBaselineSummary,
  };
};

export const generatePeriodPlanVersion = async (
  input: { kind: PeriodPlanKind; periodId?: string; dayDate?: string },
  projectId?: string
): Promise<PeriodPlanVersion | null> => {
  try {
    const response = await fetchWithSession(buildProjectUrl("/api/period-plans/generate", projectId), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(input),
    });
    if (!response.ok) return null;
    const payload = await response.json();
    return payload?.item ? deserializePeriodPlanVersion(payload.item as PeriodPlanVersionDto) : null;
  } catch (error) {
    console.warn("Не удалось сгенерировать план команды.", error);
    return null;
  }
};

export const loadPeriodPlanVersion = async (id: string, projectId?: string): Promise<PeriodPlanVersion | null> => {
  try {
    const response = await fetchWithSession(buildProjectUrl(`/api/period-plans/${id}`, projectId));
    if (!response.ok) return null;
    const payload = await response.json();
    return payload?.item ? deserializePeriodPlanVersion(payload.item as PeriodPlanVersionDto) : null;
  } catch (error) {
    console.warn("Не удалось загрузить план команды.", error);
    return null;
  }
};

export const publishPeriodPlanVersion = async (id: string, projectId?: string): Promise<PeriodPlanVersion | null> => {
  try {
    const response = await fetchWithSession(buildProjectUrl(`/api/period-plans/${id}/publish`, projectId), {
      method: "POST",
    });
    if (!response.ok) return null;
    const payload = await response.json();
    return payload?.item ? deserializePeriodPlanVersion(payload.item as PeriodPlanVersionDto) : null;
  } catch (error) {
    console.warn("Не удалось опубликовать план команды.", error);
    return null;
  }
};

export const deletePeriodPlanVersion = async (id: string, projectId?: string): Promise<boolean> => {
  try {
    const response = await fetchWithSession(buildProjectUrl(`/api/period-plans/${id}`, projectId), {
      method: "DELETE",
    });
    return response.ok;
  } catch (error) {
    console.warn("Не удалось удалить план команды.", error);
    return false;
  }
};

// ============ PM Plan Governance / KPI ============

export type PmPlanMutationResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

const readPmPlanError = (response: Response, fallback: string) =>
  readApiErrorMessage(response, fallback);

export const listPmPlanVersions = async (
  scopeKind: PmPlanScopeKind,
  scopeKey: string,
  projectId?: string,
): Promise<PmPlanVersion[]> => {
  const url = buildProjectUrl("/api/pm-plans", projectId);
  const separator = url.includes("?") ? "&" : "?";
  const response = await fetchWithSession(
    `${url}${separator}scopeKind=${encodeURIComponent(scopeKind)}&scopeKey=${encodeURIComponent(scopeKey)}`
  );
  if (!response.ok) return [];
  const payload = await response.json();
  return Array.isArray(payload?.items) ? payload.items as PmPlanVersion[] : [];
};

export const loadPmPlanCostBreakdown = async (
  id: string,
  projectId?: string,
): Promise<PmPlanCostBreakdownResponse | null> => {
  const response = await fetchWithSession(buildProjectUrl(`/api/pm-plans/${id}/breakdown`, projectId));
  if (!response.ok) return null;
  const payload = await response.json() as { item?: PmPlanCostBreakdownResponse };
  return payload.item || null;
};

export const createPmPlanDraft = async (
  input: {
    scopeKind: PmPlanScopeKind;
    scopeKey: string;
    name: string;
    rangeStart?: string | null;
    rangeEnd?: string | null;
    reason?: string;
    effectiveFrom?: string | null;
  },
  projectId?: string,
): Promise<PmPlanMutationResult<PmPlanVersion>> => {
  const response = await fetchWithSession(buildProjectUrl("/api/pm-plans/draft", projectId), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!response.ok) return { ok: false, error: await readPmPlanError(response, "Не удалось создать черновик.") };
  const payload = await response.json();
  return { ok: true, value: payload.item as PmPlanVersion };
};

export const previewManualPmPlan = async (
  input: ManualPmPlanRequest,
  projectId?: string,
): Promise<ManualPmPlanReview> => {
  const response = await fetchWithSession(buildProjectUrl("/api/pm-plans/manual-preview", projectId), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!response.ok) {
    throw new Error(await readPmPlanError(response, "Не удалось проверить ручной план."));
  }
  const payload = await response.json() as { item: ManualPmPlanReview };
  return payload.item;
};

export const approveManualPmPlan = async (
  input: ManualPmPlanRequest & { validationHash: string; idempotencyKey: string },
  projectId?: string,
): Promise<{ item: PmPlanVersion; review: ManualPmPlanReview; replayed: boolean }> => {
  const response = await fetchWithSession(buildProjectUrl("/api/pm-plans/manual-approve", projectId), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!response.ok) {
    throw new Error(await readPmPlanError(response, "Не удалось зафиксировать ручной план."));
  }
  return response.json() as Promise<{
    item: PmPlanVersion;
    review: ManualPmPlanReview;
    replayed: boolean;
  }>;
};

const mutatePmPlanVersion = async (
  id: string,
  action: "approve" | "correct",
  input: { reason: string; effectiveFrom?: string | null },
  projectId?: string,
): Promise<PmPlanMutationResult<PmPlanVersion>> => {
  const response = await fetchWithSession(buildProjectUrl(`/api/pm-plans/${id}/${action}`, projectId), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!response.ok) {
    return { ok: false, error: await readPmPlanError(response, "Не удалось изменить версию плана.") };
  }
  const payload = await response.json();
  return { ok: true, value: payload.item as PmPlanVersion };
};

export const approvePmPlanVersion = (
  id: string,
  input: { reason: string; effectiveFrom?: string | null },
  projectId?: string,
) => mutatePmPlanVersion(id, "approve", input, projectId);

export const selectCorrectPmPlanVersion = (
  id: string,
  input: { reason: string; effectiveFrom?: string | null },
  projectId?: string,
) => mutatePmPlanVersion(id, "correct", input, projectId);

export const deletePmPlanVersion = async (
  id: string,
  confirmationName: string,
  projectId?: string,
): Promise<PmPlanMutationResult<{ action: "deleted" | "archived"; backupId: string }>> => {
  const response = await fetchWithSession(buildProjectUrl(`/api/pm-plans/${id}`, projectId), {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ confirmed: true, confirmationName }),
  });
  if (!response.ok) {
    return { ok: false, error: await readPmPlanError(response, "Не удалось удалить версию плана.") };
  }
  const payload = await response.json();
  return { ok: true, value: { action: payload.action, backupId: payload.backupId } };
};

export const loadPmKpi = async (
  input: {
    scopeKind: PmPlanScopeKind;
    scopeKey: string;
    cutoff?: string;
    mode?: "as-reported" | "restated";
    asReportedAt?: string;
  },
  projectId?: string,
): Promise<PmKpiResponse | null> => {
  const url = buildProjectUrl("/api/pm-plans/kpi", projectId);
  const params = new URLSearchParams({ scopeKind: input.scopeKind, scopeKey: input.scopeKey });
  if (input.cutoff) params.set("cutoff", input.cutoff);
  if (input.mode) params.set("mode", input.mode);
  if (input.asReportedAt) params.set("asReportedAt", input.asReportedAt);
  const response = await fetchWithSession(`${url}${url.includes("?") ? "&" : "?"}${params.toString()}`);
  if (!response.ok) return null;
  return await response.json() as PmKpiResponse;
};

// ============ Period Replans ============

export class PeriodReplanClientError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code = "PERIOD_REPLAN_FAILED") {
    super(message);
    this.name = "PeriodReplanClientError";
    this.status = status;
    this.code = code;
  }
}

const periodRollbackMessage = (code: string | null | undefined, fallback: string): string => {
  const messages: Record<string, string> = {
    PERIOD_REPLAN_ROLLBACK_STALE: "После применения проект изменился. Новые данные сохранены; отмена недоступна.",
    PERIOD_REPLAN_ROLLBACK_NOT_LATEST: "Можно отменить только последнее применение плана.",
    PERIOD_REPLAN_ROLLBACK_SNAPSHOT_INVALID: "Снимок для возврата повреждён. Проект не изменён.",
    PERIOD_REPLAN_ROLLBACK_UNVERIFIED: "Сохранённый снимок для возврата не прошёл проверку. Проект не изменён.",
    PERIOD_REPLAN_ROLLBACK_VERSION_MISSING: "Предыдущая версия плана недоступна. Проект не изменён.",
    PERIOD_REPLAN_ROLLBACK_REQUEST_REQUIRED: "Подтверждение отмены устарело. Закройте окно и проверьте возможность отмены снова.",
    PERIOD_REPLAN_ROLLBACK_UNAVAILABLE: "Отмена этого применения недоступна. Проект не изменён.",
  };
  return messages[code ?? ""] ?? fallback;
};

const readPeriodReplanError = async (
  response: Response,
  fallbackMessage: string,
): Promise<PeriodReplanClientError> => {
  if (response.status === 413) {
    return new PeriodReplanClientError(fallbackMessage, response.status, "PERIOD_REPLAN_REQUEST_TOO_LARGE");
  }
  let payload: { error?: unknown; code?: unknown } | null = null;
  try {
    payload = await response.json() as { error?: unknown; code?: unknown };
  } catch {
    payload = null;
  }
  return new PeriodReplanClientError(
    periodRollbackMessage(typeof payload?.code === "string" ? payload.code : null,
      typeof payload?.error === "string" ? payload.error : fallbackMessage),
    response.status,
    typeof payload?.code === "string" ? payload.code : "PERIOD_REPLAN_FAILED",
  );
};

const normalizePeriodReplan = (item: PeriodReplanSummary): PeriodReplanSummary => ({
  ...item,
  warnings: Array.isArray(item.warnings) ? item.warnings : [],
  summary: item.summary && typeof item.summary === "object" ? item.summary : {},
  status: item.status === "rolled_back" ? "rolled_back" : "applied",
});

export const listPeriodReplans = async (projectId?: string, { summaryOnly = false }: { summaryOnly?: boolean } = {}): Promise<PeriodReplanSummary[]> => {
  try {
    const url = buildProjectUrl("/api/period-replans", projectId);
    const response = await fetchWithSession(summaryOnly ? `${url}${projectId ? "&" : "?"}view=summary` : url);
    if (!response.ok) return [];
    const payload = await response.json();
    return Array.isArray(payload?.items)
      ? (payload.items as PeriodReplanSummary[]).map(normalizePeriodReplan)
      : [];
  } catch (error) {
    console.warn("Не удалось загрузить историю replanning.", error);
    return [];
  }
};

export const comparePeriodPlanPreview = async (
  input: {
    periodKind: string;
    rangeId: string;
    periodLabel: string;
    startDate: string;
    endDate: string;
    previewHash: string;
    expectedProjectRevision: number;
    beforeSnapshot: ProjectSnapshot;
    afterProjectState: ProjectSnapshot;
  },
  projectId?: string,
): Promise<PeriodPlanApprovalPreview> => {
  const response = await fetchWithSession(buildProjectUrl("/api/period-replans/preview-comparison", projectId), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...input,
      beforeSnapshot: serializeSnapshot(input.beforeSnapshot),
      afterProjectState: serializeSnapshot(input.afterProjectState),
    }),
  });
  if (!response.ok) {
    throw await readPeriodReplanError(response, "Не удалось сравнить план периода.");
  }
  const payload = await response.json();
  return payload.item as PeriodPlanApprovalPreview;
};

export const applyPeriodReplan = async (
  input: ApplyPeriodReplanInput,
  projectId?: string
): Promise<PeriodReplanSummary> => {
  const serializedBody = JSON.stringify(proofTransport.encodePlanningPayload({
    ...input,
    optimizationReceipt: input.optimizationReceipt ? compactPlanningReceipt(input.optimizationReceipt) : input.optimizationReceipt,
    beforeSnapshot: serializeSnapshot(input.beforeSnapshot),
    afterProjectState: serializeSnapshot(input.afterProjectState),
  }));
  const requestBody = await prepareCompressedJsonRequestBody(serializedBody);
  const headers = new Headers({ "Content-Type": "application/json" });
  if (requestBody.contentEncoding) headers.set("Content-Encoding", requestBody.contentEncoding);
  const response = await fetchWithSession(buildProjectUrl("/api/period-replans/apply", projectId), {
    method: "POST",
    headers,
    body: requestBody.body,
  });
  if (!response.ok) {
    throw await readPeriodReplanError(response, "Не удалось применить replan.");
  }
  const payload = await response.json();
  return normalizePeriodReplan(payload.item as PeriodReplanSummary);
};

export const getPeriodReplanRollbackAvailability = async (id: string, projectId?: string): Promise<PeriodReplanRollbackAvailability> => {
  const response = await fetchWithSession(buildProjectUrl(`/api/period-replans/${encodeURIComponent(id)}/rollback-availability`, projectId));
  if (!response.ok) throw await readPeriodReplanError(response, "Не удалось проверить возможность отмены плана.");
  const payload = await response.json();
  const item = payload.item as PeriodReplanRollbackAvailability;
  return { ...item, reason: item.canRollback ? item.reason : periodRollbackMessage(item.reasonCode, "Отмена этого применения недоступна.") };
};

export const getPeriodReplanOperationResult = async (id: string, operation: "apply" | "rollback", projectId?: string): Promise<PeriodReplanOperationResult> => {
  const url = buildProjectUrl(`/api/period-replans/${encodeURIComponent(id)}/result`, projectId);
  const response = await fetchWithSession(`${url}${projectId ? "&" : "?"}operation=${operation}`);
  if (!response.ok) throw await readPeriodReplanError(response, "Не удалось прочитать сохранённый результат операции.");
  const payload = await response.json();
  const item = payload.item as Omit<PeriodReplanOperationResult, "snapshot"> & { snapshot: ProjectSnapshotDto };
  return { ...item, snapshot: deserializeSnapshot(item.snapshot) };
};

export const rollbackPeriodReplan = async (
  id: string,
  projectId?: string,
  input?: PeriodReplanRollbackInput,
): Promise<PeriodReplanSummary> => {
  let intent = input;
  if (!intent) {
    const availability = await getPeriodReplanRollbackAvailability(id, projectId);
    if (!availability.canRollback || !availability.beforeSnapshotHash) {
      throw new PeriodReplanClientError(availability.reason ?? "Отмена плана недоступна.", 409, availability.reasonCode ?? undefined);
    }
    intent = { idempotencyKey: `period-rollback:${id}`, expectedProjectRevision: availability.expectedProjectRevision,
      beforeSnapshotHash: availability.beforeSnapshotHash, expectedAssignmentId: availability.currentAssignmentId };
  }
  const response = await fetchWithSession(buildProjectUrl(`/api/period-replans/${encodeURIComponent(id)}/rollback`, projectId), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(intent),
  });
  if (!response.ok) {
    throw await readPeriodReplanError(response, "Не удалось откатить replan.");
  }
  const payload = await response.json();
  return normalizePeriodReplan(payload.item as PeriodReplanSummary);
};

// ============ Scenario Estimation Module ============

// catalog больше не сохраняется в сценариях - сценарии используют каталог проекта
export type ScenarioDto = Omit<Scenario, "createdAt" | "startDate" | "calculatedSchedule"> & {
  createdAt: string;
  startDate: string | null;
  catalog?: ScenarioCatalogDto | null; // Для обратной совместимости при чтении старых данных
  calculatedSchedule?: Scenario["calculatedSchedule"];
  planningConstraint?: Scenario["planningConstraint"];
};

export type ScenarioSummary = {
  id: string;
  name: string;
  createdAt: string;
};

export type ScenarioCreationAcknowledgment = {
  scenario: Scenario;
  projectRevision: number;
};

type ScenarioCreationResponse = {
  scenario: Scenario;
  projectRevision: number | null;
};

const deserializeScenario = (dto: ScenarioDto): Scenario => ({
  ...dto,
  startDate: fromBusinessDateIso(dto.startDate),
  createdAt: new Date(dto.createdAt),
  // catalog игнорируется - сценарии используют каталог проекта
  calculatedSchedule: dto.calculatedSchedule ?? null,
});

const deserializeProjectWorkspaceDocument = (payload: unknown): ProjectWorkspaceDocument | null => {
  if (!payload || typeof payload !== "object") return null;
  const record = payload as Record<string, unknown>;
  if (record.version !== 2 || !record.state) return null;

  const scenarios = Array.isArray(record.scenarios)
    ? record.scenarios.map((item) => deserializeScenario(item as ScenarioDto))
    : [];
  const planBaselines = Array.isArray(record.planBaselines)
    ? record.planBaselines
        .filter((item): item is ProjectWorkspacePlanBaselineDto => Boolean(item && typeof item === "object"))
        .map((item) => ({
          id: item.id,
          name: item.name,
          createdAt: item.createdAt,
          state: deserializeSnapshot(item.state),
          metadata: item.metadata,
        }))
    : [];
  const periodPlanVersions = Array.isArray(record.periodPlanVersions)
    ? record.periodPlanVersions.map((item) => deserializePeriodPlanVersion(item as PeriodPlanVersionDto))
    : [];

  return {
    version: 2,
    state: deserializeSnapshot(record.state as ProjectSnapshotDto),
    viewState:
      record.viewState && typeof record.viewState === "object"
        ? (record.viewState as PersistedProjectViewStateDto)
        : null,
    scenarios,
    planBaselines,
    periodPlanVersions,
  };
};

export const listScenarios = async (projectId?: string): Promise<ScenarioSummary[]> => {
  try {
    const response = await fetchWithSession(buildProjectUrl("/api/scenarios", projectId));
    if (!response.ok) {
      return canUseLocalScenarioStore() ? summarizeScenarioStore(readScenarioStore(projectId)) : [];
    }
    const payload = await response.json();
    return Array.isArray(payload?.items) ? payload.items : [];
  } catch (error) {
    if (canUseLocalScenarioStore()) {
      return summarizeScenarioStore(readScenarioStore(projectId));
    }
     
    console.warn("Не удалось загрузить список сценариев.", error);
    return [];
  }
};

export const getScenario = async (
  id: string,
  projectId?: string,
  options?: { includeSchedule?: boolean }
): Promise<Scenario | null> => {
  try {
    const baseUrl = buildProjectUrl(`/api/scenarios/${id}`, projectId);
    const url = options?.includeSchedule === false
      ? appendQueryParam(baseUrl, "includeSchedule", "0")
      : baseUrl;
    const response = await fetchWithSession(url);
    if (!response.ok) {
      if (!canUseLocalScenarioStore()) return null;
      const stored = readScenarioStore(projectId).find(item => item.id === id) || null;
      if (!stored) return null;
      return deserializeScenario({
        id: stored.id,
        name: getLocalScenarioDraftName(stored.name),
        createdAt: stored.createdAt,
        startDate: stored.startDate ?? null,
        lines: normalizeScenarioLines(stored.lines),
        catalog: stored.catalog ?? null,
        calculatedSchedule: options?.includeSchedule === false ? null : stored.calculatedSchedule,
        planningConstraint: stored.planningConstraint ?? null,
      } as ScenarioDto);
    }
    const payload = await response.json();
    if (!payload?.scenario) return null;
    return deserializeScenario(payload.scenario as ScenarioDto);
  } catch (error) {
    if (canUseLocalScenarioStore()) {
      const stored = readScenarioStore(projectId).find(item => item.id === id) || null;
      if (!stored) return null;
      return deserializeScenario({
        id: stored.id,
        name: getLocalScenarioDraftName(stored.name),
        createdAt: stored.createdAt,
        startDate: stored.startDate ?? null,
        lines: normalizeScenarioLines(stored.lines),
        catalog: stored.catalog ?? null,
        calculatedSchedule: options?.includeSchedule === false ? null : stored.calculatedSchedule,
        planningConstraint: stored.planningConstraint ?? null,
      } as ScenarioDto);
    }
     
    console.warn("Не удалось загрузить сценарий.", error);
    return null;
  }
};

const createScenarioRequest = async (
  name: string,
  lines: ScenarioLine[],
  startDate: Date | null,
  _catalog?: ScenarioCatalog | null, // Параметр сохранен для обратной совместимости, но не используется
  projectId?: string,
  calculatedSchedule?: Scenario["calculatedSchedule"],
  planningConstraint?: Scenario["planningConstraint"],
  expectedProjectRevision?: number,
): Promise<ScenarioCreationResponse | null> => {
  try {
    const url = buildProjectUrl("/api/scenarios", projectId);
    const response = await fetchWithSession(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // catalog не сохраняется - сценарии используют каталог проекта
      body: JSON.stringify({
        name,
        lines,
        startDate: toBusinessDateIso(startDate),
        catalog: null,
        calculatedSchedule,
        planningConstraint,
        expectedProjectRevision,
      }),
    });
    if (!response.ok) {
      if (expectedProjectRevision !== undefined) {
        const payload = (await response.json().catch(() => null)) as Record<string, unknown> | null;
        throw new ProjectWriteError(
          typeof payload?.error === "string"
            ? payload.error
            : "Не удалось проверить актуальность проекта перед созданием сценария.",
          response.status,
          typeof payload?.code === "string" ? payload.code : "SCENARIO_CREATE_FAILED",
        );
      }
      if (!canUseLocalScenarioStore()) return null;
      const createdAt = new Date().toISOString();
      const id = `local-scenario-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const items = readScenarioStore(projectId);
      const stored: ScenarioStored = {
        id,
        name,
        createdAt,
        startDate: toBusinessDateIso(startDate),
        lines,
        catalog: null, // catalog не сохраняется
        calculatedSchedule,
        planningConstraint,
      };
      writeScenarioStore([stored, ...items], projectId);
      return {
        scenario: deserializeScenario({
          id,
          name: getLocalScenarioDraftName(name),
          createdAt,
          startDate: toBusinessDateIso(startDate),
          lines,
          catalog: null,
          calculatedSchedule,
          planningConstraint,
        } as ScenarioDto),
        projectRevision: null,
      };
    }
    const payload = await response.json();
    if (!payload?.scenario) return null;
    return {
      scenario: deserializeScenario(payload.scenario as ScenarioDto),
      projectRevision: Number.isInteger(payload.projectRevision) && payload.projectRevision >= 0
        ? Number(payload.projectRevision)
        : null,
    };
  } catch (error) {
    if (expectedProjectRevision !== undefined) throw error;
    if (canUseLocalScenarioStore()) {
      const createdAt = new Date().toISOString();
      const id = `local-scenario-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const items = readScenarioStore(projectId);
      const stored: ScenarioStored = {
        id,
        name,
        createdAt,
        startDate: toBusinessDateIso(startDate),
        lines,
        catalog: null, // catalog не сохраняется
        calculatedSchedule,
        planningConstraint,
      };
      writeScenarioStore([stored, ...items], projectId);
      return {
        scenario: deserializeScenario({
          id,
          name: getLocalScenarioDraftName(name),
          createdAt,
          startDate: toBusinessDateIso(startDate),
          lines,
          catalog: null,
          calculatedSchedule,
          planningConstraint,
        } as ScenarioDto),
        projectRevision: null,
      };
    }
     
    console.warn("Не удалось создать сценарий.", error);
    return null;
  }
};

export const createScenario = async (
  name: string,
  lines: ScenarioLine[],
  startDate: Date | null,
  catalog?: ScenarioCatalog | null,
  projectId?: string,
  calculatedSchedule?: Scenario["calculatedSchedule"],
  planningConstraint?: Scenario["planningConstraint"],
): Promise<Scenario | null> => {
  const response = await createScenarioRequest(
    name,
    lines,
    startDate,
    catalog,
    projectId,
    calculatedSchedule,
    planningConstraint,
  );
  return response?.scenario ?? null;
};

export const createScenarioAtProjectRevision = async (
  name: string,
  lines: ScenarioLine[],
  startDate: Date | null,
  catalog: ScenarioCatalog | null | undefined,
  projectId: string,
  calculatedSchedule: Scenario["calculatedSchedule"] | undefined,
  planningConstraint: Scenario["planningConstraint"] | undefined,
  expectedProjectRevision: number,
): Promise<ScenarioCreationAcknowledgment> => {
  if (!Number.isInteger(expectedProjectRevision) || expectedProjectRevision < 0) {
    throw new ProjectWriteError(
      "Для создания сценария нужна актуальная целочисленная ревизия проекта.",
      400,
      "INVALID_PROJECT_REVISION",
    );
  }
  const response = await createScenarioRequest(
    name,
    lines,
    startDate,
    catalog,
    projectId,
    calculatedSchedule,
    planningConstraint,
    expectedProjectRevision,
  );
  if (!response || response.projectRevision === null) {
    throw new ProjectWriteError(
      "Сервер не подтвердил новую ревизию проекта после создания сценария.",
      502,
      "INVALID_SCENARIO_CREATE_ACK",
    );
  }
  return {
    scenario: response.scenario,
    projectRevision: response.projectRevision,
  };
};

export const updateScenarioAtProjectRevision = async (
  id: string, name: string, lines: ScenarioLine[], startDate: Date | null, projectId: string,
  calculatedSchedule: Scenario["calculatedSchedule"] | undefined,
  planningConstraint: Scenario["planningConstraint"] | undefined, expectedProjectRevision: number,
): Promise<ScenarioCreationAcknowledgment> => {
  if (!Number.isInteger(expectedProjectRevision) || expectedProjectRevision < 0) {
    throw new ProjectWriteError("Для сохранения сценария нужна актуальная версия проекта.", 400, "INVALID_PROJECT_REVISION");
  }
  const response = await fetchWithSession(buildProjectUrl(`/api/scenarios/${id}`, projectId), {
    method: "PUT", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, lines, startDate: toBusinessDateIso(startDate), catalog: null,
      calculatedSchedule, planningConstraint, expectedProjectRevision }),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new ProjectWriteError(payload?.error ?? "Не удалось сохранить сценарий.",
    response.status, payload?.code ?? "SCENARIO_UPDATE_FAILED");
  if (!payload?.scenario || !Number.isInteger(payload.projectRevision) || payload.projectRevision !== expectedProjectRevision + 1) {
    throw new ProjectWriteError("Сервер не подтвердил версию проекта после сохранения сценария.", 502, "INVALID_SCENARIO_UPDATE_ACK");
  }
  return { scenario: deserializeScenario(payload.scenario as ScenarioDto), projectRevision: payload.projectRevision };
};

export const updateScenario = async (
  id: string,
  name: string,
  lines: ScenarioLine[],
  startDate: Date | null,
  _catalog?: ScenarioCatalog | null, // Параметр сохранен для обратной совместимости, но не используется
  projectId?: string,
  calculatedSchedule?: Scenario["calculatedSchedule"],
  planningConstraint?: Scenario["planningConstraint"]
): Promise<Scenario | null> => {
  try {
    const url = buildProjectUrl(`/api/scenarios/${id}`, projectId);
    const response = await fetchWithSession(url, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      // catalog не сохраняется - сценарии используют каталог проекта
      body: JSON.stringify({
        name,
        lines,
        startDate: toBusinessDateIso(startDate),
        catalog: null,
        calculatedSchedule,
        planningConstraint,
      }),
    });
    if (!response.ok) {
      if (!canUseLocalScenarioStore()) return null;
      const items = readScenarioStore(projectId);
      const existing = items.find(item => item.id === id) || null;
      if (!existing) return null;
      const updated: ScenarioStored = {
        ...existing,
        name,
        startDate: toBusinessDateIso(startDate),
        lines,
        catalog: null, // catalog не сохраняется
        calculatedSchedule: calculatedSchedule !== undefined ? calculatedSchedule : existing.calculatedSchedule,
        planningConstraint:
          planningConstraint !== undefined ? planningConstraint : existing.planningConstraint,
      };
      writeScenarioStore(items.map(item => (item.id === id ? updated : item)), projectId);
      return deserializeScenario({
        id,
        name: getLocalScenarioDraftName(name),
        createdAt: updated.createdAt,
        startDate: updated.startDate ?? null,
        lines: normalizeScenarioLines(updated.lines),
        catalog: null,
        calculatedSchedule: updated.calculatedSchedule,
        planningConstraint: updated.planningConstraint ?? null,
      } as ScenarioDto);
    }
    const payload = await response.json();
    if (!payload?.scenario) return null;
    return deserializeScenario(payload.scenario as ScenarioDto);
  } catch (error) {
    if (canUseLocalScenarioStore()) {
      const items = readScenarioStore(projectId);
      const existing = items.find(item => item.id === id) || null;
      if (!existing) return null;
      const updated: ScenarioStored = {
        ...existing,
        name,
        startDate: toBusinessDateIso(startDate),
        lines,
        catalog: null, // catalog не сохраняется
        calculatedSchedule: calculatedSchedule !== undefined ? calculatedSchedule : existing.calculatedSchedule,
        planningConstraint:
          planningConstraint !== undefined ? planningConstraint : existing.planningConstraint,
      };
      writeScenarioStore(items.map(item => (item.id === id ? updated : item)), projectId);
      return deserializeScenario({
        id,
        name: getLocalScenarioDraftName(name),
        createdAt: updated.createdAt,
        startDate: updated.startDate ?? null,
        lines: normalizeScenarioLines(updated.lines),
        catalog: null,
        calculatedSchedule: updated.calculatedSchedule,
        planningConstraint: updated.planningConstraint ?? null,
      } as ScenarioDto);
    }
     
    console.warn("Не удалось обновить сценарий.", error);
    return null;
  }
};

export const updateScenarioSchedule = async (
  id: string,
  calculatedSchedule: Scenario["calculatedSchedule"],
  projectId?: string
): Promise<Scenario | null> => {
  try {
    const url = buildProjectUrl(`/api/scenarios/${id}/schedule`, projectId);
    const response = await fetchWithSession(url, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ calculatedSchedule }),
    });
    if (!response.ok) {
       
      console.warn("Не удалось обновить расчёт сценария. HTTP", response.status);
      return null;
    }
    const payload = await response.json();
    if (!payload?.scenario) return null;
    return deserializeScenario(payload.scenario as ScenarioDto);
  } catch (error) {
     
    console.warn("Не удалось обновить расчёт сценария.", error);
    return null;
  }
};

export const deleteScenario = async (id: string, projectId?: string): Promise<boolean> => {
  try {
    const response = await fetchWithSession(buildProjectUrl(`/api/scenarios/${id}`, projectId), { method: "DELETE" });
    if (!response.ok) {
      if (!canUseLocalScenarioStore()) return false;
      const items = readScenarioStore(projectId);
      const next = items.filter(item => item.id !== id);
      writeScenarioStore(next, projectId);
      return next.length !== items.length;
    }
    return true;
  } catch (error) {
    if (canUseLocalScenarioStore()) {
      const items = readScenarioStore(projectId);
      const next = items.filter(item => item.id !== id);
      writeScenarioStore(next, projectId);
      return next.length !== items.length;
    }
     
    console.warn("Не удалось удалить сценарий.", error);
    return false;
  }
};

export const cloneScenario = async (
  id: string,
  newName?: string,
  projectId?: string
): Promise<Scenario | null> => {
  try {
    const url = buildProjectUrl(`/api/scenarios/${id}/clone`, projectId);
    const response = await fetchWithSession(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: newName }),
    });
    if (!response.ok) {
      if (!canUseLocalScenarioStore()) return null;
      const items = readScenarioStore(projectId);
      const existing = items.find(item => item.id === id) || null;
      if (!existing) return null;
      const createdAt = new Date().toISOString();
      const cloneId = `local-scenario-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const name = newName || `${existing.name} (копия)`;
      const stored: ScenarioStored = {
        id: cloneId,
        name,
        createdAt,
        startDate: existing.startDate ?? null,
        lines: existing.lines,
        catalog: null, // catalog не сохраняется
        calculatedSchedule: existing.calculatedSchedule,
        planningConstraint: existing.planningConstraint ?? null,
      };
      writeScenarioStore([stored, ...items], projectId);
      return deserializeScenario({
        id: cloneId,
        name: getLocalScenarioDraftName(name),
        createdAt,
        startDate: stored.startDate ?? null,
        lines: stored.lines,
        catalog: null,
        calculatedSchedule: stored.calculatedSchedule,
        planningConstraint: stored.planningConstraint ?? null,
      } as ScenarioDto);
    }
    const payload = await response.json();
    if (!payload?.scenario) return null;
    return deserializeScenario(payload.scenario as ScenarioDto);
  } catch (error) {
    if (canUseLocalScenarioStore()) {
      const items = readScenarioStore(projectId);
      const existing = items.find(item => item.id === id) || null;
      if (!existing) return null;
      const createdAt = new Date().toISOString();
      const cloneId = `local-scenario-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const name = newName || `${existing.name} (копия)`;
      const stored: ScenarioStored = {
        id: cloneId,
        name,
        createdAt,
        startDate: existing.startDate ?? null,
        lines: existing.lines,
        catalog: null, // catalog не сохраняется
        calculatedSchedule: existing.calculatedSchedule,
        planningConstraint: existing.planningConstraint ?? null,
      };
      writeScenarioStore([stored, ...items], projectId);
      return deserializeScenario({
        id: cloneId,
        name: getLocalScenarioDraftName(name),
        createdAt,
        startDate: stored.startDate ?? null,
        lines: stored.lines,
        catalog: null,
        calculatedSchedule: stored.calculatedSchedule,
        planningConstraint: stored.planningConstraint ?? null,
      } as ScenarioDto);
    }
     
    console.warn("Не удалось клонировать сценарий.", error);
    return null;
  }
};
