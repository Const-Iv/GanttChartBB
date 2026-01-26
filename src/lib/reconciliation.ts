import type { ProjectSnapshot, ReportingPeriod, ServiceExpenseKind, Task, TaskAssignment } from "@/lib/types";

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

const isWorkingDayDefault = (date: Date) => {
  const day = date.getDay(); // 0..6
  return day !== 0 && day !== 6;
};

const getResourceDisplayNameFallback = (resource: { firstName?: string; lastName?: string; nickname?: string }) => {
  const firstName = (resource.firstName || "").trim();
  const lastName = (resource.lastName || "").trim();
  if (firstName && lastName) return `${firstName} ${lastName}`;
  if (firstName) return firstName;
  if (resource.nickname) return String(resource.nickname).trim();
  return "Без имени";
};

const getHourlyRateForDate = (snapshot: ProjectSnapshot, resourceId: string, date: Date) => {
  const entries = (snapshot.resourceRates || []).filter(entry => entry.resourceId === resourceId);
  if (entries.length > 0) {
    const best = entries
      .filter(entry => entry.effectiveDate && entry.effectiveDate.getTime() <= date.getTime())
      .sort((a, b) => (b.effectiveDate?.getTime() ?? 0) - (a.effectiveDate?.getTime() ?? 0))[0];
    if (best && typeof best.hourlyRate === "number") return best.hourlyRate;
  }
  const resource = snapshot.resources.find(item => item.id === resourceId);
  return resource?.hourlyRate ?? 0;
};

export type ReconciliationResourceRow = {
  resourceId: string;
  resourceName: string;
  plannedHours: number;
  actualHours: number;
  plannedCost: number;
  actualCost: number;
  varianceHours: number;
  varianceCost: number;
};

export type ReconciliationTaskDeadlineRow = {
  taskId: string;
  taskName: string;
  baselineFinish: Date | null;
  currentFinish: Date | null;
  deltaDays: number | null;
};

export type ReconciliationTaskProgressRow = {
  taskId: string;
  taskName: string;
  plannedProgress: number | null;
  actualProgress: number | null;
  deltaProgress: number | null;
};

type DailyHoursMap = Map<string, number>; // dateKey -> hours

const addHoursToMap = (map: DailyHoursMap, dateKey: string, hours: number) => {
  const next = (map.get(dateKey) || 0) + hours;
  map.set(dateKey, next);
};

const buildDailyHoursForAssignment = (
  assignment: TaskAssignment,
  taskById: Map<string, Task>
): DailyHoursMap => {
  const map: DailyHoursMap = new Map();
  const task = taskById.get(assignment.taskId);
  const daily = assignment.actualDaily && Object.keys(assignment.actualDaily).length > 0 ? assignment.actualDaily : null;

  if (daily) {
    Object.entries(daily).forEach(([dateKey, hours]) => {
      if (typeof hours !== "number" || !Number.isFinite(hours) || hours <= 0) return;
      addHoursToMap(map, dateKey, hours);
    });
    return map;
  }

  const totalHours = assignment.actualHours || 0;
  if (totalHours <= 0) return map;

  // Fallback: без дневной детализации кладем на дату старта задачи (или сегодня).
  // Для baseline это трактуется как planned, для current — как actual.
  const fallbackDate = task?.startDate ? new Date(task.startDate) : new Date();
  addHoursToMap(map, formatDateKey(fallbackDate), totalHours);
  return map;
};

const buildResourceDailyMap = (
  snapshot: ProjectSnapshot,
) => {
  const taskById = new Map(snapshot.tasksData.map(task => [task.id, task]));
  const result = new Map<string, DailyHoursMap>(); // resourceId -> DailyHoursMap

  snapshot.assignments.forEach(assignment => {
    const dailyMap = buildDailyHoursForAssignment(assignment, taskById);
    if (dailyMap.size === 0) return;
    const existing = result.get(assignment.resourceId) || new Map<string, number>();
    dailyMap.forEach((hours, dateKey) => addHoursToMap(existing, dateKey, hours));
    result.set(assignment.resourceId, existing);
  });

  return result;
};

