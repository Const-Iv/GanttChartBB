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

    expect(path).toBe("M 180 112 L 242 112 Q 250 112 250 120 L 250 200 Q 250 208 258 208 L 320 208");
  });

  it("skips cross-group dependency lines", () => {
    const anchors = resolveDependencyAnchors({
      fromGroupId: "group-1",
      toGroupId: "group-2",
      fromY: 100,
      toY: 220,
      fromSegments: [{ left: 100, width: 80 }],
      toSegments: [{ left: 320, width: 60 }],
      fromFallbackRight: 180,
      toFallbackLeft: 320,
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
      fromFallbackRight: 999,
      toFallbackLeft: 999,
    });

    expect(anchors).toEqual({
      start: { x: 100, y: 80 },
      end: { x: 220, y: 188 },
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
      fromFallbackRight: 150,
      toFallbackLeft: 260,
    });

    expect(anchors).toEqual({
      start: { x: 150, y: 100 },
      end: { x: 260, y: 168 },
    });
  });

  it("builds deterministic detour when successor starts left from predecessor end", () => {
    const path = buildDependencyPath({
      fromGroupId: "group-1",
      toGroupId: "group-1",
      start: { x: 340, y: 112 },
      end: { x: 200, y: 188 },
    });

    expect(path).toBe("M 340 112 L 360 112 Q 368 112 368 120 L 368 180 Q 368 188 360 188 L 200 188");
  });
});
