import type {
  Group,
  ProjectSnapshot,
  ReportingPeriod,
  ResourceCalendar,
  ResourceLoadEntry,
  ResourcePayment,
  ResourceRateEntry,
  Resource,
  Role,
  ServiceExpense,
  Task,
  TaskAssignment,
  TaskType,
  WorkNorm,
} from "@/lib/types";

const normalizeBaseUrl = (value: string) => value.replace(/\/+$/, "");

// DEV: всегда стучимся в локальный backend :4000
// PROD/build: если задан NEXT_PUBLIC_API_URL — он вшивается, иначе используем same-origin (/api/*)
const API_URL =
  process.env.NODE_ENV === "development"
    ? "http://localhost:4000"
    : normalizeBaseUrl(process.env.NEXT_PUBLIC_API_URL || "");

type TaskDto = Omit<Task, "startDate" | "constraintDate" | "actualStart" | "actualFinish" | "earlyStart" | "earlyFinish" | "lateStart" | "lateFinish"> & {
  startDate: string | null;
  constraintDate?: string | null;
  actualStart?: string | null;
  actualFinish?: string | null;
  earlyStart?: string | null;
  earlyFinish?: string | null;
  lateStart?: string | null;
  lateFinish?: string | null;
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

type ResourceLoadEntryDto = Omit<ResourceLoadEntry, "effectiveDate"> & {
  effectiveDate: string | null;
};

type ServiceExpenseDto = Omit<ServiceExpense, "date"> & {
  date: string | null;
};

type ReportingPeriodDto = Omit<ReportingPeriod, "startDate" | "endDate"> & {
  startDate: string | null;
  endDate: string | null;
};

type ProjectSnapshotDto = Omit<
  ProjectSnapshot,
  | "tasksData"
  | "resourceCalendars"
  | "projectStartDate"
  | "resourceRates"
  | "resourceLoads"
  | "resourcePayments"
  | "serviceExpenses"
  | "reportingPeriods"
> & {
  tasksData: TaskDto[];
  resourceCalendars: ResourceCalendarDto[];
  projectStartDate: string | null;
  resourceRates: ResourceRateEntryDto[];
  resourceLoads: ResourceLoadEntryDto[];
  resourcePayments: ResourcePaymentDto[];
  serviceExpenses: ServiceExpenseDto[];
  reportingPeriods: ReportingPeriodDto[];
};

const toIso = (value?: Date | null) => (value ? value.toISOString() : null);
const fromIso = (value?: string | null) => (value ? new Date(value) : null);
const fromIsoRequired = (value?: string | null) => (value ? new Date(value) : new Date());

type RolePatch = Role & { sortOrder: number };

export type AssignmentKey = { taskId: string; resourceId: string };

export type EntityPatch<T, D = string> = {
  upsert?: T[];
  delete?: D[];
};

export type ProjectChangesInput = {
  project: {
    name: string;
    startDate: Date | null;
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
    resourcePayments?: EntityPatch<ResourcePayment>;
    serviceExpenses?: EntityPatch<ServiceExpense>;
    assignments?: EntityPatch<TaskAssignment, AssignmentKey>;
    resourceCalendars?: EntityPatch<ResourceCalendar>;
    reportingPeriods?: EntityPatch<ReportingPeriod>;
  };
};

type ProjectChangesDto = {
  project: {
    name: string;
    startDate: string | null;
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
    resourcePayments?: EntityPatch<ResourcePaymentDto>;
    serviceExpenses?: EntityPatch<ServiceExpenseDto>;
    assignments?: EntityPatch<TaskAssignment, AssignmentKey>;
    resourceCalendars?: EntityPatch<ResourceCalendarDto>;
    reportingPeriods?: EntityPatch<ReportingPeriodDto>;
  };
};

const serializeTask = (task: Task): TaskDto => ({
  ...task,
  startDate: toIso(task.startDate),
  constraintDate: toIso(task.constraintDate ?? null),
  actualStart: toIso(task.actualStart ?? null),
  actualFinish: toIso(task.actualFinish ?? null),
  earlyStart: toIso(task.earlyStart ?? null),
  earlyFinish: toIso(task.earlyFinish ?? null),
  lateStart: toIso(task.lateStart ?? null),
  lateFinish: toIso(task.lateFinish ?? null),
});

const serializeResourceRate = (entry: ResourceRateEntry): ResourceRateEntryDto => ({
  ...entry,
  effectiveDate: toIso(entry.effectiveDate),
});

const serializeResourceLoad = (entry: ResourceLoadEntry): ResourceLoadEntryDto => ({
  ...entry,
  effectiveDate: toIso(entry.effectiveDate),
});

const serializeResourcePayment = (payment: ResourcePayment): ResourcePaymentDto => ({
  ...payment,
  date: toIso(payment.date),
});

const serializeServiceExpense = (expense: ServiceExpense): ServiceExpenseDto => ({
  ...expense,
  date: toIso(expense.date),
});

const serializeCalendarException = (exception: ResourceCalendar["exceptions"][number]): CalendarExceptionDto => ({
  ...exception,
  startDate: toIso(exception.startDate),
  endDate: toIso(exception.endDate),
});

const serializeResourceCalendar = (calendar: ResourceCalendar): ResourceCalendarDto => ({
  ...calendar,
  exceptions: calendar.exceptions.map(serializeCalendarException),
});

const serializeReportingPeriod = (period: ReportingPeriod): ReportingPeriodDto => ({
  ...period,
  startDate: toIso(period.startDate),
  endDate: toIso(period.endDate),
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
  resourcePayments: snapshot.resourcePayments.map(serializeResourcePayment),
  serviceExpenses: (snapshot.serviceExpenses || []).map(serializeServiceExpense),
  assignments: snapshot.assignments,
  resourceCalendars: snapshot.resourceCalendars.map(serializeResourceCalendar),
  reportingPeriods: snapshot.reportingPeriods.map(serializeReportingPeriod),
  projectStartDate: toIso(snapshot.projectStartDate),
  projectName: snapshot.projectName,
});

export const deserializeSnapshot = (snapshot: ProjectSnapshotDto): ProjectSnapshot => ({
  tasksData: snapshot.tasksData.map(task => ({
    ...task,
    startDate: fromIsoRequired(task.startDate),
    constraintDate: fromIso(task.constraintDate ?? null),
    actualStart: fromIso(task.actualStart ?? null),
    actualFinish: fromIso(task.actualFinish ?? null),
    earlyStart: fromIso(task.earlyStart ?? null) ?? undefined,
    earlyFinish: fromIso(task.earlyFinish ?? null) ?? undefined,
    lateStart: fromIso(task.lateStart ?? null) ?? undefined,
    lateFinish: fromIso(task.lateFinish ?? null) ?? undefined,
  })),
  groups: snapshot.groups,
  roles: snapshot.roles,
  taskTypes: snapshot.taskTypes,
  workNorms: snapshot.workNorms,
  epicTemplates: snapshot.epicTemplates ?? [],
  resources: snapshot.resources,
  resourceRates: (snapshot.resourceRates || []).map(entry => ({
    ...entry,
    effectiveDate: fromIsoRequired(entry.effectiveDate),
  })),
  resourceLoads: (snapshot.resourceLoads || []).map(entry => ({
    ...entry,
    effectiveDate: fromIsoRequired(entry.effectiveDate),
  })),
  resourcePayments: (snapshot.resourcePayments || []).map(payment => ({
    ...payment,
    date: fromIsoRequired(payment.date),
  })),
  serviceExpenses: (snapshot.serviceExpenses || []).map(expense => ({
    ...expense,
    date: fromIsoRequired(expense.date),
  })),
  assignments: snapshot.assignments,
  resourceCalendars: snapshot.resourceCalendars.map(calendar => ({
    ...calendar,
    exceptions: calendar.exceptions.map(exception => ({
      ...exception,
      startDate: fromIsoRequired(exception.startDate),
      endDate: fromIsoRequired(exception.endDate),
    })),
  })),
  reportingPeriods: (snapshot.reportingPeriods || []).map(period => ({
    ...period,
    startDate: fromIsoRequired(period.startDate),
    endDate: fromIsoRequired(period.endDate),
  })),
  projectStartDate: fromIsoRequired(snapshot.projectStartDate),
  projectName: snapshot.projectName,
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
  project: {
    name: input.project.name,
    startDate: toIso(input.project.startDate),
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
    resourcePayments: serializeEntityPatch(input.changes.resourcePayments, serializeResourcePayment),
    serviceExpenses: serializeEntityPatch(input.changes.serviceExpenses, serializeServiceExpense),
    assignments: serializeEntityPatch(input.changes.assignments, assignment => assignment),
    resourceCalendars: serializeEntityPatch(input.changes.resourceCalendars, serializeResourceCalendar),
    reportingPeriods: serializeEntityPatch(input.changes.reportingPeriods, serializeReportingPeriod),
  },
});

export type SavedStateSummary = {
  id: string;
  name: string;
  createdAt: string;
};

const buildProjectUrl = (path: string, projectId?: string) => {
  if (!projectId) return `${API_URL}${path}`;
  const query = new URLSearchParams({ projectId }).toString();
  return `${API_URL}${path}?${query}`;
};

export const loadProjectState = async (projectId?: string): Promise<ProjectSnapshot | null> => {
  try {
    const response = await fetch(buildProjectUrl("/api/state", projectId));
    if (!response.ok) return null;
    const payload = await response.json();
    if (!payload?.state) return null;
    return deserializeSnapshot(payload.state as ProjectSnapshotDto);
  } catch (error) {
    // eslint-disable-next-line no-console
    console.warn("Не удалось загрузить состояние проекта.", error);
    return null;
  }
};

export const saveProjectChanges = async (
  changes: ProjectChangesInput,
  projectId?: string
): Promise<void> => {
  try {
    const url = buildProjectUrl("/api/state", projectId);
    const payload = serializeProjectChanges(changes);
    await fetch(url, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });
  } catch (error) {
    // eslint-disable-next-line no-console
    console.warn("Не удалось сохранить изменения проекта.", error);
  }
};

