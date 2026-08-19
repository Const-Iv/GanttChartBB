import type {
  ProjectViewDictTab,
  GanttPresentationMode,
  GanttTimelineScale,
  PersistedProjectViewState,
} from "@/lib/projectViewState";
import {
  createDefaultPersistedProjectViewState,
  normalizePersistedProjectViewState,
} from "@/lib/projectViewState";
import type { TopMetric } from "@/lib/scenarios/comparisonAnalysis";
import type {
  ProjectSnapshot,
  Scenario,
  ScenarioCalculatedSchedule,
  ScenarioEpic,
  ScenarioLine,
  ScenarioPlanningConstraint,
  ScheduleValidationError,
} from "@/lib/types";
import type { HistoryTab } from "@/lib/history/moduleHistory";

const parsePersistedDate = (value: string | null) => (value ? new Date(value) : null);

export interface ScenarioGroupEpicBuilderDraft {
  templateId: string;
  epicBaseName: string;
  epicCount: string;
}

export const SCENARIO_GROUP_EPIC_BUILDER_DRAFT_DEFAULT: ScenarioGroupEpicBuilderDraft = {
  templateId: "",
  epicBaseName: "",
  epicCount: "1",
};

export type WorkspaceViewState = {
  activeTab: HistoryTab;
  dictTab: ProjectViewDictTab;
  taskFilters: PersistedProjectViewState["taskFilters"];
  ganttGroupFilterIds: string[];
  ganttGroupFilterImplicitAll: boolean;
  ganttResourceFilterIds: string[];
  ganttResourceFilterImplicitAll: boolean;
  ganttIncludeUnassigned: boolean;
  taskViewShowCompleted: boolean;
  collapsedGroupIds: string[];
  collapsedTopLevelEpicIds: string[];
  timelineSortMode: PersistedProjectViewState["timelineSortMode"];
  ganttPresentationMode: GanttPresentationMode;
  ganttTimelineScale: GanttTimelineScale;
  ganttTaskNameWidth: PersistedProjectViewState["ganttTaskNameWidth"];
  showHeatmap: boolean;
  showCriticalPathVisuals: boolean;
  showDependencyArrows: boolean;
  inactiveHeatmapExpanded: boolean;
  expandedTaskSegments: string[];
  expandedResourceId: string | null;
  teamIntervalStart: Date | null;
  teamIntervalEnd: Date | null;
  selectedPlanBaselineId: string;
  analyticsRoleIds: string[];
  analyticsResourceIds: string[];
  analyticsIntervalStart: Date | null;
  analyticsIntervalEnd: Date | null;
  analyticsIntervalIsDefault: boolean;
  tableSorts: PersistedProjectViewState["tableSorts"];
  tableFilters: PersistedProjectViewState["tableFilters"];
  planFactPeriodKind: PersistedProjectViewState["planFactPeriodKind"];
  planFactDimension: PersistedProjectViewState["planFactDimension"];
  planFactMetric: PersistedProjectViewState["planFactMetric"];
  planFactPeriodSort: PersistedProjectViewState["planFactPeriodSort"];
  bottleneckMode: PersistedProjectViewState["bottleneckMode"];
  bottleneckPastPeriodKind: PersistedProjectViewState["bottleneckPastPeriodKind"];
  bottleneckPastPeriodId: string;
  periodReportKind: PersistedProjectViewState["periodReportKind"];
  periodReportDay: string;
  periodReportPeriodId: string;
  selectedScenarioIds: string[];
  comparisonBaselineScenarioId: string;
  comparisonTopMetric: TopMetric;
  comparisonExpandedRoleRows: Record<string, boolean>;
};

export type WorkspaceDomainState = ProjectSnapshot;

