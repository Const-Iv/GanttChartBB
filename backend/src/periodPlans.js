"use strict";

const taskLoadModel = require("./lib/taskLoadModel");
const {
  formatDateKey,
  getCalendarDayDiff,
  normalizeDate: normalizeToReportingMidnight,
  resolveReportingPeriodByIdOrDate,
} = require("./lib/reportingCalendar");

const { resolveTaskLoadModel } = taskLoadModel;
const { createPlannedAssignmentAllocator } = require("./lib/plannedAssignmentAllocation");

const AUTO_PLAN_BASELINE_PREFIX = "AUTO_PLAN";
const UNASSIGNED_RESOURCE_ID = "__unassigned__";
const UNASSIGNED_RESOURCE_LABEL = "Без исполнителя";
const SERVICE_ROW_ID = "__services__";
const SERVICE_ROW_LABEL = "Сервисы";

const roundMoney = (value) => Math.round(value * 100) / 100;
const roundPercent = (value) => Math.round(value * 100) / 100;

const parseDateKey = (value) => normalizeToReportingMidnight(value);

const isDateValid = (date) => date instanceof Date && !Number.isNaN(date.getTime());

const formatShortDate = (date) => {
  const [year, month, day] = formatDateKey(date).split("-");
  return `${day}.${month}.${year.slice(-2)}`;
};

const formatFullDate = (date) => {
  const [year, month, day] = formatDateKey(date).split("-");
  return `${day}.${month}.${year}`;
};

const formatGeneratedAt = (date) =>
  date.toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

const normalizeRange = (range) => {
  const startDate = normalizeToReportingMidnight(range.startDate);
  const endDate = normalizeToReportingMidnight(range.endDate);
  if (!startDate || !endDate) return null;
  if (startDate.getTime() <= endDate.getTime()) {
    return { ...range, startDate, endDate };
  }
  return { ...range, startDate: endDate, endDate: startDate };
};

const buildTeamPlanLabel = (kind, startDate, endDate, fallbackLabel) => {
  if (kind === "day") return `Daily План ${formatShortDate(startDate)}`;
  if (kind === "week") {
    return fallbackLabel
      ? `Weekly План ${fallbackLabel}`
      : `Weekly План ${formatShortDate(startDate)}-${formatShortDate(endDate)}`;
  }
  if (kind === "quarter") {
    return fallbackLabel
      ? `Quarter План ${fallbackLabel}`
      : `Quarter План ${formatShortDate(startDate)}-${formatShortDate(endDate)}`;
  }
  return fallbackLabel
    ? `Cycle План ${fallbackLabel}`
    : `Cycle План ${formatShortDate(startDate)}-${formatShortDate(endDate)}`;
};

const isDateInRange = (date, startDate, endDate) => {
  const current = normalizeToReportingMidnight(date);
  if (!current) return false;
  return current.getTime() >= startDate.getTime() && current.getTime() <= endDate.getTime();
};

const resolveReportRange = ({ kind, reportingPeriods, periodId, dayDate }) => {
  const createRangeFromReportingPeriod = (periodKind, period) => {
    if (!period) return null;
    const normalizedRange = normalizeRange({
      id: period.id,
      kind: periodKind,
      startDate: period.startDate,
      endDate: period.endDate,
    });
    if (!normalizedRange) return null;
    return {
      ...normalizedRange,
      label: buildTeamPlanLabel(periodKind, normalizedRange.startDate, normalizedRange.endDate, period.label),
    };
  };

  if (kind === "day") {
    const normalizedDate = normalizeToReportingMidnight(dayDate);
    if (!normalizedDate) return null;
    return {
      id: `day-${formatDateKey(normalizedDate)}`,
      kind,
      label: buildTeamPlanLabel(kind, normalizedDate, normalizedDate),
      startDate: normalizedDate,
      endDate: normalizedDate,
    };
  }

  if (kind === "week") {
    const normalizedDate = normalizeToReportingMidnight(dayDate);
    const canonical = resolveReportingPeriodByIdOrDate({
      kind,
      periodId,
      dayDate: normalizedDate || undefined,
    });
    const canonicalRange = createRangeFromReportingPeriod(kind, canonical);
    if (canonicalRange) return canonicalRange;
  }

  const canonicalById = periodId ? resolveReportingPeriodByIdOrDate({ kind, periodId }) : null;
  const canonicalByIdRange = createRangeFromReportingPeriod(kind, canonicalById);
  if (canonicalByIdRange) return canonicalByIdRange;

  const periods = (Array.isArray(reportingPeriods) ? reportingPeriods : [])
    .filter((period) => period && period.kind === kind)
    .slice()
    .sort((left, right) => (left.order || 0) - (right.order || 0));
  if (periods.length === 0) return null;
  const selected = periodId ? periods.find((period) => period.id === periodId) : periods[0];
  if (!selected) return null;
  const canonical = resolveReportingPeriodByIdOrDate({ kind, periodId: selected.id });
  return createRangeFromReportingPeriod(kind, canonical || selected);
};

