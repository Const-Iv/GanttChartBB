import type { BottleneckMode, BottleneckPastPeriodKind } from "@/lib/analytics/bottleneck";
import type { TimelineSortMode } from "@/lib/gantt/timelineView";
import type { HistoryTab } from "@/lib/history/moduleHistory";
import type { PlanFactPeriodKind, PlanFactMetric } from "@/lib/planFactControls";
import type { PeriodReportKind } from "@/lib/reports/periodReports";
import type { PlanFactDimension } from "@/lib/reconciliation";
import type { TopMetric } from "@/lib/scenarios/comparisonAnalysis";

export type GanttPresentationMode = "grouped" | "flat";
export type GanttTimelineScale = "day" | "week" | "cycle" | "quarter";
export type ProjectViewDictTab = "roles" | "team" | "taskTypes" | "epicTypes" | "services" | "admin";
export type ProjectViewTableSortDirection = "asc" | "desc";
export type ProjectViewTableSortState = {
  key: string;
  direction: ProjectViewTableSortDirection;
} | null;
export type ProjectViewTableFiltersState = Record<string, string>;
export const GANTT_TASK_NAME_WIDTH_MIN = 280;
export const GANTT_TASK_NAME_WIDTH_DEFAULT = 304;
export const GANTT_TASK_NAME_WIDTH_MAX = 560;

export type PersistedProjectViewState = {
  activeTab: HistoryTab;
  dictTab: ProjectViewDictTab;
  taskFilters: {
    name: string;
    groupId: string;
    status: string;
    taskTypeId: string;
  };
  ganttGroupFilterIds: string[];
  ganttGroupFilterImplicitAll: boolean;
  ganttResourceFilterIds: string[];
  ganttResourceFilterImplicitAll: boolean;
  ganttIncludeUnassigned: boolean;
  taskViewShowCompleted: boolean;
  collapsedGroupIds: string[];
  collapsedTopLevelEpicIds: string[];
  timelineSortMode: TimelineSortMode;
  ganttPresentationMode: GanttPresentationMode;
  ganttTimelineScale: GanttTimelineScale;
  ganttTaskNameWidth: number;
  showHeatmap: boolean;
  showCriticalPathVisuals: boolean;
  showDependencyArrows: boolean;
  inactiveHeatmapExpanded: boolean;
  expandedTaskSegments: string[];
  expandedResourceId: string | null;
  teamIntervalStart: string | null;
  teamIntervalEnd: string | null;
  selectedPlanBaselineId: string;
  analyticsRoleIds: string[];
  analyticsResourceIds: string[];
  analyticsIntervalStart: string | null;
  analyticsIntervalEnd: string | null;
  analyticsIntervalIsDefault: boolean;
  tableSorts: Record<string, ProjectViewTableSortState>;
  tableFilters: Record<string, ProjectViewTableFiltersState>;
  planFactPeriodKind: PlanFactPeriodKind;
  planFactDimension: PlanFactDimension;
  planFactMetric: PlanFactMetric;
  planFactPeriodSort: ProjectViewTableSortState;
  bottleneckMode: BottleneckMode;
  bottleneckPastPeriodKind: BottleneckPastPeriodKind;
  bottleneckPastPeriodId: string;
  periodReportKind: PeriodReportKind;
  periodReportDay: string;
  periodReportPeriodId: string;
  selectedScenarioIds: string[];
  comparisonBaselineScenarioId: string;
  comparisonTopMetric: TopMetric;
  comparisonExpandedRoleRows: Record<string, boolean>;
};

export type ProjectViewReferenceCatalog = {
  planBaselineIds?: Iterable<string>;
  scenarioIds?: Iterable<string>;
};

const serializeWithoutPersonalCollapseState = (
  entity: object
): string => {
  const businessState = { ...entity } as Record<string, unknown>;
  delete businessState.isCollapsed;
  return JSON.stringify(businessState);
};

export const serializeProjectGroupBusinessState = serializeWithoutPersonalCollapseState;

export const serializeProjectTaskBusinessState = (entity: object): string => {
  const task = entity as Record<string, unknown>;
  const isTopLevelEpic = task.isParent === true && (task.parentId == null || task.parentId === "");
  return isTopLevelEpic
    ? serializeWithoutPersonalCollapseState(entity)
    : JSON.stringify(entity);
};

