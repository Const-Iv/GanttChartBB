import { describe, expect, it } from "vitest";

import {
  PM_PLAN_UPDATED_EVENT,
  readPmPlanUpdatedDetail,
} from "@/lib/pmPlanUpdatedEvent";

describe("pm-plan updated event", () => {
  it("accepts the exact version and scope address", () => {
    const detail = {
      versionId: "pm-version-1",
      scopeKind: "week",
      scopeKey: "reporting-week-2026-08-19",
    } as const;
    const event = new CustomEvent(PM_PLAN_UPDATED_EVENT, { detail });

    expect(readPmPlanUpdatedDetail(event)).toEqual(detail);
  });

  it("rejects incomplete and unknown addresses", () => {
    expect(readPmPlanUpdatedDetail(new CustomEvent(PM_PLAN_UPDATED_EVENT, {
      detail: { versionId: "pm-version-1", scopeKind: "month", scopeKey: "month-1" },
    }))).toBeNull();
    expect(readPmPlanUpdatedDetail(new CustomEvent(PM_PLAN_UPDATED_EVENT, {
      detail: { versionId: "", scopeKind: "week", scopeKey: "week-1" },
    }))).toBeNull();
  });
});