const computeFinishDate = (task: Task) => {
  const start = new Date(task.startDate);
  const duration = Math.max(1, task.duration || 1);
  const breakSet = new Set((task.breakDates || []).map(String));
  const manualSet = new Set((task.manualWorkingDates || []).map(String));
  let remaining = duration;
  const cursor = new Date(start);
  let safety = 0;
  const maxIterations = 20000;
  let lastWorking: Date | null = null;

  while (remaining > 0 && safety < maxIterations) {
    safety += 1;
    const key = formatDateKey(cursor);
    const isManual = manualSet.has(key);
    const isWorking = isManual || isWorkingDayDefault(cursor);
    const isBreak = breakSet.has(key);
    if (isWorking && !isBreak) {
      remaining -= 1;
      lastWorking = new Date(cursor);
    }
    cursor.setDate(cursor.getDate() + 1);
  }

  return lastWorking;
};

export const reconcilePlanVsFact = (params: {
  baseline: ProjectSnapshot;
  current: ProjectSnapshot;
  intervalStart: Date;
  intervalEnd: Date;
}): {
  resourceRows: ReconciliationResourceRow[];
  totals: {
    plannedHours: number;
    actualHours: number;
    plannedCost: number;
    actualCost: number;
    varianceHours: number;
    varianceCost: number;
    plannedServiceCost: number;
    actualServiceCost: number;
    varianceServiceCost: number;
  };
  taskDeadlineRows: ReconciliationTaskDeadlineRow[];
  taskProgressRows: ReconciliationTaskProgressRow[];
} => {
  const start = params.intervalStart.getTime() <= params.intervalEnd.getTime()
    ? params.intervalStart
    : params.intervalEnd;
  const end = params.intervalStart.getTime() <= params.intervalEnd.getTime()
    ? params.intervalEnd
    : params.intervalStart;

  const baselineDaily = buildResourceDailyMap(params.baseline);
  const currentDaily = buildResourceDailyMap(params.current);

  const resourceIdSet = new Set<string>([
    ...Array.from(baselineDaily.keys()),
    ...Array.from(currentDaily.keys()),
    ...params.baseline.resources.map(r => r.id),
    ...params.current.resources.map(r => r.id),
  ]);

  const nameByResourceId = new Map<string, string>();
  params.current.resources.forEach(r => nameByResourceId.set(r.id, getResourceDisplayNameFallback(r)));
  params.baseline.resources.forEach(r => {
    if (!nameByResourceId.has(r.id)) nameByResourceId.set(r.id, getResourceDisplayNameFallback(r));
  });

  const isDateInRange = (date: Date) => {
    const t = date.getTime();
    return t >= start.getTime() && t <= end.getTime();
  };

  const resourceRows: ReconciliationResourceRow[] = [];
  let totalPlannedHours = 0;
  let totalActualHours = 0;
  let totalPlannedCost = 0;
  let totalActualCost = 0;

  Array.from(resourceIdSet).forEach(resourceId => {
    const plannedMap = baselineDaily.get(resourceId);
    const actualMap = currentDaily.get(resourceId);
    let plannedHours = 0;
    let plannedCost = 0;
    plannedMap?.forEach((h, dateKey) => {
      if (h <= 0) return;
      const date = parseDateKey(dateKey);
      if (!isDateInRange(date)) return;
      plannedHours += h;
      plannedCost += h * getHourlyRateForDate(params.baseline, resourceId, date);
    });
    let actualHours = 0;
    let actualCost = 0;
    actualMap?.forEach((h, dateKey) => {
      if (h <= 0) return;
      const date = parseDateKey(dateKey);
      if (!isDateInRange(date)) return;
      actualHours += h;
      actualCost += h * getHourlyRateForDate(params.current, resourceId, date);
    });

    if (plannedHours === 0 && actualHours === 0) return;

    totalPlannedHours += plannedHours;
    totalActualHours += actualHours;
    totalPlannedCost += plannedCost;
    totalActualCost += actualCost;

    resourceRows.push({
      resourceId,
      resourceName: nameByResourceId.get(resourceId) || "Без имени",
      plannedHours,
      actualHours,
      plannedCost,
      actualCost,
      varianceHours: actualHours - plannedHours,
      varianceCost: actualCost - plannedCost,
    });
  });

  resourceRows.sort((a, b) => Math.abs(b.varianceCost) - Math.abs(a.varianceCost));

  const plannedServiceCost = (params.baseline.serviceExpenses || []).reduce((sum, e) => sum + (e?.amount || 0), 0);
  const actualServiceCost = (params.current.serviceExpenses || [])
    .filter(e => (e?.kind as ServiceExpenseKind) === "actual")
    .reduce((sum, e) => sum + (e?.amount || 0), 0);

  const baselineTasksById = new Map(params.baseline.tasksData.map(t => [t.id, t]));
  const currentTasksById = new Map(params.current.tasksData.map(t => [t.id, t]));

  const taskDeadlineRows: ReconciliationTaskDeadlineRow[] = [];
  const taskProgressRows: ReconciliationTaskProgressRow[] = [];

  // Для прогресса: подготовим суммарные planned hours по задачам в baseline и planned hours до конца периода.
  const baselinePlannedByTaskTotal = new Map<string, number>();
  const baselinePlannedByTaskToEnd = new Map<string, number>();
  params.baseline.assignments.forEach(a => {
    const daily = a.actualDaily && Object.keys(a.actualDaily).length > 0 ? a.actualDaily : null;
    if (!daily) return;
    Object.entries(daily).forEach(([dateKey, h]) => {
      if (typeof h !== "number" || !Number.isFinite(h) || h <= 0) return;
      baselinePlannedByTaskTotal.set(a.taskId, (baselinePlannedByTaskTotal.get(a.taskId) || 0) + h);
      const d = parseDateKey(dateKey);
      if (d.getTime() <= end.getTime()) {
        baselinePlannedByTaskToEnd.set(a.taskId, (baselinePlannedByTaskToEnd.get(a.taskId) || 0) + h);
      }
    });
  });

  baselineTasksById.forEach((baselineTask, taskId) => {
    if (baselineTask.isParent) return;
    const currentTask = currentTasksById.get(taskId);
    if (!currentTask || currentTask.isParent) return;

    const baselineFinish = computeFinishDate(baselineTask);
    const currentFinish = currentTask.actualFinish ? new Date(currentTask.actualFinish) : computeFinishDate(currentTask);
    const deltaDays =
      baselineFinish && currentFinish
        ? Math.round((currentFinish.getTime() - baselineFinish.getTime()) / (1000 * 60 * 60 * 24))
        : null;

    taskDeadlineRows.push({
      taskId,
      taskName: baselineTask.name,
      baselineFinish,
      currentFinish,
      deltaDays,
    });

    const plannedTotal = baselinePlannedByTaskTotal.get(taskId);
    const plannedToEnd = baselinePlannedByTaskToEnd.get(taskId);
    const plannedProgress =
      plannedTotal && plannedTotal > 0 && plannedToEnd !== undefined
        ? Math.max(0, Math.min(100, (plannedToEnd / plannedTotal) * 100))
        : typeof baselineTask.progress === "number"
        ? baselineTask.progress
        : null;
    const actualProgress = typeof currentTask.progress === "number" ? currentTask.progress : null;
    const deltaProgress =
      plannedProgress !== null && actualProgress !== null ? actualProgress - plannedProgress : null;

    taskProgressRows.push({
      taskId,
      taskName: baselineTask.name,
      plannedProgress,
      actualProgress,
      deltaProgress,
    });
  });

  taskDeadlineRows.sort((a, b) => Math.abs(b.deltaDays ?? 0) - Math.abs(a.deltaDays ?? 0));
  taskProgressRows.sort((a, b) => Math.abs(b.deltaProgress ?? 0) - Math.abs(a.deltaProgress ?? 0));

  return {
    resourceRows,
    totals: {
      plannedHours: totalPlannedHours,
      actualHours: totalActualHours,
      plannedCost: totalPlannedCost,
      actualCost: totalActualCost,
      varianceHours: totalActualHours - totalPlannedHours,
      varianceCost: totalActualCost - totalPlannedCost,
      plannedServiceCost,
      actualServiceCost,
      varianceServiceCost: actualServiceCost - plannedServiceCost,
    },
    taskDeadlineRows,
    taskProgressRows,
  };
};

