export type DependencyRenderSegment = {
  left: number;
  width: number;
};

export type DependencyAnchor = {
  x: number;
  y: number;
};

export type DependencyRouteKind = "orthogonal" | "vertical";

export type DependencyPathStyle = {
  laneOffset?: number;
  minForwardGap?: number;
  cornerRadius?: number;
  routeKind?: DependencyRouteKind;
};

type DependencyGroups = {
  fromGroupId: string;
  toGroupId: string;
};

type ResolveDependencyAnchorsParams = DependencyGroups & {
  fromY: number;
  toY: number;
  fromSegments: DependencyRenderSegment[];
  toSegments: DependencyRenderSegment[];
  fromFallbackLeft: number;
  fromFallbackRight: number;
  toFallbackLeft: number;
  toFallbackRight: number;
  barHeight?: number;
};

export type ResolvedDependencyAnchors = {
  start: DependencyAnchor;
  end: DependencyAnchor;
  routeKind: DependencyRouteKind;
};

type BuildDependencyPathParams = DependencyGroups & {
  start: DependencyAnchor;
  end: DependencyAnchor;
  style?: DependencyPathStyle;
};

const DEFAULT_LANE_OFFSET = 28;
const DEFAULT_MIN_FORWARD_GAP = 64;
const DEFAULT_CORNER_RADIUS = 8;
const MIN_VERTICAL_OVERLAP = 16;
const MIN_LANE_OFFSET = 12;
const MIN_FORWARD_GAP = 24;
const MIN_CORNER_RADIUS = 2;

const getSegmentRight = (segment: DependencyRenderSegment) =>
  segment.left + Math.max(0, segment.width);

const getLastSegmentRight = (segments: DependencyRenderSegment[]) => {
  if (segments.length === 0) return undefined;
  return getSegmentRight(segments[segments.length - 1]);
};

const getLastSegmentLeft = (segments: DependencyRenderSegment[]) => {
  if (segments.length === 0) return undefined;
  return segments[segments.length - 1]?.left;
};

const getFirstSegmentLeft = (segments: DependencyRenderSegment[]) => {
  if (segments.length === 0) return undefined;
  return segments[0].left;
};

const formatCoord = (value: number) => {
  if (Number.isInteger(value)) return String(value);
  return value.toFixed(2).replace(/\.?0+$/, "");
};

const isSamePoint = (left: DependencyAnchor, right: DependencyAnchor) =>
  left.x === right.x && left.y === right.y;

const isCollinearOrthogonal = (
  previous: DependencyAnchor,
  current: DependencyAnchor,
  next: DependencyAnchor
) =>
  (previous.x === current.x && current.x === next.x) ||
  (previous.y === current.y && current.y === next.y);

const moveAlongAxis = (
  from: DependencyAnchor,
  to: DependencyAnchor,
  distance: number
): DependencyAnchor => {
  if (from.x === to.x) {
    return {
      x: from.x,
      y: from.y + Math.sign(to.y - from.y) * distance,
    };
  }

  return {
    x: from.x + Math.sign(to.x - from.x) * distance,
    y: from.y,
  };
};

const getAxisDistance = (from: DependencyAnchor, to: DependencyAnchor) =>
  Math.abs(to.x - from.x) + Math.abs(to.y - from.y);

const normalizePolyline = (points: DependencyAnchor[]) => {
  const deduped = points.filter((point, index) => index === 0 || !isSamePoint(point, points[index - 1]!));
  if (deduped.length <= 2) return deduped;

  const normalized: DependencyAnchor[] = [deduped[0]!];
  for (let index = 1; index < deduped.length - 1; index += 1) {
    const previous = normalized[normalized.length - 1]!;
    const current = deduped[index]!;
    const next = deduped[index + 1]!;
    if (isCollinearOrthogonal(previous, current, next)) {
      continue;
    }
    normalized.push(current);
  }
  normalized.push(deduped[deduped.length - 1]!);
  return normalized;
};

