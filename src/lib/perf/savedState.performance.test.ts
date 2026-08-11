import { describe, expect, it } from "vitest";

import { buildSavedStatePerformanceFixture } from "../../../tests/fixtures/saved-state-performance";

const perfGuardDescribe = process.env.PERF_GUARD === "1" ? describe : describe.skip;
const MEBIBYTE = 1024 * 1024;

const percentile95 = (samples: number[]) => {
  const ordered = [...samples].sort((left, right) => left - right);
  return ordered[Math.ceil(ordered.length * 0.95) - 1] ?? Number.POSITIVE_INFINITY;
};

perfGuardDescribe("saved-state production-shape performance", () => {
  const fixture = buildSavedStatePerformanceFixture();

  it("keeps the synthetic fixture at the diagnosed production shape", () => {
    const identityBytes = Buffer.byteLength(JSON.stringify(fixture.workspace));

    expect(fixture.counts).toEqual({
      tasks: 2_500,
      assignments: 2_400,
      baselines: 2,
      saves: 13,
    });
    expect(identityBytes).toBeGreaterThanOrEqual(12 * MEBIBYTE);
    expect(identityBytes).toBeLessThanOrEqual(15 * MEBIBYTE);
  });

  it("serializes one full workspace within the local Save budget", () => {
    const durationsMs = Array.from({ length: 5 }, () => {
      const startedAt = performance.now();
      const payloadText = JSON.stringify(fixture.workspace);
      const elapsed = performance.now() - startedAt;
      expect(payloadText.startsWith('{"version":3')).toBe(true);
      return elapsed;
    });
    const p95Ms = percentile95(durationsMs);

    console.info(
      `[saved-state-perf] identityBytes=${Buffer.byteLength(JSON.stringify(fixture.workspace))} p95Ms=${p95Ms.toFixed(3)} samplesMs=${durationsMs.map(value => value.toFixed(3)).join(",")}`,
    );
    expect(p95Ms).toBeLessThanOrEqual(1_500);
  });
});
