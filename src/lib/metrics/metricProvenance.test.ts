import { describe, expect, it } from "vitest";

import {
  getMetricProvenanceEntries,
  metricIdsByProjectTab,
} from "@/lib/metrics/metricProvenance";

describe("metric provenance by project tab", () => {
  it("keeps every primary tab mapped only to registered metric contracts", () => {
    Object.entries(metricIdsByProjectTab).forEach(([tab, metricIds]) => {
      const entries = getMetricProvenanceEntries(tab);
      expect(entries.map((entry) => entry.metricId)).toEqual(metricIds);
      expect(entries.length).toBeGreaterThan(0);
    });
  });

  it("does not invent provenance for non-metric catalog tabs", () => {
    expect(getMetricProvenanceEntries("dict")).toEqual([]);
  });
});
