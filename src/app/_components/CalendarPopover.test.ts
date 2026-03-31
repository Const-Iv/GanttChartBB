import { describe, expect, it } from "vitest";

import {
  CALENDAR_POPOVER_LAYER_CLASS,
  DEFAULT_CALENDAR_POPOVER_Z_INDEX,
  getCalendarPopoverClassName,
} from "@/app/_components/CalendarPopover";

describe("CalendarPopover", () => {
  it("keeps the shared date picker above task popups and dialogs", () => {
    expect(DEFAULT_CALENDAR_POPOVER_Z_INDEX).toBeGreaterThan(1100);
    expect(DEFAULT_CALENDAR_POPOVER_Z_INDEX).toBeGreaterThan(2000);
    expect(CALENDAR_POPOVER_LAYER_CLASS).toBe("z-[2100]");
    expect(getCalendarPopoverClassName()).toContain(CALENDAR_POPOVER_LAYER_CLASS);
  });

  it("preserves the base panel styles when custom classes are appended", () => {
    const className = getCalendarPopoverClassName("left-0 custom-shadow");

    expect(className).toContain("absolute");
    expect(className).toContain("rounded-[24px]");
    expect(className).toContain("border-brand-gray/80");
    expect(className).toContain("left-0");
    expect(className).toContain("custom-shadow");
  });
});
