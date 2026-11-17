import type { ProjectCalculationInputSnapshot } from "@/lib/calculation/projectCalculation";
import type { Dependency, ProjectSnapshot, Task } from "@/lib/types";

export const HISTORY_HEAVY_PROJECT_COUNTS = {
  leafTasks: 4638,
  parentTasks: 623,
  assignments: 4604,
  resources: 14,
  resourceLoads: 4141,
  dependencies: 9300,
  administrativeWorkloadNorms: 71,
} as const;

const GROUP_COUNT = 20;
const DEPENDENCY_BLOCK_SIZE = 64;
const TASKS_PER_WORKING_DAY = 20;
const DAY_MS = 86_400_000;
const START_MS = Date.UTC(2026, 0, 5, 12);
const TASK_TYPE_ID = "history-heavy-task-type";

const calendarDate = (day: number) => new Date(START_MS + day * DAY_MS);
const workingDate = (day: number) => calendarDate(Math.floor(day / 5) * 7 + day % 5);
const dateKey = (date: Date) => date.toISOString().slice(0, 10);
const resourceId = (index: number) => `history-heavy-resource-${index + 1}`;
const taskId = (index: number) => `history-heavy-task-${index + 1}`;
const parentId = (index: number) => `history-heavy-parent-${index + 1}`;
const groupId = (index: number) => `history-heavy-group-${index % GROUP_COUNT + 1}`;

