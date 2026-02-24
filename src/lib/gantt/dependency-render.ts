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
}: BuildDependencyPathParams): string | null => {
  if (fromTask.groupId !== toTask.groupId) return null;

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
