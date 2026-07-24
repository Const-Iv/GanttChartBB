const percentFormatter = new Intl.NumberFormat("ru-RU", {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

export const formatMetricPercentValue = (value: number | null | undefined) =>
  value === null || value === undefined || !Number.isFinite(value)
    ? "—"
    : percentFormatter.format(value);

export const formatMetricPercent = (value: number | null | undefined) => {
  const formatted = formatMetricPercentValue(value);
  return formatted === "—" ? formatted : `${formatted}%`;
};

export const formatMetricPointDelta = (value: number | null | undefined) => {
  const formatted = formatMetricPercentValue(value);
  if (formatted === "—") return formatted;
  const sign = Number(value) > 0 ? "+" : "";
  return `${sign}${formatted} п.п.`;
};
