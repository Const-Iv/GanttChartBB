import { describe, expect, it } from "vitest";

import { createMetricEnvelope } from "@/lib/metrics/metricEnvelope";

describe("metric envelope", () => {
  it("binds a raw value to its registered semantic contract and revisions", () => {
    expect(
      createMetricEnvelope({
        metricId: "actual.hours.project",
        value: 3_600,
        completeness: "partial",
        projectRevision: 7,
        scheduleRevision: 5,
        asOf: "2026-07-23T00:00:00.000Z",
        sourceHash: "fixture-hash",
        provenance: ["actual-work-ledger-v1"],
      })
    ).toMatchObject({
      metricId: "actual.hours.project",
      value: 3_600,
      unit: "seconds",
      nature: "actual",
      projectRevision: 7,
      scheduleRevision: 5,
      completeness: "partial",
    });
  });

  it("rejects an unregistered metric", () => {
    expect(() =>
      createMetricEnvelope({
        metricId: "unknown.metric",
        value: 1,
        completeness: "complete",
        projectRevision: 1,
        asOf: "2026-07-23T00:00:00.000Z",
      })
    ).toThrow("Metric contract is not registered");
  });
});
