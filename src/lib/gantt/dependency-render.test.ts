import { describe, expect, it } from "vitest";

import { buildDependencyPath } from "@/lib/gantt/dependency-render";
import type { Task } from "@/lib/types";

const date = (value: string) => new Date(`${value}T00:00:00`);

const createTask = (id: string, groupId: string): Task => ({
  id,
  name: id,
  startDate: date("2026-02-23"),
  duration: 1,
  dependencies: [],
  status: "todo",
  groupId,
  parentId: null,
  isParent: false,
  isCollapsed: false,
  level: 0,
  order: 0,
  progress: 0,
});

describe("gantt/dependency-render", () => {
  it("builds dependency path inside one group from last->first segment anchors", () => {
    const path = buildDependencyPath({
      fromTask: createTask("t1", "group-1"),
      toTask: createTask("t2", "group-1"),
      fromY: 100,
      toY: 220,
      barHeight: 24,
      fromSegments: [{ left: 100, width: 80 }],
      toSegments: [{ left: 320, width: 60 }],
      fromFallbackRight: 180,
      toFallbackLeft: 320,
    });

    expect(path).toBe("M 180 112 L 250 112 L 250 208 L 320 208");
  });

  it("skips cross-group dependency lines", () => {
    const path = buildDependencyPath({
      fromTask: createTask("t1", "group-1"),
      toTask: createTask("t2", "group-2"),
      fromY: 100,
      toY: 220,
      barHeight: 24,
      fromSegments: [{ left: 100, width: 80 }],
      toSegments: [{ left: 320, width: 60 }],
      fromFallbackRight: 180,
      toFallbackLeft: 320,
    });

    expect(path).toBeNull();
  });

  it("uses last predecessor segment and first successor segment when multiple segments exist", () => {
    const path = buildDependencyPath({
      fromTask: createTask("t1", "group-1"),
      toTask: createTask("t2", "group-1"),
      fromY: 80,
      toY: 200,
      barHeight: 24,
      fromSegments: [
        { left: 10, width: 30 },
        { left: 60, width: 40 },
      ],
      toSegments: [
        { left: 220, width: 40 },
        { left: 400, width: 40 },
      ],
      fromFallbackRight: 999,
      toFallbackLeft: 999,
    });

    expect(path).toBe("M 100 92 L 160 92 L 160 188 L 220 188");
  });

  it("falls back to task bounds when render segments are absent", () => {
    const path = buildDependencyPath({
      fromTask: createTask("t1", "group-1"),
      toTask: createTask("t2", "group-1"),
      fromY: 100,
      toY: 180,
      barHeight: 24,
      fromSegments: [],
      toSegments: [],
      fromFallbackRight: 150,
      toFallbackLeft: 260,
    });

    expect(path).toBe("M 150 112 L 205 112 L 205 168 L 260 168");
  });

  it("builds deterministic detour when successor starts left from predecessor end", () => {
    const path = buildDependencyPath({
      fromTask: createTask("t1", "group-1"),
      toTask: createTask("t2", "group-1"),
      fromY: 100,
      toY: 200,
      barHeight: 24,
      fromSegments: [{ left: 300, width: 40 }],
      toSegments: [{ left: 200, width: 30 }],
      fromFallbackRight: 340,
      toFallbackLeft: 200,
    });

    expect(path).toBe("M 340 112 L 364 112 L 364 150 L 200 150 L 200 188");
  });
});