type ProjectViewReferences = Pick<
  PersistedProjectViewState,
  | "selectedPlanBaselineId"
  | "selectedScenarioIds"
  | "comparisonBaselineScenarioId"
  | "comparisonExpandedRoleRows"
>;

const VALID_HISTORY_TABS = new Set<HistoryTab>([
  "gantt",
  "timeline",
  "tasks",
  "team",
  "services",
  "dict",
  "budget",
  "planning",
  "analytics",
  "scenarios",
]);

const VALID_DICT_TABS = new Set<ProjectViewDictTab>([
  "roles",
  "team",
  "taskTypes",
  "epicTypes",
  "services",
  "admin",
]);
const VALID_GANTT_PRESENTATION_MODES = new Set<GanttPresentationMode>(["grouped", "flat"]);
const VALID_GANTT_TIMELINE_SCALES = new Set<GanttTimelineScale>(["day", "week", "cycle", "quarter"]);
const VALID_TIMELINE_SORT_MODES = new Set<TimelineSortMode>([
  "gantt",
  "assignee_asc",
  "assignee_desc",
]);
const VALID_PLAN_FACT_PERIOD_KINDS = new Set<PlanFactPeriodKind>(["week", "cycle", "quarter", "year"]);
const VALID_PLAN_FACT_DIMENSIONS = new Set<PlanFactDimension>(["resource", "group", "epic", "task"]);
const VALID_PLAN_FACT_METRICS = new Set<PlanFactMetric>(["progress", "load", "budget"]);
const VALID_BOTTLENECK_MODES = new Set<BottleneckMode>(["past_fact", "hybrid_forecast"]);
const VALID_BOTTLENECK_PERIOD_KINDS = new Set<BottleneckPastPeriodKind>(["week", "cycle"]);
const VALID_PERIOD_REPORT_KINDS = new Set<PeriodReportKind>(["day", "week", "cycle", "quarter"]);
const VALID_TOP_METRICS = new Set<TopMetric>(["balance", "duration", "budget", "cost_per_percent"]);
const PLANNED_RESOURCE_LOAD_TABS = new Set<HistoryTab>(["gantt", "timeline", "budget", "analytics"]);

const DEFAULT_TABLE_SORTS: Record<string, ProjectViewTableSortState> = {
  analyticsCycles: null,
  analyticsWeeks: null,
  analyticsRoleCycles: null,
  analyticsRoleWeeks: null,
  analyticsResourceCycles: null,
  analyticsResourceWeeks: null,
  budgetAssignments: { key: "date", direction: "desc" },
};

const DEFAULT_TABLE_FILTERS: Record<string, ProjectViewTableFiltersState> = {
  analyticsCycles: {},
  analyticsWeeks: {},
  analyticsRoleCycles: {},
  analyticsRoleWeeks: {},
  analyticsResourceCycles: {},
  analyticsResourceWeeks: {},
  budgetAssignments: {},
};

const formatDateInputValue = (value: Date) => value.toISOString().slice(0, 10);

const cloneTableSorts = (
  input: Record<string, ProjectViewTableSortState>
): Record<string, ProjectViewTableSortState> =>
  Object.fromEntries(
    Object.entries(input).map(([key, value]) => [
      key,
      value ? { key: String(value.key || ""), direction: value.direction === "desc" ? "desc" : "asc" } : null,
    ])
  );

const cloneTableFilters = (
  input: Record<string, ProjectViewTableFiltersState>
): Record<string, ProjectViewTableFiltersState> =>
  Object.fromEntries(
    Object.entries(input).map(([key, value]) => [
      key,
      Object.fromEntries(
        Object.entries(value || {}).map(([filterKey, filterValue]) => [filterKey, String(filterValue ?? "")])
      ),
    ])
  );

const normalizeStringArray = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
    : [];

const normalizeUniqueStringArray = (value: unknown): string[] =>
  Array.from(new Set(normalizeStringArray(value).map((item) => item.trim()).filter(Boolean)));

const normalizeBooleanRecord = (value: unknown): Record<string, boolean> => {
  if (!value || typeof value !== "object") return {};
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, item]) => (typeof item === "boolean" ? [[key, item]] : []))
  );
};

