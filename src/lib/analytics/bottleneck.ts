import { findEffectiveEntry, normalizeToLocalMidnight } from "@/lib/dateUtils";
import { calculateSchedule } from "@/lib/schedule/calculateSchedule";
import { getTaskFinishDateByDuration } from "@/lib/schedule/dates";
import type {
  ReportingPeriod,
  Resource,
  ResourceCalendar,
  ResourceLoadEntry,
  Task,
  TaskAssignment,
} from "@/lib/types";

const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_WORKING_DAYS = [1, 2, 3, 4, 5];
const DEFAULT_WEEKLY_HOURS = 40;
const DEADLINE_IMPACT_ROW_LIMIT = 3;
const DEADLINE_IMPACT_EXACT_SIMULATION_LIMIT = 40;

type DailyHoursMap = Map<string, Record<string, number>>;

type ResourceLoadByTaskMap = Map<string, Map<string, Record<string, number>>>;

export type BottleneckMode = "past_fact" | "hybrid_forecast";

export type BottleneckPastPeriodKind = "week" | "cycle";

export type BottleneckCpResourceRow = {
  resourceId: string;
  resourceName: string;
  cpHours: number;
  capacityHours: number;
  cpLoadPercent: number;
};

export type BottleneckBacklogRow = {
  resourceId: string;
  resourceName: string;
  remainingHours: number;
  avgAvailableHoursPerDay: number;
  backlogDays: number | null;
};

export type BottleneckDeadlineImpactRow = {
  taskId: string;
  taskName: string;
  deadlineShiftDays: number;
  taskWorkHours: number;
  order: number;
};

export type BottleneckWeekCell = {
  periodId: string;
  hours: number;
  capacityHours: number;
  percent: number;
};

export type BottleneckWeekColumn = {
  periodId: string;
  label: string;
  startDate: Date;
  endDate: Date;
};

export type BottleneckHeatmapRow = {
  resourceId: string;
  resourceName: string;
  cells: BottleneckWeekCell[];
};

export type BottleneckPeriodOption = {
  id: string;
  label: string;
  kind: BottleneckPastPeriodKind;
  startDate: Date;
  endDate: Date;
  order: number;
};

export type BottleneckAnalysisResult = {
  mode: BottleneckMode;
  pastPeriodKind: BottleneckPastPeriodKind;
  pastPeriodOptions: BottleneckPeriodOption[];
  selectedPastPeriodId: string | null;
  selectedPastPeriodLabel: string | null;
  dataBoundaryDate: Date | null;
  analysisRangeStart: Date | null;
  analysisRangeEnd: Date | null;
  cpWindowStart: Date | null;
  cpWindowEnd: Date | null;
  cpRows: BottleneckCpResourceRow[];
  backlogRows: BottleneckBacklogRow[];
  deadlineImpactRows: BottleneckDeadlineImpactRow[];
  heatmapColumns: BottleneckWeekColumn[];
  heatmapRows: BottleneckHeatmapRow[];
};

export type BuildBottleneckAnalysisParams = {
  mode: BottleneckMode;
  pastPeriodKind: BottleneckPastPeriodKind;
  selectedPastPeriodId: string | null;
  reportingPeriods: ReportingPeriod[];
  analyticsIntervalStart: Date | null;
  analyticsIntervalEnd: Date | null;
  tasks: Task[];
  tasksForSchedule: Task[];
  assignments: TaskAssignment[];
  resources: Resource[];
  resourceCalendars: ResourceCalendar[];
  resourceLoads: ResourceLoadEntry[];
  projectStartDate: Date;
  projectDeadline: Date;
  resourceLoadMap: DailyHoursMap;
  taskResourceLoadMap: ResourceLoadByTaskMap;
  resourceActualDailyMap: DailyHoursMap;
  now?: Date;
  getTaskWorkHours?: (task: Task) => number;
};

const normalizeDate = (date: Date) => normalizeToLocalMidnight(date);

const formatDateKey = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const parseDateKey = (value: string) => {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, (month || 1) - 1, day || 1);
};

const getResourceDisplayName = (resource: Resource) => {
  const firstName = (resource.firstName || "").trim();
  const lastName = (resource.lastName || "").trim();
  const fullName = `${firstName} ${lastName}`.trim();
  if (fullName) return fullName;
  if (resource.nickname) return resource.nickname;
  return "Без имени";
};