// ===================== Plan-vs-Fact by Reporting Periods =====================

export type PlanFactDimension = "resource" | "group" | "epic" | "task";

export type PlanFactPeriodRow = {
  periodId: string;
  periodLabel: string;
  dimension: PlanFactDimension;
  entityId: string;
  entityLabel: string;
  plannedHours: number;
  actualHours: number;
  deltaHours: number;
  plannedCost: number;
  actualCost: number;
  deltaCost: number;
  plannedProgressPercent: number | null;
  actualProgressPercent: number | null;
  deltaProgressPercent: number | null;
};

type DailyValueMap = Map<string, number>; // dateKey -> value

const normalizeDate = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());

const isDateInRange = (date: Date, start: Date, end: Date) => {
  const t = normalizeDate(date).getTime();
  const a = normalizeDate(start).getTime();
  const b = normalizeDate(end).getTime();
  return t >= a && t <= b;
};

const addToDailyMap = (map: DailyValueMap, dateKey: string, value: number) => {
  map.set(dateKey, (map.get(dateKey) || 0) + value);
};

const getEpicIdForTask = (taskId: string, taskById: Map<string, Task>) => {
  let cursor = taskById.get(taskId) || null;
  let safety = 0;
  while (cursor?.parentId && safety < 1000) {
    const parent = taskById.get(cursor.parentId) || null;
    if (!parent) break;
    cursor = parent;
    safety += 1;
  }
  return cursor?.id || taskId;
};

