"use strict";

const {
  buildPeriodPlanPayload,
  getHourlyRateDetailsForDate,
  getTaskPlannedDailyMap,
} = require("./periodPlans");
const { formatDateKey: formatReportingDateKey } = require("./lib/reportingCalendar");

const round = (value, precision = 2) => {
  if (!Number.isFinite(value)) return null;
  const factor = 10 ** precision;
  return Math.round((value + Number.EPSILON) * factor) / factor;
};

const normalizeNonNegative = (value) => {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? Math.max(0, numeric) : 0;
};

const isCountableTask = (task) => Boolean(task?.id) && task?.isParent !== true;
const isTaskComplete = (task) =>
  task?.status === "done" || (Number.isFinite(Number(task?.progress)) && Number(task.progress) >= 99.95);

const normalizeIncludedTaskIdSet = (includedTaskIds) => {
  if (includedTaskIds == null) return null;
  const values = includedTaskIds instanceof Set
    ? Array.from(includedTaskIds)
    : Array.isArray(includedTaskIds)
      ? includedTaskIds
      : [];
  return new Set(values.map((taskId) => String(taskId)));
};

const getManifestTaskIds = (manifest) => Array.isArray(manifest?.tasks)
  ? manifest.tasks.map((task) => String(task.id))
  : null;