const round2 = (value: number) => Math.round(value * 100) / 100;

const getTaskFinishDate = (task: Task) => {
  return task.earlyFinish ? new Date(task.earlyFinish) : getTaskFinishDateByDuration(task);
};

const sortDateRange = (left: Date, right: Date): [Date, Date] => {
  const normalizedLeft = normalizeDate(left);
  const normalizedRight = normalizeDate(right);
  if (normalizedLeft.getTime() <= normalizedRight.getTime()) {
    return [normalizedLeft, normalizedRight];
  }
  return [normalizedRight, normalizedLeft];
};

const intersectDateRanges = (
  firstStart: Date,
  firstEnd: Date,
  secondStart: Date,
  secondEnd: Date
): [Date, Date] | null => {
  const [aStart, aEnd] = sortDateRange(firstStart, firstEnd);
  const [bStart, bEnd] = sortDateRange(secondStart, secondEnd);
  const start = new Date(Math.max(aStart.getTime(), bStart.getTime()));
  const end = new Date(Math.min(aEnd.getTime(), bEnd.getTime()));
  if (start.getTime() > end.getTime()) return null;
  return [start, end];
};

const iterateDatesInRange = (
  startDate: Date,
  endDate: Date,
  cb: (date: Date, dateKey: string) => void
) => {
  const [start, end] = sortDateRange(startDate, endDate);
  const cursor = new Date(start);
  let guard = 0;
  while (cursor.getTime() <= end.getTime() && guard < 100000) {
    guard += 1;
    const key = formatDateKey(cursor);
    cb(new Date(cursor), key);
    cursor.setDate(cursor.getDate() + 1);
  }
};

const buildResourceLoadsByResource = (resourceLoads: ResourceLoadEntry[]) => {
  const byResource = new Map<string, ResourceLoadEntry[]>();
  resourceLoads.forEach((entry) => {
    if (!byResource.has(entry.resourceId)) {
      byResource.set(entry.resourceId, []);
    }
    byResource.get(entry.resourceId)?.push(entry);
  });
  byResource.forEach((entries) => {
    entries.sort(
      (left, right) => normalizeDate(left.effectiveDate).getTime() - normalizeDate(right.effectiveDate).getTime()
    );
  });
  return byResource;
};

const buildResourceCalendarByResource = (resourceCalendars: ResourceCalendar[]) => {
  const map = new Map<string, ResourceCalendar>();
  resourceCalendars.forEach((calendar) => map.set(calendar.resourceId, calendar));
  return map;
};

const isDateWithinRange = (target: Date, start: Date, end: Date) => {
  const normalizedTarget = normalizeDate(target).getTime();
  const normalizedStart = normalizeDate(start).getTime();
  const normalizedEnd = normalizeDate(end).getTime();
  return normalizedTarget >= normalizedStart && normalizedTarget <= normalizedEnd;
};

const getResourceDailyCapacity = (params: {
  resource: Resource;
  date: Date;
  resourceLoadsByResource: Map<string, ResourceLoadEntry[]>;
  resourceCalendarByResource: Map<string, ResourceCalendar>;
}) => {
  const { resource, date, resourceLoadsByResource, resourceCalendarByResource } = params;
  const calendar = resourceCalendarByResource.get(resource.id);
  const workingDays = calendar?.workingDays?.length ? calendar.workingDays : DEFAULT_WORKING_DAYS;
  const isWorkingDay = workingDays.includes(date.getDay());
  if (!isWorkingDay) return 0;

  const hasException = (calendar?.exceptions || []).some((exception) =>
    isDateWithinRange(date, exception.startDate, exception.endDate)
  );
  if (hasException) return 0;

  const loadEntries = resourceLoadsByResource.get(resource.id) || [];
  const matchedLoad = findEffectiveEntry(loadEntries, date, (entry) => entry.effectiveDate);
  const weeklyHours =
    typeof matchedLoad?.maxUnits === "number"
      ? matchedLoad.maxUnits
      : typeof resource.maxUnits === "number"
      ? resource.maxUnits
      : DEFAULT_WEEKLY_HOURS;

  if (workingDays.length === 0) return 0;
  return weeklyHours / workingDays.length;
};