const buildDimensionDailyMaps = (snapshot: ProjectSnapshot, dimension: PlanFactDimension) => {
  const taskById = new Map(snapshot.tasksData.map(task => [task.id, task]));
  const hoursByEntity = new Map<string, DailyValueMap>();
  const costByEntity = new Map<string, DailyValueMap>();
  const totalPlannedHoursByEntity = new Map<string, number>();

  snapshot.assignments.forEach(assignment => {
    const dailyHours = buildDailyHoursForAssignment(assignment, taskById);
    if (dailyHours.size === 0) return;
    const task = taskById.get(assignment.taskId);
    if (!task) return;

    let entityId = "";
    if (dimension === "resource") {
      entityId = assignment.resourceId;
    } else if (dimension === "task") {
      entityId = assignment.taskId;
    } else if (dimension === "group") {
      entityId = task.groupId || "—";
    } else if (dimension === "epic") {
      entityId = getEpicIdForTask(assignment.taskId, taskById);
    }
    if (!entityId) return;

    const hoursMap = hoursByEntity.get(entityId) || new Map<string, number>();
    const costMap = costByEntity.get(entityId) || new Map<string, number>();

    dailyHours.forEach((hours, dateKey) => {
      if (hours <= 0) return;
      addToDailyMap(hoursMap, dateKey, hours);
      totalPlannedHoursByEntity.set(entityId, (totalPlannedHoursByEntity.get(entityId) || 0) + hours);

      const date = parseDateKey(dateKey);
      const cost = hours * getHourlyRateForDate(snapshot, assignment.resourceId, date);
      addToDailyMap(costMap, dateKey, cost);
    });

    hoursByEntity.set(entityId, hoursMap);
    costByEntity.set(entityId, costMap);
  });

  return { taskById, hoursByEntity, costByEntity, totalPlannedHoursByEntity };
};

const round2 = (v: number) => Math.round(v * 100) / 100;

