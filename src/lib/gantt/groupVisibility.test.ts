import { describe, expect, it } from "vitest";

import { buildRenderableGanttGroups } from "@/lib/gantt/groupVisibility";
import type { Group, Task } from "@/lib/types";

const buildGroup = (overrides: Partial<Group> = {}): Group => ({
  id: "group-1",
  name: "Group",
  color: "#FFD200",
  isCollapsed: false,
  order: 0,
  ...overrides,
});

const buildTask = (overrides: Partial<Task> = {}): Task => ({
  id: "task-1",
  name: "Task",
  startDate: new Date("2026-03-13T09:00:00"),
  duration: 1,
  dependencies: [],
  status: "todo",
  groupId: "group-1",
  parentId: null,
  isParent: false,
  isCollapsed: false,
  level: 0,
  order: 0,
  progress: 0,
  ...overrides,
});

describe("buildRenderableGanttGroups", () => {
  it("keeps a newly created empty group visible when all groups are implicitly selected", () => {
    const emptyGroup = buildGroup();

    expect(
      buildRenderableGanttGroups({
        groups: [emptyGroup],
        tasks: [],
        visibleTaskGroupIds: new Set(),
        selectedGroupIds: [],
        implicitAll: true,
      })
    ).toEqual([emptyGroup]);
  });

  it("keeps a selected empty group visible under explicit group filter", () => {
    const emptyGroup = buildGroup();

    expect(
      buildRenderableGanttGroups({
        groups: [emptyGroup],
        tasks: [],
        visibleTaskGroupIds: new Set(),
        selectedGroupIds: [emptyGroup.id],
        implicitAll: false,
      })
    ).toEqual([emptyGroup]);
  });

  it("hides groups with tasks when none of their tasks remain visible", () => {
    const group = buildGroup();

    expect(
      buildRenderableGanttGroups({
        groups: [group],
        tasks: [buildTask()],
        visibleTaskGroupIds: new Set(),
        selectedGroupIds: [],
        implicitAll: true,
      })
    ).toEqual([]);
  });

  it("keeps order while mixing visible and empty groups", () => {
    const first = buildGroup({ id: "group-1", order: 0 });
    const second = buildGroup({ id: "group-2", order: 1 });

    expect(
      buildRenderableGanttGroups({
        groups: [second, first],
        tasks: [buildTask({ groupId: first.id })],
        visibleTaskGroupIds: new Set([first.id]),
        selectedGroupIds: [],
        implicitAll: true,
      }).map((group) => group.id)
    ).toEqual([first.id, second.id]);
  });
});