export const saveProjectState = async (snapshot: ProjectSnapshot, projectId?: string): Promise<void> => {
  try {
    const url = buildProjectUrl("/api/state", projectId);
    // #region agent log
    fetch('http://127.0.0.1:7242/ingest/9af4cbf1-5d3b-4d1d-bfab-d4a428a9a223',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'api.ts:190',message:'autosave_request',data:{url,projectId,apiUrl:API_URL},timestamp:Date.now(),sessionId:'debug-session',runId:'save-issue',hypothesisId:'H5'})}).catch(()=>{});
    // #endregion agent log
    const response = await fetch(url, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(serializeSnapshot(snapshot)),
    });
    // #region agent log
    fetch('http://127.0.0.1:7242/ingest/9af4cbf1-5d3b-4d1d-bfab-d4a428a9a223',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'api.ts:198',message:'autosave_response',data:{ok:response.ok,status:response.status},timestamp:Date.now(),sessionId:'debug-session',runId:'save-issue',hypothesisId:'H5'})}).catch(()=>{});
    // #endregion agent log
  } catch (error) {
    // eslint-disable-next-line no-console
    console.warn("Не удалось сохранить состояние проекта.", error);
    // #region agent log
    fetch('http://127.0.0.1:7242/ingest/9af4cbf1-5d3b-4d1d-bfab-d4a428a9a223',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'api.ts:204',message:'autosave_error',data:{message:error instanceof Error ? error.message : String(error)},timestamp:Date.now(),sessionId:'debug-session',runId:'save-issue',hypothesisId:'H5'})}).catch(()=>{});
    // #endregion agent log
  }
};

