/**
 * Shared cross-runtime task load model.
 * Canonical location is inside backend/src so production backend stays self-contained.
 */

/**
 * @typedef {{ minutesPerUnit?: number | null, unitCount?: number | null }} WorkNormLike
 * @typedef {{ defaultUnits?: number | null }} TaskTypeLike
 * @typedef {{ startDate?: Date | string | null, duration?: number | null, breakDates?: string[] | null, manualWorkingDates?: string[] | null }} TaskWindowLike
 * @typedef {{ startDate?: Date | string | null, duration?: number | null, loadHours?: number | null, unitCount?: number | null }} TaskSegmentLike
 * @typedef {{
 *   taskTypeId?: string | null,
 *   workUnits?: number | null,
 *   work?: number | null,
 *   workPlan?: import("./taskWorkEstimate").WorkPlan | null,
 *   plannedDailyHours?: Record<string, number> | null,
 *   segments?: TaskSegmentLike[] | null,
 *   startDate?: Date | string | null,
 *   duration?: number | null,
 *   breakDates?: string[] | null,
 *   manualWorkingDates?: string[] | null,
 * }} TaskLoadLike
 * @typedef {(task: TaskWindowLike) => string[]} WorkingDateKeyCollector
 * @typedef {(task: TaskLoadLike, segment: TaskSegmentLike) => string[]} SegmentDateKeyCollector
 * @typedef {{
 *   norm?: WorkNormLike | null,
 *   maxWorkingDays?: number | null,
 *   getWorkingDateKeys: WorkingDateKeyCollector,
 *   getSegmentWorkingDateKeys?: SegmentDateKeyCollector | null,
 * }} ResolveTaskLoadOptions
 * @typedef {{
 *   mode: "norm" | "hours",
 *   totalHours: number,
 *   totalUnits: number | undefined,
 *   dailyHoursByDate: Record<string, number>,
 *   explicitProfile: boolean,
 *   overflowHours: number,
 *   source: "plannedDailyHours" | "legacySegments" | "taskTotal",
 *   estimate: ReturnType<typeof resolveWorkEstimate>,
 * }} TaskLoadModel
 */

const isDateKey = (value) => /^\d{4}-\d{2}-\d{2}$/.test(String(value || ""));

const { sumWorkHours, distributeWorkHours, normativeWorkHours, resolveWorkEstimate, isHours } = require("./taskWorkEstimate");

const normalizePositiveNumber = (value) => {
  if (value === null || value === undefined || value === "") return undefined;
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return undefined;
  return numeric > 0 ? numeric : undefined;
};

/**
 * @param {WorkNormLike | null | undefined} norm
 */
const getWorkNormUnitCount = (norm) => isHours(norm?.unitCount) ? norm.unitCount : 1;

/**
 * @param {WorkNormLike | null | undefined} norm
 */
const getNormHoursPerUnit = (norm) => {
  const minutesPerUnit = normalizePositiveNumber(norm?.minutesPerUnit);
  if (!minutesPerUnit) return 0;
  return minutesPerUnit / 60;
};

/**
 * @param {Pick<TaskLoadLike, "workUnits" | "work">} task
 * @param {WorkNormLike | null | undefined} norm
 */
const calculateTaskWorkHoursFromNorm = (task, norm) => {
  return normativeWorkHours(task?.workUnits, norm) ?? normalizePositiveNumber(task?.work) ?? 0;
};

/**
 * @param {number | null | undefined} hours
 * @param {WorkNormLike | null | undefined} norm
 */
const calculateTaskWorkUnitsFromHours = (hours, norm) => {
  const normalizedHours = normalizePositiveNumber(hours);
  const hoursPerUnit = getNormHoursPerUnit(norm);
  if (!normalizedHours || hoursPerUnit <= 0) return undefined;
  return normalizedHours / hoursPerUnit;
};

/**
 * @param {TaskTypeLike | null | undefined} taskType
 * @param {WorkNormLike | null | undefined} norm
 */
