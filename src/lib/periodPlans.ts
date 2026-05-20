import { resolveReportingPeriodByIdOrDate } from "@/lib/reportingCalendar";
import { formatDateKey } from "@/lib/schedule/dates";
import type { PeriodPlanKind, PeriodPlanRange, PeriodPlanVersionSummary, ReportingPeriod } from "@/lib/types";

const getTimestamp = (value: Date | null) => {
  if (!(value instanceof Date)) return 0;
  const timestamp = value.getTime();
  return Number.isFinite(timestamp) ? timestamp : 0;
};

const isValidDate = (value: Date | null | undefined): value is Date =>
  value instanceof Date && Number.isFinite(value.getTime());

const formatShortDate = (value: Date) => {
  const day = String(value.getDate()).padStart(2, "0");
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const year = String(value.getFullYear()).slice(-2);
  return `${day}.${month}.${year}`;
};

const normalizeRangeDate = (value: Date) => new Date(value.getFullYear(), value.getMonth(), value.getDate());

const buildTeamPlanLabel = (kind: PeriodPlanKind, startDate: Date, endDate: Date, fallbackLabel?: string) => {
  if (kind === "day") return `Daily План ${formatShortDate(startDate)}`;
  if (kind === "week") {
    return fallbackLabel
      ? `Weekly План ${fallbackLabel}`
      : `Weekly План ${formatShortDate(startDate)}-${formatShortDate(endDate)}`;
  }
  if (kind === "quarter") {
    return fallbackLabel
      ? `Quarter План ${fallbackLabel}`
      : `Quarter План ${formatShortDate(startDate)}-${formatShortDate(endDate)}`;
  }
  return fallbackLabel
    ? `Cycle План ${fallbackLabel}`
    : `Cycle План ${formatShortDate(startDate)}-${formatShortDate(endDate)}`;
};

const createRangeFromReportingPeriod = (kind: Exclude<PeriodPlanKind, "day">, period: ReportingPeriod | null) => {
  if (!period) return null;
  const startDate = normalizeRangeDate(new Date(period.startDate));
  const endDate = normalizeRangeDate(new Date(period.endDate));
  const normalizedStart = startDate.getTime() <= endDate.getTime() ? startDate : endDate;
  const normalizedEnd = startDate.getTime() <= endDate.getTime() ? endDate : startDate;
  return {
    id: period.id,
    kind,
    label: buildTeamPlanLabel(kind, normalizedStart, normalizedEnd, period.label),
    startDate: normalizedStart,
    endDate: normalizedEnd,
  };
};

export const resolveTeamPlanRange = (params: {
  kind: PeriodPlanKind;
  reportingPeriods: ReportingPeriod[];
  periodId?: string;
  dayDate?: Date | null;
}): PeriodPlanRange | null => {
  const { kind, reportingPeriods, periodId, dayDate } = params;

  if (kind === "day") {
    if (!isValidDate(dayDate)) return null;
    const startDate = normalizeRangeDate(dayDate);
    return {
      id: `day-${formatDateKey(startDate)}`,
      kind,
      label: buildTeamPlanLabel(kind, startDate, startDate),
      startDate,
      endDate: startDate,
    };
  }

  if (kind === "week") {
    const canonical = resolveReportingPeriodByIdOrDate({
      kind,
      periodId,
      dayDate: isValidDate(dayDate) ? dayDate : undefined,
    });
    if (canonical) return createRangeFromReportingPeriod(kind, canonical);
  }

  if (kind === "custom") return null;

  const canonicalById = periodId ? resolveReportingPeriodByIdOrDate({ kind, periodId }) : null;
  if (canonicalById) return createRangeFromReportingPeriod(kind, canonicalById);

  const periods = reportingPeriods
    .filter(period => period.kind === kind)
    .slice()
    .sort((left, right) => (left.order || 0) - (right.order || 0));
  if (periods.length === 0) return null;

  const selected = periodId ? periods.find(period => period.id === periodId) : periods[0];
  if (!selected) return null;

  const canonical = resolveReportingPeriodByIdOrDate({
    kind,
    periodId: selected.id,
  });
  return createRangeFromReportingPeriod(kind, canonical || selected);
};

export const selectPreferredPeriodPlanVersion = (
  items: PeriodPlanVersionSummary[]
): PeriodPlanVersionSummary | null => {
  if (!Array.isArray(items) || items.length === 0) return null;

  const sorted = items.slice().sort((left, right) => {
    const publishedDiff = getTimestamp(right.publishedAt) - getTimestamp(left.publishedAt);
    if (publishedDiff !== 0) return publishedDiff;
    const createdDiff = getTimestamp(right.createdAt) - getTimestamp(left.createdAt);
    if (createdDiff !== 0) return createdDiff;
    return right.id.localeCompare(left.id, "ru", { sensitivity: "base" });
  });

  const published = sorted.find((item) => item.status === "published");
  if (published) return published;
  const draft = sorted.find((item) => item.status === "draft");
  if (draft) return draft;
  return sorted[0] || null;
};
