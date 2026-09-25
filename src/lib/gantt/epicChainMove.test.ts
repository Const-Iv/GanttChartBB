import { describe, expect, it } from "vitest";

import {
  collectDownstreamSuccessorIds,
  collectEpicLeafTaskIds,
  shiftTasksByCalendarDays,
} from "@/lib/gantt/epicChainMove";
import { formatDateKey } from "@/lib/schedule/dates";
import type { Task } from "@/lib/types";

const date = (value: string) => new Date(`${value}T00:00:00`);

const createTask = (overrides: Partial<Task> & Pick<Task, "id" | "name">): Task => {
  const { id, name, ...rest } = overrides;
  return {
    id,
    name,
    startDate: date("2026-05-04"),
    duration: 2,
    dependencies: [],
    status: "todo",
    groupId: "group-a",
    parentId: null,
    isParent: false,
    isCollapsed: false,
    level: 0,
    order: 0,
    progress: 0,
    breakDates: [],
    manualWorkingDates: [],
    ...rest,
  };
};

describe("gantt/epicChainMove", () => {
  it("collects only leaf descendants for an epic", () => {
    const tasks = [
      createTask({ id: "epic-a", name: "Epic A", isParent: true }),
      createTask({ id: "task-a1", name: "Task A1", parentId: "epic-a", level: 1 }),
      createTask({ id: "mid-a", name: "Nested A", parentId: "epic-a", isParent: true, level: 1 }),
      createTask({ id: "task-a2", name: "Task A2", parentId: "mid-a", level: 2 }),
      createTask({ id: "task-x", name: "Task X" }),
    ];

    expect([...collectEpicLeafTaskIds(tasks, "epic-a")].sort()).toEqual(["task-a1", "task-a2"]);
  });

  it("collects recursive downstream successors outside the moved epic", () => {
    const tasks = [
      createTask({ id: "epic-a", name: "Epic A", isParent: true }),
      createTask({ id: "task-a1", name: "Task A1", parentId: "epic-a", level: 1 }),
      createTask({
        id: "task-b1",
        name: "Task B1",
        parentId: "epic-b",
        level: 1,
        dependencies: [{ predecessorId: "task-a1", type: "FS", lag: 0 }],
      }),
      createTask({
        id: "task-c1",
        name: "Task C1",
        parentId: "epic-c",
        level: 1,
        dependencies: [{ predecessorId: "task-b1", type: "FS", lag: 0 }],
      }),
      createTask({
        id: "task-a2",
        name: "Task A2",
        parentId: "epic-a",
        level: 1,
        dependencies: [{ predecessorId: "task-c1", type: "FS", lag: 0 }],
      }),
    ];

    const epicLeafIds = collectEpicLeafTaskIds(tasks, "epic-a");

    expect([...collectDownstreamSuccessorIds(tasks, epicLeafIds, epicLeafIds)].sort()).toEqual([
      "task-b1",
      "task-c1",
    ]);
  });

  it("expands downstream parent epics into leaf tasks for chain moves", () => {
    const tasks = [
      createTask({ id: "epic-a", name: "Epic A", isParent: true }),
      createTask({ id: "task-a1", name: "Task A1", parentId: "epic-a", level: 1 }),
      createTask({
        id: "epic-b",
        name: "Epic B",
        isParent: true,
        dependencies: [{ predecessorId: "epic-a", type: "FS", lag: 0 }],
      }),
      createTask({ id: "task-b1", name: "Task B1", parentId: "epic-b", level: 1 }),
      createTask({
        id: "epic-c",
        name: "Epic C",
        isParent: true,
        dependencies: [{ predecessorId: "epic-b", type: "FS", lag: 0 }],
      }),
      createTask({ id: "task-c1", name: "Task C1", parentId: "epic-c", level: 1 }),
    ];

    const sourceTaskIds = new Set(["epic-a", ...collectEpicLeafTaskIds(tasks, "epic-a")]);

    expect([...collectDownstreamSuccessorIds(tasks, sourceTaskIds, sourceTaskIds)].sort()).toEqual([
      "epic-b",
      "epic-c",
      "task-b1",
      "task-c1",
    ]);
  });

  it("shifts task dates, constraints, breaks, and manual days by calendar delta", () => {
    const [shifted] = shiftTasksByCalendarDays(
      [
        createTask({
          id: "task-a1",
          name: "Task A1",
          startDate: date("2026-05-04"),
          constraintType: "MSO",
          constraintDate: date("2026-05-04"),
          breakDates: ["2026-05-05"],
          manualWorkingDates: ["2026-05-09"],
        }),
      ],
      new Set(["task-a1"]),
      3
    );

    expect(formatDateKey(shifted.startDate)).toBe("2026-05-07");
    expect(shifted.constraintDate ? formatDateKey(shifted.constraintDate) : null).toBe("2026-05-07");
    expect(shifted.breakDates).toEqual(["2026-05-08"]);
    expect(shifted.manualWorkingDates).toEqual(["2026-05-12"]);
  });

  it("moves pending segments while preserving completed dates and confirmed progress", () => {
    const [shifted] = shiftTasksByCalendarDays(
      [
        createTask({
          id: "task-a1",
          name: "Task A1",
          startDate: date("2026-05-04"),
          progress: 50,
          status: "in-progress",
          segments: [
            {
              id: "segment-a",
              startDate: date("2026-05-04"),
              duration: 2,
              status: "done",
            },
            {
              id: "segment-b",
              startDate: date("2026-05-08"),
              duration: 2,
              status: "todo",
            },
          ],
        }),
      ],
      new Set(["task-a1"]),
      3
    );

    expect(formatDateKey(shifted.startDate)).toBe("2026-05-04");
    expect(shifted.duration).toBe(4);
    expect(shifted.progress).toBe(50);
    expect(shifted.status).toBe("in-progress");
    expect(shifted.segments?.[0]?.startDate ? formatDateKey(shifted.segments[0].startDate) : null).toBe(
      "2026-05-04"
    );
    expect(formatDateKey(shifted.segments![1].startDate)).toBe("2026-05-11");
  });

  it("can pin shifted task starts for manual epic moves", () => {
    const [shifted] = shiftTasksByCalendarDays(
      [
        createTask({
          id: "task-a1",
          name: "Task A1",
          constraintType: "ASAP",
          constraintDate: null,
        }),
      ],
      new Set(["task-a1"]),
      4,
      { pinStart: true }
    );

    expect(shifted.constraintType).toBe("MSO");
    expect(shifted.constraintDate ? formatDateKey(shifted.constraintDate) : null).toBe("2026-05-08");
  });
});
