"use strict";

const DEFAULT_PROJECT_REPORTING_TIMEZONE = "Indian/Antananarivo";
const DEFAULT_PROJECT_REPORTING_UTC_OFFSET_MINUTES = 3 * 60;
const DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const padDatePart = (value) => String(value).padStart(2, "0");
const dateKeyPartsCache = new Map();

const parseDateKeyParts = (dateKey) => {
  const key = String(dateKey || "");
  const cached = dateKeyPartsCache.get(key);
  if (cached) return cached;
  const match = DATE_KEY_RE.exec(key);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const validation = new Date(Date.UTC(year, month - 1, day, 12));
  if (
    validation.getUTCFullYear() !== year
    || validation.getUTCMonth() !== month - 1
    || validation.getUTCDate() !== day
  ) return null;
  const parts = { year, month, day };
  if (dateKeyPartsCache.size >= 2048) dateKeyPartsCache.clear();
  dateKeyPartsCache.set(key, parts);
  return parts;
};

const isProjectDateKey = (value) => Boolean(parseDateKeyParts(value));

const formatProjectDateKey = (
  date,
  offsetMinutes = DEFAULT_PROJECT_REPORTING_UTC_OFFSET_MINUTES
) => {
  const parsed = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(parsed.getTime())) return "";
  const shifted = new Date(parsed.getTime() + offsetMinutes * MINUTE_MS);
  return `${shifted.getUTCFullYear()}-${padDatePart(shifted.getUTCMonth() + 1)}-${padDatePart(shifted.getUTCDate())}`;
};

const parseProjectDateKey = (dateKey) => {
  const parts = parseDateKeyParts(dateKey);
  if (!parts) return null;
  return new Date(Date.UTC(parts.year, parts.month - 1, parts.day, 12));
};

const createProjectDate = (year, monthIndex, day) =>
  new Date(Date.UTC(Number(year), Number(monthIndex), Number(day), 12));

const normalizeProjectDate = (value) => {
  if (typeof value === "string" && isProjectDateKey(value)) return parseProjectDateKey(value);
  if (typeof value === "string" && DATE_KEY_RE.test(value)) return null;
  const parsed = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return parseProjectDateKey(formatProjectDateKey(parsed));
};

const getProjectDateParts = (value) => {
  const normalized = normalizeProjectDate(value);
  if (!normalized) return null;
  return {
    year: normalized.getUTCFullYear(),
    month: normalized.getUTCMonth() + 1,
    day: normalized.getUTCDate(),
  };
};

const addProjectCalendarDays = (value, days) => {
  const normalized = normalizeProjectDate(value);
  if (!normalized) return null;
  return new Date(normalized.getTime() + Number(days || 0) * DAY_MS);
};

const getProjectCalendarDayDiff = (startValue, endValue) => {
  const start = normalizeProjectDate(startValue);
  const end = normalizeProjectDate(endValue);
  if (!start || !end) return 0;
  return Math.floor((end.getTime() - start.getTime()) / DAY_MS);
};

module.exports = {
  DEFAULT_PROJECT_REPORTING_TIMEZONE,
  DEFAULT_PROJECT_REPORTING_UTC_OFFSET_MINUTES,
  addProjectCalendarDays,
  createProjectDate,
  formatProjectDateKey,
  getProjectCalendarDayDiff,
  getProjectDateParts,
  isProjectDateKey,
  normalizeProjectDate,
  parseProjectDateKey,
};
