import { describe, expect, it } from "vitest";

import {
  evaluatePerfGate,
  measureStableMedianMs,
} from "@/lib/perf/perfMeasurement";

describe("perfMeasurement helpers", () => {
  it("uses median of batch medians so a single noisy batch does not define the result", () => {
    const durations = [
      10, 11, 12,
      3, 4, 5,
      4, 5, 6,
    ];
    const times: number[] = [];
    durations.reduce((cursor, duration) => {
      times.push(cursor, cursor + duration);
      return cursor + duration;
    }, 0);
    let timeIndex = 0;

    const result = measureStableMedianMs(
      () => undefined,
      {
        warmup: 0,
        batchCount: 3,
        iterationsPerBatch: 3,
        now: () => times[timeIndex++] ?? Number.POSITIVE_INFINITY,
      },
    );

    expect(result.batchMedians).toEqual([11, 4, 5]);
    expect(result.medianMs).toBe(5);
  });

  it("classifies small breaches as retryable and hard breaches as failures", () => {
    expect(evaluatePerfGate({ medianMs: 6, allowedMs: 6 }).status).toBe("pass");
    expect(evaluatePerfGate({ medianMs: 7, allowedMs: 6 }).status).toBe("retryable");
    expect(evaluatePerfGate({ medianMs: 10, allowedMs: 6 }).status).toBe("fail");
  });
});