export interface WorkspaceScenarioState {
  editingScenario: Scenario | null;
  scenarioNameDraft: string;
  scenarioLines: ScenarioLine[];
  scenarioEpics: ScenarioEpic[];
  scenarioEpicGroups: Array<{
    id: string;
    name: string;
    order: number;
  }>;
  scenarioStartDateDraft: Date;
  scenarioGroupBaseNameDraft: string;
  scenarioGroupCountDraft: string;
  scenarioGroupEpicBuilderDrafts: Record<string, ScenarioGroupEpicBuilderDraft>;
  scenarioCalculatedSchedule: ScenarioCalculatedSchedule | null;
  scenarioPlanningConstraint: ScenarioPlanningConstraint;
}

export interface WorkspaceStoreState {
  domain: WorkspaceDomainState;
  view: WorkspaceViewState;
  scenario: WorkspaceScenarioState;
}

export type WorkspaceUpdater<T> = (previous: T) => T;

export type WorkspaceCommand =
  | {
      type: "hydrate";
      state: WorkspaceStoreState;
    }
  | {
      type: "update-domain";
      updater: WorkspaceUpdater<WorkspaceDomainState>;
    }
  | {
      type: "update-view";
      updater: WorkspaceUpdater<WorkspaceViewState>;
    }
  | {
      type: "update-scenario";
      updater: WorkspaceUpdater<WorkspaceScenarioState>;
    };

export type WorkspaceSelector<T> = (state: WorkspaceStoreState) => T;

export interface WorkspaceSelectorResult<T> {
  value: T;
}

export const createDefaultWorkspaceViewState = (
  projectStartDate?: Date | null,
  now: Date = new Date()
): WorkspaceViewState => {
  const persisted = createDefaultPersistedProjectViewState(projectStartDate, now);
  return {
    activeTab: persisted.activeTab,
    dictTab: persisted.dictTab,
    taskFilters: { ...persisted.taskFilters },
    ganttGroupFilterIds: [...persisted.ganttGroupFilterIds],
    ganttGroupFilterImplicitAll: persisted.ganttGroupFilterImplicitAll,
    ganttResourceFilterIds: [...persisted.ganttResourceFilterIds],
    ganttResourceFilterImplicitAll: persisted.ganttResourceFilterImplicitAll,
    ganttIncludeUnassigned: persisted.ganttIncludeUnassigned,
    taskViewShowCompleted: persisted.taskViewShowCompleted,
    collapsedGroupIds: [...persisted.collapsedGroupIds],
    collapsedTopLevelEpicIds: [...persisted.collapsedTopLevelEpicIds],
    timelineSortMode: persisted.timelineSortMode,
    ganttPresentationMode: persisted.ganttPresentationMode,
    ganttTimelineScale: persisted.ganttTimelineScale,
    ganttTaskNameWidth: persisted.ganttTaskNameWidth,
    showHeatmap: persisted.showHeatmap,
    showCriticalPathVisuals: persisted.showCriticalPathVisuals,
    showDependencyArrows: persisted.showDependencyArrows,
    inactiveHeatmapExpanded: persisted.inactiveHeatmapExpanded,
    expandedTaskSegments: [...persisted.expandedTaskSegments],
    expandedResourceId: persisted.expandedResourceId,
    teamIntervalStart: parsePersistedDate(persisted.teamIntervalStart),
    teamIntervalEnd: parsePersistedDate(persisted.teamIntervalEnd),
    selectedPlanBaselineId: persisted.selectedPlanBaselineId,
    analyticsRoleIds: [...persisted.analyticsRoleIds],
    analyticsResourceIds: [...persisted.analyticsResourceIds],
    analyticsIntervalStart: parsePersistedDate(persisted.analyticsIntervalStart),
    analyticsIntervalEnd: parsePersistedDate(persisted.analyticsIntervalEnd),
    analyticsIntervalIsDefault: persisted.analyticsIntervalIsDefault,
    tableSorts: { ...persisted.tableSorts },
    tableFilters: Object.fromEntries(
      Object.entries(persisted.tableFilters).map(([key, filters]) => [key, { ...filters }])
    ),
    planFactPeriodKind: persisted.planFactPeriodKind,
    planFactDimension: persisted.planFactDimension,
    planFactMetric: persisted.planFactMetric,
    planFactPeriodSort: persisted.planFactPeriodSort ? { ...persisted.planFactPeriodSort } : null,
    bottleneckMode: persisted.bottleneckMode,
    bottleneckPastPeriodKind: persisted.bottleneckPastPeriodKind,
    bottleneckPastPeriodId: persisted.bottleneckPastPeriodId,
    periodReportKind: persisted.periodReportKind,
    periodReportDay: persisted.periodReportDay,
    periodReportPeriodId: persisted.periodReportPeriodId,
    selectedScenarioIds: [...persisted.selectedScenarioIds],
    comparisonBaselineScenarioId: persisted.comparisonBaselineScenarioId,
    comparisonTopMetric: persisted.comparisonTopMetric,
    comparisonExpandedRoleRows: { ...persisted.comparisonExpandedRoleRows },
  };
};

