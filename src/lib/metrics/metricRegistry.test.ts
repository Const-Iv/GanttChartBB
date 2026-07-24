import { describe, expect, it } from "vitest";

import { getMetricRegistryEntry, metricRegistry, metricRegistryById } from "@/lib/metrics/metricRegistry";

describe("metricRegistry", () => {
  it("exposes every metric id once", () => {
    expect(metricRegistryById.size).toBe(metricRegistry.length);
    expect(metricRegistry.length).toBeGreaterThanOrEqual(30);
  });

  it("keeps the protected control-total contracts discoverable", () => {
    expect(getMetricRegistryEntry("actual.hours.project")?.nature).toBe("actual");
    expect(getMetricRegistryEntry("actual.labor_cost.project")?.unit).toBe("currency");
    expect(getMetricRegistryEntry("payment.paid.project")?.facts).toContain("PaymentFact");
    expect(getMetricRegistryEntry("payment.balance.project")?.regressionGuard).toContain("raw cents");
  });
});
