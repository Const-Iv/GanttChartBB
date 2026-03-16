import { describe, expect, it } from "vitest";

import {
  consumeProjectRollupStaleSuppression,
  enqueueProjectRollupStaleSuppression,
} from "@/lib/schedule/projectRollupStaleness";

describe("projectRollupStaleness", () => {
  it("queues exactly one suppression for a self-authored recalculation write", () => {
    expect(enqueueProjectRollupStaleSuppression(0)).toBe(1);
    expect(enqueueProjectRollupStaleSuppression(2)).toBe(3);
  });

  it("consumes the pending suppression before the next stale mark attempt", () => {
    expect(consumeProjectRollupStaleSuppression(1)).toEqual({
      pendingCount: 0,
      shouldSuppress: true,
    });
  });

  it("allows stale marking again after the queued suppression is consumed", () => {
    const firstAttempt = consumeProjectRollupStaleSuppression(2);
    expect(firstAttempt).toEqual({
      pendingCount: 1,
      shouldSuppress: true,
    });

    const secondAttempt = consumeProjectRollupStaleSuppression(firstAttempt.pendingCount);
    expect(secondAttempt).toEqual({
      pendingCount: 0,
      shouldSuppress: true,
    });

    const thirdAttempt = consumeProjectRollupStaleSuppression(secondAttempt.pendingCount);
    expect(thirdAttempt).toEqual({
      pendingCount: 0,
      shouldSuppress: false,
    });
  });
});
