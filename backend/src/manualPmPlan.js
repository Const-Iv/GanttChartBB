"use strict";

const { createHash } = require("crypto");
const { buildPeriodPlanPayload } = require("./periodPlans");
const {
  buildPlannedCostBreakdown,
  buildPmPlanManifest,
  isCountableTask,
  isTaskComplete,
} = require("./pmKpi");
const {
  formatDateKey,
  normalizeDate,
  resolveReportingPeriodByIdOrDate,
} = require("./lib/reportingCalendar");

const MANUAL_PM_PLAN_FORMULA_VERSION = "manual-pm-plan/v1";
const SUPPORTED_SCOPE_KINDS = new Set(["week", "cycle", "quarter", "custom"]);
const SUPPORTED_ABSENCE_TYPES = new Set(["vacation", "sick", "dayoff"]);
const MAX_BUDGET_ROWS = 400;
const MAX_ABSENCE_ROWS = 2000;

const createInvalidRequestError = (message) => {
  const error = new Error(message);
  error.code = "MANUAL_PM_PLAN_INVALID_REQUEST";
  return error;
};

const canonicalize = (value) => {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (!value || typeof value !== "object") return value;
  return Object.keys(value)
    .sort()
    .reduce((result, key) => {
      const normalized = canonicalize(value[key]);
      if (normalized !== undefined) result[key] = normalized;
      return result;
    }, {});
};

const buildHash = (value) =>
  createHash("sha256").update(JSON.stringify(canonicalize(value))).digest("hex");

const roundHours = (value) => Math.round((Number(value) || 0) * 10000) / 10000;
const roundMoney = (value) => Math.round((Number(value) || 0) * 100) / 100;

const normalizeDateKey = (value, fieldName) => {
  const date = normalizeDate(value);
  if (!date) throw createInvalidRequestError(`Manual PM plan requires a valid ${fieldName}.`);
  return formatDateKey(date);
};

const assertUniqueIds = (items, label) => {
  const ids = new Set();
  items.forEach((item) => {
    if (ids.has(item.id)) throw createInvalidRequestError(`Manual PM plan ${label} ids must be unique.`);
    ids.add(item.id);
  });
  return items;
};

const normalizeBudgetRows = (rows, range) => {
  const source = Array.isArray(rows) ? rows : [];
  if (source.length > MAX_BUDGET_ROWS) {
    throw createInvalidRequestError("Manual PM plan has too many budget rows.");
  }
  return assertUniqueIds(source.map((row, index) => {
  const startDate = normalizeDateKey(row?.startDate, `budgetRows[${index}].startDate`);
  const endDate = normalizeDateKey(row?.endDate, `budgetRows[${index}].endDate`);
  const budget = Number(row?.budget);
  if (endDate < startDate || !Number.isFinite(budget) || budget < 0) {
    throw createInvalidRequestError("Manual PM plan budget row is invalid.");
  }
  if (startDate < range.startDate || endDate > range.endDate) {
    throw createInvalidRequestError("Manual PM plan budget row is outside the selected range.");
  }
  return {
    id: String(row?.id || "").trim() || `budget-${index + 1}`,
    label: String(row?.label || `Бюджет ${index + 1}`),
    startDate,
    endDate,
    budget: roundMoney(budget),
  };
  }), "budget row");
};