export const hydrateWorkspaceViewState = (
  value: PersistedProjectViewState | null,
  projectStartDate?: Date | null,
  now: Date = new Date()
): WorkspaceViewState => {
  const persisted =
    value !== null
      ? normalizePersistedProjectViewState(value, projectStartDate, now)
      : createDefaultPersistedProjectViewState(projectStartDate, now);

  return {
    activeTab: persisted.activeTab,
    dictTab: persisted.dictTab,
    taskFilters: { ...persisted.taskFilters },
    ganttGroupFilterIds: [...persisted.ganttGroupFilterIds],
    ganttGroupFilterImplicitAll: persisted.ganttGroupFilterImplicitAll,
    ganttResourceFilterIds: [...persisted.ganttResourceFilterIds],
    ganttResourceFilterImplicitAll: persisted.ganttResourceFilterImplicitAll,
    ganttIncludeUnassigned: persisted.ganttIncludeUnassigned,
    taskViewShowCompleted: persisted.taskViewShowCompleted,
    collapsedGroupIds: [...persisted.collapsedGroupIds],
    collapsedTopLevelEpicIds: [...persisted.collapsedTopLevelEpicIds],
    timelineSortMode: persisted.timelineSortMode,
    ganttPresentationMode: persisted.ganttPresentationMode,
    ganttTimelineScale: persisted.ganttTimelineScale,
    ganttTaskNameWidth: persisted.ganttTaskNameWidth,
    showHeatmap: persisted.showHeatmap,
    showCriticalPathVisuals: persisted.showCriticalPathVisuals,
    showDependencyArrows: persisted.showDependencyArrows,
    inactiveHeatmapExpanded: persisted.inactiveHeatmapExpanded,
    expandedTaskSegments: [...persisted.expandedTaskSegments],
    expandedResourceId: persisted.expandedResourceId,
    teamIntervalStart: parsePersistedDate(persisted.teamIntervalStart),
    teamIntervalEnd: parsePersistedDate(persisted.teamIntervalEnd),
    selectedPlanBaselineId: persisted.selectedPlanBaselineId,
    analyticsRoleIds: [...persisted.analyticsRoleIds],
    analyticsResourceIds: [...persisted.analyticsResourceIds],
    analyticsIntervalStart: parsePersistedDate(persisted.analyticsIntervalStart),
    analyticsIntervalEnd: parsePersistedDate(persisted.analyticsIntervalEnd),
    analyticsIntervalIsDefault: persisted.analyticsIntervalIsDefault,
    tableSorts: { ...persisted.tableSorts },
    tableFilters: Object.fromEntries(
      Object.entries(persisted.tableFilters).map(([key, filters]) => [key, { ...filters }])
    ),
    planFactPeriodKind: persisted.planFactPeriodKind,
    planFactDimension: persisted.planFactDimension,
    planFactMetric: persisted.planFactMetric,
    planFactPeriodSort: persisted.planFactPeriodSort ? { ...persisted.planFactPeriodSort } : null,
    bottleneckMode: persisted.bottleneckMode,
    bottleneckPastPeriodKind: persisted.bottleneckPastPeriodKind,
    bottleneckPastPeriodId: persisted.bottleneckPastPeriodId,
    periodReportKind: persisted.periodReportKind,
    periodReportDay: persisted.periodReportDay,
    periodReportPeriodId: persisted.periodReportPeriodId,
    selectedScenarioIds: [...persisted.selectedScenarioIds],
    comparisonBaselineScenarioId: persisted.comparisonBaselineScenarioId,
    comparisonTopMetric: persisted.comparisonTopMetric,
    comparisonExpandedRoleRows: { ...persisted.comparisonExpandedRoleRows },
  };
};