const normalizeIsoDateString = (value: unknown, fallback: string | null): string | null => {
  if (typeof value !== "string" || value.trim().length === 0) return fallback;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? fallback : parsed.toISOString();
};

const normalizeDayInputString = (value: unknown, fallback: string): string =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : fallback;

export const normalizeGanttTaskNameWidth = (value: unknown): number => {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return GANTT_TASK_NAME_WIDTH_DEFAULT;
  }

  return Math.max(
    GANTT_TASK_NAME_WIDTH_MIN,
    Math.min(GANTT_TASK_NAME_WIDTH_MAX, Math.round(value))
  );
};

export const shouldTabComputePlannedResourceLoad = (tab: HistoryTab): boolean =>
  PLANNED_RESOURCE_LOAD_TABS.has(tab);

const normalizeTimelineSortMode = (value: unknown, fallback: TimelineSortMode): TimelineSortMode => {
  if (VALID_TIMELINE_SORT_MODES.has(value as TimelineSortMode)) {
    return value as TimelineSortMode;
  }

  if (value === "date_asc" || value === "date_desc") {
    return "gantt";
  }

  return fallback;
};

const normalizeHistoryTab = (value: unknown, fallback: HistoryTab): HistoryTab => {
  if (value === "tasks") {
    return "gantt";
  }

  if (VALID_HISTORY_TABS.has(value as HistoryTab)) {
    return value as HistoryTab;
  }

  return fallback;
};

const normalizeTableSortState = (
  value: unknown,
  fallback: ProjectViewTableSortState
): ProjectViewTableSortState => {
  if (!value || typeof value !== "object") return fallback;
  const record = value as Record<string, unknown>;
  if (typeof record.key !== "string" || record.key.trim().length === 0) return fallback;
  if (record.direction !== "asc" && record.direction !== "desc") return fallback;
  return {
    key: record.key,
    direction: record.direction,
  };
};

const normalizeTableSorts = (
  value: unknown,
  fallback: Record<string, ProjectViewTableSortState>
): Record<string, ProjectViewTableSortState> => {
  if (!value || typeof value !== "object") {
    return cloneTableSorts(fallback);
  }

  const record = value as Record<string, unknown>;
  const keys = new Set([...Object.keys(fallback), ...Object.keys(record)]);
  const result: Record<string, ProjectViewTableSortState> = {};
  keys.forEach((key) => {
    result[key] = normalizeTableSortState(record[key], fallback[key] ?? null);
  });
  return result;
};

const normalizeTableFilters = (
  value: unknown,
  fallback: Record<string, ProjectViewTableFiltersState>
): Record<string, ProjectViewTableFiltersState> => {
  if (!value || typeof value !== "object") {
    return cloneTableFilters(fallback);
  }
  const record = value as Record<string, unknown>;
  const keys = new Set([...Object.keys(fallback), ...Object.keys(record)]);
  const result: Record<string, ProjectViewTableFiltersState> = {};
  keys.forEach((key) => {
    const candidate = record[key];
    if (!candidate || typeof candidate !== "object") {
      result[key] = { ...(fallback[key] ?? {}) };
      return;
    }
    result[key] = Object.fromEntries(
      Object.entries(candidate as Record<string, unknown>).map(([filterKey, filterValue]) => [
        filterKey,
        String(filterValue ?? ""),
      ])
    );
  });
  return result;
};

