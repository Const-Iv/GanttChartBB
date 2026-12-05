"use strict";

const { normalizeProjectDate, formatProjectDateKey } = require("./projectTimeZone");
const dateKey = value => {
  const date = value && normalizeProjectDate(value);
  return date ? formatProjectDateKey(date) : null;
};
const actualStartDate = task => dateKey(task.actualStart);
const isStartConstraint = type => ["SNET", "SNLT", "MSO"].includes(type);

// Missing provenance stays strict. Legacy release is an explicit, scoped operation.
const isPlanningAnchor = task => task.constraintMetadata?.kind === "planning";
const periodConstraintType = task => isPlanningAnchor(task)
  || isStartConstraint(task.constraintType) && actualStartDate(task) && dateKey(task.constraintDate)
  ? "ASAP" : task.constraintType || "ASAP";
const historicalStartConstraintIssue = task => {
  if (isPlanningAnchor(task) || !isStartConstraint(task.constraintType)) return null;
  const actual = actualStartDate(task);
  const expectedDate = dateKey(task.constraintDate);
  if (!actual || !expectedDate) return null;
  const broken = task.constraintType === "MSO" ? actual !== expectedDate
    : task.constraintType === "SNET" ? actual < expectedDate : actual > expectedDate;
  return broken ? { code: "historical_start_constraint_violation", taskId: task.id,
    severity: "warning", affects: ["historical_start"], date: actual,
    expectedDate, constraintType: task.constraintType } : null;
};
const planningAnchor = (task, date, origin) => {
  if (task.constraintMetadata?.kind === "external"
    || (!isPlanningAnchor(task) && !["ASAP", "ALAP"].includes(task.constraintType || "ASAP"))) return {
    constraintType: task.constraintType, constraintDate: task.constraintDate,
    constraintMetadata: task.constraintMetadata,
  };
  return { constraintType: "MSO", constraintDate: date,
    constraintMetadata: { version: 1, kind: "planning", origin, reason: "Обычная плановая привязка" } };
};
const assertConstraintMetadata = task => {
  if (task.manualStartDay != null && (typeof task.manualStartDay !== "string"
    || !/^\d{4}-\d{2}-\d{2}$/u.test(task.manualStartDay) || dateKey(task.manualStartDay) !== task.manualStartDay)) {
    const error = new Error("Invalid selected planning day.");
    error.code = "TASK_WORK_INVALID";
    throw error;
  }
  const value = task.constraintMetadata;
  if (value == null) return;
  if (!value || typeof value !== "object" || Array.isArray(value) || value.version !== 1
    || !["planning", "external"].includes(value.kind)
    || (value.finishDayConvention != null && (value.finishDayConvention !== "inclusive"
      || value.kind !== "external" || !["MFO", "FNET", "FNLT"].includes(task.constraintType)))
    || typeof value.origin !== "string" || !value.origin.trim()
    || typeof value.reason !== "string" || !value.reason.trim()
    || (value.kind === "external" && (!["SNET", "SNLT", "FNET", "FNLT", "MSO", "MFO"].includes(task.constraintType)
      || !task.constraintDate || !Number.isFinite(new Date(task.constraintDate).getTime())))) {
    const error = new Error(`Invalid constraint metadata for task ${task.id}.`);
    error.code = "TASK_WORK_INVALID";
    throw error;
  }
};

module.exports = { isPlanningAnchor, periodConstraintType, planningAnchor, assertConstraintMetadata,
  actualStartDate, historicalStartConstraintIssue };