const normalizeAbsences = (items, range, snapshot) => {
  const source = Array.isArray(items) ? items : [];
  if (source.length > MAX_ABSENCE_ROWS) {
    throw createInvalidRequestError("Manual PM plan has too many absence rows.");
  }
  const resourceIds = new Set((snapshot?.resources || []).map((resource) => String(resource.id)));
  return assertUniqueIds(source.map((item, index) => {
    const startDate = normalizeDateKey(item?.startDate, `availabilityDrafts[${index}].startDate`);
    const endDate = normalizeDateKey(item?.endDate, `availabilityDrafts[${index}].endDate`);
    const resourceId = String(item?.resourceId || "").trim();
    const type = String(item?.type || "").trim();
    if (!resourceId || endDate < startDate || !SUPPORTED_ABSENCE_TYPES.has(type)) {
      throw createInvalidRequestError("Manual PM plan absence is invalid.");
    }
    if (!resourceIds.has(resourceId)) {
      throw createInvalidRequestError("Manual PM plan absence resource was not found.");
    }
    return {
      id: String(item?.id || "").trim() || `absence-${index + 1}`,
      resourceId,
      startDate,
      endDate,
      type,
      description: String(item?.description || "").trim(),
    };
  }), "absence").filter((item) => item.endDate >= range.startDate && item.startDate <= range.endDate);
};

const resolveNamedRange = ({ scopeKind, rangeId, startDate, endDate, snapshot }) => {
  const storedPeriod = (snapshot?.reportingPeriods || []).find(
    (period) => String(period?.id) === rangeId && period?.kind === scopeKind
  );
  const canonicalPeriod = resolveReportingPeriodByIdOrDate({
    kind: scopeKind,
    periodId: rangeId,
  }) || storedPeriod;
  if (!canonicalPeriod) {
    throw createInvalidRequestError("Manual PM plan reporting period was not found.");
  }
  const canonicalStartDate = normalizeDateKey(canonicalPeriod.startDate, "reporting period startDate");
  const canonicalEndDate = normalizeDateKey(canonicalPeriod.endDate, "reporting period endDate");
  if (startDate !== canonicalStartDate || endDate !== canonicalEndDate) {
    throw createInvalidRequestError("Manual PM plan range does not match the saved reporting period.");
  }
  return {
    id: String(canonicalPeriod.id || rangeId),
    kind: scopeKind,
    label: String(canonicalPeriod.label || rangeId).trim() || rangeId,
    startDate: canonicalStartDate,
    endDate: canonicalEndDate,
  };
};

const normalizeManualPmPlanInput = (input, snapshot) => {
  const scopeKind = String(input?.periodKind || "").trim().toLowerCase();
  if (!SUPPORTED_SCOPE_KINDS.has(scopeKind)) {
    throw createInvalidRequestError("Manual PM plan scope is not supported.");
  }
  const startDate = normalizeDateKey(input?.startDate, "startDate");
  const endDate = normalizeDateKey(input?.endDate, "endDate");
  if (endDate < startDate) throw createInvalidRequestError("Manual PM plan range is invalid.");
  const rangeId = String(input?.rangeId || "").trim();
  if (!rangeId) throw createInvalidRequestError("Manual PM plan requires a range id.");
  const activeBlockLimitPerResource = Number(input?.activeBlockLimitPerResource);
  if (
    !Number.isInteger(activeBlockLimitPerResource) ||
    activeBlockLimitPerResource < 1 ||
    activeBlockLimitPerResource > 50
  ) {
    throw createInvalidRequestError("Manual PM plan WIP limit is invalid.");
  }
  const range = scopeKind === "custom"
    ? {
        id: `custom:${startDate}:${endDate}`,
        kind: scopeKind,
        label: String(input?.periodLabel || "Произвольный диапазон").trim() || "Произвольный диапазон",
        startDate,
        endDate,
      }
    : resolveNamedRange({ scopeKind, rangeId, startDate, endDate, snapshot });
  return {
    expectedProjectRevision: Number(input?.expectedProjectRevision),
    range,
    activeBlockLimitPerResource,
    availabilityDrafts: normalizeAbsences(input?.availabilityDrafts, range, snapshot),
    budgetRows: normalizeBudgetRows(input?.budgetRows, range),
  };
};

const createBlocker = (id, kind, message, details = {}) => ({ id, kind, message, details });
const createWarning = (id, kind, message, details = {}) => ({ id, kind, message, details });

