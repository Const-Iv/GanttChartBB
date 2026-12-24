"use strict";

const {
  formatProjectDateKey,
  isProjectDateKey,
  parseProjectDateKey,
} = require("./projectTimeZone");

class ResourceRateNormalizationError extends Error {
  constructor(message, code = "RESOURCE_RATE_NORMALIZATION_FAILED") {
    super(message);
    this.name = "ResourceRateNormalizationError";
    this.code = code;
  }
}

const parseOriginalTimestamp = (value) => {
  if (typeof value === "string" && isProjectDateKey(value)) {
    return parseProjectDateKey(value)?.getTime() ?? Number.NaN;
  }
  const date = value instanceof Date ? value : new Date(value);
  return date.getTime();
};

/** @param {Date | string} value */
const getResourceRateDayKey = (value) => {
  if (!(value instanceof Date) && (typeof value !== "string" || !value.trim())) return "";
  if (typeof value === "string" && isProjectDateKey(value)) return value;
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return "";
  const timestamp = parseOriginalTimestamp(value);
  return Number.isFinite(timestamp) ? formatProjectDateKey(new Date(timestamp)) : "";
};

// Project the active entry only for people whose active rate actually changed.
// Loading a snapshot (including rollback) must never rewrite a resource card.
const changedActiveRates = (before, after, today = new Date()) => {
  const day = formatProjectDateKey(today);
  const active = (rows) => {
    const result = new Map();
    for (const entry of rows || []) {
      const date = getResourceRateDayKey(entry.effectiveDate);
      if (!date || date > day) continue;
      const previous = result.get(entry.resourceId);
      if (!previous || date >= previous.date) result.set(entry.resourceId, { date, entry });
    }
    return result;
  };
  const old = active(before);
  const changes = new Map();
  for (const [id, { date, entry }] of active(after)) {
    const previous = old.get(id);
    if (previous?.date !== date || previous.entry.id !== entry.id || previous.entry.hourlyRate !== entry.hourlyRate) {
      changes.set(id, entry);
    }
  }
  return changes;
};

const hasDifferentRates = (items) =>
  new Set(items.map(({ entry }) => Number(entry.hourlyRate))).size > 1;

const describeResource = (resourceId, getResourceName) => {
  const name = typeof getResourceName === "function" ? String(getResourceName(resourceId) || "").trim() : "";
  return name || resourceId || "без указанного сотрудника";
};

const parseRateEntry = (entry, sourceIndex, getResourceName) => {
  const resourceId = typeof entry?.resourceId === "string" ? entry.resourceId.trim() : "";
  const dateKey = getResourceRateDayKey(entry?.effectiveDate);
  const timestamp = parseOriginalTimestamp(entry?.effectiveDate);
  const hourlyRate = Number(entry?.hourlyRate);
  if (!resourceId || !dateKey || !Number.isFinite(timestamp) || !Number.isFinite(hourlyRate) || hourlyRate < 0) {
    throw new ResourceRateNormalizationError(
      `Не удалось прочитать ставку сотрудника ${describeResource(resourceId, getResourceName)}. Проверьте сотрудника, дату и ставку, затем повторите сохранение.`,
      "RESOURCE_RATE_INVALID",
    );
  }
  return { entry, sourceIndex, resourceId, dateKey, timestamp };
};

const assertRateOperationId = (id) => {
  if (typeof id !== "string" || !id.trim()) {
    throw new ResourceRateNormalizationError(
      "Не удалось прочитать идентификатор ставки. Проверьте запись и повторите сохранение.",
      "RESOURCE_RATE_INVALID",
    );
  }
};

/**
 * @template {{ id: string, resourceId: string, effectiveDate: Date | string, hourlyRate: number | string }} T
 * @param {readonly T[]} entries
 * @param {{ delete?: readonly string[], upsert?: readonly T[] }} [patch]
 * @returns {T[]}
 */
