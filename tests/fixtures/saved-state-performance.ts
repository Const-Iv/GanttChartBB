import type { SavedStateSummary } from "@/lib/api";
import type { ProjectSnapshot } from "@/lib/types";

const TASK_COUNT = 2_500;
const ASSIGNMENT_COUNT = 2_400;
const BASELINE_COUNT = 2;
const SAVED_STATE_COUNT = 13;
const RESOURCE_COUNT = 40;
const REPORT_HISTORY_COUNT = 30;
const SYNTHETIC_REPORT_MARKDOWN = `QA synthetic report evidence\n${"x".repeat(100_000)}`;

const buildSnapshot = (): ProjectSnapshot => ({
  projectName: "QA Synthetic Saved-State Performance Project",
  projectStartDate: new Date("2026-01-05T00:00:00.000Z"),
  groups: Array.from({ length: 25 }, (_, index) => ({
    id: `qa-group-${index + 1}`,
    name: `QA Synthetic Group ${index + 1}`,
    color: "#D9D9D9",
    isCollapsed: false,
    order: index,
  })),
  roles: Array.from({ length: 8 }, (_, index) => ({
    id: `qa-role-${index + 1}`,
    name: `QA Synthetic Role ${index + 1}`,
    color: "#B8B8B8",
  })),
  taskTypes: [{ id: "qa-task-type", name: "QA Synthetic Task", preferredRoleIds: ["qa-role-1"] }],
  workNorms: [{ id: "qa-work-norm", taskTypeId: "qa-task-type", unitCount: 1, minutesPerUnit: 60 }],
  epicTemplates: [],
  resources: Array.from({ length: RESOURCE_COUNT }, (_, index) => ({
    id: `qa-resource-${index + 1}`,
    firstName: `QA${index + 1}`,
    lastName: "Synthetic",
    roleId: `qa-role-${(index % 8) + 1}`,
    color: "#A0A0A0",
    maxUnits: 40,
    hourlyRate: 1_000 + index,
    isActive: true,
  })),
  resourceRates: [],
  resourceLoads: [],
  resourcePayments: [],
  importHistory: [],
  serviceExpenses: [],
  assignments: Array.from({ length: ASSIGNMENT_COUNT }, (_, index) => ({
    taskId: `qa-task-${index + 1}`,
    resourceId: `qa-resource-${(index % RESOURCE_COUNT) + 1}`,
    units: 1,
    actualHours: index % 9,
    actualDaily: {
      "2026-01-05": index % 5,
      "2026-01-06": (index + 1) % 5,
    },
  })),
  resourceCalendars: [],
  reportingPeriods: [],
  weeklyProfile: null,
  weeklyReportHistory: Array.from({ length: REPORT_HISTORY_COUNT }, (_, index) => ({
    id: `qa-weekly-report-${index + 1}`,
    periodId: `qa-period-${index + 1}`,
    periodLabel: `QA Synthetic Period ${index + 1}`,
    rangeStartDate: new Date("2026-01-05T00:00:00.000Z"),
    rangeEndDate: new Date("2026-01-11T00:00:00.000Z"),
    source: "generated",
    generatedAt: new Date("2026-01-11T12:00:00.000Z"),
    updatedAt: new Date("2026-01-11T12:00:00.000Z"),
    snapshot: null,
    recommendations: { goodNews: "", challenges: "", nextGoals: "", conclusions: "" },
    narrative: { goodNews: "", challenges: "", nextGoals: "", conclusions: "" },
    markdown: SYNTHETIC_REPORT_MARKDOWN,
  })),
  weeklyReportLineConfig: [],
  tasksData: Array.from({ length: TASK_COUNT }, (_, index) => ({
    id: `qa-task-${index + 1}`,
    name: `QA Synthetic Performance Task ${String(index + 1).padStart(4, "0")} with deterministic workload`,
    startDate: new Date("2026-01-05T00:00:00.000Z"),
    duration: (index % 10) + 1,
    dependencies: [],
    status: index % 7 === 0 ? "done" : index % 3 === 0 ? "in-progress" : "todo",
    groupId: `qa-group-${(index % 25) + 1}`,
    parentId: null,
    isParent: false,
    isCollapsed: false,
    level: 0,
    order: index,
    taskTypeId: "qa-task-type",
    workUnits: 1,
    work: 8,
    assignedResources: index < ASSIGNMENT_COUNT
      ? [`qa-resource-${(index % RESOURCE_COUNT) + 1}`]
      : [],
    constraintType: "ASAP",
    constraintDate: null,
    progress: index % 101,
    actualStart: null,
    actualFinish: null,
    breakDates: [],
    manualWorkingDates: [],
  })),
});

export const buildSavedStatePerformanceFixture = () => {
  const snapshot = buildSnapshot();
  const planBaselines = Array.from({ length: BASELINE_COUNT }, (_, index) => ({
    id: `qa-baseline-${index + 1}`,
    name: `QA Synthetic Baseline ${index + 1}`,
    createdAt: `2026-08-${String(index + 1).padStart(2, "0")}T10:00:00.000Z`,
    state: snapshot,
    metadata: {
      schemaVersion: 1,
      reportingMode: "project",
      effectiveFrom: null,
      reason: "synthetic-performance-fixture",
      scopeHash: `qa-scope-${index + 1}`,
      formulaVersion: "qa/v1",
      sourceBaselineId: null,
      immutable: true,
    },
  }));
  const savedStates: SavedStateSummary[] = Array.from(
    { length: SAVED_STATE_COUNT },
    (_, index) => ({
      id: `qa-save-${index + 1}`,
      name: `QA Synthetic Save ${index + 1}`,
      createdAt: `2026-08-${String(index + 1).padStart(2, "0")}T12:00:00.000Z`,
      isPinned: index < 3,
      pinnedAt: index < 3 ? `2026-08-${String(index + 1).padStart(2, "0")}T12:05:00.000Z` : null,
    }),
  );
  const workspace = {
    version: 3 as const,
    state: snapshot,
    viewState: null,
    scenarios: [],
    planBaselines,
    periodPlanVersions: [],
    pmPlanVersions: [],
    pmPlanCorrectAssignments: [],
    pmPlanDeletionBackups: [],
    taskCompletionEvents: [],
  };

  return {
    snapshot,
    workspace,
    savedStates,
    counts: {
      tasks: TASK_COUNT,
      assignments: ASSIGNMENT_COUNT,
      baselines: BASELINE_COUNT,
      saves: SAVED_STATE_COUNT,
    },
  };
};