export const createDefaultPersistedProjectViewState = (
  projectStartDate?: Date | null,
  now: Date = new Date()
): PersistedProjectViewState => {
  const projectStartIso =
    projectStartDate instanceof Date && !Number.isNaN(projectStartDate.getTime())
      ? projectStartDate.toISOString()
      : null;

  return {
    activeTab: "gantt",
    dictTab: "roles",
    taskFilters: {
      name: "",
      groupId: "",
      status: "",
      taskTypeId: "",
    },
    ganttGroupFilterIds: [],
    ganttGroupFilterImplicitAll: true,
    ganttResourceFilterIds: [],
    ganttResourceFilterImplicitAll: true,
    ganttIncludeUnassigned: false,
    taskViewShowCompleted: true,
    collapsedGroupIds: [],
    collapsedTopLevelEpicIds: [],
    timelineSortMode: "gantt",
    ganttPresentationMode: "grouped",
    ganttTimelineScale: "day",
    ganttTaskNameWidth: GANTT_TASK_NAME_WIDTH_DEFAULT,
    showHeatmap: true,
    showCriticalPathVisuals: true,
    showDependencyArrows: false,
    inactiveHeatmapExpanded: false,
    expandedTaskSegments: [],
    expandedResourceId: null,
    teamIntervalStart: projectStartIso,
    teamIntervalEnd: now.toISOString(),
    selectedPlanBaselineId: "",
    analyticsRoleIds: [],
    analyticsResourceIds: [],
    analyticsIntervalStart: projectStartIso,
    analyticsIntervalEnd: projectStartIso,
    analyticsIntervalIsDefault: true,
    tableSorts: cloneTableSorts(DEFAULT_TABLE_SORTS),
    tableFilters: cloneTableFilters(DEFAULT_TABLE_FILTERS),
    planFactPeriodKind: "cycle",
    planFactDimension: "resource",
    planFactMetric: "budget",
    planFactPeriodSort: { key: "period", direction: "asc" },
    bottleneckMode: "hybrid_forecast",
    bottleneckPastPeriodKind: "cycle",
    bottleneckPastPeriodId: "",
    periodReportKind: "cycle",
    periodReportDay: formatDateInputValue(now),
    periodReportPeriodId: "",
    selectedScenarioIds: [],
    comparisonBaselineScenarioId: "",
    comparisonTopMetric: "balance",
    comparisonExpandedRoleRows: {},
  };
};