export const listSavedStates = async (projectId?: string): Promise<SavedStateSummary[]> => {
  try {
    const response = await fetch(buildProjectUrl("/api/saves", projectId));
    if (!response.ok) return [];
    const payload = await response.json();
    return Array.isArray(payload?.items) ? payload.items : [];
  } catch (error) {
    // eslint-disable-next-line no-console
    console.warn("Не удалось загрузить список сохранений.", error);
    return [];
  }
};

export const createSavedState = async (
  name: string,
  snapshot: ProjectSnapshot,
  projectId?: string
): Promise<SavedStateSummary | null> => {
  try {
    const url = buildProjectUrl("/api/saves", projectId);
    // #region agent log
    fetch('http://127.0.0.1:7242/ingest/9af4cbf1-5d3b-4d1d-bfab-d4a428a9a223',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'api.ts:229',message:'create_saved_request',data:{url,projectId,name,apiUrl:API_URL,origin:typeof window!=="undefined"?window.location.origin:null,online:typeof navigator!=="undefined"?navigator.onLine:null},timestamp:Date.now(),sessionId:'debug-session',runId:'save-issue',hypothesisId:'H1'})}).catch(()=>{});
    // #endregion agent log
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name, state: serializeSnapshot(snapshot) }),
    });
    // #region agent log
    fetch('http://127.0.0.1:7242/ingest/9af4cbf1-5d3b-4d1d-bfab-d4a428a9a223',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'api.ts:237',message:'create_saved_response',data:{ok:response.ok,status:response.status},timestamp:Date.now(),sessionId:'debug-session',runId:'save-issue',hypothesisId:'H2'})}).catch(()=>{});
    // #endregion agent log
    if (!response.ok) return null;
    const payload = await response.json();
    return payload?.item ?? null;
  } catch (error) {
    // eslint-disable-next-line no-console
    console.warn("Не удалось сохранить состояние проекта.", error);
    // #region agent log
    fetch('http://127.0.0.1:7242/ingest/9af4cbf1-5d3b-4d1d-bfab-d4a428a9a223',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'api.ts:241',message:'create_saved_error',data:{message:error instanceof Error ? error.message : String(error)},timestamp:Date.now(),sessionId:'debug-session',runId:'save-issue',hypothesisId:'H4'})}).catch(()=>{});
    // #endregion agent log
    return null;
  }
};

export const loadSavedState = async (id: string, projectId?: string): Promise<ProjectSnapshot | null> => {
  try {
    const response = await fetch(buildProjectUrl(`/api/saves/${id}`, projectId));
    if (!response.ok) return null;
    const payload = await response.json();
    if (!payload?.state) return null;
    return deserializeSnapshot(payload.state as ProjectSnapshotDto);
  } catch (error) {
    // eslint-disable-next-line no-console
    console.warn("Не удалось загрузить сохраненное состояние.", error);
    return null;
  }
};
