import { describe, expect, it } from "vitest";

import { buildGroupedDependencyOverlayLayout } from "@/lib/gantt/dependency-overlay-layout";

describe("gantt/dependency-overlay-layout", () => {
  it("maps only leaf rows and accounts for insert gaps between expanded parent branches", () => {
    const layout = buildGroupedDependencyOverlayLayout({
      groups: [{ id: "group-1", isCollapsed: false }],
      tasks: [
        {
          id: "epic-1",
          groupId: "group-1",
          parentId: null,
          order: 0,
          isParent: true,
          isCollapsed: false,
        },
        {
          id: "leaf-1",
          groupId: "group-1",
          parentId: "epic-1",
          order: 0,
          isParent: false,
          isCollapsed: false,
        },
        {
          id: "leaf-2",
          groupId: "group-1",
          parentId: "epic-1",
          order: 1,
          isParent: false,
          isCollapsed: false,
        },
        {
          id: "epic-2",
          groupId: "group-1",
          parentId: null,
          order: 1,
          isParent: true,
          isCollapsed: false,
        },
        {
          id: "leaf-3",
          groupId: "group-1",
          parentId: "epic-2",
          order: 0,
          isParent: false,
          isCollapsed: false,
        },
      ],
      rowHeight: 52,
      groupHeaderHeight: 40,
      insertLineHeight: 8,
    });

    expect(layout.leafTaskIds).toEqual(["leaf-1", "leaf-2", "leaf-3"]);
    expect(Array.from(layout.yPositionsByTaskId.entries())).toEqual([
      ["leaf-1", 118],
      ["leaf-2", 170],
      ["leaf-3", 282],
    ]);
    expect(layout.height).toBe(324);
  });

  it("skips collapsed groups and does not descend into collapsed parents", () => {
    const layout = buildGroupedDependencyOverlayLayout({
      groups: [
        { id: "group-1", isCollapsed: false },
        { id: "group-2", isCollapsed: true },
      ],
      tasks: [
        {
          id: "epic-1",
          groupId: "group-1",
          parentId: null,
          order: 0,
          isParent: true,
          isCollapsed: true,
        },
        {
          id: "leaf-hidden",
          groupId: "group-1",
          parentId: "epic-1",
          order: 0,
          isParent: false,
          isCollapsed: false,
        },
        {
          id: "leaf-collapsed-group",
          groupId: "group-2",
          parentId: null,
          order: 0,
          isParent: false,
          isCollapsed: false,
        },
      ],
      rowHeight: 52,
      groupHeaderHeight: 40,
      insertLineHeight: 8,
    });

    expect(layout.leafTaskIds).toEqual([]);
    expect(layout.yPositionsByTaskId.size).toBe(0);
    expect(layout.height).toBe(140);
  });
});
