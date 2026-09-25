"use strict";

// This is a before-image, not evidence of the original approved promise.
const captureTaskPlanningHistory = (task, activeFrom) => {
  const fields = ["startDate", "duration", "breakDates", "manualWorkingDates", "plannedDailyHours", "segments",
    "constraintType", "constraintDate", "constraintMetadata", "work", "workUnits", "workPlan", "progress"];
  return { ...task.planningHistory, version: 1,
    beforeReplan: task.planningHistory?.beforeReplan ?? Object.fromEntries(fields
      .filter(field => task[field] !== undefined).map(field => [field, structuredClone(task[field])])),
    activeFrom };
};

module.exports = { captureTaskPlanningHistory };
