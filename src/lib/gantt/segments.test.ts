import { describe, expect, it } from "vitest";

import type { TaskSegment } from "@/lib/types";
import {
  buildSegmentsAfterMove,
  buildSegmentsAfterSplitShift,
  calculateTaskProgressFromSegments,
  distributeSegmentStatusesByProgress,
  mergeOverlappingSegmentsFromIndex,
  mergeTwoSegments,
} from "@/lib/gantt/segments";

const date = (value: string) => new Date(`${value}T00:00:00`);
const dateKey = (value: Date) => {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const createSegment = (
  id: string,
  startDate: string,
  duration: number,
  status: TaskSegment["status"]
): TaskSegment => ({
  id,
  startDate: date(startDate),
  duration,
  status,
});

describe("gantt/segments", () => {
  it("calculates task progress from segment statuses (0/50/100 weighted by duration)", () => {
    const segments: TaskSegment[] = [
      createSegment("s1", "2026-02-16", 2, "done"),
      createSegment("s2", "2026-02-18", 2, "in-progress"),
      createSegment("s3", "2026-02-20", 2, "todo"),
    ];

    expect(calculateTaskProgressFromSegments(segments)).toBe(50);
  });

  it("distributes statuses left-to-right from manual progress", () => {
    const segments: TaskSegment[] = [
      createSegment("s1", "2026-02-16", 2, "todo"),
      createSegment("s2", "2026-02-18", 2, "todo"),
      createSegment("s3", "2026-02-20", 2, "todo"),
    ];

    const mapped = distributeSegmentStatusesByProgress(segments, 50);
    expect(mapped.map((segment) => segment.status)).toEqual(["done", "in-progress", "todo"]);
  });

  it("auto-shifts moved segment after previous segment when overlap occurs", () => {
    const segments: TaskSegment[] = [
      createSegment("s1", "2026-02-16", 2, "todo"),
      createSegment("s2", "2026-02-20", 2, "todo"),
    ];

    const moved = buildSegmentsAfterMove({
      manualWorkingDates: [],
      segments,
      movedIndex: 1,
      proposedStartDate: date("2026-02-17"),
      allowWeekend: false,
    });

    expect(dateKey(moved.segments[1].startDate)).toBe("2026-02-18");
  });

  it("keeps weekend move only when allowWeekend=true", () => {
    const segments: TaskSegment[] = [createSegment("s1", "2026-02-16", 1, "todo")];

    const disallow = buildSegmentsAfterMove({
      manualWorkingDates: [],
      segments,
      movedIndex: 0,
      proposedStartDate: date("2026-02-21"),
      allowWeekend: false,
    });

    const allow = buildSegmentsAfterMove({
      manualWorkingDates: [],
      segments,
      movedIndex: 0,
      proposedStartDate: date("2026-02-21"),
      allowWeekend: true,
    });

    expect(dateKey(disallow.segments[0].startDate)).toBe("2026-02-23");
    expect(dateKey(allow.segments[0].startDate)).toBe("2026-02-21");
  });

  it("inherits status for left split part and sets right part to todo", () => {
    const segments: TaskSegment[] = [createSegment("s1", "2026-02-16", 4, "done")];

    const split = buildSegmentsAfterSplitShift({
      taskId: "task-1",
      manualWorkingDates: [],
      segments,
      segmentIndex: 0,
      splitOffset: 2,
      offsetDays: 2,
      allowWeekend: false,
      createSegmentUid: () => "new-segment",
    });

    expect(split).not.toBeNull();
    expect(split?.segments[0].status).toBe("done");
    expect(split?.segments[1].status).toBe("todo");
  });

  it("merges status to done only when all merged segments are done", () => {
    const allDone = mergeTwoSegments(
      createSegment("a", "2026-02-16", 2, "done"),
      createSegment("b", "2026-02-17", 2, "done"),
      []
    );
    expect(allDone.status).toBe("done");

    const mixed = mergeTwoSegments(
      createSegment("a", "2026-02-16", 2, "done"),
      createSegment("b", "2026-02-17", 2, "todo"),
      []
    );
    expect(mixed.status).toBe("todo");
  });

  it("cascades merge for chain overlaps", () => {
    const segments: TaskSegment[] = [
      createSegment("s1", "2026-02-16", 2, "done"),
      createSegment("s2", "2026-02-17", 2, "todo"),
      createSegment("s3", "2026-02-18", 2, "done"),
    ];

    const merged = mergeOverlappingSegmentsFromIndex(segments, 0, []);
    expect(merged).toHaveLength(1);
    expect(merged[0].status).toBe("todo");
  });
});
