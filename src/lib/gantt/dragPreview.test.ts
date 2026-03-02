import { describe, expect, it } from "vitest";

import { selectDropPreview, type ActiveGanttDragPreview, type GanttDragPreview } from "@/lib/gantt/dragPreview";

const createPreview = (overrides: Partial<GanttDragPreview> = {}): GanttDragPreview => ({
  startDate: overrides.startDate ?? new Date("2026-03-06T00:00:00.000Z"),
  duration: overrides.duration ?? 2,
  breakDates: overrides.breakDates ?? [],
  manualWorkingDates: overrides.manualWorkingDates ?? [],
});

const createLivePreview = (
  taskId: string,
  overrides: Partial<GanttDragPreview> = {}
): ActiveGanttDragPreview => ({
  taskId,
  ...createPreview(overrides),
});

describe("selectDropPreview", () => {
  it("prefers live preview for moved task in move mode", () => {
    const computedPreview = createPreview({
      startDate: new Date("2026-03-09T00:00:00.000Z"),
      manualWorkingDates: [],
    });
    const livePreview = createLivePreview("task-1", {
      startDate: new Date("2026-03-08T00:00:00.000Z"),
      manualWorkingDates: ["2026-03-08"],
    });

    const result = selectDropPreview({
      mode: "move",
      taskId: "task-1",
      moved: true,
      computedPreview,
      livePreview,
    });

    expect(result.startDate.toISOString()).toBe("2026-03-08T00:00:00.000Z");
    expect(result.manualWorkingDates).toEqual(["2026-03-08"]);
  });

  it("uses computed preview when drag is treated as click", () => {
    const computedPreview = createPreview({
      startDate: new Date("2026-03-09T00:00:00.000Z"),
    });
    const livePreview = createLivePreview("task-1", {
      startDate: new Date("2026-03-08T00:00:00.000Z"),
    });

    const result = selectDropPreview({
      mode: "move",
      taskId: "task-1",
      moved: false,
      computedPreview,
      livePreview,
    });

    expect(result.startDate.toISOString()).toBe("2026-03-09T00:00:00.000Z");
  });

  it("uses computed preview for resize modes", () => {
    const computedPreview = createPreview({
      duration: 5,
    });
    const livePreview = createLivePreview("task-1", {
      duration: 2,
    });

    const result = selectDropPreview({
      mode: "resize-start",
      taskId: "task-1",
      moved: true,
      computedPreview,
      livePreview,
    });

    expect(result.duration).toBe(5);
  });
});