const serializeWorkspaceViewStateBase = (
  value: WorkspaceViewState,
  activeTab: HistoryTab,
  projectStartDate?: Date | null,
  now: Date = new Date()
): PersistedProjectViewState =>
  normalizePersistedProjectViewState(
    {
      activeTab,
      dictTab: value.dictTab,
      taskFilters: { ...value.taskFilters },
      ganttGroupFilterIds: [...value.ganttGroupFilterIds],
      ganttGroupFilterImplicitAll: value.ganttGroupFilterImplicitAll,
      ganttResourceFilterIds: [...value.ganttResourceFilterIds],
      ganttResourceFilterImplicitAll: value.ganttResourceFilterImplicitAll,
      ganttIncludeUnassigned: value.ganttIncludeUnassigned,
      taskViewShowCompleted: value.taskViewShowCompleted,
      collapsedGroupIds: [...value.collapsedGroupIds],
      collapsedTopLevelEpicIds: [...value.collapsedTopLevelEpicIds],
      timelineSortMode: value.timelineSortMode,
      ganttPresentationMode: value.ganttPresentationMode,
      ganttTimelineScale: value.ganttTimelineScale,
      ganttTaskNameWidth: value.ganttTaskNameWidth,
      showHeatmap: value.showHeatmap,
      showCriticalPathVisuals: value.showCriticalPathVisuals,
      showDependencyArrows: value.showDependencyArrows,
      inactiveHeatmapExpanded: value.inactiveHeatmapExpanded,
      expandedTaskSegments: [...value.expandedTaskSegments],
      expandedResourceId: value.expandedResourceId,
      teamIntervalStart: value.teamIntervalStart?.toISOString() ?? null,
      teamIntervalEnd: value.teamIntervalEnd?.toISOString() ?? null,
      selectedPlanBaselineId: value.selectedPlanBaselineId,
      analyticsRoleIds: [...value.analyticsRoleIds],
      analyticsResourceIds: [...value.analyticsResourceIds],
      analyticsIntervalStart: value.analyticsIntervalStart?.toISOString() ?? null,
      analyticsIntervalEnd: value.analyticsIntervalEnd?.toISOString() ?? null,
      analyticsIntervalIsDefault: value.analyticsIntervalIsDefault,
      tableSorts: { ...value.tableSorts },
      tableFilters: Object.fromEntries(
        Object.entries(value.tableFilters).map(([key, filters]) => [key, { ...filters }])
      ),
      planFactPeriodKind: value.planFactPeriodKind,
      planFactDimension: value.planFactDimension,
      planFactMetric: value.planFactMetric,
      planFactPeriodSort: value.planFactPeriodSort ? { ...value.planFactPeriodSort } : null,
      bottleneckMode: value.bottleneckMode,
      bottleneckPastPeriodKind: value.bottleneckPastPeriodKind,
      bottleneckPastPeriodId: value.bottleneckPastPeriodId,
      periodReportKind: value.periodReportKind,
      periodReportDay: value.periodReportDay,
      periodReportPeriodId: value.periodReportPeriodId,
      selectedScenarioIds: [...value.selectedScenarioIds],
      comparisonBaselineScenarioId: value.comparisonBaselineScenarioId,
      comparisonTopMetric: value.comparisonTopMetric,
      comparisonExpandedRoleRows: { ...value.comparisonExpandedRoleRows },
    },
    projectStartDate,
    now
  );

