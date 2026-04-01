import { describe, expect, it } from "vitest";

import {
  criticalCoverageTargets,
  resolveCoverageSpecFiles,
} from "./coverage-critical.mjs";

describe("coverage-critical helpers", () => {
  it("keeps schedule coverage tied to recalculateProject regression tests", () => {
    const scheduleTarget = criticalCoverageTargets.find((target) => target.id === "schedule");

    expect(scheduleTarget).toBeDefined();
    expect(scheduleTarget?.seedTests).toContain("src/lib/schedule/recalculateProject.test.ts");
  });

  it("builds a unique seed list without perf-only tests", () => {
    const specFiles = resolveCoverageSpecFiles();

    expect(specFiles).toContain("src/lib/schedule/recalculateProject.test.ts");
    expect(specFiles).not.toContain("src/lib/perf/perf-critical.test.ts");
    expect(new Set(specFiles).size).toBe(specFiles.length);
  });
});
