"use strict";

// Missing provenance stays strict. Legacy release is an explicit, scoped operation.
const isPlanningAnchor = task => task.constraintMetadata?.kind === "planning";
const periodConstraintType = task => isPlanningAnchor(task) ? "ASAP" : task.constraintType || "ASAP";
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
  const value = task.constraintMetadata;
  if (value == null) return;
  if (!value || typeof value !== "object" || Array.isArray(value) || value.version !== 1
    || !["planning", "external"].includes(value.kind)
    || typeof value.origin !== "string" || !value.origin.trim()
    || typeof value.reason !== "string" || !value.reason.trim()
    || (value.kind === "external" && (!["SNET", "SNLT", "FNET", "FNLT", "MSO", "MFO"].includes(task.constraintType)
      || !task.constraintDate || !Number.isFinite(new Date(task.constraintDate).getTime())))) {
    const error = new Error(`Invalid constraint metadata for task ${task.id}.`);
    error.code = "TASK_WORK_INVALID";
    throw error;
  }
};

module.exports = { isPlanningAnchor, periodConstraintType, planningAnchor, assertConstraintMetadata };
