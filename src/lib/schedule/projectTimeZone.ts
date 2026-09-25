export const DEFAULT_PROJECT_REPORTING_TIMEZONE = "Indian/Antananarivo";
export const DEFAULT_PROJECT_REPORTING_UTC_OFFSET_MINUTES = 3 * 60;

const DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MINUTE_MS = 60 * 1000;

export type ProjectReportingTimezone = typeof DEFAULT_PROJECT_REPORTING_TIMEZONE;

const padDatePart = (value: number) => String(value).padStart(2, "0");
const dateKeyPartsCache = new Map<string, { year: number; month: number; day: number }>();

const parseDateKeyParts = (dateKey: string) => {
  const cached = dateKeyPartsCache.get(dateKey);
  if (cached) return cached;
  const match = DATE_KEY_RE.exec(dateKey);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!year || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const validation = new Date(Date.UTC(year, month - 1, day, 12));
  if (
    validation.getUTCFullYear() !== year ||
    validation.getUTCMonth() !== month - 1 ||
    validation.getUTCDate() !== day
  ) return null;
  const parts = { year, month, day };
  if (dateKeyPartsCache.size >= 2048) dateKeyPartsCache.clear();
  dateKeyPartsCache.set(dateKey, parts);
  return parts;
};

export const isProjectDateKey = (value: string) => Boolean(parseDateKeyParts(value));

export const formatProjectDateKey = (
  date: Date,
  offsetMinutes = DEFAULT_PROJECT_REPORTING_UTC_OFFSET_MINUTES
) => {
  if (Number.isNaN(date.getTime())) return "";
  const shifted = new Date(date.getTime() + offsetMinutes * MINUTE_MS);
  const year = shifted.getUTCFullYear();
  const month = padDatePart(shifted.getUTCMonth() + 1);
  const day = padDatePart(shifted.getUTCDate());
  return `${year}-${month}-${day}`;
};

export const parseProjectDateKey = (dateKey: string) => {
  const parts = parseDateKeyParts(dateKey);
  if (!parts) return new Date(Number.NaN);
  return new Date(Date.UTC(parts.year, parts.month - 1, parts.day, 12));
};

export const createProjectDate = (year: number, monthIndex: number, day: number) =>
  new Date(Date.UTC(year, monthIndex, day, 12));

export const normalizeProjectDate = (value: Date | string | number) => {
  if (typeof value === "string" && isProjectDateKey(value)) return parseProjectDateKey(value);
  if (typeof value === "string" && DATE_KEY_RE.test(value)) return null;
  const parsed = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return parseProjectDateKey(formatProjectDateKey(parsed));
};

export const addProjectCalendarDays = (value: Date, days: number) => {
  const normalized = normalizeProjectDate(value);
  if (!normalized) return null;
  return new Date(normalized.getTime() + days * 24 * 60 * 60 * 1000);
};

export const getProjectCalendarDayDiff = (startDate: Date, endDate: Date) => {
  const start = normalizeProjectDate(startDate);
  const end = normalizeProjectDate(endDate);
  if (!start || !end) return 0;
  return Math.floor((end.getTime() - start.getTime()) / (24 * 60 * 60 * 1000));
};

export const getProjectDateParts = (date: Date) => {
  const [year, month, day] = formatProjectDateKey(date).split("-").map(Number);
  return { year, month, day };
};

export const formatProjectShortDate = (date: Date) => {
  const { month, day } = getProjectDateParts(date);
  return `${padDatePart(day)}.${padDatePart(month)}`;
};

export const formatProjectLongDate = (date: Date) => {
  const { year, month, day } = getProjectDateParts(date);
  return `${padDatePart(day)}.${padDatePart(month)}.${year}`;
};

export const formatProjectDateInput = (date: Date) => formatProjectDateKey(date);

export const formatProjectShortDateWithYear = (date: Date) => {
  const { year, month, day } = getProjectDateParts(date);
  return `${padDatePart(day)}.${padDatePart(month)}.${String(year).slice(-2)}`;
};

export const formatProjectDateTimeStamp = (
  date: Date,
  offsetMinutes = DEFAULT_PROJECT_REPORTING_UTC_OFFSET_MINUTES
) => {
  const shifted = new Date(date.getTime() + offsetMinutes * MINUTE_MS);
  const year = shifted.getUTCFullYear();
  const month = padDatePart(shifted.getUTCMonth() + 1);
  const day = padDatePart(shifted.getUTCDate());
  const hours = padDatePart(shifted.getUTCHours());
  const minutes = padDatePart(shifted.getUTCMinutes());
  const seconds = padDatePart(shifted.getUTCSeconds());
  return `${year}.${month}.${day} ${hours}:${minutes}:${seconds}`;
};

export const getProjectDayOfWeekFromDateKey = (dateKey: string) => {
  const parts = parseDateKeyParts(dateKey);
  if (!parts) return null;
  return new Date(Date.UTC(parts.year, parts.month - 1, parts.day, 12)).getUTCDay();
};

export const getProjectCalendarDayOfWeek = (date: Date) =>
  getProjectDayOfWeekFromDateKey(formatProjectDateKey(date));

export const isProjectWeekendDateKey = (dateKey: string) => {
  const dayOfWeek = getProjectDayOfWeekFromDateKey(dateKey);
  return dayOfWeek === 0 || dayOfWeek === 6;
};
