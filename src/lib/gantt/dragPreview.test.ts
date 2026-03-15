import { describe, expect, it } from "vitest";

import type { TaskSegment } from "@/lib/types";
import {
  applyPreviewSegments,
  selectDropPreview,
  type ActiveGanttDragPreview,
  type GanttDragPreview,
} from "@/lib/gantt/dragPreview";

const createPreview = (overrides: Partial<GanttDragPreview> = {}): GanttDragPreview => ({
  startDate: overrides.startDate ?? new Date("2026-03-06T00:00:00.000Z"),
  duration: overrides.duration ?? 2,
  breakDates: overrides.breakDates ?? [],
  manualWorkingDates: overrides.manualWorkingDates ?? [],
  segments: overrides.segments,
});

const createLivePreview = (
  taskId: string,
  overrides: Partial<GanttDragPreview> = {}
): ActiveGanttDragPreview => ({
  taskId,
  ...createPreview(overrides),
});

const createSegment = (id: string, startDate: string, duration: number): TaskSegment => ({
  id,
  startDate: new Date(`${startDate}T00:00:00.000Z`),
  duration,
  status: "todo",
});

const toDateKey = (value: Date) => {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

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

  it("builds preview schedule from explicit segments and keeps the gap", () => {
    const result = applyPreviewSegments(
      createPreview({
        manualWorkingDates: [],
      }),
      [createSegment("seg-1", "2026-03-10", 2), createSegment("seg-2", "2026-03-13", 1)]
    );

    expect(toDateKey(result.startDate)).toBe("2026-03-10");
    expect(result.duration).toBe(3);
    expect(result.breakDates).toEqual(["2026-03-12"]);
    expect(result.segments?.map((segment) => segment.id)).toEqual(["seg-1", "seg-2"]);
  });

  it("clones preview segments when selecting live move preview", () => {
    const computedPreview = createPreview({
      startDate: new Date("2026-03-09T00:00:00.000Z"),
      segments: [createSegment("computed", "2026-03-09", 1)],
    });
    const livePreview = createLivePreview("task-1", {
      startDate: new Date("2026-03-10T00:00:00.000Z"),
      segments: [createSegment("live", "2026-03-10", 2)],
    });

    const result = selectDropPreview({
      mode: "move",
      taskId: "task-1",
      moved: true,
      computedPreview,
      livePreview,
    });

    expect(result.segments?.[0].id).toBe("live");
    expect(result.segments).not.toBe(livePreview.segments);
    expect(result.segments?.[0]).not.toBe(livePreview.segments?.[0]);
  });
});