const buildAutoPlanBaselinePrefix = (range) => `${AUTO_PLAN_BASELINE_PREFIX}::${range.kind}::${range.id}::`;

const createAutoPlanBaselineName = (range, now = new Date()) =>
  `${buildAutoPlanBaselinePrefix(range)}${range.label}::${now.toISOString()}`;

const findEffectiveEntry = (entries, date, getDate) => {
  const target = normalizeToReportingMidnight(date);
  if (!target) return null;
  let matched = null;
  let matchedDayTime = Number.NEGATIVE_INFINITY;
  let matchedExactTime = Number.NEGATIVE_INFINITY;
  for (const entry of entries) {
    const entryDateValue = getDate(entry);
    const effectiveDate = normalizeToReportingMidnight(entryDateValue);
    if (!effectiveDate) continue;
    const effectiveDayTime = effectiveDate.getTime();
    if (effectiveDayTime > target.getTime()) continue;
    const exactDate = entryDateValue instanceof Date ? new Date(entryDateValue) : new Date(entryDateValue);
    const effectiveExactTime = Number.isNaN(exactDate.getTime()) ? effectiveDayTime : exactDate.getTime();
    if (
      effectiveDayTime > matchedDayTime ||
      (effectiveDayTime === matchedDayTime && effectiveExactTime >= matchedExactTime)
    ) {
      matched = entry;
      matchedDayTime = effectiveDayTime;
      matchedExactTime = effectiveExactTime;
    }
  }
  return matched;
};

const escapeMd = (value) => String(value || "").replace(/\|/g, "\\|").replace(/\n/g, " ").trim();

const buildTable = (headers, rows) => {
  const head = `| ${headers.join(" | ")} |`;
  const separator = `| ${headers.map(() => "---").join(" | ")} |`;
  const body = rows.map((row) => `| ${row.join(" | ")} |`).join("\n");
  return `${head}\n${separator}${body ? `\n${body}` : ""}`;
};

const { formatWorkDuration: formatHoursMarkdown } = require("./lib/workHoursFormat");

const calculateCostPer1Percent = (cost, progressDelta) => {
  if (!Number.isFinite(cost) || !Number.isFinite(progressDelta) || progressDelta <= 0) return null;
  return roundMoney(cost / progressDelta);
};

const addSeriesValue = (series, dateKey, value) => {
  if (!Number.isFinite(value) || value <= 0) return;
  series.set(dateKey, (series.get(dateKey) || 0) + value);
};

const sumSeries = (series, predicate) => {
  let total = 0;
  series.forEach((value, dateKey) => {
    if (!Number.isFinite(value) || value <= 0) return;
    const date = parseDateKey(dateKey);
    if (!isDateValid(date) || !predicate(date)) return;
    total += value;
  });
  return total;
};

const getSeriesTotal = (series) => sumSeries(series, () => true);
const getRangeSeries = (series, startDate, endDate) => sumSeries(series, (date) => isDateInRange(date, startDate, endDate));
const getSeriesBeforeDate = (series, boundaryDate) =>
  sumSeries(series, (date) => normalizeToReportingMidnight(date).getTime() < boundaryDate.getTime());
const getSeriesToDateInclusive = (series, boundaryDate) =>
  sumSeries(series, (date) => normalizeToReportingMidnight(date).getTime() <= boundaryDate.getTime());

const getProgressMetrics = (hoursSeries, range) => {
  const total = getSeriesTotal(hoursSeries);
  if (!Number.isFinite(total) || total <= 0) {
    return { start: null, end: null, delta: null };
  }
  const start = roundPercent((getSeriesBeforeDate(hoursSeries, range.startDate) / total) * 100);
  const end = roundPercent((getSeriesToDateInclusive(hoursSeries, range.endDate) / total) * 100);
  return { start, end, delta: roundPercent(end - start) };
};

const getResourceDisplayName = (snapshot, resourceId) => {
  if (!resourceId || resourceId === UNASSIGNED_RESOURCE_ID) return UNASSIGNED_RESOURCE_LABEL;
  const resource = (snapshot.resources || []).find((item) => item.id === resourceId);
  if (!resource) return "Без имени";
  const firstName = String(resource.firstName || "").trim();
  const lastName = String(resource.lastName || "").trim();
  if (firstName && lastName) return `${firstName} ${lastName}`;
  if (firstName) return firstName;
  const nickname = String(resource.nickname || "").trim();
  return nickname || "Без имени";
};

