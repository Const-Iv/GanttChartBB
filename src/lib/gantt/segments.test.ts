import { describe, expect, it } from "vitest";

import type { TaskSegment } from "@/lib/types";
import {
  appendTaskSegment,
  buildSegmentsAfterDurationChange,
  buildTaskScheduleFromSegments,
  buildSegmentsAfterMove,
  buildSegmentsAfterSplitShift,
  calculateTaskProgressFromSegments,
  deriveSegmentEditStartConstraint,
  distributeSegmentMetricTotalByDuration,
  distributeSegmentStatusesByProgress,
  mergeOverlappingSegmentsFromIndex,
  mergeTwoSegments,
  rebalanceSegmentMetricTotal,
  normalizeTaskSegments,
  removeTaskSegment,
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
  status: TaskSegment["status"],
  extras?: Partial<Pick<TaskSegment, "loadHours" | "unitCount">>
): TaskSegment => ({
  id,
  startDate: date(startDate),
  duration,
  status,
  ...extras,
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

  it("pins manual-start constraint when segment edit changes task start", () => {
    const nextConstraint = deriveSegmentEditStartConstraint(
      {
        startDate: date("2026-02-16"),
        constraintType: "ASAP",
        constraintDate: null,
      },
      date("2026-02-18")
    );

    expect(nextConstraint.constraintType).toBe("MSO");
    expect(dateKey(nextConstraint.constraintDate ?? new Date())).toBe("2026-02-18");
  });

  it("preserves existing constraint when segment edit keeps task start", () => {
    const nextConstraint = deriveSegmentEditStartConstraint(
      {
        startDate: date("2026-02-16"),
        constraintType: "SNET",
        constraintDate: date("2026-02-16"),
      },
      date("2026-02-16")
    );

    expect(nextConstraint.constraintType).toBe("SNET");
    expect(dateKey(nextConstraint.constraintDate ?? new Date())).toBe("2026-02-16");
  });

  it("pushes following segments forward when duration grows into their start", () => {
    const next = buildSegmentsAfterDurationChange({
      manualWorkingDates: [],
      segments: [
        createSegment("s1", "2026-02-16", 2, "todo"),
        createSegment("s2", "2026-02-18", 1, "todo"),
        createSegment("s3", "2026-02-19", 1, "todo"),
      ],
      segmentIndex: 0,
      proposedDuration: 4,
    });

    expect(dateKey(next[0].startDate)).toBe("2026-02-16");
    expect(next[0].duration).toBe(4);
    expect(dateKey(next[1].startDate)).toBe("2026-02-20");
    expect(dateKey(next[2].startDate)).toBe("2026-02-23");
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

  it("keeps loadHours and unitCount in normalizeTaskSegments", () => {
    const normalized = normalizeTaskSegments(
      "task-1",
      [createSegment("s1", "2026-02-16", 2, "todo", { loadHours: 8.16, unitCount: 3.44 })],
      (_taskId, index) => `segment-${index + 1}`
    );
    expect(normalized[0].loadHours).toBe(8.2);
    expect(normalized[0].unitCount).toBe(3.4);
  });

  it("splits loadHours and unitCount proportionally by duration", () => {
    const split = buildSegmentsAfterSplitShift({
      taskId: "task-1",
      manualWorkingDates: [],
      segments: [createSegment("s1", "2026-02-16", 4, "todo", { loadHours: 10, unitCount: 6 })],
      segmentIndex: 0,
      splitOffset: 2,
      offsetDays: 1,
      allowWeekend: false,
      createSegmentUid: () => "s2",
    });
    expect(split).not.toBeNull();
    expect(split?.segments[0].loadHours).toBe(5);
    expect(split?.segments[1].loadHours).toBe(5);
    expect(split?.segments[0].unitCount).toBe(3);
    expect(split?.segments[1].unitCount).toBe(3);
  });

  it("sums loadHours and unitCount when segments are merged", () => {
    const merged = mergeTwoSegments(
      createSegment("s1", "2026-02-16", 2, "todo", { loadHours: 4.5, unitCount: 2 }),
      createSegment("s2", "2026-02-18", 3, "done", { loadHours: 3, unitCount: 1.5 }),
      []
    );
    expect(merged.loadHours).toBe(7.5);
    expect(merged.unitCount).toBe(3.5);
  });

  it("appends a new segment after the last working day and preserves explicit metrics", () => {
    const next = appendTaskSegment({
      taskId: "task-1",
      segments: [createSegment("s1", "2026-02-20", 1, "todo", { loadHours: 8, unitCount: 5 })],
      manualWorkingDates: [],
      createSegmentUid: () => "s2",
    });

    expect(next).toHaveLength(2);
    expect(next[0].loadHours).toBe(8);
    expect(next[0].unitCount).toBe(5);
    expect(next[1]).toMatchObject({
      id: "s2",
      duration: 1,
      status: "todo",
      loadHours: undefined,
      unitCount: undefined,
    });
    expect(dateKey(next[1].startDate)).toBe("2026-02-23");
  });

  it("builds a canonical schedule from appended segments without drift", () => {
    const next = appendTaskSegment({
      taskId: "task-1",
      segments: [createSegment("s1", "2026-02-20", 1, "todo", { loadHours: 8, unitCount: 5 })],
      manualWorkingDates: [],
      createSegmentUid: () => "s2",
    });

    const schedule = buildTaskScheduleFromSegments(next, []);

    expect(dateKey(schedule.startDate)).toBe("2026-02-20");
    expect(schedule.duration).toBe(2);
    expect(schedule.breakDates).toEqual([]);
    expect(schedule.manualWorkingDates).toEqual([]);
    expect(schedule.segments).toHaveLength(2);
    expect(dateKey(schedule.segments[1].startDate)).toBe("2026-02-23");
  });

  it("rebalances explicit loadHours proportionally when task total changes", () => {
    const next = rebalanceSegmentMetricTotal(
      [
        createSegment("s1", "2026-02-16", 1, "todo", { loadHours: 8 }),
        createSegment("s2", "2026-02-17", 1, "todo", { loadHours: 4 }),
      ],
      "loadHours",
      10
    );

    expect(next.map((segment) => segment.loadHours)).toEqual([6.7, 3.3]);
  });

  it("falls back to segment duration when an explicit metric profile is zeroed out", () => {
    const next = rebalanceSegmentMetricTotal(
      [
        createSegment("s1", "2026-02-16", 1, "todo", { loadHours: 0 }),
        createSegment("s2", "2026-02-17", 3, "todo", { loadHours: 0 }),
      ],
      "loadHours",
      8
    );

    expect(next.map((segment) => segment.loadHours)).toEqual([2, 6]);
  });

  it("clears explicit segment metric when task total becomes zero", () => {
    const next = rebalanceSegmentMetricTotal(
      [
        createSegment("s1", "2026-02-16", 1, "todo", { unitCount: 3 }),
        createSegment("s2", "2026-02-17", 1, "todo", { unitCount: 1 }),
      ],
      "unitCount",
      0
    );

    expect(next.map((segment) => segment.unitCount)).toEqual([undefined, undefined]);
  });

  it("force-distributes a metric across all segments by duration", () => {
    const next = distributeSegmentMetricTotalByDuration(
      [
        createSegment("s1", "2026-02-16", 1, "todo", { loadHours: 1.5 }),
        createSegment("s2", "2026-02-17", 1, "todo", { loadHours: 1.5 }),
        createSegment("s3", "2026-02-18", 1, "todo"),
      ],
      "loadHours",
      3
    );

    expect(next.map((segment) => segment.loadHours)).toEqual([1, 1, 1]);
  });

  it("removes a segment by index but keeps at least one segment", () => {
    const removed = removeTaskSegment(
      [
        createSegment("s1", "2026-02-16", 1, "todo"),
        createSegment("s2", "2026-02-17", 1, "todo"),
        createSegment("s3", "2026-02-18", 1, "todo"),
      ],
      1
    );

    expect(removed.map((segment) => segment.id)).toEqual(["s1", "s3"]);

    const unchangedSingle = removeTaskSegment([createSegment("s1", "2026-02-16", 1, "todo")], 0);
    expect(unchangedSingle).toHaveLength(1);
  });
});
