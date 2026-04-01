import type { Task } from "@/lib/types";

export type DependencyRenderSegment = {
  left: number;
  width: number;
};

type BuildDependencyPathParams = {
  fromTask: Pick<Task, "groupId">;
  toTask: Pick<Task, "groupId">;
  fromY: number;
  toY: number;
  barHeight: number;
  fromSegments: DependencyRenderSegment[];
  toSegments: DependencyRenderSegment[];
  fromFallbackRight: number;
  toFallbackLeft: number;
  detourOffset?: number;
  allowCrossGroup?: boolean;
};

export type DependencyRenderOverlayEntry = {
  task: Pick<Task, "id" | "groupId" | "dependencies" | "isCritical">;
  y: number;
  fromSegments: DependencyRenderSegment[];
  fromFallbackRight: number;
  toFallbackLeft: number;
};

export type DependencyRenderOverlayPath = {
  id: string;
  fromTaskId: string;
  toTaskId: string;
  path: string;
  isCritical: boolean;
};

type BuildDependencyOverlayPathsParams = {
  rows: DependencyRenderOverlayEntry[];
  barHeight: number;
  allowCrossGroup?: boolean;
};

const DEFAULT_DETOUR_OFFSET = 24;
const MIN_DETOUR_OFFSET = 8;

const getSegmentRight = (segment: DependencyRenderSegment) =>
  segment.left + Math.max(0, segment.width);

const getLastSegmentRight = (segments: DependencyRenderSegment[]) => {
  if (segments.length === 0) return undefined;
  return getSegmentRight(segments[segments.length - 1]);
};

const getFirstSegmentLeft = (segments: DependencyRenderSegment[]) => {
  if (segments.length === 0) return undefined;
  return segments[0].left;
};

export const buildDependencyPath = ({
  fromTask,
  toTask,
  fromY,
  toY,
  barHeight,
  fromSegments,
  toSegments,
  fromFallbackRight,
  toFallbackLeft,
  detourOffset,
  allowCrossGroup = false,
}: BuildDependencyPathParams): string | null => {
  if (!allowCrossGroup && fromTask.groupId !== toTask.groupId) return null;

  const startX = getLastSegmentRight(fromSegments) ?? fromFallbackRight;
  const endX = getFirstSegmentLeft(toSegments) ?? toFallbackLeft;
  const startY = fromY + barHeight / 2;
  const endY = toY - barHeight / 2;

  if (![startX, endX, startY, endY].every(value => Number.isFinite(value))) {
    return null;
  }

  const safeDetourOffset = Math.max(MIN_DETOUR_OFFSET, detourOffset ?? DEFAULT_DETOUR_OFFSET);
  const horizontalGap = endX - startX;

  if (horizontalGap >= safeDetourOffset * 2) {
    const bendX = startX + horizontalGap / 2;
    return `M ${startX} ${startY} L ${bendX} ${startY} L ${bendX} ${endY} L ${endX} ${endY}`;
  }

  const detourX = Math.max(startX, endX) + safeDetourOffset;
  const midY = startY + (endY - startY) / 2;
  return `M ${startX} ${startY} L ${detourX} ${startY} L ${detourX} ${midY} L ${endX} ${midY} L ${endX} ${endY}`;
};

export const buildDependencyOverlayPaths = ({
  rows,
  barHeight,
  allowCrossGroup = false,
}: BuildDependencyOverlayPathsParams): DependencyRenderOverlayPath[] => {
  const rowByTaskId = new Map(rows.map((row) => [row.task.id, row]));
  const paths: DependencyRenderOverlayPath[] = [];

  rows.forEach((row) => {
    row.task.dependencies.forEach((dependency) => {
      const predecessorRow = rowByTaskId.get(dependency.predecessorId);
      if (!predecessorRow) return;

      const path = buildDependencyPath({
        fromTask: predecessorRow.task,
        toTask: row.task,
        fromY: predecessorRow.y,
        toY: row.y,
        barHeight,
        fromSegments: predecessorRow.fromSegments,
        toSegments: row.fromSegments,
        fromFallbackRight: predecessorRow.fromFallbackRight,
        toFallbackLeft: row.toFallbackLeft,
        allowCrossGroup,
      });

      if (!path) return;

      paths.push({
        id: `${dependency.predecessorId}->${row.task.id}`,
        fromTaskId: dependency.predecessorId,
        toTaskId: row.task.id,
        path,
        isCritical: Boolean(predecessorRow.task.isCritical && row.task.isCritical),
      });
    });
  });

  return paths;
};
