import type { PeriodPlanVersionSummary } from "@/lib/types";

const getTimestamp = (value: Date | null) => {
  if (!(value instanceof Date)) return 0;
  const timestamp = value.getTime();
  return Number.isFinite(timestamp) ? timestamp : 0;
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