export const normalizePersistedProjectViewState = (
  value: unknown,
  projectStartDate?: Date | null,
  now: Date = new Date()
): PersistedProjectViewState => {
  const fallback = createDefaultPersistedProjectViewState(projectStartDate, now);
  if (!value || typeof value !== "object") return fallback;

  const record = value as Record<string, unknown>;
  const taskFilters =
    record.taskFilters && typeof record.taskFilters === "object"
      ? (record.taskFilters as Record<string, unknown>)
      : null;

  return {
    activeTab: normalizeHistoryTab(record.activeTab, fallback.activeTab),
    dictTab: VALID_DICT_TABS.has(record.dictTab as ProjectViewDictTab)
      ? (record.dictTab as ProjectViewDictTab)
      : fallback.dictTab,
    taskFilters: {
      name: typeof taskFilters?.name === "string" ? taskFilters.name : fallback.taskFilters.name,
      groupId: typeof taskFilters?.groupId === "string" ? taskFilters.groupId : fallback.taskFilters.groupId,
      status: typeof taskFilters?.status === "string" ? taskFilters.status : fallback.taskFilters.status,
      taskTypeId:
        typeof taskFilters?.taskTypeId === "string" ? taskFilters.taskTypeId : fallback.taskFilters.taskTypeId,
    },
    ganttGroupFilterIds: normalizeStringArray(record.ganttGroupFilterIds),
    ganttGroupFilterImplicitAll:
      typeof record.ganttGroupFilterImplicitAll === "boolean"
        ? record.ganttGroupFilterImplicitAll
        : fallback.ganttGroupFilterImplicitAll,
    ganttResourceFilterIds: normalizeStringArray(record.ganttResourceFilterIds),
    ganttResourceFilterImplicitAll:
      typeof record.ganttResourceFilterImplicitAll === "boolean"
        ? record.ganttResourceFilterImplicitAll
        : fallback.ganttResourceFilterImplicitAll,
    ganttIncludeUnassigned:
      typeof record.ganttIncludeUnassigned === "boolean"
        ? record.ganttIncludeUnassigned
        : fallback.ganttIncludeUnassigned,
    taskViewShowCompleted:
      typeof record.taskViewShowCompleted === "boolean"
        ? record.taskViewShowCompleted
        : fallback.taskViewShowCompleted,
    collapsedGroupIds: normalizeUniqueStringArray(record.collapsedGroupIds),
    collapsedTopLevelEpicIds: normalizeUniqueStringArray(record.collapsedTopLevelEpicIds),
    timelineSortMode: normalizeTimelineSortMode(record.timelineSortMode, fallback.timelineSortMode),
    ganttPresentationMode: VALID_GANTT_PRESENTATION_MODES.has(record.ganttPresentationMode as GanttPresentationMode)
      ? (record.ganttPresentationMode as GanttPresentationMode)
      : fallback.ganttPresentationMode,
    ganttTimelineScale: VALID_GANTT_TIMELINE_SCALES.has(record.ganttTimelineScale as GanttTimelineScale)
      ? (record.ganttTimelineScale as GanttTimelineScale)
      : fallback.ganttTimelineScale,
    ganttTaskNameWidth: normalizeGanttTaskNameWidth(
      Object.prototype.hasOwnProperty.call(record, "ganttTaskNameWidth")
        ? record.ganttTaskNameWidth
        : fallback.ganttTaskNameWidth
    ),
    showHeatmap: typeof record.showHeatmap === "boolean" ? record.showHeatmap : fallback.showHeatmap,
    showCriticalPathVisuals:
      typeof record.showCriticalPathVisuals === "boolean"
        ? record.showCriticalPathVisuals
        : fallback.showCriticalPathVisuals,
    showDependencyArrows:
      typeof record.showDependencyArrows === "boolean"
        ? record.showDependencyArrows
        : fallback.showDependencyArrows,
    inactiveHeatmapExpanded:
      typeof record.inactiveHeatmapExpanded === "boolean"
        ? record.inactiveHeatmapExpanded
        : fallback.inactiveHeatmapExpanded,
    expandedTaskSegments: normalizeStringArray(record.expandedTaskSegments),
    expandedResourceId:
      typeof record.expandedResourceId === "string" && record.expandedResourceId.trim().length > 0
        ? record.expandedResourceId
        : null,
    teamIntervalStart: normalizeIsoDateString(record.teamIntervalStart, fallback.teamIntervalStart),
    teamIntervalEnd: normalizeIsoDateString(record.teamIntervalEnd, fallback.teamIntervalEnd),
    selectedPlanBaselineId:
      typeof record.selectedPlanBaselineId === "string"
        ? record.selectedPlanBaselineId
        : fallback.selectedPlanBaselineId,
    analyticsRoleIds: normalizeStringArray(record.analyticsRoleIds),
    analyticsResourceIds: normalizeStringArray(record.analyticsResourceIds),
    analyticsIntervalStart: normalizeIsoDateString(record.analyticsIntervalStart, fallback.analyticsIntervalStart),
    analyticsIntervalEnd: normalizeIsoDateString(record.analyticsIntervalEnd, fallback.analyticsIntervalEnd),
    analyticsIntervalIsDefault:
      typeof record.analyticsIntervalIsDefault === "boolean"
        ? record.analyticsIntervalIsDefault
        : fallback.analyticsIntervalIsDefault,
    tableSorts: normalizeTableSorts(record.tableSorts, fallback.tableSorts),
    tableFilters: normalizeTableFilters(record.tableFilters, fallback.tableFilters),
    planFactPeriodKind: VALID_PLAN_FACT_PERIOD_KINDS.has(record.planFactPeriodKind as PlanFactPeriodKind)
      ? (record.planFactPeriodKind as PlanFactPeriodKind)
      : fallback.planFactPeriodKind,
    planFactDimension: VALID_PLAN_FACT_DIMENSIONS.has(record.planFactDimension as PlanFactDimension)
      ? (record.planFactDimension as PlanFactDimension)
      : fallback.planFactDimension,
    planFactMetric: VALID_PLAN_FACT_METRICS.has(record.planFactMetric as PlanFactMetric)
      ? (record.planFactMetric as PlanFactMetric)
      : fallback.planFactMetric,
    planFactPeriodSort: normalizeTableSortState(record.planFactPeriodSort, fallback.planFactPeriodSort),
    bottleneckMode: VALID_BOTTLENECK_MODES.has(record.bottleneckMode as BottleneckMode)
      ? (record.bottleneckMode as BottleneckMode)
      : fallback.bottleneckMode,
    bottleneckPastPeriodKind: VALID_BOTTLENECK_PERIOD_KINDS.has(
      record.bottleneckPastPeriodKind as BottleneckPastPeriodKind
    )
      ? (record.bottleneckPastPeriodKind as BottleneckPastPeriodKind)
      : fallback.bottleneckPastPeriodKind,
    bottleneckPastPeriodId:
      typeof record.bottleneckPastPeriodId === "string"
        ? record.bottleneckPastPeriodId
        : fallback.bottleneckPastPeriodId,
    periodReportKind: VALID_PERIOD_REPORT_KINDS.has(record.periodReportKind as PeriodReportKind)
      ? (record.periodReportKind as PeriodReportKind)
      : fallback.periodReportKind,
    periodReportDay: normalizeDayInputString(record.periodReportDay, fallback.periodReportDay),
    periodReportPeriodId:
      typeof record.periodReportPeriodId === "string"
        ? record.periodReportPeriodId
        : fallback.periodReportPeriodId,
    selectedScenarioIds: normalizeStringArray(record.selectedScenarioIds),
    comparisonBaselineScenarioId:
      typeof record.comparisonBaselineScenarioId === "string"
        ? record.comparisonBaselineScenarioId
        : fallback.comparisonBaselineScenarioId,
    comparisonTopMetric: VALID_TOP_METRICS.has(record.comparisonTopMetric as TopMetric)
      ? (record.comparisonTopMetric as TopMetric)
      : fallback.comparisonTopMetric,
    comparisonExpandedRoleRows: normalizeBooleanRecord(record.comparisonExpandedRoleRows),
  };
};