const cloneTaskForSimulation = (task: Task): Task => ({
  ...task,
  startDate: new Date(task.startDate),
  dependencies: (task.dependencies || []).map((dep) => ({ ...dep })),
  constraintDate: task.constraintDate ? new Date(task.constraintDate) : null,
  actualStart: task.actualStart ? new Date(task.actualStart) : null,
  actualFinish: task.actualFinish ? new Date(task.actualFinish) : null,
  breakDates: [...(task.breakDates || [])],
  manualWorkingDates: [...(task.manualWorkingDates || [])],
  segments: task.segments?.map((segment) => ({
    ...segment,
    startDate: new Date(segment.startDate),
  })),
});

const compareDeadlineImpactRows = (
  left: BottleneckDeadlineImpactRow,
  right: BottleneckDeadlineImpactRow
) => {
  if (right.deadlineShiftDays !== left.deadlineShiftDays) {
    return right.deadlineShiftDays - left.deadlineShiftDays;
  }
  if (right.taskWorkHours !== left.taskWorkHours) {
    return right.taskWorkHours - left.taskWorkHours;
  }
  return left.order - right.order;
};

const estimateCriticalTaskDeadlineShiftDays = (task: Task) => {
  const currentFinish = getTaskFinishDate(task);
  const extendedFinish = getTaskFinishDate({
    ...task,
    earlyFinish: undefined,
    duration: Math.max(1, (task.duration || 1) + 1),
  });
  const shiftDays = Math.round(
    (normalizeDate(extendedFinish).getTime() - normalizeDate(currentFinish).getTime()) / ONE_DAY_MS
  );
  return Math.max(1, shiftDays);
};

const buildEstimatedDeadlineImpactRows = (
  candidates: Task[],
  getTaskWorkHours: (task: Task) => number
) =>
  candidates
    .map((candidate) => ({
      taskId: candidate.id,
      taskName: candidate.name,
      deadlineShiftDays: estimateCriticalTaskDeadlineShiftDays(candidate),
      taskWorkHours: round2(getTaskWorkHours(candidate)),
      order: candidate.order,
    }))
    .sort(compareDeadlineImpactRows)
    .slice(0, DEADLINE_IMPACT_ROW_LIMIT);

const buildExactDeadlineImpactRows = (params: {
  candidates: Task[];
  tasksForSchedule: Task[];
  projectStartDate: Date;
  baselineDeadline: Date;
  getTaskWorkHours: (task: Task) => number;
}) => {
  const {
    candidates,
    tasksForSchedule,
    projectStartDate,
    baselineDeadline,
    getTaskWorkHours,
  } = params;
  const rows: BottleneckDeadlineImpactRow[] = [];

  candidates.forEach((candidate) => {
    const simulationInput = tasksForSchedule.map(cloneTaskForSimulation);
    const target = simulationInput.find((task) => task.id === candidate.id);
    if (!target) return;
    target.duration = Math.max(1, (target.duration || 1) + 1);

    const simulated = calculateSchedule(simulationInput, projectStartDate);
    if (simulated.length === 0) return;
    const simulatedDeadlineMs = Math.max(
      ...simulated.map((task) => normalizeDate(getTaskFinishDate(task)).getTime())
    );
    const simulatedDeadline = new Date(simulatedDeadlineMs);
    const shiftDays = Math.round((simulatedDeadline.getTime() - baselineDeadline.getTime()) / ONE_DAY_MS);
    if (shiftDays <= 0) return;

    rows.push({
      taskId: candidate.id,
      taskName: candidate.name,
      deadlineShiftDays: shiftDays,
      taskWorkHours: round2(getTaskWorkHours(candidate)),
      order: candidate.order,
    });
  });

  return rows.sort(compareDeadlineImpactRows).slice(0, DEADLINE_IMPACT_ROW_LIMIT);
};

const getDefaultTaskWorkHours = (task: Task) => {
  if (typeof task.work === "number" && task.work > 0) return task.work;
  return 0;
};

const buildTaskActualHoursMap = (assignments: TaskAssignment[]) => {
  const map = new Map<string, number>();
  assignments.forEach((assignment) => {
    const actualDaily = assignment.actualDaily;
    if (actualDaily && Object.keys(actualDaily).length > 0) {
      const sum = Object.values(actualDaily).reduce((acc, hours) => {
        if (typeof hours !== "number" || !Number.isFinite(hours) || hours <= 0) return acc;
        return acc + hours;
      }, 0);
      map.set(assignment.taskId, (map.get(assignment.taskId) || 0) + sum);
      return;
    }
    const actualHours = assignment.actualHours || 0;
    if (actualHours <= 0) return;
    map.set(assignment.taskId, (map.get(assignment.taskId) || 0) + actualHours);
  });
  return map;
};

