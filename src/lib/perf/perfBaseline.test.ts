import { describe, expect, it } from "vitest";

import {
  resolvePerfEnvironmentKey,
  resolvePerfTargetBaselineMs,
  type PerfTargetBaseline,
} from "@/lib/perf/perfBaseline";

describe("perfBaseline helpers", () => {
  it("adds a GitHub Actions suffix for CI runner profiles", () => {
    expect(
      resolvePerfEnvironmentKey({
        platform: "linux",
        arch: "x64",
        githubActions: "true",
      }),
    ).toBe("linux-x64-gha");
  });

  it("falls back to the local platform key outside GitHub Actions", () => {
    expect(
      resolvePerfEnvironmentKey({
        platform: "darwin",
        arch: "arm64",
        githubActions: "false",
      }),
    ).toBe("darwin-arm64");
  });

  it("prefers environment-specific baselines when present", () => {
    const target: PerfTargetBaseline = {
      baselineMs: 0.3,
      environmentOverrides: {
        "linux-x64-gha": { baselineMs: 4.5 },
      },
    };

    expect(resolvePerfTargetBaselineMs(target, "linux-x64-gha")).toBe(4.5);
    expect(resolvePerfTargetBaselineMs(target, "darwin-arm64")).toBe(0.3);
  });
});