const applyResourceRatePatchByCalendarDay = (entries, patch = {}) => {
  const deleteIds = Array.isArray(patch.delete) ? patch.delete : [];
  deleteIds.forEach(assertRateOperationId);
  const upserts = (Array.isArray(patch.upsert) ? patch.upsert : []).map((entry, sourceIndex) => {
    assertRateOperationId(entry?.id);
    const parsed = parseRateEntry(entry, sourceIndex);
    if (entry.resourceId !== parsed.resourceId) {
      throw new ResourceRateNormalizationError("Не удалось прочитать сотрудника ставки. Проверьте запись и повторите сохранение.", "RESOURCE_RATE_INVALID");
    }
    return entry;
  });

  /** @type {Map<number, T>} */
  const rows = new Map();
  /** @type {Map<string, Set<number>>} */
  const rowsById = new Map();
  /** @type {Map<string, Set<number>>} */
  const rowsByDay = new Map();
  let nextRow = 0;
  const dayKey = (entry) => `${entry.resourceId.trim()}|${getResourceRateDayKey(entry.effectiveDate)}`;
  const insert = (entry) => {
    const row = nextRow++;
    rows.set(row, entry);
    const matchingIds = rowsById.get(entry.id) ?? new Set();
    matchingIds.add(row);
    rowsById.set(entry.id, matchingIds);
    const key = dayKey(entry);
    const matchingDay = rowsByDay.get(key) ?? new Set();
    matchingDay.add(row);
    rowsByDay.set(key, matchingDay);
  };
  const removeRow = (row) => {
    const previous = rows.get(row);
    if (!previous) return;
    rows.delete(row);
    const matchingIds = rowsById.get(previous.id);
    matchingIds.delete(row);
    if (!matchingIds.size) rowsById.delete(previous.id);
    const key = dayKey(previous);
    const matchingDay = rowsByDay.get(key);
    matchingDay.delete(row);
    if (!matchingDay.size) rowsByDay.delete(key);
  };
  const removeId = (id) => {
    for (const row of rowsById.get(id) ?? []) removeRow(row);
  };
  entries.forEach(insert);
  deleteIds.forEach(removeId);
  upserts.forEach(entry => {
    removeId(entry.id);
    for (const row of rowsByDay.get(dayKey(entry)) ?? []) removeRow(row);
    insert(entry);
  });
  return Array.from(rows.values());
};

const assertResourceRatesUniqueByCalendarDay = (entries, options = {}) => {
  if (!Array.isArray(entries)) return;
  const groups = new Map();
  entries.forEach((entry, sourceIndex) => {
    const parsed = parseRateEntry(entry, sourceIndex, options.getResourceName);
    const key = `${parsed.resourceId}|${parsed.dateKey}`;
    const existing = groups.get(key);
    if (existing) {
      throw new ResourceRateNormalizationError(
        `У сотрудника ${describeResource(parsed.resourceId, options.getResourceName)} уже есть ставка на ${parsed.dateKey}. Оставьте одну запись этого дня и повторите сохранение.`,
        "RESOURCE_RATE_DAY_CONFLICT",
      );
    }
    groups.set(key, parsed);
  });
};

const normalizeResourceRatesByCalendarDay = (entries, options = {}) => {
  if (!Array.isArray(entries)) return { entries: [], notices: [] };

  const groups = new Map();
  entries.forEach((entry, sourceIndex) => {
    const parsed = parseRateEntry(entry, sourceIndex, options.getResourceName);
    const key = `${parsed.resourceId}|${parsed.dateKey}`;
    const items = groups.get(key) ?? [];
    items.push(parsed);
    groups.set(key, items);
  });

  const normalized = [];
  const notices = [];
  groups.forEach(items => {
    const latestTimestamp = Math.max(...items.map(item => item.timestamp));
    const latest = items.filter(item => item.timestamp === latestTimestamp);
    if (hasDifferentRates(items)) {
      const example = items[0];
      throw new ResourceRateNormalizationError(
        `Нельзя однозначно выбрать ставку сотрудника ${describeResource(example.resourceId, options.getResourceName)} за ${example.dateKey}. Оставьте одну запись этого дня и повторите загрузку.`,
        "RESOURCE_RATE_TIMESTAMP_AMBIGUOUS",
      );
    }
    const kept = latest.reduce((current, item) => item.sourceIndex > current.sourceIndex ? item : current);
    const normalizedDate = parseProjectDateKey(kept.dateKey);
    normalized.push({
      sourceIndex: kept.sourceIndex,
      entry: {
        ...kept.entry,
        effectiveDate: normalizedDate.toISOString(),
      },
    });
    if (items.length > 1) {
      notices.push({
        resourceId: kept.resourceId,
        dateKey: kept.dateKey,
        keptEntryId: typeof kept.entry.id === "string" ? kept.entry.id : "",
        keptRate: Number(kept.entry.hourlyRate),
        keptTimestamp: new Date(kept.timestamp).toISOString(),
        removedCount: items.length - 1,
      });
    }
  });

  normalized.sort((left, right) => left.sourceIndex - right.sourceIndex);
  notices.sort((left, right) => left.dateKey.localeCompare(right.dateKey) || left.resourceId.localeCompare(right.resourceId));
  return {
    entries: normalized.map(item => item.entry),
    notices,
  };
};

module.exports = {
  changedActiveRates,
  ResourceRateNormalizationError,
  applyResourceRatePatchByCalendarDay,
  assertResourceRatesUniqueByCalendarDay,
  getResourceRateDayKey,
  normalizeResourceRatesByCalendarDay,
};
