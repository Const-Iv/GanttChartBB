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

const getCalendarDayKey = (value) => {
  if (typeof value === "string" && isProjectDateKey(value)) return value;
  const timestamp = parseOriginalTimestamp(value);
  return Number.isFinite(timestamp) ? formatProjectDateKey(new Date(timestamp)) : "";
};

const hasDifferentRates = (items) =>
  new Set(items.map(({ entry }) => String(entry.hourlyRate))).size > 1;

const describeResource = (resourceId, getResourceName) => {
  const name = typeof getResourceName === "function" ? String(getResourceName(resourceId) || "").trim() : "";
  return name || resourceId || "без указанного сотрудника";
};

const parseRateEntry = (entry, sourceIndex, getResourceName) => {
  const resourceId = typeof entry?.resourceId === "string" ? entry.resourceId.trim() : "";
  const dateKey = getCalendarDayKey(entry?.effectiveDate);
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
    if (latest.length > 1 && hasDifferentRates(latest)) {
      const example = latest[0];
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
  ResourceRateNormalizationError,
  assertResourceRatesUniqueByCalendarDay,
  normalizeResourceRatesByCalendarDay,
};
