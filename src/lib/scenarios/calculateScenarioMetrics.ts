import type {
  DependencyType,
  Resource,
  ResourceCalendar,
  ResourceLoadEntry,
  ScenarioLine,
  Task,
  TaskAssignment,
  TaskType,
  WorkNorm,
} from "@/lib/types";
import { calculateSchedule } from "@/lib/schedule/calculateSchedule";

export type ScenarioMetrics = {
  totalHours: number;
  totalCost: number;
  hoursByRole: Record<string, number>;
  costByRole: Record<string, number>;
  forecastStart: Date;
  forecastFinish: Date;
  forecastDurationDays: number;
};

export type ScenarioCalcContext = {
  projectStartDate: Date;
  groups: { id: string }[];
  taskTypes: TaskType[];
  workNorms: WorkNorm[];
  resources: Resource[];
  resourceLoads: ResourceLoadEntry[];
  resourceCalendars: ResourceCalendar[];
};

type ScenarioCalcBuilt = {
  tasks: Task[];
  assignments: TaskAssignment[];
};

const HOURS_PER_DAY_DEFAULT = 8;

const normalizeDate = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());

const getResourceCalendarForCalc = (
  resourceId: string,
  date: Date,
  context: Pick<ScenarioCalcContext, "resourceCalendars" | "resources" | "resourceLoads">
): ResourceCalendar => {
  const { resourceCalendars, resources, resourceLoads } = context;
  const existing = resourceCalendars.find(calendar => calendar.resourceId === resourceId);
  const resource = resources.find(item => item.id === resourceId);
  const workingDays = existing?.workingDays || [1, 2, 3, 4, 5];
  const targetTime = normalizeDate(date).getTime();
  let weeklyHours = resource?.maxUnits ?? HOURS_PER_DAY_DEFAULT * workingDays.length;
  let matchedTime = -Infinity;
  resourceLoads.forEach(entry => {
    if (entry.resourceId !== resourceId) return;
    const entryTime = normalizeDate(new Date(entry.effectiveDate)).getTime();
    if (entryTime <= targetTime && entryTime >= matchedTime) {
      matchedTime = entryTime;
      weeklyHours = entry.maxUnits ?? weeklyHours;
    }
  });
  const workingHoursPerDay = workingDays.length > 0 ? weeklyHours / workingDays.length : 0;
  return {
    resourceId,
    workingDays,
    workingHoursPerDay,
    exceptions: existing?.exceptions || [],
  };
};

const buildScenarioPreview = (lines: ScenarioLine[], context: ScenarioCalcContext): ScenarioCalcBuilt => {
  const { taskTypes, workNorms, resources, groups, projectStartDate } = context;
  const assignments: TaskAssignment[] = [];
  const tasks: Task[] = [];

  const taskIdByLineId = new Map<string, string>();
  lines.forEach(line => {
    taskIdByLineId.set(line.id, `scenario-task-${line.id}`);
  });

  const getDefaultResourceId = (taskType: TaskType): string | null => {
    if (!taskType.preferredRoleIds.length) return null;
    const preferredRole = taskType.preferredRoleIds[0];
    return resources.find(r => r.roleId === preferredRole && r.isActive)?.id ?? null;
  };

  const groupId = groups[0]?.id || "group-scenario-preview";

  lines.forEach((line, index) => {
    const taskType = taskTypes.find(tt => tt.id === line.taskTypeId);
    if (!taskType) return;
    const norm = workNorms.find(wn => wn.taskTypeId === line.taskTypeId) || null;

    // Hours
    let hours = 0;
    if (line.hoursOverride !== undefined && line.hoursOverride > 0) {
      hours = line.hoursOverride;
    } else if (norm && line.units > 0) {
      hours = (norm.minutesPerUnit * line.units) / 60;
    }
    if (hours <= 0) return;

    const taskId = taskIdByLineId.get(line.id) || `scenario-task-${index}`;

    // Dependencies
    const deps = (line.dependencies || [])
      .filter(dep => dep.predecessorLineId && taskIdByLineId.has(dep.predecessorLineId))
      .map(dep => ({
        predecessorId: taskIdByLineId.get(dep.predecessorLineId)!,
        type: dep.type as DependencyType,
        lag: dep.lag || 0,
      }));

    // Assignments
    const explicitAssignment = line.assignments?.[0] ?? null;
    const explicitResourceId = explicitAssignment?.resourceId ?? null;
    const explicitUnits = typeof explicitAssignment?.units === "number" ? explicitAssignment.units : 100;
    const defaultResourceId = getDefaultResourceId(taskType);
    const resolvedResourceId = explicitResourceId || defaultResourceId;
    const resolvedUnits = explicitResourceId ? explicitUnits : 100;

    tasks.push({
      id: taskId,
      name: taskType.name,
      startDate: new Date(projectStartDate),
      duration: 1,
      dependencies: deps,
      status: "todo",
      groupId,
      parentId: null,
      isParent: false,
      isCollapsed: false,
      level: 0,
      order: index,
      taskTypeId: taskType.id,
      workUnits: line.units,
      work: hours,
      assignedResources: resolvedResourceId ? [resolvedResourceId] : [],
      constraintType: "ASAP",
      constraintDate: null,
      progress: 0,
      actualStart: null,
      actualFinish: null,
      breakDates: [],
      manualWorkingDates: [],
    });

    if (resolvedResourceId) {
      assignments.push({
        taskId,
        resourceId: resolvedResourceId,
        units: resolvedUnits,
        actualHours: 0,
        actualDaily: undefined,
      });
    }
  });

  return { tasks, assignments };
};