const buildAssignmentsByTask = (assignments: TaskAssignment[]) => {
  const map = new Map<string, TaskAssignment[]>();
  assignments.forEach((assignment) => {
    if (!map.has(assignment.taskId)) {
      map.set(assignment.taskId, []);
    }
    map.get(assignment.taskId)?.push(assignment);
  });
  return map;
};

const getHoursFromResourceDailyMap = (map: DailyHoursMap, resourceId: string, dateKey: string) => {
  const byDate = map.get(resourceId) || {};
  const value = byDate[dateKey];
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return value;
};

const buildCpActualHoursByResource = (params: {
  assignments: TaskAssignment[];
  cpTaskIdSet: Set<string>;
  tasksById: Map<string, Task>;
}) => {
  const { assignments, cpTaskIdSet, tasksById } = params;
  const map = new Map<string, Record<string, number>>();

  assignments.forEach((assignment) => {
    if (!cpTaskIdSet.has(assignment.taskId)) return;
    if (!map.has(assignment.resourceId)) {
      map.set(assignment.resourceId, {});
    }
    const byDate = map.get(assignment.resourceId) || {};

    const actualDaily = assignment.actualDaily;
    if (actualDaily && Object.keys(actualDaily).length > 0) {
      Object.entries(actualDaily).forEach(([dateKey, hours]) => {
        if (typeof hours !== "number" || !Number.isFinite(hours) || hours <= 0) return;
        byDate[dateKey] = (byDate[dateKey] || 0) + hours;
      });
      map.set(assignment.resourceId, byDate);
      return;
    }

    const actualHours = assignment.actualHours || 0;
    if (actualHours <= 0) {
      map.set(assignment.resourceId, byDate);
      return;
    }

    const task = tasksById.get(assignment.taskId);
    if (!task) {
      map.set(assignment.resourceId, byDate);
      return;
    }

    const dateKey = formatDateKey(task.startDate);
    byDate[dateKey] = (byDate[dateKey] || 0) + actualHours;
    map.set(assignment.resourceId, byDate);
  });

  return map;
};

const buildCpPlannedHoursByResource = (params: {
  cpTaskIdSet: Set<string>;
  taskResourceLoadMap: ResourceLoadByTaskMap;
}) => {
  const { cpTaskIdSet, taskResourceLoadMap } = params;
  const map = new Map<string, Record<string, number>>();

  cpTaskIdSet.forEach((taskId) => {
    const byResource = taskResourceLoadMap.get(taskId);
    if (!byResource) return;
    byResource.forEach((byDate, resourceId) => {
      if (!map.has(resourceId)) {
        map.set(resourceId, {});
      }
      const target = map.get(resourceId) || {};
      Object.entries(byDate).forEach(([dateKey, hours]) => {
        if (typeof hours !== "number" || !Number.isFinite(hours) || hours <= 0) return;
        target[dateKey] = (target[dateKey] || 0) + hours;
      });
      map.set(resourceId, target);
    });
  });

  return map;
};

const resolvePastPeriods = (params: {
  reportingPeriods: ReportingPeriod[];
  kind: BottleneckPastPeriodKind;
  selectedId: string | null;
  now: Date;
}) => {
  const { reportingPeriods, kind, selectedId, now } = params;
  const today = normalizeDate(now);
  const options = reportingPeriods
    .filter((period) => period.kind === kind)
    .filter((period) => normalizeDate(new Date(period.endDate)).getTime() < today.getTime())
    .slice()
    .sort((left, right) => left.order - right.order)
    .map((period) => ({
      id: period.id,
      label: period.label,
      kind,
      startDate: normalizeDate(new Date(period.startDate)),
      endDate: normalizeDate(new Date(period.endDate)),
      order: period.order,
    }));

  const selected =
    (selectedId && options.find((option) => option.id === selectedId)) ||
    options[options.length - 1] ||
    null;

  return { options, selected };
};

