import { describe, expect, it } from "vitest";

import { buildDependencyPath, resolveDependencyAnchors } from "@/lib/gantt/dependency-render";

describe("gantt/dependency-render", () => {
  it("builds a rounded forward path inside one group", () => {
    const path = buildDependencyPath({
      fromGroupId: "group-1",
      toGroupId: "group-1",
      start: { x: 180, y: 112 },
      end: { x: 320, y: 208 },
    });

    expect(path).toBe("M 180 112 L 180 200 Q 180 208 188 208 L 320 208");
  });

  it("skips cross-group dependency lines", () => {
    const anchors = resolveDependencyAnchors({
      fromGroupId: "group-1",
      toGroupId: "group-2",
      fromY: 100,
      toY: 220,
      fromSegments: [{ left: 100, width: 80 }],
      toSegments: [{ left: 320, width: 60 }],
      fromFallbackLeft: 100,
      fromFallbackRight: 180,
      toFallbackLeft: 320,
      toFallbackRight: 380,
      barHeight: 24,
    });

    expect(anchors).toBeNull();
  });

  it("uses last predecessor segment and first successor segment when multiple segments exist", () => {
    const anchors = resolveDependencyAnchors({
      fromGroupId: "group-1",
      toGroupId: "group-1",
      fromY: 80,
      toY: 188,
      fromSegments: [
        { left: 10, width: 30 },
        { left: 60, width: 40 },
      ],
      toSegments: [
        { left: 220, width: 40 },
        { left: 400, width: 40 },
      ],
      fromFallbackLeft: 10,
      fromFallbackRight: 999,
      toFallbackLeft: 999,
      toFallbackRight: 440,
      barHeight: 24,
    });

    expect(anchors).toEqual({
      start: { x: 80, y: 92 },
      end: { x: 220, y: 188 },
      routeKind: "orthogonal",
    });
  });

  it("falls back to task bounds when render segments are absent", () => {
    const anchors = resolveDependencyAnchors({
      fromGroupId: "group-1",
      toGroupId: "group-1",
      fromY: 100,
      toY: 168,
      fromSegments: [],
      toSegments: [],
      fromFallbackLeft: 90,
      fromFallbackRight: 150,
      toFallbackLeft: 260,
      toFallbackRight: 320,
      barHeight: 24,
    });

    expect(anchors).toEqual({
      start: { x: 120, y: 112 },
      end: { x: 260, y: 168 },
      routeKind: "orthogonal",
    });
  });

  it("builds deterministic detour when successor starts left from predecessor end", () => {
    const path = buildDependencyPath({
      fromGroupId: "group-1",
      toGroupId: "group-1",
      start: { x: 340, y: 112 },
      end: { x: 200, y: 188 },
    });

    expect(path).toBe("M 340 112 L 340 132 Q 340 140 348 140 L 360 140 Q 368 140 368 148 L 368 180 Q 368 188 360 188 L 200 188");
  });

  it("builds a downward hook from the task bottom center when successor starts shortly after predecessor", () => {
    const path = buildDependencyPath({
      fromGroupId: "group-1",
      toGroupId: "group-1",
      start: { x: 180, y: 112 },
      end: { x: 204, y: 188 },
    });

    expect(path).toBe("M 180 112 L 180 180 Q 180 188 188 188 L 204 188");
  });

  it("keeps a straight downward route when successor starts at the same x position", () => {
    const path = buildDependencyPath({
      fromGroupId: "group-1",
      toGroupId: "group-1",
      start: { x: 180, y: 112 },
      end: { x: 180, y: 188 },
    });

    expect(path).toBe("M 180 112 L 180 188");
  });

  it("uses a vertical route when stacked tasks overlap on the x-axis", () => {
    const anchors = resolveDependencyAnchors({
      fromGroupId: "group-1",
      toGroupId: "group-1",
      fromY: 100,
      toY: 180,
      fromSegments: [{ left: 180, width: 120 }],
      toSegments: [{ left: 180, width: 120 }],
      fromFallbackLeft: 180,
      fromFallbackRight: 300,
      toFallbackLeft: 180,
      toFallbackRight: 300,
      barHeight: 24,
    });

    expect(anchors).toEqual({
      start: { x: 240, y: 112 },
      end: { x: 240, y: 168 },
      routeKind: "vertical",
    });

    const path = buildDependencyPath({
      fromGroupId: "group-1",
      toGroupId: "group-1",
      start: anchors!.start,
      end: anchors!.end,
      style: { routeKind: anchors!.routeKind },
    });

    expect(path).toBe("M 240 112 L 240 168");
  });
});
