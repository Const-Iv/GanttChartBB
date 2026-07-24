import { describe, expect, it } from "vitest";

import {
  formatMetricPercent,
  formatMetricPercentValue,
  formatMetricPointDelta,
} from "@/lib/metrics/metricFormatters";

describe("metric percent formatters", () => {
  it("distinguishes zero, fractional, negative and missing values", () => {
    expect(formatMetricPercent(0)).toBe("0%");
    expect(formatMetricPercent(2.555)).toBe("2,56%");
    expect(formatMetricPercent(-1.25)).toBe("-1,25%");
    expect(formatMetricPercent(null)).toBe("—");
    expect(formatMetricPercent(Number.NaN)).toBe("—");
  });

  it("uses the same locale precision for values and signed point deltas", () => {
    expect(formatMetricPercentValue(12.5)).toBe("12,5");
    expect(formatMetricPointDelta(2.5)).toBe("+2,5 п.п.");
    expect(formatMetricPointDelta(-2.5)).toBe("-2,5 п.п.");
    expect(formatMetricPointDelta(0)).toBe("0 п.п.");
    expect(formatMetricPointDelta(undefined)).toBe("—");
  });
});
