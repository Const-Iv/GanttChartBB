import { describe, expect, it } from "vitest";

import { pinTasksToCurrentSchedule, pinTasksToOwnStartDates } from "@/lib/gantt/taskChainMove";
import { calculateSchedule } from "@/lib/schedule/calculateSchedule";
import { formatProjectDateKey } from "@/lib/schedule/projectTimeZone";
import type { Task } from "@/lib/types";

const buildTask = (overrides: Partial<Task>): Task => ({
  id: "task",
  name: "Task",
  startDate: new Date("2026-05-14T00:00:00"),
  duration: 1,
  dependencies: [],
  status: "todo",
  groupId: "group",
  parentId: null,
  isParent: false,
  isCollapsed: false,
  level: 0,
  order: 0,
  constraintType: "ASAP",
  constraintDate: null,
  progress: 0,
  breakDates: [],
  manualWorkingDates: [],
  ...overrides,
});

describe("pinTasksToCurrentSchedule", () => {
  it("pins selected successors to their current scheduled dates", () => {
    const successor = buildTask({
      id: "successor",
      name: "Prototype sign-off",
      startDate: new Date("2026-05-15T00:00:00"),
    });
    const scheduledSuccessor = {
      ...successor,
      startDate: new Date("2026-05-18T00:00:00"),
      duration: 2,
      breakDates: ["2026-05-19"],
      manualWorkingDates: ["2026-05-16"],
    };

    const [pinned] = pinTasksToCurrentSchedule(
      [successor],
      new Set(["successor"]),
      [scheduledSuccessor]
    );

    expect(pinned.startDate).toEqual(new Date("2026-05-18T00:00:00"));
    expect(pinned.duration).toBe(2);
    expect(pinned.breakDates).toEqual(["2026-05-19"]);
    expect(pinned.manualWorkingDates).toEqual(["2026-05-16"]);
    expect(pinned.constraintType).toBe("MSO");
    expect(pinned.constraintDate).toEqual(new Date("2026-05-18T00:00:00"));
  });

  it("prevents automatic successor movement after choosing only one task", () => {
    const predecessor = buildTask({
      id: "predecessor",
      name: "Motion storyboard",
      startDate: new Date("2026-05-14T00:00:00"),
      duration: 2,
    });
    const successor = buildTask({
      id: "successor",
      name: "Prototype sign-off",
      startDate: new Date("2026-05-15T00:00:00"),
      dependencies: [{ predecessorId: "predecessor", type: "FS", lag: 0 }],
    });
    const pinned = pinTasksToCurrentSchedule(
      [predecessor, successor],
      new Set(["successor"]),
      [predecessor, successor]
    );
    const movedPredecessor = {
      ...pinned[0],
      startDate: new Date("2026-05-18T00:00:00"),
      constraintType: "MSO" as const,
      constraintDate: new Date("2026-05-18T00:00:00"),
    };

    const scheduled = calculateSchedule([movedPredecessor, pinned[1]], new Date("2026-05-14T00:00:00"));
    const scheduledSuccessor = scheduled.find(task => task.id === "successor");

    expect(scheduledSuccessor && formatProjectDateKey(scheduledSuccessor.startDate)).toBe("2026-05-15");
  });
});

describe("pinTasksToOwnStartDates", () => {
  it("pins successors without rewriting their existing load shape", () => {
    const successor = buildTask({
      id: "successor",
      name: "Backend stream",
      startDate: new Date("2026-05-15T00:00:00"),
      duration: 5,
      breakDates: ["2026-05-16"],
      manualWorkingDates: ["2026-05-17"],
      segments: [
        {
          id: "segment-successor-1",
          startDate: new Date("2026-05-15T00:00:00"),
          duration: 5,
          status: "todo",
        },
      ],
    });

    const [pinned] = pinTasksToOwnStartDates([successor], new Set(["successor"]));

    expect(pinned.startDate).toEqual(successor.startDate);
    expect(pinned.duration).toBe(successor.duration);
    expect(pinned.breakDates).toEqual(successor.breakDates);
    expect(pinned.manualWorkingDates).toEqual(successor.manualWorkingDates);
    expect(pinned.segments).toEqual(successor.segments);
    expect(pinned.constraintType).toBe("MSO");
    expect(pinned.constraintDate).toEqual(successor.startDate);
  });
});