const toDate = (value) => {
  if (!value) return null;
  const parsed = value instanceof Date ? new Date(value) : new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const toDateKey = (value) => {
  const date = toDate(value);
  if (!date) return null;
  return formatReportingDateKey(date) || null;
};

const isDateKeyInRange = (dateKey, startDate, endDate) => {
  if (!dateKey) return false;
  const startKey = toDateKey(startDate);
  const endKey = toDateKey(endDate);
  return Boolean(startKey && endKey && dateKey >= startKey && dateKey <= endKey);
};

const resolveTaskPlannedFinish = (task, dailyMap) => {
  const explicitDates = Object.keys(dailyMap || {}).sort();
  if (explicitDates.length > 0) return explicitDates[explicitDates.length - 1];
  return toDateKey(task?.earlyFinish || task?.lateFinish || task?.startDate);
};

const resolveProjectPlanRange = (snapshot) => {
  const dateKeys = [];
  const workNormByTaskTypeId = new Map((snapshot?.workNorms || []).map((norm) => [norm.taskTypeId, norm]));
  (snapshot?.tasksData || []).filter(isCountableTask).forEach((task) => {
    Object.keys(getTaskPlannedDailyMap(task, workNormByTaskTypeId)).forEach((key) => dateKeys.push(key));
    const taskDate = toDateKey(task.startDate);
    if (taskDate) dateKeys.push(taskDate);
  });
  (snapshot?.serviceExpenses || []).forEach((expense) => {
    const key = toDateKey(expense?.date);
    if (key) dateKeys.push(key);
  });
  const fallback = toDateKey(snapshot?.projectStartDate) || toDateKey(new Date());
  const sorted = Array.from(new Set(dateKeys)).sort();
  return {
    startDate: sorted[0] || fallback,
    endDate: sorted[sorted.length - 1] || fallback,
  };
};

const buildPmPlanManifest = ({
  snapshot,
  scopeKind,
  scopeKey,
  rangeStart,
  rangeEnd,
  includedTaskIds = null,
}) => {
  const projectRange = resolveProjectPlanRange(snapshot);
  const normalizedRange = scopeKind === "project"
    ? projectRange
    : { startDate: toDateKey(rangeStart), endDate: toDateKey(rangeEnd) };
  if (!normalizedRange.startDate || !normalizedRange.endDate) {
    throw new Error("PM plan period requires valid start and end dates.");
  }
  const includedTaskIdSet = normalizeIncludedTaskIdSet(includedTaskIds);
  const workNormByTaskTypeId = new Map((snapshot?.workNorms || []).map((norm) => [norm.taskTypeId, norm]));
  const tasks = (snapshot?.tasksData || [])
    .filter(isCountableTask)
    .filter((task) => !includedTaskIdSet || includedTaskIdSet.has(String(task.id)))
    .map((task) => {
      const dailyMap = getTaskPlannedDailyMap(task, workNormByTaskTypeId);
      const plannedHours = Object.values(dailyMap).reduce((sum, hours) => sum + normalizeNonNegative(hours), 0);
      return {
        id: String(task.id),
        name: String(task.name || ""),
        isMilestone: task.isMilestone === true,
        plannedFinish: resolveTaskPlannedFinish(task, dailyMap),
        plannedHours: round(plannedHours, 4),
        provenance: "approved_plan",
      };
    })
    .filter((task) => scopeKind === "project" || isDateKeyInRange(
      task.plannedFinish,
      normalizedRange.startDate,
      normalizedRange.endDate
    ));

  const costRange = scopeKind === "project" ? projectRange : normalizedRange;
  const planReport = buildPeriodPlanPayload({
    snapshot,
    range: {
      id: String(scopeKey || scopeKind),
      kind: scopeKind === "project" ? "custom" : scopeKind,
      label: String(scopeKey || scopeKind),
      startDate: costRange.startDate,
      endDate: costRange.endDate,
    },
    includedTaskIds: includedTaskIdSet,
  });

  return {
    schemaVersion: "pm-plan-manifest/v1",
    scopeKind,
    scopeKey,
    rangeStart: normalizedRange.startDate,
    rangeEnd: normalizedRange.endDate,
    tasks,
    plannedHours: round(tasks.reduce((sum, task) => sum + task.plannedHours, 0), 4),
    plannedLaborCost: planReport.summary.plannedLaborCost,
    plannedServiceCost: planReport.summary.plannedServiceCost,
    scopeHash: null,
  };
};

const getResourceLabel = (snapshot, resourceId) => {
  const resource = (snapshot?.resources || []).find((item) => item.id === resourceId);
  if (!resource) return resourceId ? `Неизвестный сотрудник (${resourceId})` : "Без исполнителя";
  const fullName = [resource.firstName, resource.lastName].map((value) => String(value || "").trim()).filter(Boolean).join(" ");
  return fullName || String(resource.nickname || resource.id || "Без имени");
};

const getMedianPositiveRate = (snapshot) => {
  const rates = [
    ...(snapshot?.resources || []).map((item) => Number(item.hourlyRate)),
    ...(snapshot?.resourceRates || []).map((item) => Number(item.hourlyRate)),
  ].filter((value) => Number.isFinite(value) && value > 0).sort((left, right) => left - right);
  if (rates.length === 0) return null;
  const middle = Math.floor(rates.length / 2);
  return rates.length % 2 === 0 ? (rates[middle - 1] + rates[middle]) / 2 : rates[middle];
};

const aggregateLaborRows = (snapshot, detailRows) => {
  const medianRate = getMedianPositiveRate(snapshot);
  const grouped = new Map();
  detailRows.forEach((row) => {
    const rateKey = Number(row.hourlyRate).toFixed(6);
    const key = [row.resourceId || "unassigned", rateKey, row.rateSource, row.rateEffectiveDate || "base"].join("::");
    if (!grouped.has(key)) {
      grouped.set(key, {
        resourceId: row.resourceId || null,
        resourceLabel: getResourceLabel(snapshot, row.resourceId),
        hourlyRate: round(normalizeNonNegative(row.hourlyRate)),
        rateSource: row.rateSource,
        rateEffectiveDate: row.rateEffectiveDate || null,
        dateFrom: row.dateKey,
        dateTo: row.dateKey,
        hours: 0,
        cost: 0,
        taskIds: new Set(),
        hasUndatedHours: row.isUndated === true,
      });
    }
    const aggregate = grouped.get(key);
    aggregate.dateFrom = !aggregate.dateFrom || row.dateKey < aggregate.dateFrom ? row.dateKey : aggregate.dateFrom;
    aggregate.dateTo = !aggregate.dateTo || row.dateKey > aggregate.dateTo ? row.dateKey : aggregate.dateTo;
    aggregate.hours += normalizeNonNegative(row.hours);
    aggregate.cost += normalizeNonNegative(row.cost);
    if (row.taskId) aggregate.taskIds.add(String(row.taskId));
    aggregate.hasUndatedHours = aggregate.hasUndatedHours || row.isUndated === true;
  });
  const totalCost = Array.from(grouped.values()).reduce((sum, row) => sum + row.cost, 0);
  return Array.from(grouped.values())
    .map((row) => ({
      ...row,
      hours: round(row.hours, 4),
      cost: round(row.cost),
      taskCount: row.taskIds.size,
      taskIds: undefined,
      sharePercent: totalCost > 0 ? round((row.cost / totalCost) * 100) : null,
      isRateOutlier: Boolean(medianRate && row.hourlyRate >= 100 && row.hourlyRate > medianRate * 5),
    }))
    .sort((left, right) => right.cost - left.cost || left.resourceLabel.localeCompare(right.resourceLabel, "ru"));
};

const buildCostBreakdown = ({ snapshot, detailRows, serviceRows, progressDelta, attributionMethod }) => {
  const laborRows = aggregateLaborRows(snapshot, detailRows);
  const laborHours = laborRows.reduce((sum, row) => sum + normalizeNonNegative(row.hours), 0);
  const laborCost = laborRows.reduce((sum, row) => sum + normalizeNonNegative(row.cost), 0);
  const serviceCost = serviceRows.reduce((sum, row) => sum + normalizeNonNegative(row.amount), 0);
  return {
    laborHours: round(laborHours, 4),
    laborCost: round(laborCost),
    serviceCost: round(serviceCost),
    totalCost: round(laborCost + serviceCost),
    progressDelta: round(progressDelta),
    costPerProgressPercent: progressDelta && progressDelta > 0
      ? round((laborCost + serviceCost) / progressDelta)
      : null,
    laborRows,
    serviceRows,
    attributionMethod,
  };
};

const buildPlannedCostBreakdown = (
  snapshot,
  {
    scopeKind,
    scopeKey,
    rangeStart,
    rangeEnd,
    totalProjectPlannedHours = null,
    includedTaskIds = null,
    progressDeltaOverride = null,
  }
) => {
  const projectRange = resolveProjectPlanRange(snapshot);
  const startDate = scopeKind === "project" ? projectRange.startDate : toDateKey(rangeStart);
  const endDate = scopeKind === "project" ? projectRange.endDate : toDateKey(rangeEnd);
  if (!startDate || !endDate) throw new Error("PM cost breakdown requires a valid range.");
  const report = buildPeriodPlanPayload({
    snapshot,
    range: { id: scopeKey, kind: scopeKind === "project" ? "custom" : scopeKind, label: scopeKey, startDate, endDate },
    includedTaskIds,
  });
  const detailRows = report.employeeRows.flatMap((employee) => employee.taskRows.map((row) => ({
    resourceId: row.resourceId,
    taskId: row.taskId,
    dateKey: row.date,
    hours: row.plannedHours,
    cost: row.plannedCost,
    hourlyRate: row.hourlyRate,
    rateSource: row.rateSource,
    rateEffectiveDate: row.rateEffectiveDate,
    isUndated: false,
  })));
  const serviceRows = (snapshot?.serviceExpenses || [])
    .filter((expense) => expense?.kind === "plan")
    .map((expense) => ({
      id: String(expense.id || ""),
      name: String(expense.name || "Сервис"),
      date: toDateKey(expense.date),
      amount: round(normalizeNonNegative(expense.amount)),
      note: String(expense.note || ""),
    }))
    .filter((expense) => expense.date && expense.date >= startDate && expense.date <= endDate);
  const normalizedTotalProjectPlannedHours = Number(totalProjectPlannedHours);
  const hasProgressDeltaOverride = progressDeltaOverride !== null && progressDeltaOverride !== undefined;
  const normalizedProgressDeltaOverride = hasProgressDeltaOverride ? Number(progressDeltaOverride) : null;
  const progressDelta = hasProgressDeltaOverride && Number.isFinite(normalizedProgressDeltaOverride)
    ? round(normalizedProgressDeltaOverride)
    : scopeKind === "project"
    ? 100
    : Number.isFinite(normalizedTotalProjectPlannedHours)
      ? normalizedTotalProjectPlannedHours > 0
        ? round((report.summary.plannedHours / normalizedTotalProjectPlannedHours) * 100)
        : null
      : report.summary.plannedProgressDelta;
  const breakdown = buildCostBreakdown({
    snapshot,
    detailRows,
    serviceRows,
    progressDelta,
    attributionMethod: "approved_schedule",
  });
  return {
    ...breakdown,
    progressDelta,
    costPerProgressPercent: breakdown.costPerProgressPercent,
  };
};

const buildActualCostBreakdown = (snapshot, { rangeStart = null, rangeEnd = null, cutoff = null } = {}) => {
  const cutoffKey = toDateKey(cutoff) || "9999-12-31";
  const startKey = toDateKey(rangeStart);
  const endKey = toDateKey(rangeEnd);
  const isIncluded = (dateKey) => Boolean(
    dateKey && dateKey <= cutoffKey && (!startKey || dateKey >= startKey) && (!endKey || dateKey <= endKey)
  );
  const taskById = new Map((snapshot?.tasksData || []).map((task) => [task.id, task]));
  const detailRows = [];
  let usedLegacyUndatedHours = false;
  let missingRateCount = 0;
  (snapshot?.assignments || []).forEach((assignment) => {
    const task = taskById.get(assignment.taskId);
    if (task?.isParent) return;
    const daily = assignment?.actualDaily && Object.keys(assignment.actualDaily).length > 0
      ? assignment.actualDaily
      : null;
    if (daily) {
      Object.entries(daily).forEach(([dateKey, value]) => {
        const hours = normalizeNonNegative(value);
        if (hours <= 0 || !isIncluded(dateKey)) return;
        const rateDetails = getHourlyRateDetailsForDate(snapshot, assignment.resourceId, new Date(`${dateKey}T12:00:00`));
        if (rateDetails.hourlyRate <= 0) missingRateCount += 1;
        detailRows.push({
          resourceId: assignment.resourceId,
          taskId: assignment.taskId,
          dateKey,
          hours,
          hourlyRate: rateDetails.hourlyRate,
          cost: hours * rateDetails.hourlyRate,
          rateSource: rateDetails.source,
          rateEffectiveDate: rateDetails.effectiveDate,
          isUndated: false,
        });
      });
      return;
    }
    const hours = normalizeNonNegative(assignment?.actualHours);
    if (hours <= 0) return;
    const fallbackDateKey = toDateKey(task?.actualFinish || task?.actualStart || task?.startDate);
    if (!fallbackDateKey || !isIncluded(fallbackDateKey)) return;
    usedLegacyUndatedHours = true;
    const rateDetails = getHourlyRateDetailsForDate(snapshot, assignment.resourceId, new Date(`${fallbackDateKey}T12:00:00`));
    if (rateDetails.hourlyRate <= 0) missingRateCount += 1;
    detailRows.push({
      resourceId: assignment.resourceId,
      taskId: assignment.taskId,
      dateKey: fallbackDateKey,
      hours,
      hourlyRate: rateDetails.hourlyRate,
      cost: hours * rateDetails.hourlyRate,
      rateSource: rateDetails.source,
      rateEffectiveDate: rateDetails.effectiveDate,
      isUndated: true,
    });
  });
  const serviceRows = (snapshot?.serviceExpenses || [])
    .filter((expense) => expense?.kind === "actual")
    .map((expense) => ({
      id: String(expense.id || ""),
      name: String(expense.name || "Сервис"),
      date: toDateKey(expense.date),
      amount: round(normalizeNonNegative(expense.amount)),
      note: String(expense.note || ""),
    }))
    .filter((expense) => isIncluded(expense.date));
  const breakdown = buildCostBreakdown({ snapshot, detailRows, serviceRows, progressDelta: null, attributionMethod: "dated_actuals" });
  return {
    ...breakdown,
    completeness: missingRateCount > 0 ? "partial" : usedLegacyUndatedHours ? "legacy-undated" : "complete",
    diagnostics: { missingRateCount, usedLegacyUndatedHours },
  };
};

const buildActualCostToCutoff = (snapshot, cutoff) => {
  const breakdown = buildActualCostBreakdown(snapshot, { cutoff });
  return {
    laborCost: breakdown.laborCost,
    serviceCost: breakdown.serviceCost,
    completeness: breakdown.completeness,
    diagnostics: breakdown.diagnostics,
  };
};

const buildEarnedProgressForScope = ({
  projectPlanManifest,
  completedTaskIds,
  historicalFactAvailable = true,
}) => {
  const factAvailable = historicalFactAvailable !== false;
  const completedIdSet = new Set((completedTaskIds || []).map((id) => String(id)));
  let totalProjectPlannedHours = 0;
  let scopeEarnedPlannedHours = 0;
  (projectPlanManifest?.tasks || []).forEach((plannedTask) => {
    const plannedHours = normalizeNonNegative(plannedTask.plannedHours);
    if (plannedHours <= 0) return;
    totalProjectPlannedHours += plannedHours;
    if (factAvailable && completedIdSet.has(String(plannedTask.id))) scopeEarnedPlannedHours += plannedHours;
  });

  return {
    totalProjectPlannedHours: round(totalProjectPlannedHours, 4),
    totalEarnedPlannedHours: round(scopeEarnedPlannedHours, 4),
    scopeEarnedPlannedHours: round(scopeEarnedPlannedHours, 4),
    progressDelta: factAvailable && totalProjectPlannedHours > 0
      ? round((scopeEarnedPlannedHours / totalProjectPlannedHours) * 100)
      : null,
    unattributedEarnedPlannedHours: 0,
    attributionMethod: "completion_events",
    historicalFactAvailable: factAvailable,
  };
};

const buildPmKpiFromSnapshots = ({
  projectPlanManifest,
  taskPlanManifest,
  projectPlanSnapshot,
  taskPlanSnapshot,
  currentSnapshot,
  completedTaskIds,
  approvedTaskIds,
  scopeKind,
  scopeKey,
  rangeStart,
  rangeEnd,
  cutoff,
  historicalFactAvailable = true,
}) => {
  const currentTaskById = new Map((currentSnapshot?.tasksData || []).map((task) => [String(task.id), task]));
  const projectTasks = (projectPlanManifest?.tasks || []).map((task) => ({
    ...task,
    progress: Number(currentTaskById.get(String(task.id))?.progress || 0),
  }));
  const projectTaskById = new Map(projectTasks.map((task) => [String(task.id), task]));
  const taskProvenance = {};
  const taskPlanIds = new Set((taskPlanManifest?.tasks || []).map((task) => String(task.id)));
  const approvedIds = approvedTaskIds instanceof Set ? approvedTaskIds : new Set(approvedTaskIds || []);
  (completedTaskIds || []).forEach((id) => {
    const normalized = String(id);
    if (!taskPlanIds.has(normalized)) {
      taskProvenance[normalized] = approvedIds.has(normalized) ? "approved_change" : "unplanned_actual";
    }
  });
  const effectiveScopeKind = scopeKind || "project";
  const effectiveScopeKey = scopeKey || (effectiveScopeKind === "project" ? "project" : "");
  const totalProjectPlannedHours = (projectPlanManifest?.tasks || [])
    .reduce((sum, task) => sum + normalizeNonNegative(task?.plannedHours), 0);
  const plannedBreakdown = buildPlannedCostBreakdown(
    effectiveScopeKind === "project" ? projectPlanSnapshot : taskPlanSnapshot,
    {
      scopeKind: effectiveScopeKind,
      scopeKey: effectiveScopeKey,
      rangeStart,
      rangeEnd,
      totalProjectPlannedHours,
      includedTaskIds: getManifestTaskIds(taskPlanManifest),
    }
  );
  const actualBreakdown = buildActualCostBreakdown(currentSnapshot, {
    rangeStart: effectiveScopeKind === "project" ? null : rangeStart,
    rangeEnd: effectiveScopeKind === "project" ? null : rangeEnd,
    cutoff,
  });
  const earnedProgress = buildEarnedProgressForScope({
    projectPlanManifest,
    completedTaskIds,
    historicalFactAvailable,
  });
  const plannedProgressDelta = plannedBreakdown.progressDelta;
  const result = buildPmKpi({
    plan: {
      tasks: (taskPlanManifest?.tasks || []).map((task) => {
        const projectTask = projectTaskById.get(String(task.id));
        return { ...task, progress: projectTask?.progress || 0 };
      }),
      plannedLaborCost: plannedBreakdown.laborCost,
      plannedServiceCost: plannedBreakdown.serviceCost,
      progressPercent: plannedProgressDelta,
    },
    actual: {
      completedTaskIds,
      taskProvenance,
      laborCost: actualBreakdown.laborCost,
      serviceCost: actualBreakdown.serviceCost,
      progressPercent: earnedProgress.progressDelta,
    },
  });
  const planCostBreakdown = plannedBreakdown;
  const factCostBreakdown = {
    ...actualBreakdown,
    progressDelta: earnedProgress.progressDelta,
    costPerProgressPercent: earnedProgress.progressDelta && earnedProgress.progressDelta > 0
      ? round(actualBreakdown.totalCost / earnedProgress.progressDelta)
      : null,
    attributionMethod: earnedProgress.attributionMethod,
  };
  return {
    ...result,
    tasks: earnedProgress.historicalFactAvailable
      ? result.tasks
      : {
          ...result.tasks,
          fact: null,
          completedInPlanTaskIds: [],
          approvedChangeTaskIds: [],
          unplannedActualTaskIds: [],
        },
    taskCompletionPercent: earnedProgress.historicalFactAvailable
      ? result.taskCompletionPercent
      : { ...result.taskCompletionPercent, fact: null },
    formulaVersion: "pm-kpi/v3",
    weightedProgressPercent: earnedProgress.progressDelta,
    progress: {
      plan: plannedProgressDelta,
      fact: earnedProgress.progressDelta,
      totalProjectPlannedHours: earnedProgress.totalProjectPlannedHours,
      earnedPlannedHours: earnedProgress.scopeEarnedPlannedHours,
      unattributedEarnedPlannedHours: earnedProgress.unattributedEarnedPlannedHours,
      attributionMethod: earnedProgress.attributionMethod,
      historicalFactAvailable: earnedProgress.historicalFactAvailable,
    },
    costPerProgressPercent: {
      plan: planCostBreakdown.costPerProgressPercent,
      fact: factCostBreakdown.costPerProgressPercent,
    },
    totals: {
      plannedHours: planCostBreakdown.laborHours,
      earnedPlannedHours: earnedProgress.scopeEarnedPlannedHours,
      plannedLaborCost: planCostBreakdown.laborCost,
      plannedServiceCost: planCostBreakdown.serviceCost,
      actualLaborCost: factCostBreakdown.laborCost,
      actualServiceCost: factCostBreakdown.serviceCost,
    },
    costBreakdown: { plan: planCostBreakdown, fact: factCostBreakdown },
    actualCostCompleteness: actualBreakdown.completeness,
    actualCostDiagnostics: actualBreakdown.diagnostics,
  };
};

const buildPmKpi = ({ plan, actual }) => {
  const planTasks = Array.isArray(plan?.tasks) ? plan.tasks.filter(isCountableTask) : [];
  const planTaskIds = new Set(planTasks.map((task) => String(task.id)));
  const completedTaskIds = Array.from(
    new Set(
      (Array.isArray(actual?.completedTaskIds) ? actual.completedTaskIds : [])
        .map((id) => String(id || "").trim())
        .filter(Boolean)
    )
  );
  const taskProvenance = actual?.taskProvenance && typeof actual.taskProvenance === "object"
    ? actual.taskProvenance
    : {};

  let plannedHours = 0;
  let earnedPlannedHours = 0;
  for (const task of planTasks) {
    const taskPlannedHours = normalizeNonNegative(task.plannedHours);
    if (taskPlannedHours <= 0) continue;
    const progress = Math.min(100, normalizeNonNegative(task.progress));
    plannedHours += taskPlannedHours;
    earnedPlannedHours += taskPlannedHours * (progress / 100);
  }

  const calculatedWeightedProgressPercent = plannedHours > 0
    ? round((earnedPlannedHours / plannedHours) * 100)
    : null;
  const plannedProgressPercent = Number.isFinite(Number(plan?.progressPercent))
    ? normalizeNonNegative(plan.progressPercent)
    : 100;
  const weightedProgressPercent = actual?.progressPercent === null
    ? null
    : Number.isFinite(Number(actual?.progressPercent))
      ? normalizeNonNegative(actual.progressPercent)
      : calculatedWeightedProgressPercent;
  const plannedCost = normalizeNonNegative(plan?.plannedLaborCost) + normalizeNonNegative(plan?.plannedServiceCost);
  const actualCost = normalizeNonNegative(actual?.laborCost) + normalizeNonNegative(actual?.serviceCost);
  const taskCompletionPercent = planTasks.length > 0
    ? round((completedTaskIds.length / planTasks.length) * 100)
    : null;

  return {
    formulaVersion: "pm-kpi/v2",
    tasks: {
      plan: planTasks.length,
      fact: completedTaskIds.length,
      completedInPlanTaskIds: completedTaskIds.filter((id) => planTaskIds.has(id)),
      approvedChangeTaskIds: completedTaskIds.filter(
        (id) => !planTaskIds.has(id) && taskProvenance[id] === "approved_change"
      ),
      unplannedActualTaskIds: completedTaskIds.filter(
        (id) => !planTaskIds.has(id) && taskProvenance[id] !== "approved_change"
      ),
    },
    taskCompletionPercent: {
      plan: 100,
      fact: taskCompletionPercent,
    },
    weightedProgressPercent,
    costPerProgressPercent: {
      plan: plannedProgressPercent > 0 ? round(plannedCost / plannedProgressPercent) : null,
      fact: weightedProgressPercent && weightedProgressPercent > 0
        ? round(actualCost / weightedProgressPercent)
        : null,
    },
    totals: {
      plannedHours: round(plannedHours, 4),
      earnedPlannedHours: round(earnedPlannedHours, 4),
      plannedLaborCost: round(normalizeNonNegative(plan?.plannedLaborCost)),
      plannedServiceCost: round(normalizeNonNegative(plan?.plannedServiceCost)),
      actualLaborCost: round(normalizeNonNegative(actual?.laborCost)),
      actualServiceCost: round(normalizeNonNegative(actual?.serviceCost)),
    },
  };
};

module.exports = {
  buildPmKpi,
  buildPmPlanManifest,
  buildActualCostToCutoff,
  buildActualCostBreakdown,
  buildPlannedCostBreakdown,
  buildEarnedProgressForScope,
  buildPmKpiFromSnapshots,
  resolveProjectPlanRange,
  isCountableTask,
  isTaskComplete,
};