const resolveDefaultTaskWorkUnits = (taskType, norm) =>
  isHours(norm?.unitCount) ? norm.unitCount : isHours(taskType?.defaultUnits) ? taskType.defaultUnits : 1;

/**
 * @param {Record<string, number> | null | undefined} input
 * @returns {Record<string, number> | undefined}
 */
const normalizePlannedDailyHours = (input) => {
  if (!input || typeof input !== "object" || Array.isArray(input)) return undefined;
  const entries = Object.entries(input)
    .filter(([dateKey, hours]) => isDateKey(dateKey) && Number.isFinite(Number(hours)) && Number(hours) > 0)
    .sort(([left], [right]) => left.localeCompare(right));
  if (entries.length === 0) return undefined;

  /** @type {Record<string, number>} */
  const normalized = {};
  entries.forEach(([dateKey, hours]) => {
    normalized[dateKey] = Number(hours);
  });
  return normalized;
};

/**
 * @param {TaskWindowLike} task
 * @param {WorkingDateKeyCollector} getWorkingDateKeys
 */
const getNormalizedWorkingDateKeys = (task, getWorkingDateKeys) => {
  const collected = getWorkingDateKeys(task);
  const input = Array.isArray(collected) ? collected : [];
  return Array.from(new Set(input.filter((value) => isDateKey(value)))).sort();
};

/**
 * @param {TaskLoadLike} task
 * @param {WorkingDateKeyCollector} getWorkingDateKeys
 * @param {number | null | undefined} maxWorkingDays
 */
const buildTaskWindowMappedPlannedDailyHours = (task, getWorkingDateKeys, maxWorkingDays) => {
  const normalized = normalizePlannedDailyHours(task?.plannedDailyHours);
  if (!normalized) return null;

  const limit = typeof maxWorkingDays === "number" && Number.isFinite(maxWorkingDays)
    ? Math.max(0, Math.floor(maxWorkingDays)) : null;
  const windowDates = limit === null ? [] : getNormalizedWorkingDateKeys(task, getWorkingDateKeys);
  const windowSet = new Set(windowDates);
  const profileDates = Object.keys(normalized);
  const cappedDates = profileDates.every(date => windowSet.has(date)) ? windowDates : profileDates;
  const visibleDates = limit === null ? null : new Set(cappedDates.slice(0, limit));
  // A date-keyed record never acquires a different date merely by being read.
  const dailyHoursByDate = visibleDates === null ? normalized : Object.fromEntries(
    Object.entries(normalized).filter(([date]) => visibleDates.has(date)));
  const overflowHours = visibleDates === null ? 0 : sumWorkHours(
    Object.entries(normalized).filter(([date]) => !visibleDates.has(date)).map(([, hours]) => hours));
  return { dailyHoursByDate, overflowHours };
};

/**
 * @param {TaskLoadLike} task
 * @param {SegmentDateKeyCollector | null | undefined} getSegmentWorkingDateKeys
 * @returns {Record<string, number> | null}
 */
const buildLegacySegmentDailyMap = (task, getSegmentWorkingDateKeys) => {
  if (!Array.isArray(task?.segments) || task.segments.length === 0 || !getSegmentWorkingDateKeys) {
    return null;
  }

  /** @type {Record<string, number>} */
  const dailyHoursByDate = {};

  task.segments.forEach((segment) => {
    const segmentLoadHours = normalizePositiveNumber(segment?.loadHours);
    if (!segmentLoadHours) return;

    const dateKeys = Array.from(
      new Set((getSegmentWorkingDateKeys(task, segment) || []).filter((value) => isDateKey(value)))
    ).sort();
    if (dateKeys.length === 0) return;

    const allocated = distributeWorkHours(segmentLoadHours, dateKeys.map(() => 1));
    dateKeys.forEach((dateKey, index) => {
      dailyHoursByDate[dateKey] = sumWorkHours([dailyHoursByDate[dateKey] || 0, allocated[index]]);
    });
  });

  return Object.keys(dailyHoursByDate).length > 0 ? dailyHoursByDate : null;
};

