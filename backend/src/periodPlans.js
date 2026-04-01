"use strict";

const AUTO_PLAN_BASELINE_PREFIX = "AUTO_PLAN";
const UNASSIGNED_RESOURCE_ID = "__unassigned__";
const UNASSIGNED_RESOURCE_LABEL = "Без исполнителя";
const SERVICE_ROW_ID = "__services__";
const SERVICE_ROW_LABEL = "Сервисы";

const roundHours = (value) => Math.round(value * 10000) / 10000;
const roundMoney = (value) => Math.round(value * 100) / 100;
const roundPercent = (value) => Math.round(value * 100) / 100;

const normalizeToLocalMidnight = (value) => {
  const date =
    typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
      ? parseDateKey(value)
      : value instanceof Date
        ? new Date(value)
        : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
};

const formatDateKey = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const parseDateKey = (value) => {
  const [year, month, day] = String(value || "").split("-").map(Number);
  return new Date(year, (month || 1) - 1, day || 1);
};

const isDateValid = (date) => date instanceof Date && !Number.isNaN(date.getTime());

const formatShortDate = (date) => {
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const year = String(date.getFullYear()).slice(-2);
  return `${day}.${month}.${year}`;
};

const formatFullDate = (date) => {
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const year = String(date.getFullYear());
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
  const startDate = normalizeToLocalMidnight(range.startDate);
  const endDate = normalizeToLocalMidnight(range.endDate);
  if (!startDate || !endDate) return null;
  if (startDate.getTime() <= endDate.getTime()) {
    return { ...range, startDate, endDate };
  }
  return { ...range, startDate: endDate, endDate: startDate };
};

const addCalendarDays = (date, days) => {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
};

const buildTeamPlanLabel = (kind, startDate, endDate, fallbackLabel) => {
  if (kind === "day") return `Daily План ${formatShortDate(startDate)}`;
  if (kind === "week") return `Weekly План ${formatShortDate(startDate)}-${formatShortDate(endDate)}`;
  return fallbackLabel ? `Cycle План ${fallbackLabel}` : `Cycle План ${formatShortDate(startDate)}-${formatShortDate(endDate)}`;
};

const isDateInRange = (date, startDate, endDate) => {
  const current = normalizeToLocalMidnight(date);
  if (!current) return false;
  return current.getTime() >= startDate.getTime() && current.getTime() <= endDate.getTime();
};

const resolveReportRange = ({ kind, reportingPeriods, periodId, dayDate }) => {
  if (kind === "day") {
    const normalizedDate = normalizeToLocalMidnight(dayDate);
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
    const normalizedDate = normalizeToLocalMidnight(dayDate);
    if (normalizedDate) {
      const endDate = addCalendarDays(normalizedDate, 6);
      return {
        id: `week-${formatDateKey(normalizedDate)}`,
        kind,
        label: buildTeamPlanLabel(kind, normalizedDate, endDate),
        startDate: normalizedDate,
        endDate,
      };
    }
  }

  const periods = (Array.isArray(reportingPeriods) ? reportingPeriods : [])
    .filter((period) => period && period.kind === kind)
    .slice()
    .sort((left, right) => (left.order || 0) - (right.order || 0));
  if (periods.length === 0) return null;
  const selected = periodId ? periods.find((period) => period.id === periodId) : periods[0];
  if (!selected) return null;
  const normalizedRange = normalizeRange({
    id: selected.id,
    kind,
    startDate: selected.startDate,
    endDate: selected.endDate,
  });
  if (!normalizedRange) return null;
  return {
    ...normalizedRange,
    label: buildTeamPlanLabel(kind, normalizedRange.startDate, normalizedRange.endDate, selected.label),
  };
};

const buildAutoPlanBaselinePrefix = (range) => `${AUTO_PLAN_BASELINE_PREFIX}::${range.kind}::${range.id}::`;

const createAutoPlanBaselineName = (range, now = new Date()) =>
  `${buildAutoPlanBaselinePrefix(range)}${range.label}::${now.toISOString()}`;