export const buildHistoryHeavyProjectCalculationFixture = (): ProjectCalculationInputSnapshot => {
  const dependencyBlockCount = Math.ceil(HISTORY_HEAVY_PROJECT_COUNTS.leafTasks / DEPENDENCY_BLOCK_SIZE);
  let extraDependencies = HISTORY_HEAVY_PROJECT_COUNTS.dependencies -
    (2 * HISTORY_HEAVY_PROJECT_COUNTS.leafTasks - 3 * dependencyBlockCount);
  const resources = Array.from({ length: HISTORY_HEAVY_PROJECT_COUNTS.resources }, (_, index) => ({
    id: resourceId(index),
    firstName: "Synthetic",
    lastName: `Resource ${index + 1}`,
    roleId: null,
    color: "#111111",
    maxUnits: 40,
    hourlyRate: 0,
    isActive: true,
  }));
  const groups = Array.from({ length: GROUP_COUNT }, (_, index) => ({
    id: groupId(index),
    name: `Synthetic group ${index + 1}`,
    color: "#FFD200",
    isCollapsed: false,
    order: index,
  }));
  const leaves = Array.from({ length: HISTORY_HEAVY_PROJECT_COUNTS.leafTasks }, (_, index): Task => {
    const workingDay = Math.floor(index / TASKS_PER_WORKING_DAY);
    const startDate = workingDate(workingDay);
    const ownerIndex = Math.floor(index * HISTORY_HEAVY_PROJECT_COUNTS.parentTasks /
      HISTORY_HEAVY_PROJECT_COUNTS.leafTasks);
    const segmentCount = index % 3 === 0 ? 2 : 1;
    const hoursPerSegment = segmentCount === 2 ? 1 : 1 + (index % 3) / 2;
    const indexInBlock = index % DEPENDENCY_BLOCK_SIZE;
    const dependencies: Dependency[] = [];
    if (indexInBlock > 0) dependencies.push({ predecessorId: taskId(index - 1), type: "SS", lag: 0 });
    if (indexInBlock > 1) dependencies.push({ predecessorId: taskId(index - 2), type: "SS", lag: 0 });
    if (indexInBlock >= 3 && extraDependencies > 0) {
      dependencies.push({ predecessorId: taskId(index - 3), type: "FS", lag: 0 });
      extraDependencies -= 1;
    }
    const inProgress = index % 10 === 0;
    return {
      id: taskId(index),
      name: `Synthetic task ${index + 1}`,
      startDate,
      duration: segmentCount,
      dependencies,
      status: inProgress ? "in-progress" : "todo",
      groupId: groupId(ownerIndex),
      parentId: parentId(ownerIndex),
      isParent: false,
      isCollapsed: false,
      level: 1,
      order: index,
      taskTypeId: TASK_TYPE_ID,
      workUnits: hoursPerSegment * segmentCount,
      work: hoursPerSegment * segmentCount,
      assignedResources: index < HISTORY_HEAVY_PROJECT_COUNTS.assignments
        ? [resourceId(index % resources.length)] : [],
      constraintType: index % 4 === 0 ? "MSO" : "SNET",
      constraintDate: new Date(startDate),
      progress: inProgress ? 25 : 0,
      actualStart: inProgress ? new Date(startDate) : null,
      actualFinish: null,
      breakDates: [],
      manualWorkingDates: [],
      segments: Array.from({ length: segmentCount }, (_, segmentIndex) => ({
        id: `history-heavy-segment-${index + 1}-${segmentIndex + 1}`,
        startDate: workingDate(workingDay + segmentIndex),
        duration: 1,
        status: inProgress && segmentIndex === 0 ? "in-progress" : "todo",
        loadHours: hoursPerSegment,
      })),
    };
  });
  const parents = Array.from({ length: HISTORY_HEAVY_PROJECT_COUNTS.parentTasks }, (_, index): Task => {
    const firstChildIndex = Math.ceil(index * leaves.length / HISTORY_HEAVY_PROJECT_COUNTS.parentTasks);
    const lastChildIndex = Math.ceil((index + 1) * leaves.length / HISTORY_HEAVY_PROJECT_COUNTS.parentTasks) - 1;
    const firstChild = leaves[firstChildIndex];
    const lastChild = leaves[lastChildIndex];
    return {
      id: parentId(index),
      name: `Synthetic parent ${index + 1}`,
      startDate: new Date(firstChild.startDate),
      duration: Math.round((lastChild.startDate.getTime() - firstChild.startDate.getTime()) / DAY_MS) +
        lastChild.duration,
      dependencies: [],
      status: "todo",
      groupId: groupId(index),
      parentId: null,
      isParent: true,
      isCollapsed: false,
      level: 0,
      order: index,
      progress: 0,
    };
  });
  return {
    tasksData: [...parents, ...leaves],
    projectStartDate: calendarDate(0),
    planningPolicy: {
      activeBlockLimitPerResource: 2,
      source: "project_default",
      sourceScenarioId: null,
      deadlineBufferMode: "none",
      deadlineBufferValue: 0,
    },
    groups,
    assignments: leaves.slice(0, HISTORY_HEAVY_PROJECT_COUNTS.assignments).map((task, index) => ({
      taskId: task.id,
      resourceId: resourceId(index % resources.length),
      units: 100,
      actualHours: index % 10 === 0 ? 0.25 : 0,
      actualDaily: index % 10 === 0 ? { [dateKey(task.startDate)]: 0.25 } : {},
    })),
    resources,
    resourceCalendars: resources.map((resource, index) => ({
      resourceId: resource.id,
      workingDays: [1, 2, 3, 4, 5],
      workingHoursPerDay: 8,
      exceptions: [60, 150, 240].map((day, exceptionIndex) => ({
        id: `history-heavy-exception-${index + 1}-${exceptionIndex + 1}`,
        startDate: calendarDate(day + index % 5),
        endDate: calendarDate(day + index % 5 + 1),
        type: "vacation" as const,
      })),
    })),
    // Daily history exercises effective-entry lookup rather than a constant calendar.
    resourceLoads: Array.from({ length: HISTORY_HEAVY_PROJECT_COUNTS.resourceLoads }, (_, index) => ({
      id: `history-heavy-load-${index + 1}`,
      resourceId: resourceId(index % resources.length),
      effectiveDate: calendarDate(Math.floor(index / resources.length)),
      maxUnits: 32 + (Math.floor(index / resources.length) + index % resources.length) % 9,
    })),
    administrativeWorkloadNorms: Array.from({ length: HISTORY_HEAVY_PROJECT_COUNTS.administrativeWorkloadNorms }, (_, index) => ({
      id: `history-heavy-administrative-norm-${index + 1}`,
      resourceId: resourceId(index % resources.length),
      effectiveDate: calendarDate(Math.floor(index / resources.length) * 60),
      mode: (["percent", "hours", "detailed"] as const)[index % 3],
      capacityPercent: 5 + index % 6,
      fixedWeeklyHours: 2 + index % 2,
      dailyHoursPerWorkingDay: 0.25,
      weeklyCategoryHours: 0.5,
      otherWeeklyHours: 0.25,
    })),
    workNorms: [{ id: "history-heavy-work-norm", taskTypeId: TASK_TYPE_ID, unitCount: 1, minutesPerUnit: 60 }],
    shouldUseLightweightResourceCalcs: true,
    maxLevelingIterations: 12,
    maxAllocationDays: 730,
  };
};

export const buildHistoryHeavyProjectSnapshot = (): ProjectSnapshot => {
  const calculation = buildHistoryHeavyProjectCalculationFixture();
  return {
    tasksData: calculation.tasksData,
    groups: calculation.groups,
    roles: [],
    taskTypes: [{ id: TASK_TYPE_ID, name: "Synthetic task type", preferredRoleIds: [] }],
    workNorms: calculation.workNorms,
    epicTemplates: [],
    resources: calculation.resources,
    resourceRates: [],
    resourceLoads: calculation.resourceLoads,
    administrativeWorkloadNorms: calculation.administrativeWorkloadNorms,
    administrativeWorkloadFacts: [],
    resourcePayments: [],
    serviceExpenses: [],
    assignments: calculation.assignments,
    resourceCalendars: calculation.resourceCalendars,
    reportingPeriods: [],
    weeklyProfile: null,
    weeklyReportHistory: [],
    weeklyReportLineConfig: [],
    planningPolicy: calculation.planningPolicy,
    projectStartDate: calculation.projectStartDate,
    projectName: "Synthetic history-heavy project",
    reportingTimezone: "Indian/Antananarivo",
  };
};