export const calculateScenarioMetrics = (lines: ScenarioLine[], context: ScenarioCalcContext): ScenarioMetrics => {
  const { taskTypes, workNorms, resources, projectStartDate } = context;

  let totalHours = 0;
  let totalCost = 0;
  const hoursByRole: Record<string, number> = {};
  const costByRole: Record<string, number> = {};

  // Cost/Hours rollup (respect overrides + selected assignee if present)
  lines.forEach(line => {
    const taskType = taskTypes.find(tt => tt.id === line.taskTypeId);
    if (!taskType) return;
    const norm = workNorms.find(wn => wn.taskTypeId === line.taskTypeId) || null;

    let hours = 0;
    if (line.hoursOverride !== undefined && line.hoursOverride > 0) {
      hours = line.hoursOverride;
    } else if (norm && line.units > 0) {
      hours = (norm.minutesPerUnit * line.units) / 60;
    }
    if (hours <= 0) return;

    let rate = 0;
    if (line.rateOverride !== undefined && line.rateOverride > 0) {
      rate = line.rateOverride;
    } else if (line.assignments?.[0]?.resourceId) {
      const resource = resources.find(r => r.id === line.assignments![0].resourceId && r.isActive);
      rate = resource?.hourlyRate ?? 0;
    } else if (taskType.preferredRoleIds.length > 0) {
      const roleId = taskType.preferredRoleIds[0];
      const resourcesWithRole = resources.filter(r => r.roleId === roleId && r.isActive);
      if (resourcesWithRole.length > 0) {
        rate = resourcesWithRole.reduce((sum, r) => sum + r.hourlyRate, 0) / resourcesWithRole.length;
      }
    }

    const cost = hours * rate;
    totalHours += hours;
    totalCost += cost;

    const roleId = taskType.preferredRoleIds[0] || "unassigned";
    hoursByRole[roleId] = (hoursByRole[roleId] || 0) + hours;
    costByRole[roleId] = (costByRole[roleId] || 0) + cost;
  });

  const built = buildScenarioPreview(lines, context);

  const getScenarioTaskDailyCapacityHours = (taskId: string, date: Date) => {
    const taskAssignments = built.assignments.filter(a => a.taskId === taskId);
    if (taskAssignments.length === 0) return 0;
    return taskAssignments.reduce((sum, assignment) => {
      const resource = resources.find(item => item.id === assignment.resourceId);
      if (!resource || resource.isActive === false) return sum;
      const calendar = getResourceCalendarForCalc(resource.id, date, context);
      return sum + (assignment.units / 100) * calendar.workingHoursPerDay;
    }, 0);
  };

  const tasksWithDurations = built.tasks.map(task => {
    if (task.isParent) return task;
    const workHours = typeof task.work === "number" ? task.work : 0;
    if (workHours <= 0) return task;
    const dailyCapacity = getScenarioTaskDailyCapacityHours(task.id, task.startDate);
    if (dailyCapacity <= 0) {
      return { ...task, duration: Math.max(1, task.duration || 1), work: workHours };
    }
    const computedDuration = Math.max(1, Math.ceil(workHours / dailyCapacity));
    return { ...task, duration: computedDuration, work: workHours };
  });

  const scheduled = tasksWithDurations.length > 0 ? calculateSchedule(tasksWithDurations, projectStartDate) : [];
  const forecastFinish =
    scheduled.length > 0
      ? scheduled
          .map(task => task.earlyFinish || new Date(task.startDate))
          .reduce((max, date) => (date.getTime() > max.getTime() ? date : max), new Date(projectStartDate))
      : new Date(projectStartDate);

  const forecastStart = new Date(projectStartDate);
  const dayMs = 24 * 60 * 60 * 1000;
  const normalizedFinish = normalizeDate(forecastFinish).getTime();
  const normalizedStart = normalizeDate(forecastStart).getTime();
  const forecastDurationDays = Math.max(1, Math.round((normalizedFinish - normalizedStart) / dayMs) + 1);

  return {
    totalHours,
    totalCost,
    hoursByRole,
    costByRole,
    forecastStart,
    forecastFinish,
    forecastDurationDays,
  };
};

