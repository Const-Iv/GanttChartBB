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
 * }} TaskLoadModel
 */

const isDateKey = (value) => /^\d{4}-\d{2}-\d{2}$/.test(String(value || ""));

const roundTo = (value, precision) => {
  const factor = 10 ** precision;
  return Math.round(value * factor) / factor;
};

const roundTaskMetric = (value) => roundTo(value, 1);
const roundDailyHours = (value) => roundTo(value, 2);

const normalizePositiveNumber = (value, precision) => {
  if (value === null || value === undefined || value === "") return undefined;
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return undefined;
  const rounded =
    precision === 2 ? roundDailyHours(Math.max(0, numeric)) : roundTaskMetric(Math.max(0, numeric));
  return rounded > 0 ? rounded : undefined;
};

/**
 * @param {WorkNormLike | null | undefined} norm
 */
const getWorkNormUnitCount = (norm) => normalizePositiveNumber(norm?.unitCount, 1) ?? 1;

/**
 * @param {WorkNormLike | null | undefined} norm
 */
const getNormHoursPerUnit = (norm) => {
  const minutesPerUnit = normalizePositiveNumber(norm?.minutesPerUnit, 2);
  if (!minutesPerUnit) return 0;
  return roundTo((getWorkNormUnitCount(norm) * minutesPerUnit) / 60, 6);
};

/**
 * @param {Pick<TaskLoadLike, "workUnits" | "work">} task
 * @param {WorkNormLike | null | undefined} norm
 */
const calculateTaskWorkHoursFromNorm = (task, norm) => {
  const hoursPerUnit = getNormHoursPerUnit(norm);
  const workUnits = normalizePositiveNumber(task?.workUnits, 1);
  if (hoursPerUnit > 0 && workUnits) {
    return roundTaskMetric(workUnits * hoursPerUnit);
  }

  return normalizePositiveNumber(task?.work, 1) ?? 0;
};

/**
 * @param {number | null | undefined} hours
 * @param {WorkNormLike | null | undefined} norm
 */
const calculateTaskWorkUnitsFromHours = (hours, norm) => {
  const normalizedHours = normalizePositiveNumber(hours, 1);
  const hoursPerUnit = getNormHoursPerUnit(norm);
  if (!normalizedHours || hoursPerUnit <= 0) return undefined;
  return roundTaskMetric(normalizedHours / hoursPerUnit);
};

/**
 * @param {TaskTypeLike | null | undefined} taskType
 * @param {WorkNormLike | null | undefined} norm
 */
const resolveDefaultTaskWorkUnits = (taskType, norm) =>
  normalizePositiveNumber(norm?.unitCount, 1) ??
  normalizePositiveNumber(taskType?.defaultUnits, 1) ??
  1;

/**
 * @param {Record<string, number> | null | undefined} input
 * @returns {Record<string, number> | undefined}
 */
const normalizePlannedDailyHours = (input) => {
  if (!input || typeof input !== "object" || Array.isArray(input)) return undefined;
  const entries = Object.entries(input)
    .filter(([dateKey, hours]) => isDateKey(dateKey) && normalizePositiveNumber(hours, 2))
    .sort(([left], [right]) => left.localeCompare(right));
  if (entries.length === 0) return undefined;

  /** @type {Record<string, number>} */
  const normalized = {};
  entries.forEach(([dateKey, hours]) => {
    normalized[dateKey] = normalizePositiveNumber(hours, 2);
  });
  return normalized;
};

/**
 * @param {TaskWindowLike} task
 * @param {WorkingDateKeyCollector} getWorkingDateKeys
 */