const getResourceTelegramTag = (snapshot, resourceId) => {
  if (!resourceId || resourceId === UNASSIGNED_RESOURCE_ID) return undefined;
  const resource = (snapshot.resources || []).find((item) => item.id === resourceId);
  const telegramTag = String(resource?.telegramTag || "").trim().replace(/^@+/, "");
  return telegramTag || undefined;
};

const formatTelegramTag = (value) => {
  const normalized = String(value || "").trim().replace(/^@+/, "");
  return normalized ? `@${normalized}` : "—";
};

const getHourlyRateDetailsForDate = (snapshot, resourceId, date) => {
  if (!resourceId || resourceId === UNASSIGNED_RESOURCE_ID) {
    return { hourlyRate: 0, source: "missing", effectiveDate: null };
  }
  const entries = (snapshot.resourceRates || []).filter((entry) => entry.resourceId === resourceId);
  const matched = findEffectiveEntry(entries, date, (entry) => entry.effectiveDate);
  if (matched && typeof matched.hourlyRate === "number") {
    return {
      hourlyRate: matched.hourlyRate,
      source: "resource_rate",
      effectiveDate: matched.effectiveDate || null,
    };
  }
  const resource = (snapshot.resources || []).find((item) => item.id === resourceId);
  if (resource && typeof resource.hourlyRate === "number") {
    return { hourlyRate: resource.hourlyRate, source: "resource_base", effectiveDate: null };
  }
  return { hourlyRate: 0, source: "missing", effectiveDate: null };
};

const getHourlyRateForDate = (snapshot, resourceId, date) =>
  getHourlyRateDetailsForDate(snapshot, resourceId, date).hourlyRate;

const isTaskWorkingDate = (date, breakSet, manualSet) => {
  const key = formatDateKey(date);
  if (breakSet.has(key)) return false;
  // collectTaskWorkingDates supplies a normalized noon-UTC project date.
  const day = date.getUTCDay();
  return (day !== 0 && day !== 6) || manualSet.has(key);
};

const collectTaskWorkingDates = (startDate, duration, breakDates, manualWorkingDates) => {
  const start = normalizeToReportingMidnight(startDate);
  if (!start) return [];
  const plannedDuration = Math.max(1, Math.floor(Number(duration) || 1));
  const breakSet = new Set(Array.isArray(breakDates) ? breakDates : []);
  const manualSet = new Set(Array.isArray(manualWorkingDates) ? manualWorkingDates : []);
  const dates = [];
  let cursor = new Date(start);
  let safety = 0;
  while (dates.length < plannedDuration && safety < 10000) {
    safety += 1;
    if (isTaskWorkingDate(cursor, breakSet, manualSet)) {
      dates.push(new Date(cursor));
    }
    // A fixed project calendar has no DST transition between these noon anchors.
    cursor = new Date(cursor.getTime() + 86400000);
  }
  return dates;
};

const workingDateKeysCache = new Map();
const collectWorkingDateKeys = (startDate, duration, breakDates, manualWorkingDates) => {
  const start = normalizeToReportingMidnight(startDate);
  if (!start) return [];
  const normalizedDuration = Math.max(1, Math.floor(Number(duration) || 1));
  const breaks = Array.isArray(breakDates) ? breakDates : [];
  const manual = Array.isArray(manualWorkingDates) ? manualWorkingDates : [];
  const key = JSON.stringify([start.getTime(), String(normalizedDuration), breaks, manual]);
  const cached = workingDateKeysCache.get(key);
  if (cached) return [...cached];
  const dates = collectTaskWorkingDates(start, normalizedDuration, breaks, manual).map(date => formatDateKey(date));
  // Bound retained calendar data; long windows still use the full collector.
  if (dates.length <= 366) {
    if (workingDateKeysCache.size >= 256) workingDateKeysCache.delete(workingDateKeysCache.keys().next().value);
    workingDateKeysCache.set(key, dates);
  }
  return [...dates];
};

const getTaskWorkingDateKeys = (task) =>
  collectWorkingDateKeys(task.startDate, task.duration, task.breakDates, task.manualWorkingDates);

const getTaskSegmentWorkingDateKeys = (task, segment) =>
  collectWorkingDateKeys(
    segment.startDate,
    segment.duration,
    [],
    task.manualWorkingDates
  );

const getTaskPlannedDailyMap = (task, workNormByTaskTypeId) => {
  const loadModel = resolveTaskLoadModel(task, {
    norm: task.taskTypeId ? workNormByTaskTypeId.get(task.taskTypeId) ?? null : null,
    getWorkingDateKeys: getTaskWorkingDateKeys,
    getSegmentWorkingDateKeys: getTaskSegmentWorkingDateKeys,
  });
  return loadModel.dailyHoursByDate;
};