const buildManualPmPlanReview = ({ snapshot, input, sourceProjectRevision, projectPlanManifest = null }) => {
  if (!snapshot || !Array.isArray(snapshot.tasksData)) {
    throw createInvalidRequestError("Manual PM plan source snapshot is invalid.");
  }
  const normalized = normalizeManualPmPlanInput(input, snapshot);
  if (!Number.isInteger(sourceProjectRevision) || sourceProjectRevision < 0) {
    throw createInvalidRequestError("Manual PM plan source revision is invalid.");
  }

  const includedTaskIds = new Set(
    snapshot.tasksData
      .filter(isCountableTask)
      .filter((task) => !isTaskComplete(task))
      .map((task) => String(task.id))
  );

  const periodPayload = buildPeriodPlanPayload({
    snapshot,
    range: normalized.range,
    includedTaskIds,
  });
  const manifest = buildPmPlanManifest({
    snapshot,
    scopeKind: normalized.range.kind,
    scopeKey: normalized.range.id,
    rangeStart: normalized.range.startDate,
    rangeEnd: normalized.range.endDate,
    includedTaskIds,
  });
  const effectiveProjectPlanManifest = projectPlanManifest || buildPmPlanManifest({
    snapshot,
    scopeKind: "project",
    scopeKey: "project",
    rangeStart: null,
    rangeEnd: null,
  });
  const totalProjectPlannedHours = (effectiveProjectPlanManifest.tasks || [])
    .reduce((sum, task) => sum + Math.max(0, Number(task?.plannedHours) || 0), 0);
  const plannedKpi = buildPlannedCostBreakdown(snapshot, {
    scopeKind: normalized.range.kind,
    scopeKey: normalized.range.id,
    rangeStart: normalized.range.startDate,
    rangeEnd: normalized.range.endDate,
    totalProjectPlannedHours,
    includedTaskIds,
  });
  const blockers = [];
  const warnings = [];

  const employeeByResourceId = new Map(
    periodPayload.employeeRows
      .filter((employee) => employee.resourceId)
      .map((employee) => [String(employee.resourceId), employee])
  );
  normalized.availabilityDrafts.forEach((absence) => {
    const employee = employeeByResourceId.get(absence.resourceId);
    if (!employee) return;
    employee.taskRows
      .filter((row) => row.date >= absence.startDate && row.date <= absence.endDate)
      .forEach((row) => {
        blockers.push(createBlocker(
          `absence:${absence.id}:${row.taskId}:${row.date}`,
          "absence_conflict",
          `${employee.resourceLabel}: «${row.taskLabel}» запланирована на ${row.date} во время отсутствия.`,
          {
            absenceId: absence.id,
            resourceId: absence.resourceId,
            resourceLabel: employee.resourceLabel,
            taskId: String(row.taskId),
            taskLabel: String(row.taskLabel || row.taskId),
            date: row.date,
            absenceType: absence.type,
          }
        ));
      });
  });

  const budgetChecks = normalized.budgetRows
    .filter((row) => row.budget > 0)
    .map((row) => {
      const report = buildPeriodPlanPayload({
        snapshot,
        range: { ...normalized.range, id: row.id, label: row.label, startDate: row.startDate, endDate: row.endDate },
        includedTaskIds,
      });
      const plannedCost = roundMoney(report.summary.plannedCost);
      const remainingBudget = roundMoney(row.budget - plannedCost);
      if (remainingBudget < -0.005) {
        blockers.push(createBlocker(
          `budget:${row.id}`,
          "budget_exceeded",
          `${row.label}: плановая стоимость ${plannedCost.toLocaleString("ru-RU")} превышает лимит ${row.budget.toLocaleString("ru-RU")}.`,
          { ...row, plannedCost, remainingBudget }
        ));
      }
      return { ...row, plannedCost, remainingBudget };
    });

  periodPayload.employeeRows
    .filter((employee) => !employee.isUnassigned)
    .forEach((employee) => {
      const taskIdsByDate = new Map();
      employee.taskRows.forEach((row) => {
        if (!taskIdsByDate.has(row.date)) taskIdsByDate.set(row.date, new Set());
        taskIdsByDate.get(row.date).add(String(row.taskId));
      });
      const peak = Array.from(taskIdsByDate.entries())
        .map(([date, taskIds]) => ({ date, count: taskIds.size }))
        .sort((left, right) => right.count - left.count || left.date.localeCompare(right.date))[0];
      if (peak && peak.count > normalized.activeBlockLimitPerResource) {
        warnings.push(createWarning(
          `wip:${employee.resourceId}:${peak.date}`,
          "wip_exceeded",
          `${employee.resourceLabel}: ${peak.count} параллельных задач при WIP ${normalized.activeBlockLimitPerResource} (${peak.date}).`,
          {
            resourceId: employee.resourceId,
            resourceLabel: employee.resourceLabel,
            date: peak.date,
            taskCount: peak.count,
            activeBlockLimitPerResource: normalized.activeBlockLimitPerResource,
          }
        ));
      }
    });

  const scheduledTaskIds = new Set(
    periodPayload.employeeRows.flatMap((employee) => employee.taskRows.map((row) => String(row.taskId)))
  );
  const unassigned = periodPayload.employeeRows.find((employee) => employee.isUnassigned);
  if (unassigned?.taskRows.length) {
    warnings.push(createWarning(
      "unassigned-tasks",
      "unassigned_tasks",
      `${new Set(unassigned.taskRows.map((row) => String(row.taskId))).size} задач без исполнителя входят в период.`
    ));
  }
  if (manifest.tasks.length === 0) {
    blockers.push(createBlocker(
      "empty-completion-promise",
      "empty_promise",
      "В выбранном периоде нет задач к завершению — такой план нельзя использовать как KPI-обязательство."
    ));
  }

  const employees = periodPayload.employeeRows
    .filter((employee) => !employee.isUnassigned)
    .map((employee) => ({
      resourceId: String(employee.resourceId),
      resourceLabel: employee.resourceLabel,
      taskCount: new Set(employee.taskRows.map((row) => String(row.taskId))).size,
      plannedHours: roundHours(employee.plannedHours),
    }));
  const constraints = {
    activeBlockLimitPerResource: normalized.activeBlockLimitPerResource,
    availabilityDrafts: normalized.availabilityDrafts,
    budgetRows: normalized.budgetRows,
    budgetChecks,
  };
  const summary = {
    completionTaskCount: manifest.tasks.length,
    scheduledTaskCount: scheduledTaskIds.size,
    plannedHours: roundHours(periodPayload.summary.plannedHours),
    employeeCount: employees.length,
    plannedCost: roundMoney(plannedKpi.totalCost),
    plannedProgressPercent: plannedKpi.progressDelta,
    plannedCostPerProgressPercent: plannedKpi.costPerProgressPercent,
  };
  const validationHash = buildHash({
    formulaVersion: MANUAL_PM_PLAN_FORMULA_VERSION,
    sourceProjectRevision,
    range: normalized.range,
    constraints,
    summary,
    blockers,
    warnings,
  });

  return {
    formulaVersion: MANUAL_PM_PLAN_FORMULA_VERSION,
    sourceProjectRevision,
    validationHash,
    ready: blockers.length === 0,
    range: normalized.range,
    constraints,
    summary,
    employees,
    blockers,
    warnings,
    manifest: {
      ...manifest,
      manualCapture: {
        formulaVersion: MANUAL_PM_PLAN_FORMULA_VERSION,
        sourceProjectRevision,
        validationHash,
        range: normalized.range,
        constraints,
        summary,
        employees,
        warnings,
      },
    },
  };
};

module.exports = {
  MANUAL_PM_PLAN_FORMULA_VERSION,
  buildManualPmPlanReview,
  normalizeManualPmPlanInput,
};
