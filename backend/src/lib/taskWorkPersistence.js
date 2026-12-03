"use strict";

const { isHours } = require("./taskWorkEstimate");

const invalid = (taskId, field) => {
  const error = new Error(`Invalid work planning field ${field} for task ${taskId}.`);
  error.code = "TASK_WORK_INVALID";
  error.taskId = taskId;
  error.field = field;
  throw error;
};

// Validation never infers the origin of legacy hours and never mutates a task.
const assertTaskWorkMetadata = (task) => {
  require("./taskConstraintPolicy").assertConstraintMetadata(task);
  if (task.planningHistory != null) {
    const history = task.planningHistory;
    if (typeof history !== "object" || Array.isArray(history) || history.version !== 1) invalid(task.id, "planningHistory");
    if (history.activeFrom != null && !require("./projectTimeZone").isProjectDateKey(history.activeFrom)) invalid(task.id, "planningHistory.activeFrom");
    if (history.beforeReplan != null && (typeof history.beforeReplan !== "object" || Array.isArray(history.beforeReplan))) invalid(task.id, "planningHistory.beforeReplan");
    if (history.assignedDays != null) {
      const {units, hours} = history.assignedDays;
      const isMap = value => Boolean(value) && typeof value === "object" && !Array.isArray(value);
      if (!isMap(units) || !isMap(hours) || !Object.values(units).every(isHours) ||
        Object.entries(hours).some(([day, values]) => !require("./projectTimeZone").isProjectDateKey(day) || !isMap(values)
          || Object.entries(values).some(([id, value]) => !Object.hasOwn(units,id) || !isHours(value)))) {
        invalid(task.id, "planningHistory.assignedDays");
      }
    }
    if (history.acceptedIssues != null && (!Array.isArray(history.acceptedIssues) || history.acceptedIssues.some(row =>
      !row || !["historical_work_profile", "consumed_work_without_actual_cost"].includes(row.code)
      || typeof row.fingerprint !== "string" || !row.fingerprint
      || typeof row.acceptedAt !== "string" || !Number.isFinite(Date.parse(row.acceptedAt))))) invalid(task.id, "planningHistory.acceptedIssues");
  }
  for (const key of ["remainingHours", "remainingUnits"]) {
    if (task[key] != null && !isHours(task[key])) invalid(task.id, key);
  }
  const plan = task.workPlan;
  if (plan != null) {
    if (!plan || typeof plan !== "object" || Array.isArray(plan)
      || !["manual", "norm"].includes(plan.source)) invalid(task.id, "workPlan.source");
    if (plan.source === "manual" && !isHours(task.work)) invalid(task.id, "work");
    if (plan.source === "norm") {
      if (!plan.norm || typeof plan.norm.id !== "string" || !plan.norm.id.trim()
        || !isHours(plan.norm.minutesPerUnit) || !isHours(plan.norm.unitCount)) invalid(task.id, "workPlan.norm");
      if (!isHours(task.workUnits)) invalid(task.id, "workUnits");
    }
  }
  for (const segment of Array.isArray(task.segments) ? task.segments : []) {
    if (segment.remainingHours != null && !isHours(segment.remainingHours)) {
      invalid(task.id, `segments.${segment.id}.remainingHours`);
    }
  }
};

module.exports = { assertTaskWorkMetadata };