export const buildPlanFactByPeriods = (params: {
  baseline: ProjectSnapshot;
  current: ProjectSnapshot;
  periods: ReportingPeriod[];
  dimension: PlanFactDimension;
}): PlanFactPeriodRow[] => {
  const baselineMaps = buildDimensionDailyMaps(params.baseline, params.dimension);
  const currentMaps = buildDimensionDailyMaps(params.current, params.dimension);

  const entityIdSet = new Set<string>([
    ...Array.from(baselineMaps.hoursByEntity.keys()),
    ...Array.from(currentMaps.hoursByEntity.keys()),
  ]);

  const labelByEntityId = new Map<string, string>();
  if (params.dimension === "resource") {
    params.current.resources.forEach(r => labelByEntityId.set(r.id, getResourceDisplayNameFallback(r)));
    params.baseline.resources.forEach(r => {
      if (!labelByEntityId.has(r.id)) labelByEntityId.set(r.id, getResourceDisplayNameFallback(r));
    });
  }
  if (params.dimension === "group") {
    params.current.groups.forEach(g => labelByEntityId.set(g.id, g.name));
    params.baseline.groups.forEach(g => {
      if (!labelByEntityId.has(g.id)) labelByEntityId.set(g.id, g.name);
    });
  }
  if (params.dimension === "task" || params.dimension === "epic") {
    params.current.tasksData.forEach(t => labelByEntityId.set(t.id, t.name));
    params.baseline.tasksData.forEach(t => {
      if (!labelByEntityId.has(t.id)) labelByEntityId.set(t.id, t.name);
    });
  }

  const rows: PlanFactPeriodRow[] = [];
  params.periods.forEach(period => {
    const start = new Date(period.startDate);
    const end = new Date(period.endDate);

    entityIdSet.forEach(entityId => {
      const plannedHoursMap = baselineMaps.hoursByEntity.get(entityId);
      const actualHoursMap = currentMaps.hoursByEntity.get(entityId);
      const plannedCostMap = baselineMaps.costByEntity.get(entityId);
      const actualCostMap = currentMaps.costByEntity.get(entityId);

      let plannedHours = 0;
      let actualHours = 0;
      let plannedCost = 0;
      let actualCost = 0;

      plannedHoursMap?.forEach((h, dateKey) => {
        if (h <= 0) return;
        const d = parseDateKey(dateKey);
        if (!isDateInRange(d, start, end)) return;
        plannedHours += h;
      });
      actualHoursMap?.forEach((h, dateKey) => {
        if (h <= 0) return;
        const d = parseDateKey(dateKey);
        if (!isDateInRange(d, start, end)) return;
        actualHours += h;
      });
      plannedCostMap?.forEach((c, dateKey) => {
        if (c <= 0) return;
        const d = parseDateKey(dateKey);
        if (!isDateInRange(d, start, end)) return;
        plannedCost += c;
      });
      actualCostMap?.forEach((c, dateKey) => {
        if (c <= 0) return;
        const d = parseDateKey(dateKey);
        if (!isDateInRange(d, start, end)) return;
        actualCost += c;
      });

      const baselineTotal = baselineMaps.totalPlannedHoursByEntity.get(entityId) || 0;
      let plannedToEnd = 0;
      let actualToEnd = 0;
      baselineMaps.hoursByEntity.get(entityId)?.forEach((h, dateKey) => {
        if (h <= 0) return;
        const d = parseDateKey(dateKey);
        if (normalizeDate(d).getTime() <= normalizeDate(end).getTime()) plannedToEnd += h;
      });
      currentMaps.hoursByEntity.get(entityId)?.forEach((h, dateKey) => {
        if (h <= 0) return;
        const d = parseDateKey(dateKey);
        if (normalizeDate(d).getTime() <= normalizeDate(end).getTime()) actualToEnd += h;
      });

      const plannedProgressPercent =
        baselineTotal > 0 ? Math.max(0, Math.min(100, (plannedToEnd / baselineTotal) * 100)) : null;
      const actualProgressPercent =
        baselineTotal > 0 ? Math.max(0, Math.min(100, (actualToEnd / baselineTotal) * 100)) : null;
      const deltaProgressPercent =
        plannedProgressPercent !== null && actualProgressPercent !== null ? actualProgressPercent - plannedProgressPercent : null;

      if (plannedHours === 0 && actualHours === 0 && plannedCost === 0 && actualCost === 0) return;

      rows.push({
        periodId: period.id,
        periodLabel: period.label,
        dimension: params.dimension,
        entityId,
        entityLabel: labelByEntityId.get(entityId) || "—",
        plannedHours: round2(plannedHours),
        actualHours: round2(actualHours),
        deltaHours: round2(actualHours - plannedHours),
        plannedCost: round2(plannedCost),
        actualCost: round2(actualCost),
        deltaCost: round2(actualCost - plannedCost),
        plannedProgressPercent: plannedProgressPercent !== null ? round2(plannedProgressPercent) : null,
        actualProgressPercent: actualProgressPercent !== null ? round2(actualProgressPercent) : null,
        deltaProgressPercent: deltaProgressPercent !== null ? round2(deltaProgressPercent) : null,
      });
    });
  });

  rows.sort((a, b) => {
    const p = a.periodLabel.localeCompare(b.periodLabel, "ru");
    if (p) return p;
    return a.entityLabel.localeCompare(b.entityLabel, "ru");
  });
  return rows;
};

