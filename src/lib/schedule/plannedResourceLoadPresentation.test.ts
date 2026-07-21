import { describe, expect, it } from "vitest";

import { resolvePlannedResourceLoadPresentationState } from "@/lib/schedule/plannedResourceLoadPresentation";

describe("planned resource load presentation", () => {
  it("keeps inactive consumers ready without requiring an allocation", () => {
    expect(
      resolvePlannedResourceLoadPresentationState({
        isConsumerActive: false,
        hasAllocation: false,
        status: "computing",
      })
    ).toBe("ready");
  });

  it("distinguishes first calculation, fresh data, refresh, and unavailable data", () => {
    expect(
      resolvePlannedResourceLoadPresentationState({
        isConsumerActive: true,
        hasAllocation: false,
        status: "computing",
      })
    ).toBe("pending");
    expect(
      resolvePlannedResourceLoadPresentationState({
        isConsumerActive: true,
        hasAllocation: true,
        status: "fresh",
      })
    ).toBe("ready");
    expect(
      resolvePlannedResourceLoadPresentationState({
        isConsumerActive: true,
        hasAllocation: true,
        status: "stale",
      })
    ).toBe("refreshing");
    expect(
      resolvePlannedResourceLoadPresentationState({
        isConsumerActive: true,
        hasAllocation: true,
        status: "computing",
      })
    ).toBe("refreshing");
    expect(
      resolvePlannedResourceLoadPresentationState({
        isConsumerActive: true,
        hasAllocation: false,
        status: "error",
      })
    ).toBe("error");
    expect(
      resolvePlannedResourceLoadPresentationState({
        isConsumerActive: true,
        hasAllocation: true,
        status: "error",
      })
    ).toBe("error");
  });
});
