import { describe, expect, it } from "vitest";

import { computeVisibleTimelineRange } from "@/lib/gantt/visibleTimelineRange";

describe("gantt/visibleTimelineRange", () => {
  it("does not collapse the rendered dates when the hidden timeline reports zero width", () => {
    expect(
      computeVisibleTimelineRange({
        totalColumns: 147,
        scrollLeft: 0,
        containerClientWidth: 0,
        stickyWidth: 304,
        columnWidth: 100,
      })
    ).toBeNull();
  });

  it("does not collapse the rendered dates when only the sticky task column is measurable", () => {
    expect(
      computeVisibleTimelineRange({
        totalColumns: 147,
        scrollLeft: 0,
        containerClientWidth: 304,
        stickyWidth: 304,
        columnWidth: 100,
      })
    ).toBeNull();
  });

  it("includes the visible timeline viewport plus overscan when the container is measurable", () => {
    expect(
      computeVisibleTimelineRange({
        totalColumns: 147,
        scrollLeft: 0,
        containerClientWidth: 1800,
        stickyWidth: 304,
        columnWidth: 100,
      })
    ).toEqual({ start: 0, end: 21 });
  });

  it("moves the rendered window with horizontal scroll", () => {
    expect(
      computeVisibleTimelineRange({
        totalColumns: 147,
        scrollLeft: 900,
        containerClientWidth: 1800,
        stickyWidth: 304,
        columnWidth: 100,
      })
    ).toEqual({ start: 3, end: 30 });
  });
});