const findEffectiveEntry = (entries, date, getDate) => {
  const target = normalizeToLocalMidnight(date);
  if (!target) return null;
  let matched = null;
  for (const entry of entries) {
    const effectiveDate = normalizeToLocalMidnight(getDate(entry));
    if (!effectiveDate) continue;
    if (effectiveDate.getTime() > target.getTime()) continue;
    if (!matched) {
      matched = entry;
      continue;
    }
    const matchedDate = normalizeToLocalMidnight(getDate(matched));
    if (matchedDate && effectiveDate.getTime() > matchedDate.getTime()) {
      matched = entry;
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

const formatHoursMarkdown = (value) => `${roundHours(value).toFixed(1)} ч`;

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
  sumSeries(series, (date) => normalizeToLocalMidnight(date).getTime() < boundaryDate.getTime());
const getSeriesToDateInclusive = (series, boundaryDate) =>
  sumSeries(series, (date) => normalizeToLocalMidnight(date).getTime() <= boundaryDate.getTime());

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

const getHourlyRateForDate = (snapshot, resourceId, date) => {
  if (!resourceId || resourceId === UNASSIGNED_RESOURCE_ID) return 0;
  const entries = (snapshot.resourceRates || []).filter((entry) => entry.resourceId === resourceId);
  const matched = findEffectiveEntry(entries, date, (entry) => entry.effectiveDate);
  if (matched && typeof matched.hourlyRate === "number") return matched.hourlyRate;
  const resource = (snapshot.resources || []).find((item) => item.id === resourceId);
  return resource && typeof resource.hourlyRate === "number" ? resource.hourlyRate : 0;
};

const isWorkingDay = (date) => {
  const day = date.getDay();
  return day !== 0 && day !== 6;
};

const isTaskWorkingDate = (date, breakSet, manualSet) => {
  const key = formatDateKey(date);
  if (breakSet.has(key)) return false;
  return isWorkingDay(date) || manualSet.has(key);
};

const collectTaskWorkingDates = (startDate, duration, breakDates, manualWorkingDates) => {
  const start = normalizeToLocalMidnight(startDate);
  if (!start) return [];
  const plannedDuration = Math.max(1, Math.floor(Number(duration) || 1));
  const breakSet = new Set(Array.isArray(breakDates) ? breakDates : []);
  const manualSet = new Set(Array.isArray(manualWorkingDates) ? manualWorkingDates : []);
  const dates = [];
  const cursor = new Date(start);
  let safety = 0;
  while (dates.length < plannedDuration && safety < 10000) {
    safety += 1;
    if (isTaskWorkingDate(cursor, breakSet, manualSet)) {
      dates.push(new Date(cursor));
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return dates;
};

const buildTaskFallbackDailyMap = (task) => {
  const totalHours = typeof task.work === "number" && Number.isFinite(task.work) ? task.work : 0;
  if (totalHours <= 0) return {};
  const dates = collectTaskWorkingDates(task.startDate, task.duration, task.breakDates, task.manualWorkingDates);
  if (dates.length === 0) return {};
  const perDay = totalHours / dates.length;
  const result = {};
  dates.forEach((date, index) => {
    const key = formatDateKey(date);
    const value = index === dates.length - 1 ? totalHours - perDay * (dates.length - 1) : perDay;
    result[key] = roundHours(Math.max(0, value));
  });
  return result;
};

const buildTaskSegmentDailyMap = (task) => {
  if (!Array.isArray(task.segments) || task.segments.length === 0) {
    return {};
  }
  const result = {};
  task.segments.forEach((segment) => {
    const dates = collectTaskWorkingDates(
      segment.startDate,
      segment.duration,
      task.breakDates,
      task.manualWorkingDates
    );
    if (dates.length === 0) return;
    const totalHours = typeof segment.loadHours === "number" && Number.isFinite(segment.loadHours) ? segment.loadHours : null;
    if (totalHours === null || totalHours <= 0) return;
    const perDay = totalHours / dates.length;
    dates.forEach((date, index) => {
      const key = formatDateKey(date);
      const value = index === dates.length - 1 ? totalHours - perDay * (dates.length - 1) : perDay;
      result[key] = roundHours((result[key] || 0) + Math.max(0, value));
    });
  });
  return result;
};

const normalizePlannedDailyHours = (input) => {
  if (!input || typeof input !== "object") return null;
  const entries = Object.entries(input)
    .filter(([dateKey, hours]) => /^\d{4}-\d{2}-\d{2}$/.test(dateKey) && Number.isFinite(Number(hours)) && Number(hours) > 0)
    .sort(([left], [right]) => left.localeCompare(right));
  if (entries.length === 0) return null;

  const normalized = {};
  entries.forEach(([dateKey, hours]) => {
    normalized[dateKey] = roundHours(Number(hours));
  });
  return normalized;
};

const buildTaskWindowMappedPlannedDailyMap = (task) => {
  const normalized = normalizePlannedDailyHours(task?.plannedDailyHours);
  if (!normalized) return null;

  const hoursSequence = Object.keys(normalized)
    .sort()
    .map((dateKey) => normalized[dateKey])
    .filter((hours) => Number.isFinite(hours) && hours > 0);
  if (hoursSequence.length === 0) return null;

  const workingDates = collectTaskWorkingDates(task.startDate, task.duration, task.breakDates, task.manualWorkingDates);
  const result = {};

  hoursSequence.forEach((hours, index) => {
    if (index >= workingDates.length) return;
    const dateKey = formatDateKey(workingDates[index]);
    result[dateKey] = roundHours((result[dateKey] || 0) + hours);
  });

  return Object.keys(result).length > 0 ? result : null;
};

const getTaskPlannedDailyMap = (task) => {
  const explicit = buildTaskWindowMappedPlannedDailyMap(task);
  if (explicit) return explicit;

  const fromSegments = buildTaskSegmentDailyMap(task);
  if (Object.keys(fromSegments).length > 0) return fromSegments;
  return buildTaskFallbackDailyMap(task);
};

const getTaskAssignments = (snapshot, task) => {
  const explicitAssignments = (snapshot.assignments || []).filter((assignment) => assignment.taskId === task.id);
  if (explicitAssignments.length > 0) {
    const totalUnits = explicitAssignments.reduce((sum, item) => sum + (Number(item.units) > 0 ? Number(item.units) : 0), 0);
    return explicitAssignments.map((assignment) => ({
      resourceId: assignment.resourceId,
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

const buildPeriodPlanPayload = ({ snapshot, range, generatedAt = new Date() }) => {
  const normalizedRange = normalizeRange(range);
  const groupById = new Map((snapshot.groups || []).map((group) => [group.id, group]));
  const globalHoursSeries = new Map();
  const groupHoursSeries = new Map();
  const groupCostSeries = new Map();
  const employeeMap = new Map();
  const dateMap = new Map();

  const tasks = Array.isArray(snapshot.tasksData) ? snapshot.tasksData : [];
  tasks.forEach((task) => {
    if (!task || task.isParent) return;

    const dailyMap = getTaskPlannedDailyMap(task);
    const assignments = getTaskAssignments(snapshot, task);
    const groupId = task.groupId || "—";
    const groupLabel = groupById.get(groupId)?.name || "—";

    Object.entries(dailyMap).forEach(([dateKey, taskHours]) => {
      const date = parseDateKey(dateKey);
      if (!isDateValid(date) || !isDateInRange(date, normalizedRange.startDate, normalizedRange.endDate)) return;

      assignments.forEach((assignment) => {
        const plannedHours = roundHours(taskHours * assignment.share);
        if (!Number.isFinite(plannedHours) || plannedHours <= 0) return;
        const plannedCost = roundMoney(plannedHours * getHourlyRateForDate(snapshot, assignment.resourceId, date));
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
  const plannedHours = roundHours(Array.from(dateMap.values()).reduce((sum, row) => sum + row.plannedHours, 0));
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
      const groupHours = roundHours(getRangeSeries(hoursSeries, normalizedRange.startDate, normalizedRange.endDate));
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
      plannedHours: roundHours(row.plannedHours),
      plannedCost: roundMoney(row.plannedCost),
      taskRows: Array.from(row.taskRowsMap.values())
        .map((taskRow) => ({
          ...taskRow,
          plannedHours: roundHours(taskRow.plannedHours),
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
      plannedHours: roundHours(row.plannedHours),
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
};
