import { describe, expect, it } from "vitest";

import { runMetricRegistryGuard } from "./metric-registry-guard.mjs";

describe("metric registry guard", () => {
  it("keeps every metric contract and all 35 SSOT recommendations registered", () => {
    const result = runMetricRegistryGuard();

    expect(result.metricCount).toBeGreaterThanOrEqual(30);
    expect(result.recommendationCount).toBe(35);
    expect(result.sourceReferenceCount).toBeGreaterThan(result.metricCount);
  });
});