export const serializeWorkspaceViewState = (
  value: WorkspaceViewState,
  projectStartDate?: Date | null,
  now: Date = new Date()
): PersistedProjectViewState => serializeWorkspaceViewStateBase(value, value.activeTab, projectStartDate, now);

export const serializeWorkspaceAutosaveViewState = (
  value: WorkspaceViewState,
  loadedActiveTab: HistoryTab | null | undefined,
  projectStartDate?: Date | null,
  now: Date = new Date()
): PersistedProjectViewState =>
  serializeWorkspaceViewStateBase(value, loadedActiveTab ?? value.activeTab, projectStartDate, now);

export const createDefaultWorkspaceScenarioState = (
  projectStartDate: Date
): WorkspaceScenarioState => ({
  editingScenario: null,
  scenarioNameDraft: "",
  scenarioLines: [],
  scenarioEpics: [],
  scenarioEpicGroups: [],
  scenarioStartDateDraft: new Date(projectStartDate),
  scenarioGroupBaseNameDraft: "Курс №",
  scenarioGroupCountDraft: "5",
  scenarioGroupEpicBuilderDrafts: {},
  scenarioCalculatedSchedule: null,
  scenarioPlanningConstraint: {
    mode: "none",
    cycleBudget: null,
    targetDeadline: null,
    cycleSource: "project_reporting_periods",
    includeServices: true,
    activeBlockLimitPerResource: 5,
    interchangeableRoleIds: [],
  },
});

export const createWorkspaceStoreState = (params: {
  domain: WorkspaceDomainState;
  view: WorkspaceViewState;
  scenario: WorkspaceScenarioState;
}): WorkspaceStoreState => ({
  domain: params.domain,
  view: params.view,
  scenario: params.scenario,
});

export const cloneWorkspaceScenarioState = (
  state: WorkspaceScenarioState
): WorkspaceScenarioState => ({
  editingScenario: state.editingScenario,
  scenarioNameDraft: state.scenarioNameDraft,
  scenarioLines: state.scenarioLines.map((line) => ({
    ...line,
    assignments: line.assignments?.map((assignment) => ({ ...assignment })),
    dependencies: line.dependencies?.map((dependency) => ({ ...dependency })),
  })),
  scenarioEpics: state.scenarioEpics.map((epic) => ({ ...epic })),
  scenarioEpicGroups: state.scenarioEpicGroups.map((group) => ({ ...group })),
  scenarioStartDateDraft: new Date(state.scenarioStartDateDraft),
  scenarioGroupBaseNameDraft: state.scenarioGroupBaseNameDraft,
  scenarioGroupCountDraft: state.scenarioGroupCountDraft,
  scenarioGroupEpicBuilderDrafts: Object.fromEntries(
    Object.entries(state.scenarioGroupEpicBuilderDrafts).map(([key, draft]) => [key, { ...draft }])
  ),
  scenarioCalculatedSchedule: state.scenarioCalculatedSchedule
    ? {
        ...state.scenarioCalculatedSchedule,
        slots: state.scenarioCalculatedSchedule.slots.map((slot) => ({
          ...slot,
          hoursPerDay: { ...slot.hoursPerDay },
        })),
        unfixableErrors: state.scenarioCalculatedSchedule.unfixableErrors?.map(
          (error: ScheduleValidationError) => ({
            ...error,
            details: { ...error.details },
          })
        ),
      }
    : null,
  scenarioPlanningConstraint: { ...state.scenarioPlanningConstraint },
});