const getDateDeltaDays = (fromDateKey, toDateKey) => {
  if (!fromDateKey || !toDateKey) return null;
  const fromDate = parseDateKey(fromDateKey);
  const toDate = parseDateKey(toDateKey);
  if (!isDateValid(fromDate) || !isDateValid(toDate)) return null;
  return getCalendarDayDiff(fromDate, toDate);
};

const getTaskPlanBounds = (task, workNormByTaskTypeId) => {
  const dailyKeys = Object.keys(getTaskPlannedDailyMap(task, workNormByTaskTypeId)).sort();
  if (dailyKeys.length > 0) {
    return { startDate: dailyKeys[0], endDate: dailyKeys[dailyKeys.length - 1] };
  }
  const workingKeys = getTaskWorkingDateKeys(task);
  if (workingKeys.length > 0) {
    return { startDate: workingKeys[0], endDate: workingKeys[workingKeys.length - 1] };
  }
  const startDate = normalizeToReportingMidnight(task?.startDate);
  const startDateKey = startDate ? formatDateKey(startDate) : null;
  return { startDate: startDateKey, endDate: startDateKey };
};

const buildTaskPlanSignature = (snapshot, task, workNormByTaskTypeId) => {
  if (!task) return null;
  const bounds = getTaskPlanBounds(task, workNormByTaskTypeId);
  const plannedDailyHours = getTaskPlannedDailyMap(task, workNormByTaskTypeId);
  const assignments = getTaskAssignments(snapshot, task)
    .map((assignment) => ({
      resourceId: String(assignment.resourceId || UNASSIGNED_RESOURCE_ID),
      share: assignment.share,
    }))
    .sort((left, right) => left.resourceId.localeCompare(right.resourceId));
  return JSON.stringify({
    startDate: bounds.startDate,
    endDate: bounds.endDate,
    plannedDailyHours,
    assignments,
  });
};

const isTaskPlannedInRange = (bounds, range) =>
  Boolean(bounds?.endDate && bounds.endDate >= range.startDateKey && bounds.endDate <= range.endDateKey);