const getNormalizedWorkingDateKeys = (task, getWorkingDateKeys) => {
  const input = Array.isArray(getWorkingDateKeys?.(task)) ? getWorkingDateKeys(task) : [];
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

  const hoursSequence = Object.keys(normalized)
    .sort()
    .map((dateKey) => normalized[dateKey])
    .filter((hours) => normalizePositiveNumber(hours, 2));
  if (hoursSequence.length === 0) return null;

  const workingDateKeys = getNormalizedWorkingDateKeys(task, getWorkingDateKeys);
  const normalizedLimit =
    typeof maxWorkingDays === "number" && Number.isFinite(maxWorkingDays)
      ? Math.max(0, Math.floor(maxWorkingDays))
      : workingDateKeys.length;
  const cappedWorkingDays = Math.min(workingDateKeys.length, normalizedLimit);

  /** @type {Record<string, number>} */
  const dailyHoursByDate = {};
  let overflowHours = 0;

  hoursSequence.forEach((hours, index) => {
    if (index >= cappedWorkingDays) {
      overflowHours = roundDailyHours(overflowHours + hours);
      return;
    }
    const dateKey = workingDateKeys[index];
    if (!dateKey) return;
    dailyHoursByDate[dateKey] = roundDailyHours((dailyHoursByDate[dateKey] || 0) + hours);
  });

  if (Object.keys(dailyHoursByDate).length === 0 && overflowHours <= 0) return null;
  return {
    dailyHoursByDate,
    overflowHours,
  };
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
    const segmentLoadHours = normalizePositiveNumber(segment?.loadHours, 1);
    if (!segmentLoadHours) return;

    const dateKeys = Array.from(
      new Set((getSegmentWorkingDateKeys(task, segment) || []).filter((value) => isDateKey(value)))
    ).sort();
    if (dateKeys.length === 0) return;

    const perDay = segmentLoadHours / dateKeys.length;
    dateKeys.forEach((dateKey, index) => {
      const value =
        index === dateKeys.length - 1
          ? segmentLoadHours - perDay * (dateKeys.length - 1)
          : perDay;
      dailyHoursByDate[dateKey] = roundDailyHours(
        (dailyHoursByDate[dateKey] || 0) + Math.max(0, value)
      );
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
  const perDay = totalHours / workingDateKeys.length;

  /** @type {Record<string, number>} */
  const dailyHoursByDate = {};
  workingDateKeys.forEach((dateKey, index) => {
    const value =
      index === workingDateKeys.length - 1
        ? totalHours - perDay * (workingDateKeys.length - 1)
        : perDay;
    dailyHoursByDate[dateKey] = roundDailyHours(Math.max(0, value));
  });
  return dailyHoursByDate;
};

/**
 * @param {Record<string, number>} dailyHoursByDate
 */
const sumDailyHours = (dailyHoursByDate) =>
  roundTaskMetric(
    Object.values(dailyHoursByDate || {}).reduce(
      (sum, hours) => sum + (normalizePositiveNumber(hours, 2) ?? 0),
      0
    )
  );

/**
 * @param {TaskLoadLike} task
 * @param {ResolveTaskLoadOptions} options
 * @returns {TaskLoadModel}
 */
const resolveTaskLoadModel = (task, options) => {
  const norm = options?.norm ?? null;
  const workingDateKeys = getNormalizedWorkingDateKeys(task, options.getWorkingDateKeys);
  const mode = norm ? "norm" : "hours";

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

  const totalHours = norm
    ? calculateTaskWorkHoursFromNorm(task, norm)
    : normalizePositiveNumber(task?.work, 1) ?? plannedProfileHours ?? legacyProfileHours ?? 0;

  const resolvedHours =
    totalHours > 0
      ? totalHours
      : plannedProfileHours > 0
      ? plannedProfileHours
      : legacyProfileHours > 0
      ? legacyProfileHours
      : 0;

  const totalUnits = norm
    ? normalizePositiveNumber(task?.workUnits, 1) ?? calculateTaskWorkUnitsFromHours(resolvedHours, norm)
    : undefined;

  if (plannedDailyProfile) {
    return {
      mode,
      totalHours: resolvedHours,
      totalUnits,
      dailyHoursByDate: plannedDailyProfile.dailyHoursByDate,
      explicitProfile: true,
      overflowHours: plannedDailyProfile.overflowHours,
      source: "plannedDailyHours",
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
  resolveTaskLoadModel,
};

module.exports = api;
module.exports.default = api;
