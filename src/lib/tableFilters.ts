export type DecodedTableFilter =
  | { kind: "empty" }
  | { kind: "text"; query: string }
  | { kind: "multi"; values: string[] }
  | { kind: "dateRange"; start: string; end: string };

const TABLE_FILTER_PREFIX = "table-filter:v1:";

const normalizeText = (value: unknown) => String(value ?? "").trim();

const normalizeComparableText = (value: unknown) => normalizeText(value).toLocaleLowerCase("ru-RU");

const formatLocalDateKey = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const parseDateKey = (value: unknown): string | null => {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return formatLocalDateKey(value);
  }

  const text = normalizeText(value);
  const isoMatch = /^(\d{4}-\d{2}-\d{2})/.exec(text);
  return isoMatch?.[1] ?? null;
};

const uniqueValues = (values: string[]) => {
  const seen = new Set<string>();
  const result: string[] = [];
  values.forEach(value => {
    const trimmed = normalizeText(value);
    if (!trimmed) return;
    const key = normalizeComparableText(trimmed);
    if (seen.has(key)) return;
    seen.add(key);
    result.push(trimmed);
  });
  return result;
};

const encodeFilterPayload = (payload: object) => `${TABLE_FILTER_PREFIX}${JSON.stringify(payload)}`;

const decodeFilterPayload = (value: string): unknown => {
  if (!value.startsWith(TABLE_FILTER_PREFIX)) return null;
  try {
    return JSON.parse(value.slice(TABLE_FILTER_PREFIX.length));
  } catch {
    return null;
  }
};

export const encodeTableMultiFilter = (values: string[]) => {
  const normalized = uniqueValues(values);
  return normalized.length > 0 ? encodeFilterPayload({ type: "multi", values: normalized }) : "";
};

export const encodeTableDateRangeFilter = (first: Date | string | null, second: Date | string | null) => {
  const firstKey = parseDateKey(first);
  const secondKey = parseDateKey(second);
  if (!firstKey || !secondKey) return "";
  const [start, end] = [firstKey, secondKey].sort();
  return encodeFilterPayload({ type: "dateRange", start, end });
};

export const decodeTableFilter = (value: string | null | undefined): DecodedTableFilter => {
  const text = normalizeText(value);
  if (!text) return { kind: "empty" };

  const payload = decodeFilterPayload(text);
  if (payload && typeof payload === "object") {
    const record = payload as Record<string, unknown>;
    if (record.type === "multi" && Array.isArray(record.values)) {
      const values = uniqueValues(record.values.map(item => String(item ?? "")));
      return values.length > 0 ? { kind: "multi", values } : { kind: "empty" };
    }
    if (record.type === "dateRange") {
      const start = parseDateKey(record.start);
      const end = parseDateKey(record.end);
      if (start && end) {
        const [normalizedStart, normalizedEnd] = [start, end].sort();
        return { kind: "dateRange", start: normalizedStart, end: normalizedEnd };
      }
      return { kind: "empty" };
    }
  }

  return { kind: "text", query: text };
};

export const getTableMultiFilterValues = (value: string | null | undefined) => {
  const decoded = decodeTableFilter(value);
  return decoded.kind === "multi" ? decoded.values : [];
};

export const getTableDateRangeFilter = (value: string | null | undefined) => {
  const decoded = decodeTableFilter(value);
  return decoded.kind === "dateRange" ? { start: decoded.start, end: decoded.end } : null;
};

export const toggleTableMultiFilterValue = (values: string[], value: string) => {
  const normalizedValue = normalizeText(value);
  if (!normalizedValue) return uniqueValues(values);
  const key = normalizeComparableText(normalizedValue);
  const hasValue = values.some(item => normalizeComparableText(item) === key);
  return hasValue
    ? values.filter(item => normalizeComparableText(item) !== key)
    : uniqueValues([...values, normalizedValue]);
};

export const buildTableMultiFilterOptions = (values: Array<string | number | null | undefined>) =>
  uniqueValues(values.map(value => String(value ?? ""))).sort((left, right) =>
    left.localeCompare(right, "ru", { numeric: true, sensitivity: "base" })
  );

export const filterTableMultiFilterOptions = (options: string[], query: string) => {
  const normalizedQuery = normalizeComparableText(query);
  if (!normalizedQuery) return options;
  return options.filter(option => normalizeComparableText(option).includes(normalizedQuery));
};

export const matchesTableFilterValue = (rawValue: unknown, filterValue: string) => {
  const decoded = decodeTableFilter(filterValue);
  if (decoded.kind === "empty") return true;
  if (decoded.kind === "text") {
    return normalizeComparableText(rawValue).includes(normalizeComparableText(decoded.query));
  }
  if (decoded.kind === "multi") {
    const rawComparable = normalizeComparableText(rawValue);
    return decoded.values.some(value => normalizeComparableText(value) === rawComparable);
  }

  const dateKey = parseDateKey(rawValue);
  return Boolean(dateKey && dateKey >= decoded.start && dateKey <= decoded.end);
};
