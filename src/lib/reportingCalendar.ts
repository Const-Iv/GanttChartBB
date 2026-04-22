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
  getCalendarDayDiff: (startDate: Date, endDate: Date) => number;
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
export const getReportingCalendarDayDiff = model.getCalendarDayDiff;
export const resolveReportingDateInfo = model.resolveReportingDateInfo;
export const resolveReportingPeriodForDate = model.resolveReportingPeriodForDate;
export const resolveReportingPeriodByIdOrDate = model.resolveReportingPeriodByIdOrDate;
export const getReportingPeriodsForRange = model.getReportingPeriodsForRange;
export const getReportingPeriodsForYear = model.getReportingPeriodsForYear;
export const parseCanonicalReportingPeriodId = model.parseCanonicalPeriodId;
