import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  CALENDAR_POPOVER_LAYER_CLASS,
  DEFAULT_CALENDAR_POPOVER_Z_INDEX,
  default as CalendarPopover,
  getCalendarPopoverClassName,
  getCalendarPopoverPositionForRect,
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

    expect(className).toContain("fixed");
    expect(className).toContain("max-h-[calc(100vh-24px)]");
    expect(className).toContain("overflow-y-auto");
    expect(className).toContain("rounded-[24px]");
    expect(className).toContain("border-brand-gray/80");
    expect(className).toContain("left-0");
    expect(className).toContain("custom-shadow");
  });

  it("anchors the shared calendar inside the viewport near right-side drawers", () => {
    const position = getCalendarPopoverPositionForRect(
      { bottom: 380, left: 1880 },
      { height: 900, width: 2048 },
      8
    );

    expect(position.left).toBe(1524);
    expect(position.top).toBe(328);
  });

  it("renders shared data hooks for portal and day selection", () => {
    const markup = renderToStaticMarkup(
      React.createElement(CalendarPopover, {
        calendarDate: new Date(2026, 3, 1),
        rows: [{ label: "", cells: [1, 2, 3, 4, 5, 6, 7] }],
        selectedDate: new Date(2026, 3, 2),
        onPrevMonth: () => undefined,
        onNextMonth: () => undefined,
        onSelectDate: () => undefined,
        dayKeyPrefix: "calendar-test",
      })
    );

    expect(markup).toContain('data-calendar-popover="true"');
    expect(markup).toContain('data-calendar-month-key="2026-04"');
    expect(markup).toContain('data-calendar-nav="prev"');
    expect(markup).toContain('data-calendar-nav="next"');
    expect(markup).toContain('data-calendar-day-key="2026-04-01"');
  });
});