const buildRoundedPolylinePath = (points: DependencyAnchor[], cornerRadius: number) => {
  if (points.length === 0) return null;
  if (points.length === 1) {
    return `M ${formatCoord(points[0]!.x)} ${formatCoord(points[0]!.y)}`;
  }

  const normalizedPoints = normalizePolyline(points);
  let path = `M ${formatCoord(normalizedPoints[0]!.x)} ${formatCoord(normalizedPoints[0]!.y)}`;

  if (normalizedPoints.length === 2) {
    return `${path} L ${formatCoord(normalizedPoints[1]!.x)} ${formatCoord(normalizedPoints[1]!.y)}`;
  }

  for (let index = 1; index < normalizedPoints.length - 1; index += 1) {
    const previous = normalizedPoints[index - 1]!;
    const current = normalizedPoints[index]!;
    const next = normalizedPoints[index + 1]!;
    const incomingDistance = getAxisDistance(previous, current);
    const outgoingDistance = getAxisDistance(current, next);
    const safeRadius = Math.min(cornerRadius, incomingDistance / 2, outgoingDistance / 2);

    if (safeRadius <= 0 || isCollinearOrthogonal(previous, current, next)) {
      path += ` L ${formatCoord(current.x)} ${formatCoord(current.y)}`;
      continue;
    }

    const entry = moveAlongAxis(current, previous, safeRadius);
    const exit = moveAlongAxis(current, next, safeRadius);

    path += ` L ${formatCoord(entry.x)} ${formatCoord(entry.y)}`;
    path += ` Q ${formatCoord(current.x)} ${formatCoord(current.y)} ${formatCoord(exit.x)} ${formatCoord(exit.y)}`;
  }

  const lastPoint = normalizedPoints[normalizedPoints.length - 1]!;
  path += ` L ${formatCoord(lastPoint.x)} ${formatCoord(lastPoint.y)}`;
  return path;
};

export const resolveDependencyAnchors = ({
  fromGroupId,
  toGroupId,
  fromY,
  toY,
  fromSegments,
  toSegments,
  fromFallbackLeft,
  fromFallbackRight,
  toFallbackLeft,
  toFallbackRight,
  barHeight = 0,
}: ResolveDependencyAnchorsParams): ResolvedDependencyAnchors | null => {
  if (fromGroupId !== toGroupId) return null;
  const safeBarHeight = Math.max(0, barHeight);
  const fromLeft = getFirstSegmentLeft(fromSegments) ?? fromFallbackLeft;
  const fromLastSegmentLeft = getLastSegmentLeft(fromSegments) ?? fromFallbackLeft;
  const fromRight = getLastSegmentRight(fromSegments) ?? fromFallbackRight;
  const toLeft = getFirstSegmentLeft(toSegments) ?? toFallbackLeft;
  const toRight = getLastSegmentRight(toSegments) ?? toFallbackRight;
  const overlapLeft = Math.max(fromLeft, toLeft);
  const overlapRight = Math.min(fromRight, toRight);
  const overlapWidth = overlapRight - overlapLeft;
  const verticalGap = toY - fromY;

  if (verticalGap > safeBarHeight && overlapWidth >= MIN_VERTICAL_OVERLAP) {
    const anchorX = overlapLeft + overlapWidth / 2;
    return {
      start: { x: anchorX, y: fromY + safeBarHeight / 2 },
      end: { x: anchorX, y: toY - safeBarHeight / 2 },
      routeKind: "vertical",
    };
  }

  const startX = fromLastSegmentLeft + (fromRight - fromLastSegmentLeft) / 2;
  const endX = getFirstSegmentLeft(toSegments) ?? toFallbackLeft;
  const startY = fromY + safeBarHeight / 2;
  const endY = toY;

  if (![startX, endX, startY, endY].every(value => Number.isFinite(value))) {
    return null;
  }

  return {
    start: { x: startX, y: startY },
    end: { x: endX, y: endY },
    routeKind: "orthogonal",
  };
};

export const buildDependencyPath = ({
  fromGroupId,
  toGroupId,
  start,
  end,
  style,
}: BuildDependencyPathParams): string | null => {
  if (fromGroupId !== toGroupId) return null;
  if (![start.x, start.y, end.x, end.y].every(value => Number.isFinite(value))) {
    return null;
  }

  const safeLaneOffset = Math.max(MIN_LANE_OFFSET, style?.laneOffset ?? DEFAULT_LANE_OFFSET);
  const safeMinForwardGap = Math.max(MIN_FORWARD_GAP, style?.minForwardGap ?? DEFAULT_MIN_FORWARD_GAP);
  const safeCornerRadius = Math.max(MIN_CORNER_RADIUS, style?.cornerRadius ?? DEFAULT_CORNER_RADIUS);
  const horizontalGap = end.x - start.x;

  if (style?.routeKind === "vertical") {
    return buildRoundedPolylinePath([start, end], safeCornerRadius);
  }

  if (end.y > start.y && horizontalGap >= 0) {
    return buildRoundedPolylinePath(
      [
        start,
        { x: start.x, y: end.y },
        end,
      ],
      safeCornerRadius
    );
  }

  if (start.y === end.y && horizontalGap > 0) {
    return buildRoundedPolylinePath([start, end], safeCornerRadius);
  }

  const laneX =
    horizontalGap >= safeMinForwardGap
      ? start.x + Math.max(safeLaneOffset, Math.floor(horizontalGap / 2))
      : Math.max(start.x, end.x) + safeLaneOffset;
  const exitY = start.y + safeLaneOffset;

  return buildRoundedPolylinePath(
    [
      start,
      { x: start.x, y: exitY },
      { x: laneX, y: exitY },
      { x: laneX, y: end.y },
      end,
    ],
    safeCornerRadius
  );
};