const buildPeriodPlanSnapshotComparison = ({ baselineSnapshot, candidateSnapshot, range }) => {
  const normalizedRange = normalizeRange(range);
  if (!normalizedRange) throw new Error("Period plan comparison requires a valid range.");
  const rangeForPayload = {
    ...range,
    startDate: normalizedRange.startDate,
    endDate: normalizedRange.endDate,
  };
  const rangeKeys = {
    startDateKey: formatDateKey(normalizedRange.startDate),
    endDateKey: formatDateKey(normalizedRange.endDate),
  };
  const baselineTasks = (baselineSnapshot?.tasksData || []).filter((task) => task && task.isParent !== true);
  const candidateTasks = (candidateSnapshot?.tasksData || []).filter((task) => task && task.isParent !== true);
  const baselineTaskById = new Map(baselineTasks.map((task) => [String(task.id), task]));
  const candidateTaskById = new Map(candidateTasks.map((task) => [String(task.id), task]));
  const baselineNormByTaskTypeId = new Map(
    (baselineSnapshot?.workNorms || []).map((norm) => [norm.taskTypeId, norm])
  );
  const candidateNormByTaskTypeId = new Map(
    (candidateSnapshot?.workNorms || []).map((norm) => [norm.taskTypeId, norm])
  );
  const taskIds = Array.from(new Set([...baselineTaskById.keys(), ...candidateTaskById.keys()])).sort();
  const taskDeltas = [];
  let baselineTaskCount = 0;
  let candidateTaskCount = 0;

  taskIds.forEach((taskId) => {
    const baselineTask = baselineTaskById.get(taskId) || null;
    const candidateTask = candidateTaskById.get(taskId) || null;
    const baselineBounds = baselineTask ? getTaskPlanBounds(baselineTask, baselineNormByTaskTypeId) : null;
    const candidateBounds = candidateTask ? getTaskPlanBounds(candidateTask, candidateNormByTaskTypeId) : null;
    if (isTaskPlannedInRange(baselineBounds, rangeKeys)) baselineTaskCount += 1;
    if (isTaskPlannedInRange(candidateBounds, rangeKeys)) candidateTaskCount += 1;
    const baselineSignature = buildTaskPlanSignature(
      baselineSnapshot,
      baselineTask,
      baselineNormByTaskTypeId
    );
    const candidateSignature = buildTaskPlanSignature(
      candidateSnapshot,
      candidateTask,
      candidateNormByTaskTypeId
    );
    if (baselineSignature === candidateSignature) return;

    const baselineStartDate = baselineBounds?.startDate || null;
    const baselineEndDate = baselineBounds?.endDate || null;
    const candidateStartDate = candidateBounds?.startDate || null;
    const candidateEndDate = candidateBounds?.endDate || null;
    let changeType = "workload";
    if (!baselineTask) changeType = "added";
    else if (!candidateTask) changeType = "removed";
    else if (baselineStartDate !== candidateStartDate || baselineEndDate !== candidateEndDate) {
      changeType = "rescheduled";
    }
    taskDeltas.push({
      taskId,
      taskName: String(candidateTask?.name || baselineTask?.name || taskId),
      changeType,
      baselineStartDate,
      baselineEndDate,
      candidateStartDate,
      candidateEndDate,
      startDeltaDays: getDateDeltaDays(baselineStartDate, candidateStartDate),
      endDeltaDays: getDateDeltaDays(baselineEndDate, candidateEndDate),
    });
  });

  const getProjectDeadline = (tasks, normByTaskTypeId) => {
    const keys = tasks
      .map((task) => getTaskPlanBounds(task, normByTaskTypeId).endDate)
      .filter(Boolean)
      .sort();
    return keys[keys.length - 1] || null;
  };
  const baselineReport = buildPeriodPlanPayload({ snapshot: baselineSnapshot, range: rangeForPayload });
  const candidateReport = buildPeriodPlanPayload({ snapshot: candidateSnapshot, range: rangeForPayload });
  const baselineDeadline = getProjectDeadline(baselineTasks, baselineNormByTaskTypeId);
  const candidateDeadline = getProjectDeadline(candidateTasks, candidateNormByTaskTypeId);
  const movedEarlierCount = taskDeltas.filter((delta) => (delta.endDeltaDays ?? 0) < 0).length;
  const movedLaterCount = taskDeltas.filter((delta) => (delta.endDeltaDays ?? 0) > 0).length;
  const addedTaskCount = taskDeltas.filter((delta) => delta.changeType === "added").length;
  const removedTaskCount = taskDeltas.filter((delta) => delta.changeType === "removed").length;
  const affectedResourceIds = new Set();
  taskDeltas.forEach((delta) => {
    const taskSources = [
      [baselineSnapshot, baselineTaskById.get(delta.taskId)],
      [candidateSnapshot, candidateTaskById.get(delta.taskId)],
    ];
    taskSources.forEach(([snapshot, task]) => {
      if (!task) return;
      getTaskAssignments(snapshot, task).forEach((assignment) => {
        if (assignment.resourceId && assignment.resourceId !== UNASSIGNED_RESOURCE_ID) {
          affectedResourceIds.add(String(assignment.resourceId));
        }
      });
    });
  });

  return {
    formulaVersion: "period-plan-comparison/v1",
    range: {
      id: String(range.id || "period"),
      kind: String(range.kind || "custom"),
      label: String(range.label || "Period plan"),
      startDate: rangeKeys.startDateKey,
      endDate: rangeKeys.endDateKey,
    },
    baselineDeadline,
    candidateDeadline,
    deadlineDeltaDays: getDateDeltaDays(baselineDeadline, candidateDeadline),
    baselineTaskCount,
    candidateTaskCount,
    changedTaskCount: taskDeltas.length,
    addedTaskCount,
    removedTaskCount,
    movedEarlierCount,
    movedLaterCount,
    unchangedTaskCount: Math.max(0, taskIds.length - taskDeltas.length),
    baselinePlannedCost: baselineReport.summary.plannedCost,
    candidatePlannedCost: candidateReport.summary.plannedCost,
    plannedCostDelta: roundMoney(candidateReport.summary.plannedCost - baselineReport.summary.plannedCost),
    baselineResourceCount: baselineReport.employeeRows.filter((row) => !row.isUnassigned).length,
    candidateResourceCount: candidateReport.employeeRows.filter((row) => !row.isUnassigned).length,
    affectedResourceCount: affectedResourceIds.size,
    taskDeltas,
  };
};

const getTaskAssignments = (snapshot, task) => {
  const explicitAssignments = (snapshot.assignments || []).filter((assignment) => assignment.taskId === task.id);
  if (explicitAssignments.length > 0) {
    const totalUnits = explicitAssignments.reduce((sum, item) => sum + (Number(item.units) > 0 ? Number(item.units) : 0), 0);
    return explicitAssignments.map((assignment) => ({
      resourceId: assignment.resourceId,
      units: assignment.units,
      share:
        totalUnits > 0
          ? (Number(assignment.units) > 0 ? Number(assignment.units) : 0) / totalUnits
          : 1 / explicitAssignments.length,
    }));
  }

  const assignedResources = Array.isArray(task.assignedResources) ? task.assignedResources.filter(Boolean) : [];
  if (assignedResources.length > 0) {
    return assignedResources.map((resourceId) => ({
      resourceId,
      share: 1 / assignedResources.length,
    }));
  }

  return [{ resourceId: UNASSIGNED_RESOURCE_ID, share: 1 }];
};

