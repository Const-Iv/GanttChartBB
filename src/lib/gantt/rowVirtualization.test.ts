import { describe, expect, it } from "vitest";

import {
  buildGroupedGanttRowModel,
  computeGanttVirtualWindow,
  computeGroupedGanttVirtualGroups,
} from "@/lib/gantt/rowVirtualization";
import type { Group, Task } from "@/lib/types";

const task = (id: string, order: number, parentId: string | null = null): Task => ({
  id,
  name: id,
  startDate: new Date(Date.UTC(2026, 0, 5, 12)),
  duration: 1,
  dependencies: [],
  status: "todo",
  groupId: "group-1",
  parentId,
  isParent: parentId === null && id === "root-1",
  isCollapsed: false,
  level: parentId ? 1 : 0,
  order,
  progress: 0,
});

describe("Gantt row virtualization", () => {
  it("keeps exact spacer height at top, middle and end", () => {
    expect(computeGanttVirtualWindow({ rowCount: 1000, rowHeight: 52, scrollTop: 0, viewportHeight: 520, overscanRows: 2 }))
      .toMatchObject({ startIndex: 0, endIndex: 12, topSpacerHeight: 0, bottomSpacerHeight: 51376 });
    const middle = computeGanttVirtualWindow({ rowCount: 1000, rowHeight: 52, scrollTop: 26000, viewportHeight: 520, overscanRows: 2 });
    expect(middle.endIndex - middle.startIndex).toBe(14);
    expect(middle.topSpacerHeight + (middle.endIndex - middle.startIndex) * 52 + middle.bottomSpacerHeight)
      .toBe(middle.totalHeight);
    const end = computeGanttVirtualWindow({ rowCount: 1000, rowHeight: 52, scrollTop: 52000, viewportHeight: 520, overscanRows: 2 });
    expect(end.endIndex).toBe(1000);
    expect(end.bottomSpacerHeight).toBe(0);
  });

  it("flattens expanded hierarchy without changing task order", () => {
    const groups: Group[] = [{ id: "group-1", name: "Group", color: "#000", isCollapsed: false, order: 0 }];
    const rootOne = task("root-1", 0);
    const childOne = task("child-1", 0, "root-1");
    const childTwo = task("child-2", 1, "root-1");
    const rootTwo = task("root-2", 1);
    const model = buildGroupedGanttRowModel({
      groups,
      rootTasksByGroupId: new Map([["group-1", [rootOne, rootTwo]]]),
      childrenByParentId: new Map([["root-1", [childOne, childTwo]]]),
      rowHeight: 52,
      groupHeaderHeight: 40,
      groupTailHeight: 8,
    });

    expect(model.groups[0].rows.map((row) => row.id)).toEqual(["root-1", "child-1", "child-2", "root-2"]);
    expect(model.totalHeight).toBe(256);
    expect(model.rowIndexByTaskId.get("child-2")).toBe(2);

    const viewport = computeGroupedGanttVirtualGroups({
      model,
      rowHeight: 52,
      scrollTop: 130,
      viewportHeight: 52,
      overscanRows: 0,
    }).get("group-1");
    expect(viewport?.rows.map((row) => row.id)).toEqual(["child-1", "child-2"]);
    expect((viewport?.topSpacerHeight ?? 0) + (viewport?.rows.length ?? 0) * 52 + (viewport?.bottomSpacerHeight ?? 0))
      .toBe(208);
  });
});
