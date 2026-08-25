import reportingCalendarModel from "@/lib/reportingCalendarModel";
import type { ReportingPeriod, ReportingPeriodKind } from "@/lib/types";

export type ReportingDateInfo = {
  date: Date;
  yearOffset: number;
  yearStartDate: Date;
  yearEndDate: Date;
  yearLabel: string;
  dayOfYear: number;
  weekOfYear: number;
  quarter: number;
  cycleOfYear: number;
  cycleInQuarter: number;
  weekInCycle: number;
  weekCode: string;
  cycleCode: string;
  quarterCode: string;
  weekStartDate: Date;
  weekEndDate: Date;
  cycleStartDate: Date;
  cycleEndDate: Date;
  quarterStartDate: Date;
  quarterEndDate: Date;
};

type ReportingCalendarModel = {
  formatDateKey: (date: Date) => string;
  normalizeDate: (value: unknown) => Date | null;
  addCalendarDays: (date: unknown, days: number) => Date | null;
  getCalendarDayDiff: (startDate: Date, endDate: Date) => number;
  getReportingDayOfWeek: (value: unknown) => number | null;
  resolveReportingDateInfo: (value: unknown) => ReportingDateInfo | null;
  resolveReportingPeriodForDate: (kind: ReportingPeriodKind, date: unknown) => ReportingPeriod | null;
  resolveReportingPeriodByIdOrDate: (params: {
    kind: ReportingPeriodKind;
    periodId?: string;
    dayDate?: unknown;
  }) => ReportingPeriod | null;
  getReportingPeriodsForRange: (params: {
    startDate: unknown;
    endDate: unknown;
    kinds?: ReportingPeriodKind[];
  }) => ReportingPeriod[];
  getReportingPeriodsForYear: (date?: unknown) => ReportingPeriod[];
  parseCanonicalPeriodId: (kind: ReportingPeriodKind, periodId?: string) => Date | null;
};

const model = reportingCalendarModel as ReportingCalendarModel;

export const formatReportingDateKey = model.formatDateKey;
export const normalizeReportingDate = model.normalizeDate;
export const addReportingCalendarDays = model.addCalendarDays;
export const getReportingCalendarDayDiff = model.getCalendarDayDiff;
export const getReportingDayOfWeek = model.getReportingDayOfWeek;
export const resolveReportingDateInfo = model.resolveReportingDateInfo;
export const resolveReportingPeriodForDate = model.resolveReportingPeriodForDate;
export const resolveReportingPeriodByIdOrDate = model.resolveReportingPeriodByIdOrDate;
export const getReportingPeriodsForRange = model.getReportingPeriodsForRange;
export const getReportingPeriodsForYear = model.getReportingPeriodsForYear;
export const parseCanonicalReportingPeriodId = model.parseCanonicalPeriodId;

export const toReportingCalendarDate = model.normalizeDate;

/** @deprecated Use toReportingCalendarDate to preserve the fixed reporting calendar. */
export const toLocalReportingDate = toReportingCalendarDate;

export const findReportingEffectiveEntry = <T>(
  entries: T[],
  targetDate: Date,
  getEntryDate: (entry: T) => Date,
): T | null => {
  const target = normalizeReportingDate(targetDate);
  if (!target) return null;

  let matched: T | null = null;
  let matchedDayTime = Number.NEGATIVE_INFINITY;
  let matchedExactTime = Number.NEGATIVE_INFINITY;
  entries.forEach((entry) => {
    const entryDate = getEntryDate(entry);
    const effectiveDay = normalizeReportingDate(entryDate);
    if (!effectiveDay || effectiveDay.getTime() > target.getTime()) return;
    const exactTime = entryDate.getTime();
    if (
      effectiveDay.getTime() > matchedDayTime ||
      (effectiveDay.getTime() === matchedDayTime && exactTime > matchedExactTime)
    ) {
      matched = entry;
      matchedDayTime = effectiveDay.getTime();
      matchedExactTime = exactTime;
    }
  });

  return matched;
};