const compareByGroupOrder = (groupA, groupB, fallbackA, fallbackB) => {
  if (groupA && groupB) {
    if ((groupA.order || 0) !== (groupB.order || 0)) return (groupA.order || 0) - (groupB.order || 0);
    return groupA.name.localeCompare(groupB.name, "ru", { sensitivity: "base" });
  }
  if (groupA) return -1;
  if (groupB) return 1;
  return String(fallbackA || "").localeCompare(String(fallbackB || ""), "ru", { sensitivity: "base" });
};

const normalizeIncludedTaskIdSet = (includedTaskIds) => {
  if (includedTaskIds == null) return null;
  const values = includedTaskIds instanceof Set
    ? Array.from(includedTaskIds)
    : Array.isArray(includedTaskIds)
      ? includedTaskIds
      : [];
  return new Set(values.map((taskId) => String(taskId)));
};

const buildPeriodPlanPayload = ({ snapshot, range, generatedAt = new Date(), includedTaskIds = null }) => {
  const normalizedRange = normalizeRange(range);
  const includedTaskIdSet = normalizeIncludedTaskIdSet(includedTaskIds);
  const groupById = new Map((snapshot.groups || []).map((group) => [group.id, group]));
  const workNormByTaskTypeId = new Map((snapshot.workNorms || []).map((norm) => [norm.taskTypeId, norm]));
  const globalHoursSeries = new Map();
  const groupHoursSeries = new Map();
  const groupCostSeries = new Map();
  const employeeMap = new Map();
  const dateMap = new Map();
  const allocate = createPlannedAssignmentAllocator(snapshot);

  const tasks = Array.isArray(snapshot.tasksData) ? snapshot.tasksData : [];
  tasks.forEach((task) => {
    if (!task || task.isParent) return;
    if (includedTaskIdSet && !includedTaskIdSet.has(String(task.id))) return;

    const dailyMap = getTaskPlannedDailyMap(task, workNormByTaskTypeId);
    const assignments = getTaskAssignments(snapshot, task);
    const groupId = task.groupId || "—";
    const groupLabel = groupById.get(groupId)?.name || "—";

    Object.entries(dailyMap).forEach(([dateKey, taskHours]) => {
      const date = parseDateKey(dateKey);
      if (!isDateValid(date) || !isDateInRange(date, normalizedRange.startDate, normalizedRange.endDate)) return;

      const allocatedHours = allocate(taskHours, assignments.map((assignment) => ({ resourceId: assignment.resourceId, units: assignment.units ?? assignment.share })), dateKey);
      assignments.forEach((assignment, assignmentIndex) => {
        const plannedHours = allocatedHours[assignmentIndex];
        if (!Number.isFinite(plannedHours) || plannedHours <= 0) return;
        const rateDetails = getHourlyRateDetailsForDate(snapshot, assignment.resourceId, date);
        // Keep the same aggregation boundary as periodReports: round displayed totals,
        // not each assignment/day contribution before adding it to the report.
        const plannedCost = plannedHours * rateDetails.hourlyRate;
        const resourceId = assignment.resourceId || UNASSIGNED_RESOURCE_ID;
        const resourceLabel = getResourceDisplayName(snapshot, resourceId);
        const taskRowKey = `${resourceId}::${task.id}::${dateKey}`;

        addSeriesValue(globalHoursSeries, dateKey, plannedHours);
        if (!groupHoursSeries.has(groupId)) groupHoursSeries.set(groupId, new Map());
        if (!groupCostSeries.has(groupId)) groupCostSeries.set(groupId, new Map());
        addSeriesValue(groupHoursSeries.get(groupId), dateKey, plannedHours);
        addSeriesValue(groupCostSeries.get(groupId), dateKey, plannedCost);

        if (!employeeMap.has(resourceId)) {
          employeeMap.set(resourceId, {
            resourceId: resourceId === UNASSIGNED_RESOURCE_ID ? null : resourceId,
            resourceLabel,
            telegramTag: getResourceTelegramTag(snapshot, resourceId),
            isUnassigned: resourceId === UNASSIGNED_RESOURCE_ID,
            plannedHours: 0,
            plannedCost: 0,
            taskRowsMap: new Map(),
          });
        }
        const employeeRow = employeeMap.get(resourceId);
        employeeRow.plannedHours += plannedHours;
        employeeRow.plannedCost += plannedCost;
        if (!employeeRow.taskRowsMap.has(taskRowKey)) {
          employeeRow.taskRowsMap.set(taskRowKey, {
            resourceId: employeeRow.resourceId,
            resourceLabel,
            taskId: task.id,
            taskLabel: task.name,
            groupId,
            groupLabel,
            date: dateKey,
            dateLabel: formatFullDate(date),
            plannedHours: 0,
            plannedCost: 0,
            hourlyRate: rateDetails.hourlyRate,
            rateSource: rateDetails.source,
            rateEffectiveDate: rateDetails.effectiveDate,
            isUnassigned: resourceId === UNASSIGNED_RESOURCE_ID,
          });
        }
        const taskRow = employeeRow.taskRowsMap.get(taskRowKey);
        taskRow.plannedHours += plannedHours;
        taskRow.plannedCost += plannedCost;

        if (!dateMap.has(dateKey)) {
          dateMap.set(dateKey, {
            date: dateKey,
            dateLabel: formatFullDate(date),
            plannedHours: 0,
            plannedCost: 0,
            resourceIds: new Set(),
          });
        }
        const dateRow = dateMap.get(dateKey);
        dateRow.plannedHours += plannedHours;
        dateRow.plannedCost += plannedCost;
        dateRow.resourceIds.add(resourceId);
      });
    });
  });

  const plannedLaborCost = roundMoney(Array.from(dateMap.values()).reduce((sum, row) => sum + row.plannedCost, 0));
  const plannedHours = Array.from(dateMap.values()).reduce((sum, row) => sum + row.plannedHours, 0);
  const plannedServiceCost = roundMoney(
    (snapshot.serviceExpenses || [])
      .filter((expense) => expense && expense.kind === "plan")
      .filter((expense) => isDateInRange(expense.date, normalizedRange.startDate, normalizedRange.endDate))
      .reduce((sum, expense) => sum + (Number(expense.amount) || 0), 0)
  );
  const plannedCost = roundMoney(plannedLaborCost + plannedServiceCost);
  const progress = getProgressMetrics(globalHoursSeries, normalizedRange);

  const groupRows = Array.from(groupHoursSeries.entries())
    .map(([groupId, hoursSeries]) => {
      const costSeries = groupCostSeries.get(groupId) || new Map();
      const group = groupById.get(groupId) || null;
      const metrics = getProgressMetrics(hoursSeries, normalizedRange);
      const groupHours = getRangeSeries(hoursSeries, normalizedRange.startDate, normalizedRange.endDate);
      const groupCost = roundMoney(getRangeSeries(costSeries, normalizedRange.startDate, normalizedRange.endDate));
      return {
        groupId,
        groupLabel: group?.name || "—",
        isServiceRow: false,
        plannedHours: groupHours,
        plannedCost: groupCost,
        plannedProgressStart: metrics.start,
        plannedProgressEnd: metrics.end,
        plannedProgressDelta: metrics.delta,
        plannedCostPer1Percent: calculateCostPer1Percent(groupCost, metrics.delta),
      };
    })
    .filter((row) => row.plannedHours > 0 || row.plannedCost > 0)
    .sort((left, right) =>
      compareByGroupOrder(groupById.get(left.groupId) || null, groupById.get(right.groupId) || null, left.groupLabel, right.groupLabel)
    );

  if (plannedServiceCost > 0) {
    groupRows.push({
      groupId: SERVICE_ROW_ID,
      groupLabel: SERVICE_ROW_LABEL,
      isServiceRow: true,
      plannedHours: 0,
      plannedCost: plannedServiceCost,
      plannedProgressStart: null,
      plannedProgressEnd: null,
      plannedProgressDelta: null,
      plannedCostPer1Percent: null,
    });
  }

  const employeeRows = Array.from(employeeMap.values())
    .map((row) => ({
      resourceId: row.resourceId,
      resourceLabel: row.resourceLabel,
      telegramTag: row.telegramTag,
      isUnassigned: row.isUnassigned,
      plannedHours: row.plannedHours,
      plannedCost: roundMoney(row.plannedCost),
      taskRows: Array.from(row.taskRowsMap.values())
        .map((taskRow) => ({
          ...taskRow,
          plannedHours: taskRow.plannedHours,
          plannedCost: roundMoney(taskRow.plannedCost),
        }))
        .sort((left, right) => {
          const byDate = left.date.localeCompare(right.date);
          if (byDate !== 0) return byDate;
          const byGroup = compareByGroupOrder(
            groupById.get(left.groupId) || null,
            groupById.get(right.groupId) || null,
            left.groupLabel,
            right.groupLabel
          );
          if (byGroup !== 0) return byGroup;
          return left.taskLabel.localeCompare(right.taskLabel, "ru", { sensitivity: "base" });
        }),
    }))
    .sort((left, right) => {
      if (left.isUnassigned && !right.isUnassigned) return 1;
      if (!left.isUnassigned && right.isUnassigned) return -1;
      return left.resourceLabel.localeCompare(right.resourceLabel, "ru", { sensitivity: "base" });
    });

  const dateRows = Array.from(dateMap.values())
    .map((row) => ({
      date: row.date,
      dateLabel: row.dateLabel,
      plannedHours: row.plannedHours,
      plannedCost: roundMoney(row.plannedCost),
      employeeCount: row.resourceIds.size,
    }))
    .sort((left, right) => left.date.localeCompare(right.date));

  const summary = {
    plannedHours,
    plannedLaborCost,
    plannedServiceCost,
    plannedCost,
    plannedProgressStart: progress.start,
    plannedProgressEnd: progress.end,
    plannedProgressDelta: progress.delta,
    plannedCostPer1Percent: calculateCostPer1Percent(plannedCost, progress.delta),
  };

  const markdown = buildPeriodPlanMarkdown({
    range: normalizedRange,
    generatedAt,
    summary,
    employeeRows,
    groupRows,
  });

  return {
    range: {
      id: normalizedRange.id,
      kind: normalizedRange.kind,
      label: normalizedRange.label,
      startDate: normalizedRange.startDate.toISOString(),
      endDate: normalizedRange.endDate.toISOString(),
    },
    summary,
    employeeRows,
    dateRows,
    groupRows,
    markdown,
  };
};

