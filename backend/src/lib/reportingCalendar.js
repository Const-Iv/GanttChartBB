"use strict";

const DAY_MS = 24 * 60 * 60 * 1000;
const REPORTING_YEAR_ANCHOR = Object.freeze({ year: 2026, month: 3, day: 1 });
const WEEKS_PER_YEAR = 52;
const DAYS_PER_YEAR = WEEKS_PER_YEAR * 7;
const WEEKS_PER_CYCLE = 4;
const CYCLES_PER_QUARTER = Object.freeze([4, 3, 3, 3]);
const CYCLES_PER_YEAR = CYCLES_PER_QUARTER.reduce((sum, value) => sum + value, 0);
const WEEKS_PER_QUARTER = Object.freeze(CYCLES_PER_QUARTER.map((cycles) => cycles * WEEKS_PER_CYCLE));

const createDate = (year, month, day) => new Date(year, month, day);

const parseDateKey = (value) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ""));
  if (!match) return null;
  const [, year, month, day] = match;
  const date = createDate(Number(year), Number(month) - 1, Number(day));
  return Number.isNaN(date.getTime()) ? null : date;
};

const normalizeDate = (value) => {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return createDate(value.getFullYear(), value.getMonth(), value.getDate());
  }
  if (typeof value === "string") {
    const keyed = parseDateKey(value);
    if (keyed) return keyed;
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return createDate(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
};

const formatDateKey = (date) => {
  const normalized = normalizeDate(date);
  if (!normalized) return "";
  const year = normalized.getFullYear();
  const month = String(normalized.getMonth() + 1).padStart(2, "0");
  const day = String(normalized.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const addCalendarDays = (date, days) => {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return normalizeDate(result);
};

const getCalendarDayDiff = (startDate, endDate) => {
  const start = normalizeDate(startDate);
  const end = normalizeDate(endDate);
  if (!start || !end) return 0;
  const startUtc = Date.UTC(start.getFullYear(), start.getMonth(), start.getDate());
  const endUtc = Date.UTC(end.getFullYear(), end.getMonth(), end.getDate());
  return Math.floor((endUtc - startUtc) / DAY_MS);
};

const getAnchorDate = () =>
  createDate(REPORTING_YEAR_ANCHOR.year, REPORTING_YEAR_ANCHOR.month, REPORTING_YEAR_ANCHOR.day);

const getYearLabel = (yearStartDate) => {
  const startYear = yearStartDate.getFullYear();
  const startYearSuffix = String(startYear % 100).padStart(2, "0");
  const nextYearSuffix = String((startYear + 1) % 100).padStart(2, "0");
  return `ОГ ${startYearSuffix}/${nextYearSuffix}`;
};

const createPeriodId = (kind, startDate) => `reporting-${kind}-${formatDateKey(startDate)}`;

const parseCanonicalPeriodId = (kind, periodId) => {
  const prefix = `reporting-${kind}-`;
  if (typeof periodId !== "string" || !periodId.startsWith(prefix)) return null;
  return parseDateKey(periodId.slice(prefix.length));
};

const resolveReportingDateInfo = (value) => {
  const date = normalizeDate(value);
  if (!date) return null;

  const anchor = getAnchorDate();
  const yearOffset = Math.floor(getCalendarDayDiff(anchor, date) / DAYS_PER_YEAR);
  const yearStartDate = addCalendarDays(anchor, yearOffset * DAYS_PER_YEAR);
  const yearEndDate = addCalendarDays(yearStartDate, DAYS_PER_YEAR - 1);
  const dayOfYear = getCalendarDayDiff(yearStartDate, date);
  const weekIndex = Math.max(0, Math.min(WEEKS_PER_YEAR - 1, Math.floor(dayOfYear / 7)));
  const weekOfYear = weekIndex + 1;

  let remainingWeeks = weekIndex;
  let quarterStartWeekIndex = 0;
  let previousCycles = 0;
  let quarter = 1;
  for (let index = 0; index < WEEKS_PER_QUARTER.length; index += 1) {
    const quarterWeeks = WEEKS_PER_QUARTER[index];
    if (remainingWeeks < quarterWeeks) {
      quarter = index + 1;
      break;
    }
    remainingWeeks -= quarterWeeks;
    quarterStartWeekIndex += quarterWeeks;
    previousCycles += CYCLES_PER_QUARTER[index];
  }

  const cycleInQuarter = Math.floor(remainingWeeks / WEEKS_PER_CYCLE) + 1;
  const weekInCycle = (remainingWeeks % WEEKS_PER_CYCLE) + 1;
  const cycleOfYear = previousCycles + cycleInQuarter;

  const weekStartDate = addCalendarDays(yearStartDate, weekIndex * 7);
  const weekEndDate = addCalendarDays(weekStartDate, 6);
  const cycleStartWeekIndex = quarterStartWeekIndex + (cycleInQuarter - 1) * WEEKS_PER_CYCLE;
  const cycleStartDate = addCalendarDays(yearStartDate, cycleStartWeekIndex * 7);
  const cycleEndDate = addCalendarDays(cycleStartDate, WEEKS_PER_CYCLE * 7 - 1);
  const quarterStartDate = addCalendarDays(yearStartDate, quarterStartWeekIndex * 7);
  const quarterEndDate = addCalendarDays(quarterStartDate, WEEKS_PER_QUARTER[quarter - 1] * 7 - 1);
  const yearLabel = getYearLabel(yearStartDate);
  const weekCode = `${quarter}.${cycleInQuarter}.${weekInCycle}`;
  const cycleCode = `${quarter}.${cycleInQuarter}`;

  return {
    date,
    yearOffset,
    yearStartDate,
    yearEndDate,
    yearLabel,
    dayOfYear: dayOfYear + 1,
    weekOfYear,
    quarter,
    cycleOfYear,
    cycleInQuarter,
    weekInCycle,
    weekCode,
    cycleCode,
    quarterCode: `Q${quarter}`,
    weekStartDate,
    weekEndDate,
    cycleStartDate,
    cycleEndDate,
    quarterStartDate,
    quarterEndDate,
  };
};

const buildReportingPeriodFromInfo = (kind, info) => {
  if (!info) return null;

  if (kind === "week") {
    return {
      id: createPeriodId("week", info.weekStartDate),
      kind: "week",
      label: `${info.yearLabel} · ${info.weekCode}`,
      startDate: new Date(info.weekStartDate),
      endDate: new Date(info.weekEndDate),
      order: info.yearOffset * WEEKS_PER_YEAR + info.weekOfYear,
      parentId: createPeriodId("cycle", info.cycleStartDate),
    };
  }

  if (kind === "cycle") {
    return {
      id: createPeriodId("cycle", info.cycleStartDate),
      kind: "cycle",
      label: `${info.yearLabel} · ${info.cycleCode}`,
      startDate: new Date(info.cycleStartDate),
      endDate: new Date(info.cycleEndDate),
      order: info.yearOffset * CYCLES_PER_YEAR + info.cycleOfYear,
      parentId: createPeriodId("quarter", info.quarterStartDate),
    };
  }

  if (kind === "quarter") {
    return {
      id: createPeriodId("quarter", info.quarterStartDate),
      kind: "quarter",
      label: `${info.yearLabel} · Q${info.quarter}`,
      startDate: new Date(info.quarterStartDate),
      endDate: new Date(info.quarterEndDate),
      order: info.yearOffset * CYCLES_PER_QUARTER.length + info.quarter,
      parentId: createPeriodId("year", info.yearStartDate),
    };
  }

  if (kind === "year") {
    return {
      id: createPeriodId("year", info.yearStartDate),
      kind: "year",
      label: info.yearLabel,
      startDate: new Date(info.yearStartDate),
      endDate: new Date(info.yearEndDate),
      order: info.yearOffset,
      parentId: null,
    };
  }

  return null;
};

const resolveReportingPeriodForDate = (kind, date) => buildReportingPeriodFromInfo(kind, resolveReportingDateInfo(date));

const getPeriodNextStartDate = (period) => addCalendarDays(period.endDate, 1);

const getReportingPeriodsForRange = ({ startDate, endDate, kinds = ["week", "cycle", "quarter", "year"] }) => {
  const rangeStart = normalizeDate(startDate);
  const rangeEnd = normalizeDate(endDate);
  if (!rangeStart || !rangeEnd) return [];

  const normalizedStart = rangeStart.getTime() <= rangeEnd.getTime() ? rangeStart : rangeEnd;
  const normalizedEnd = rangeStart.getTime() <= rangeEnd.getTime() ? rangeEnd : rangeStart;
  const result = [];

  kinds.forEach((kind) => {
    let period = resolveReportingPeriodForDate(kind, normalizedStart);
    const seen = new Set();
    while (period && normalizeDate(period.startDate).getTime() <= normalizedEnd.getTime()) {
      if (!seen.has(period.id)) {
        result.push(period);
        seen.add(period.id);
      }
      period = resolveReportingPeriodForDate(kind, getPeriodNextStartDate(period));
    }
  });

  return result.sort((left, right) => {
    const startDiff = normalizeDate(left.startDate).getTime() - normalizeDate(right.startDate).getTime();
    if (startDiff !== 0) return startDiff;
    const kindOrder = { year: 0, quarter: 1, cycle: 2, week: 3 };
    return (kindOrder[left.kind] ?? 99) - (kindOrder[right.kind] ?? 99);
  });
};

const getReportingPeriodsForYear = (date = getAnchorDate()) => {
  const info = resolveReportingDateInfo(date);
  if (!info) return [];
  return getReportingPeriodsForRange({
    startDate: info.yearStartDate,
    endDate: info.yearEndDate,
    kinds: ["week", "cycle", "quarter", "year"],
  });
};

const resolveReportingPeriodByIdOrDate = ({ kind, periodId, dayDate }) => {
  const idDate = parseCanonicalPeriodId(kind, periodId);
  if (idDate) return resolveReportingPeriodForDate(kind, idDate);
  const normalizedDay = normalizeDate(dayDate);
  if (normalizedDay) return resolveReportingPeriodForDate(kind, normalizedDay);
  return null;
};

module.exports = {
  REPORTING_YEAR_ANCHOR,
  WEEKS_PER_YEAR,
  CYCLES_PER_YEAR,
  CYCLES_PER_QUARTER,
  normalizeDate,
  formatDateKey,
  getCalendarDayDiff,
  resolveReportingDateInfo,
  resolveReportingPeriodForDate,
  resolveReportingPeriodByIdOrDate,
  getReportingPeriodsForRange,
  getReportingPeriodsForYear,
  parseCanonicalPeriodId,
};