const resolveAnalysisRange = (params: {
  mode: BottleneckMode;
  selectedPastPeriod: BottleneckPeriodOption | null;
  analyticsIntervalStart: Date | null;
  analyticsIntervalEnd: Date | null;
  projectStartDate: Date;
  projectDeadline: Date;
}) => {
  const {
    mode,
    selectedPastPeriod,
    analyticsIntervalStart,
    analyticsIntervalEnd,
    projectStartDate,
    projectDeadline,
  } = params;

  if (mode === "past_fact") {
    if (!selectedPastPeriod) return null;
    return [
      normalizeDate(new Date(selectedPastPeriod.startDate)),
      normalizeDate(new Date(selectedPastPeriod.endDate)),
    ] as [Date, Date];
  }

  const fallbackStart = normalizeDate(projectStartDate);
  const fallbackEnd = normalizeDate(projectDeadline);

  if (!analyticsIntervalStart || !analyticsIntervalEnd) {
    return [fallbackStart, fallbackEnd] as [Date, Date];
  }

  return sortDateRange(analyticsIntervalStart, analyticsIntervalEnd);
};

const buildHeatmapColumns = (params: {
  reportingPeriods: ReportingPeriod[];
  analysisRange: [Date, Date] | null;
}) => {
  const { reportingPeriods, analysisRange } = params;
  if (!analysisRange) return [];
  const [rangeStart, rangeEnd] = analysisRange;
  return reportingPeriods
    .filter((period) => period.kind === "week")
    .filter((period) => {
      const periodStart = normalizeDate(new Date(period.startDate));
      const periodEnd = normalizeDate(new Date(period.endDate));
      return Boolean(intersectDateRanges(periodStart, periodEnd, rangeStart, rangeEnd));
    })
    .slice()
    .sort((left, right) => left.order - right.order)
    .map((period) => ({
      periodId: period.id,
      label: period.label,
      startDate: normalizeDate(new Date(period.startDate)),
      endDate: normalizeDate(new Date(period.endDate)),
    }));
};

