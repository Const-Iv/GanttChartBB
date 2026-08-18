import type { Group, Task } from "@/lib/types";

export type GanttVirtualWindow = {
  startIndex: number;
  endIndex: number;
  topSpacerHeight: number;
  bottomSpacerHeight: number;
  totalHeight: number;
};

export type GroupedGanttRowModel = {
  groups: Array<{
    groupId: string;
    rows: Task[];
    rowsOffset: number;
    rowsHeight: number;
  }>;
  totalHeight: number;
  totalRowCount: number;
  rowIndexByTaskId: Map<string, number>;
};

export type GroupedGanttVirtualGroup = {
  rows: Task[];
  startIndex: number;
  endIndex: number;
  topSpacerHeight: number;
  bottomSpacerHeight: number;
  totalRowCount: number;
};

const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));

export const computeGanttVirtualWindow = ({
  rowCount,
  rowHeight,
  scrollTop,
  viewportHeight,
  overscanRows,
}: {
  rowCount: number;
  rowHeight: number;
  scrollTop: number;
  viewportHeight: number;
  overscanRows: number;
}): GanttVirtualWindow => {
  if (rowCount <= 0 || rowHeight <= 0) {
    return {
      startIndex: 0,
      endIndex: 0,
      topSpacerHeight: 0,
      bottomSpacerHeight: 0,
      totalHeight: 0,
    };
  }
  const safeViewportHeight = Math.max(rowHeight, viewportHeight);
  const firstVisible = Math.floor(Math.max(0, scrollTop) / rowHeight);
  const visibleCount = Math.max(1, Math.ceil(safeViewportHeight / rowHeight));
  const startIndex = clamp(firstVisible - overscanRows, 0, rowCount);
  const endIndex = clamp(firstVisible + visibleCount + overscanRows, startIndex, rowCount);
  return {
    startIndex,
    endIndex,
    topSpacerHeight: startIndex * rowHeight,
    bottomSpacerHeight: Math.max(0, rowCount - endIndex) * rowHeight,
    totalHeight: rowCount * rowHeight,
  };
};

const flattenTaskRows = (
  roots: Task[],
  childrenByParentId: Map<string, Task[]>,
) => {
  const rows: Task[] = [];
  const append = (task: Task) => {
    rows.push(task);
    if (task.isCollapsed) return;
    (childrenByParentId.get(task.id) ?? []).forEach(append);
  };
  roots.forEach(append);
  return rows;
};

export const buildGroupedGanttRowModel = ({
  groups,
  rootTasksByGroupId,
  childrenByParentId,
  rowHeight,
  groupHeaderHeight,
  groupTailHeight = 0,
}: {
  groups: Group[];
  rootTasksByGroupId: Map<string, Task[]>;
  childrenByParentId: Map<string, Task[]>;
  rowHeight: number;
  groupHeaderHeight: number;
  groupTailHeight?: number;
}): GroupedGanttRowModel => {
  let offset = 0;
  let rowIndex = 0;
  const rowIndexByTaskId = new Map<string, number>();
  const modelGroups = groups.map((group) => {
    offset += groupHeaderHeight;
    const rows = group.isCollapsed
      ? []
      : flattenTaskRows(rootTasksByGroupId.get(group.id) ?? [], childrenByParentId);
    rows.forEach((task) => {
      rowIndexByTaskId.set(task.id, rowIndex);
      rowIndex += 1;
    });
    const rowsOffset = offset;
    const rowsHeight = rows.length * rowHeight;
    offset += rowsHeight + groupTailHeight;
    return { groupId: group.id, rows, rowsOffset, rowsHeight };
  });
  return {
    groups: modelGroups,
    totalHeight: offset,
    totalRowCount: rowIndex,
    rowIndexByTaskId,
  };
};

export const computeGroupedGanttVirtualGroups = ({
  model,
  rowHeight,
  scrollTop,
  viewportHeight,
  overscanRows,
}: {
  model: GroupedGanttRowModel;
  rowHeight: number;
  scrollTop: number;
  viewportHeight: number;
  overscanRows: number;
}) => {
  const windowStart = Math.max(0, scrollTop - overscanRows * rowHeight);
  const windowEnd = Math.max(windowStart, scrollTop + viewportHeight + overscanRows * rowHeight);
  const result = new Map<string, GroupedGanttVirtualGroup>();

  model.groups.forEach((group) => {
    const totalRowCount = group.rows.length;
    const relativeStart = windowStart - group.rowsOffset;
    const relativeEnd = windowEnd - group.rowsOffset;
    const startIndex = clamp(Math.floor(relativeStart / rowHeight), 0, totalRowCount);
    const endIndex = clamp(Math.ceil(relativeEnd / rowHeight), startIndex, totalRowCount);
    result.set(group.groupId, {
      rows: group.rows.slice(startIndex, endIndex),
      startIndex,
      endIndex,
      topSpacerHeight: startIndex * rowHeight,
      bottomSpacerHeight: Math.max(0, totalRowCount - endIndex) * rowHeight,
      totalRowCount,
    });
  });

  return result;
};