/**
 * @param {number} totalHours
 * @param {string[]} workingDateKeys
 */
const buildFallbackDailyHours = (totalHours, workingDateKeys) => {
  if (!(totalHours > 0) || workingDateKeys.length === 0) return {};
  const allocated = distributeWorkHours(totalHours, workingDateKeys.map(() => 1));

  /** @type {Record<string, number>} */
  const dailyHoursByDate = {};
  workingDateKeys.forEach((dateKey, index) => {
    dailyHoursByDate[dateKey] = allocated[index];
  });
  return dailyHoursByDate;
};

/**
 * @param {Record<string, number>} dailyHoursByDate
 */
const sumDailyHours = (dailyHoursByDate) =>
  sumWorkHours(Object.values(dailyHoursByDate || {}).map(hours => normalizePositiveNumber(hours) ?? 0));

/**
 * Allocate without quantizing hours. Input order is preserved in both runtimes.
 * @param {number} totalHours
 * @param {number[]} weights
 * @returns {number[]}
 */
const distributePlannedHours = distributeWorkHours;

/**
 * @param {TaskLoadLike} task
 * @param {ResolveTaskLoadOptions} options
 * @returns {TaskLoadModel}
 */
const resolveTaskLoadModel = (task, options) => {
  const norm = options?.norm ?? null;
  const workingDateKeys = getNormalizedWorkingDateKeys(task, options.getWorkingDateKeys);
  const estimate = resolveWorkEstimate(task, norm);
  const mode = estimate.source === "norm" ? "norm" : "hours";

  const plannedDailyProfile = buildTaskWindowMappedPlannedDailyHours(
    task,
    options.getWorkingDateKeys,
    options.maxWorkingDays
  );
  const legacySegmentDailyMap = plannedDailyProfile
    ? null
    : buildLegacySegmentDailyMap(task, options.getSegmentWorkingDateKeys);

  const plannedProfileHours = plannedDailyProfile ? sumDailyHours(plannedDailyProfile.dailyHoursByDate) : 0;
  const legacyProfileHours = legacySegmentDailyMap ? sumDailyHours(legacySegmentDailyMap) : 0;

  // Historical allocation remains reportable when its estimate is unresolved.
  // Planning consumers must inspect estimate.issue before using this fallback.
  const resolvedHours = estimate.hours ?? estimate.storedHours
    ?? (plannedDailyProfile ? plannedProfileHours + plannedDailyProfile.overflowHours : legacyProfileHours);
  const totalUnits = typeof task.workUnits === "number" && task.workUnits >= 0 ? task.workUnits : undefined;

  if (plannedDailyProfile) {
    return {
      mode,
      totalHours: resolvedHours,
      totalUnits,
      dailyHoursByDate: plannedDailyProfile.dailyHoursByDate,
      explicitProfile: true,
      overflowHours: plannedDailyProfile.overflowHours,
      source: "plannedDailyHours",
      estimate,
    };
  }

  if (legacySegmentDailyMap) {
    return {
      mode,
      totalHours: resolvedHours,
      totalUnits,
      dailyHoursByDate: legacySegmentDailyMap,
      explicitProfile: true,
      overflowHours: 0,
      source: "legacySegments",
      estimate,
    };
  }

  return {
    mode,
    totalHours: resolvedHours,
    totalUnits,
    dailyHoursByDate: buildFallbackDailyHours(resolvedHours, workingDateKeys),
    explicitProfile: false,
    overflowHours: 0,
    source: "taskTotal",
    estimate,
  };
};

const api = {
  getWorkNormUnitCount,
  getNormHoursPerUnit,
  calculateTaskWorkHoursFromNorm,
  calculateTaskWorkUnitsFromHours,
  resolveDefaultTaskWorkUnits,
  normalizePlannedDailyHours,
  buildTaskWindowMappedPlannedDailyHours,
  buildLegacySegmentDailyMap,
  sumDailyHours,
  distributePlannedHours,
  resolveTaskLoadModel,
};

module.exports = api;
module.exports.default = api;