const buildPeriodPlanMarkdown = ({ range, generatedAt, summary, employeeRows, groupRows }) => {
  const header = `# ${escapeMd(range.label)}`;
  const generated = `Сформировано: ${formatGeneratedAt(generatedAt)}`;
  const summaryLines = [
    `- Период: ${formatFullDate(new Date(range.startDate))} - ${formatFullDate(new Date(range.endDate))}`,
    `- Плановые часы: ${formatHoursMarkdown(summary.plannedHours)}`,
    `- Прогресс (старт -> финиш): ${
      summary.plannedProgressStart === null || summary.plannedProgressEnd === null || summary.plannedProgressDelta === null
        ? "—"
        : `${summary.plannedProgressStart.toFixed(2)}% -> ${summary.plannedProgressEnd.toFixed(2)}% (Δ ${summary.plannedProgressDelta.toFixed(2)}%)`
    }`,
  ];

  const assignedRows = employeeRows.filter((row) => !row.isUnassigned);
  const unassignedRow = employeeRows.find((row) => row.isUnassigned) || null;
  const visibleGroupRows = groupRows.filter((row) => !row.isServiceRow);

  const employeeSections = assignedRows
    .map((row) => {
      const table = buildTable(
        ["Дата", "Задача", "Группа", "План, ч"],
        row.taskRows.map((taskRow) => [
          escapeMd(taskRow.dateLabel),
          escapeMd(taskRow.taskLabel),
          escapeMd(taskRow.groupLabel),
          formatHoursMarkdown(taskRow.plannedHours),
        ])
      );
      return `### ${escapeMd(row.resourceLabel)}\nTelegram: ${escapeMd(formatTelegramTag(row.telegramTag))}\n\n${table}`;
    })
    .join("\n\n");

  const groupsTable =
    visibleGroupRows.length > 0
      ? buildTable(
          ["Группа", "План, ч", "Прогресс (старт -> финиш)"],
          visibleGroupRows.map((row) => [
            escapeMd(row.groupLabel),
            formatHoursMarkdown(row.plannedHours),
            row.plannedProgressStart === null || row.plannedProgressEnd === null || row.plannedProgressDelta === null
              ? "—"
              : `${row.plannedProgressStart.toFixed(2)}% -> ${row.plannedProgressEnd.toFixed(2)}% (Δ ${row.plannedProgressDelta.toFixed(2)}%)`,
          ])
        )
      : "Нет групп с задачами на выбранный период.";

  const unassignedSection = unassignedRow
    ? [
        "",
        "## Без исполнителя",
        buildTable(
          ["Дата", "Задача", "Группа", "План, ч"],
          unassignedRow.taskRows.map((taskRow) => [
            escapeMd(taskRow.dateLabel),
            escapeMd(taskRow.taskLabel),
            escapeMd(taskRow.groupLabel),
            formatHoursMarkdown(taskRow.plannedHours),
          ])
        ),
      ].join("\n")
    : "";

  return [
    header,
    generated,
    "",
    "## Итоги",
    ...summaryLines,
    "",
    "## По сотрудникам",
    employeeSections || "Нет назначенных задач на выбранный период.",
    "",
    "## По группам",
    groupsTable,
    unassignedSection,
  ].join("\n");
};

module.exports = {
  resolveReportRange,
  createAutoPlanBaselineName,
  buildPeriodPlanPayload,
  getTaskPlannedDailyMap,
  getTaskWorkingDateKeys,
  getTaskSegmentWorkingDateKeys,
  getHourlyRateForDate,
  getHourlyRateDetailsForDate,
  buildPeriodPlanSnapshotComparison,
};