type ProjectCollapseSnapshot = {
  groups: Array<{ id: string; isCollapsed: boolean }>;
  tasksData: Array<{
    id: string;
    isCollapsed: boolean;
    isParent: boolean;
    level: number;
  }>;
};

export const applyPersistedProjectCollapseState = <T extends ProjectCollapseSnapshot>(
  snapshot: T,
  viewState: Pick<PersistedProjectViewState, "collapsedGroupIds" | "collapsedTopLevelEpicIds">
): T => {
  const collapsedGroupIds = new Set(viewState.collapsedGroupIds);
  const collapsedTopLevelEpicIds = new Set(viewState.collapsedTopLevelEpicIds);
  return {
    ...snapshot,
    groups: snapshot.groups.map((group) => ({
      ...group,
      isCollapsed: collapsedGroupIds.has(group.id),
    })),
    tasksData: snapshot.tasksData.map((task) =>
      task.isParent && task.level === 0
        ? { ...task, isCollapsed: collapsedTopLevelEpicIds.has(task.id) }
        : task
    ),
  };
};

export const reconcilePersistedProjectViewReferences = <T extends ProjectViewReferences>(
  state: T,
  catalog: ProjectViewReferenceCatalog
): T => {
  const validPlanBaselineIds = catalog.planBaselineIds
    ? new Set(Array.from(catalog.planBaselineIds, id => id.trim()).filter(Boolean))
    : null;
  const validScenarioIds = catalog.scenarioIds
    ? new Set(Array.from(catalog.scenarioIds, id => id.trim()).filter(Boolean))
    : null;

  const selectedPlanBaselineId =
    validPlanBaselineIds && !validPlanBaselineIds.has(state.selectedPlanBaselineId)
      ? ""
      : state.selectedPlanBaselineId;
  const selectedScenarioIds = validScenarioIds
    ? state.selectedScenarioIds.filter(id => validScenarioIds.has(id))
    : state.selectedScenarioIds;
  const comparisonBaselineScenarioId =
    validScenarioIds && !validScenarioIds.has(state.comparisonBaselineScenarioId)
      ? ""
      : state.comparisonBaselineScenarioId;
  const comparisonExpandedRoleRows = validScenarioIds
    ? Object.fromEntries(
        Object.entries(state.comparisonExpandedRoleRows).filter(([scenarioId]) => validScenarioIds.has(scenarioId))
      )
    : state.comparisonExpandedRoleRows;

  const changed =
    selectedPlanBaselineId !== state.selectedPlanBaselineId ||
    selectedScenarioIds.length !== state.selectedScenarioIds.length ||
    comparisonBaselineScenarioId !== state.comparisonBaselineScenarioId ||
    Object.keys(comparisonExpandedRoleRows).length !== Object.keys(state.comparisonExpandedRoleRows).length;

  return changed
    ? ({
        ...state,
        selectedPlanBaselineId,
        selectedScenarioIds,
        comparisonBaselineScenarioId,
        comparisonExpandedRoleRows,
      } as T)
    : state;
};
