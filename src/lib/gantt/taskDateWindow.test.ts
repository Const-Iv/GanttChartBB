import { describe, expect, it } from "vitest";

import {
  buildTaskSummaryDateWindow,
  getTaskDateWindowCalendarDays,
} from "@/lib/gantt/taskDateWindow";
import { formatDateKey } from "@/lib/schedule/dates";
import type { Task } from "@/lib/types";

const date = (value: string) => new Date(`${value}T00:00:00`);

const createTask = (params: {
  id: string;
  groupId: string;
  startDate: string;
  duration: number;
  breakDates?: string[];
  manualWorkingDates?: string[];
}): Task => ({
  id: params.id,
  name: params.id,
  startDate: date(params.startDate),
  duration: params.duration,
  dependencies: [],
  status: "todo",
  groupId: params.groupId,
  parentId: null,
  isParent: false,
  isCollapsed: false,
  level: 0,
  order: 0,
  progress: 0,
  breakDates: params.breakDates ?? [],
  manualWorkingDates: params.manualWorkingDates ?? [],
});

describe("gantt/taskDateWindow", () => {
  it("builds a continuous calendar window across task gaps", () => {
    const window = buildTaskSummaryDateWindow([
      createTask({ id: "first", groupId: "group-1", startDate: "2026-04-01", duration: 2 }),
      createTask({ id: "second", groupId: "group-1", startDate: "2026-04-08", duration: 1 }),
    ]);

    expect(window ? formatDateKey(window.start) : null).toBe("2026-04-01");
    expect(window ? formatDateKey(window.finish) : null).toBe("2026-04-08");
    expect(window ? getTaskDateWindowCalendarDays(window) : 0).toBe(8);
  });

  it("uses the aligned fallback day for zero-duration milestones", () => {
    const window = buildTaskSummaryDateWindow([
      createTask({ id: "milestone", groupId: "group-1", startDate: "2026-04-04", duration: 0 }),
    ]);

    expect(window ? formatDateKey(window.start) : null).toBe("2026-04-06");
    expect(window ? formatDateKey(window.finish) : null).toBe("2026-04-06");
    expect(window ? getTaskDateWindowCalendarDays(window) : 0).toBe(1);
  });
});