export const buildBottleneckAnalysis = (
  params: BuildBottleneckAnalysisParams
): BottleneckAnalysisResult => {
  const {
    mode,
    pastPeriodKind,
    selectedPastPeriodId,
    reportingPeriods,
    analyticsIntervalStart,
    analyticsIntervalEnd,
    tasks,
    tasksForSchedule,
    assignments,
    resources,
    resourceCalendars,
    resourceLoads,
    projectStartDate,
    projectDeadline,
    resourceLoadMap,
    taskResourceLoadMap,
    resourceActualDailyMap,
    now = new Date(),
    getTaskWorkHours = getDefaultTaskWorkHours,
  } = params;

  const { options: pastPeriodOptions, selected: selectedPastPeriod } = resolvePastPeriods({
    reportingPeriods,
    kind: pastPeriodKind,
    selectedId: selectedPastPeriodId,
    now,
  });

  const analysisRange = resolveAnalysisRange({
    mode,
    selectedPastPeriod,
    analyticsIntervalStart,
    analyticsIntervalEnd,
    projectStartDate,
    projectDeadline,
  });

  const dataBoundaryDate =
    mode === "hybrid_forecast"
      ? selectedPastPeriod?.endDate
        ? normalizeDate(new Date(selectedPastPeriod.endDate))
        : new Date(normalizeDate(now).getTime() - ONE_DAY_MS)
      : selectedPastPeriod?.endDate
      ? normalizeDate(new Date(selectedPastPeriod.endDate))
      : null;

  const boundaryKey = dataBoundaryDate ? formatDateKey(dataBoundaryDate) : null;

  const activeResources = resources.filter((resource) => resource.isActive !== false);
  const activeResourceById = new Map(activeResources.map((resource) => [resource.id, resource]));
  const resourceLoadsByResource = buildResourceLoadsByResource(resourceLoads);
  const resourceCalendarByResource = buildResourceCalendarByResource(resourceCalendars);
  const tasksById = new Map(tasks.map((task) => [task.id, task]));

  const cpTasks = tasks.filter((task) => !task.isParent && task.isCritical === true);
  const cpTaskIdSet = new Set(cpTasks.map((task) => task.id));

  let cpWindowStart: Date | null = null;
  let cpWindowEnd: Date | null = null;
  if (cpTasks.length > 0) {
    const minStart = Math.min(...cpTasks.map((task) => normalizeDate(task.startDate).getTime()));
    const maxFinish = Math.max(...cpTasks.map((task) => normalizeDate(getTaskFinishDate(task)).getTime()));
    cpWindowStart = new Date(minStart);
    cpWindowEnd = new Date(maxFinish);
  }

  const cpActualHoursByResource = buildCpActualHoursByResource({
    assignments,
    cpTaskIdSet,
    tasksById,
  });
  const cpPlannedHoursByResource = buildCpPlannedHoursByResource({
    cpTaskIdSet,
    taskResourceLoadMap,
  });

  const cpRows: BottleneckCpResourceRow[] = [];
  if (cpWindowStart && cpWindowEnd && analysisRange) {
    const cpRange = intersectDateRanges(cpWindowStart, cpWindowEnd, analysisRange[0], analysisRange[1]);
    if (cpRange) {
      const [cpRangeStart, cpRangeEnd] = cpRange;
      activeResources.forEach((resource) => {
        let cpHours = 0;
        let capacityHours = 0;

        iterateDatesInRange(cpRangeStart, cpRangeEnd, (date, dateKey) => {
          const actualByDate = cpActualHoursByResource.get(resource.id) || {};
          const plannedByDate = cpPlannedHoursByResource.get(resource.id) || {};
          const actualHours = actualByDate[dateKey] || 0;
          const plannedHours = plannedByDate[dateKey] || 0;

          const hours =
            mode === "past_fact"
              ? actualHours
              : boundaryKey && dateKey <= boundaryKey
              ? actualHours
              : plannedHours;

          cpHours += hours;
          capacityHours += getResourceDailyCapacity({
            resource,
            date,
            resourceLoadsByResource,
            resourceCalendarByResource,
          });
        });

        if (cpHours <= 0 && capacityHours <= 0) return;
        const cpLoadPercent = capacityHours > 0 ? (cpHours / capacityHours) * 100 : 0;
        cpRows.push({
          resourceId: resource.id,
          resourceName: getResourceDisplayName(resource),
          cpHours: round2(cpHours),
          capacityHours: round2(capacityHours),
          cpLoadPercent: round2(cpLoadPercent),
        });
      });

      cpRows.sort((left, right) => {
        if (right.cpLoadPercent !== left.cpLoadPercent) {
          return right.cpLoadPercent - left.cpLoadPercent;
        }
        return right.cpHours - left.cpHours;
      });
    }
  }

  const backlogRows: BottleneckBacklogRow[] = [];
  if (mode === "hybrid_forecast") {
    const assignmentsByTask = buildAssignmentsByTask(assignments);
    const taskActualHoursByTask = buildTaskActualHoursMap(assignments);
    const remainingHoursByResource = new Map<string, number>();

    const unfinishedTasks = tasks.filter(
      (task) => !task.isParent && task.status !== "done" && (task.progress || 0) < 100
    );

    unfinishedTasks.forEach((task) => {
      const taskAssignments = assignmentsByTask.get(task.id) || [];
      if (taskAssignments.length === 0) return;
      const totalUnits = taskAssignments.reduce((sum, assignment) => sum + (assignment.units || 0), 0);
      if (totalUnits <= 0) return;

      const taskWorkHours = Math.max(0, getTaskWorkHours(task));
      const taskActualHours = taskActualHoursByTask.get(task.id) || 0;
      const remainingHours = Math.max(0, taskWorkHours - taskActualHours);
      if (remainingHours <= 0) return;

      taskAssignments.forEach((assignment) => {
        const resource = activeResourceById.get(assignment.resourceId);
        if (!resource) return;
        const weight = (assignment.units || 0) / totalUnits;
        if (!Number.isFinite(weight) || weight <= 0) return;
        const share = remainingHours * weight;
        remainingHoursByResource.set(resource.id, (remainingHoursByResource.get(resource.id) || 0) + share);
      });
    });

    const today = normalizeDate(now);
    const backlogRange = sortDateRange(today, projectDeadline);

    activeResources.forEach((resource) => {
      const remainingHours = remainingHoursByResource.get(resource.id) || 0;
      if (remainingHours <= 0) return;

      let totalCapacity = 0;
      let workingDaysCount = 0;
      iterateDatesInRange(backlogRange[0], backlogRange[1], (date) => {
        const dailyCapacity = getResourceDailyCapacity({
          resource,
          date,
          resourceLoadsByResource,
          resourceCalendarByResource,
        });
        if (dailyCapacity <= 0) return;
        totalCapacity += dailyCapacity;
        workingDaysCount += 1;
      });

      const avgAvailableHoursPerDay = workingDaysCount > 0 ? totalCapacity / workingDaysCount : 0;
      const backlogDays = avgAvailableHoursPerDay > 0 ? remainingHours / avgAvailableHoursPerDay : null;

      backlogRows.push({
        resourceId: resource.id,
        resourceName: getResourceDisplayName(resource),
        remainingHours: round2(remainingHours),
        avgAvailableHoursPerDay: round2(avgAvailableHoursPerDay),
        backlogDays: backlogDays === null ? null : round2(backlogDays),
      });
    });

    backlogRows.sort((left, right) => {
      const leftValue = left.backlogDays ?? -1;
      const rightValue = right.backlogDays ?? -1;
      if (rightValue !== leftValue) {
        return rightValue - leftValue;
      }
      return right.remainingHours - left.remainingHours;
    });
  }

  let deadlineImpactRows: BottleneckDeadlineImpactRow[] = [];
  if (mode === "hybrid_forecast") {
    const candidates = tasks
      .filter((task) => !task.isParent)
      .filter((task) => task.isCritical === true)
      .filter((task) => task.status !== "done" && (task.progress || 0) < 100);

    const baselineDeadline = normalizeDate(projectDeadline);
    deadlineImpactRows =
      candidates.length > DEADLINE_IMPACT_EXACT_SIMULATION_LIMIT
        ? buildEstimatedDeadlineImpactRows(candidates, getTaskWorkHours)
        : buildExactDeadlineImpactRows({
            candidates,
            tasksForSchedule,
            projectStartDate,
            baselineDeadline,
            getTaskWorkHours,
          });
  }

  const heatmapColumns = buildHeatmapColumns({ reportingPeriods, analysisRange });

  const heatmapRows: BottleneckHeatmapRow[] = activeResources
    .slice()
    .sort((left, right) => {
      const byLastName = (left.lastName || "").localeCompare(right.lastName || "", "ru", {
        sensitivity: "base",
      });
      if (byLastName !== 0) return byLastName;
      const byFirstName = (left.firstName || "").localeCompare(right.firstName || "", "ru", {
        sensitivity: "base",
      });
      if (byFirstName !== 0) return byFirstName;
      return left.id.localeCompare(right.id);
    })
    .map((resource) => {
      const cells = heatmapColumns.map((column) => {
        const range = analysisRange
          ? intersectDateRanges(column.startDate, column.endDate, analysisRange[0], analysisRange[1])
          : null;
        if (!range) {
          return {
            periodId: column.periodId,
            hours: 0,
            capacityHours: 0,
            percent: 0,
          };
        }

        const [cellStart, cellEnd] = range;
        let hours = 0;
        let capacityHours = 0;

        iterateDatesInRange(cellStart, cellEnd, (date, dateKey) => {
          const actualHours = getHoursFromResourceDailyMap(resourceActualDailyMap, resource.id, dateKey);
          const plannedHours = getHoursFromResourceDailyMap(resourceLoadMap, resource.id, dateKey);
          const sourceHours =
            mode === "past_fact"
              ? actualHours
              : boundaryKey && dateKey <= boundaryKey
              ? actualHours
              : plannedHours;
          hours += sourceHours;
          capacityHours += getResourceDailyCapacity({
            resource,
            date,
            resourceLoadsByResource,
            resourceCalendarByResource,
          });
        });

        const percent = capacityHours > 0 ? (hours / capacityHours) * 100 : 0;

        return {
          periodId: column.periodId,
          hours: round2(hours),
          capacityHours: round2(capacityHours),
          percent: round2(percent),
        };
      });

      return {
        resourceId: resource.id,
        resourceName: getResourceDisplayName(resource),
        cells,
      };
    });

  return {
    mode,
    pastPeriodKind,
    pastPeriodOptions,
    selectedPastPeriodId: selectedPastPeriod?.id || null,
    selectedPastPeriodLabel: selectedPastPeriod?.label || null,
    dataBoundaryDate,
    analysisRangeStart: analysisRange?.[0] || null,
    analysisRangeEnd: analysisRange?.[1] || null,
    cpWindowStart,
    cpWindowEnd,
    cpRows,
    backlogRows,
    deadlineImpactRows: mode === "hybrid_forecast" ? deadlineImpactRows : [],
    heatmapColumns,
    heatmapRows,
  };
};

export const __internal = {
  parseDateKey,
  formatDateKey,
};
