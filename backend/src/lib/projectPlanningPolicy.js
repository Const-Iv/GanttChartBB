const { addProjectCalendarDays } = require("./projectTimeZone");
const DEFAULT_ACTIVE_BLOCK_LIMIT_PER_RESOURCE = 5;
const MIN_ACTIVE_BLOCK_LIMIT_PER_RESOURCE = 1;
const MAX_ACTIVE_BLOCK_LIMIT_PER_RESOURCE = 50;
const SOURCES = new Set([
  "project_default",
  "legacy_default",
  "scenario",
  "period_replan",
]);
const DEADLINE_BUFFER_MODES = new Set(["none", "percent", "days"]);

const normalizeActiveBlockLimit = (value) => {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed)) return DEFAULT_ACTIVE_BLOCK_LIMIT_PER_RESOURCE;
  return Math.min(
    MAX_ACTIVE_BLOCK_LIMIT_PER_RESOURCE,
    Math.max(MIN_ACTIVE_BLOCK_LIMIT_PER_RESOURCE, Math.round(parsed))
  );
};

const normalizeDeadlineBufferMode = (value) =>
  typeof value === "string" && DEADLINE_BUFFER_MODES.has(value) ? value : "none";

const normalizeDeadlineBufferValue = (value) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
};

const normalizeProjectPlanningPolicy = (value, missingSource = "legacy_default") => {
  const record = value && typeof value === "object" ? value : null;
  const source = typeof record?.source === "string" && SOURCES.has(record.source)
    ? record.source
    : missingSource;
  const deadlineBufferMode = normalizeDeadlineBufferMode(record?.deadlineBufferMode);
  const sourceScenarioId = source === "scenario" && typeof record?.sourceScenarioId === "string"
    ? record.sourceScenarioId.trim() || null
    : null;
  return {
    ...(typeof record?.budgetReservePercent === "number" && Number.isFinite(record.budgetReservePercent)
      && record.budgetReservePercent > 0 ? { budgetReservePercent: record.budgetReservePercent } : {}),
    activeBlockLimitPerResource: normalizeActiveBlockLimit(record?.activeBlockLimitPerResource),
    deadlineBufferMode,
    deadlineBufferValue: normalizeDeadlineBufferValue(
      deadlineBufferMode === "none" ? 0 : record?.deadlineBufferValue
    ),
    source,
    sourceScenarioId,
  };
};

const applyPlanningDeadlineBuffer = (baseDeadline, projectDaysCalendar, value) => {
  const policy = normalizeProjectPlanningPolicy(value);
  const days = policy.deadlineBufferMode === "percent"
    ? Math.round(Math.max(0, projectDaysCalendar || 0) * policy.deadlineBufferValue / 100)
    : policy.deadlineBufferMode === "days" ? Math.round(policy.deadlineBufferValue) : 0;
  return baseDeadline ? addProjectCalendarDays(baseDeadline, days) : null;
};

module.exports = {
  applyPlanningDeadlineBuffer,
  normalizeProjectPlanningPolicy,
};
