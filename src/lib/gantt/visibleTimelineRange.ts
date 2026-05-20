export type VisibleTimelineRange = {
  start: number;
  end: number;
};

type ComputeVisibleTimelineRangeParams = {
  totalColumns: number;
  scrollLeft: number;
  containerClientWidth: number;
  stickyWidth: number;
  columnWidth: number;
  overscanColumns?: number;
};

export const computeVisibleTimelineRange = ({
  totalColumns,
  scrollLeft,
  containerClientWidth,
  stickyWidth,
  columnWidth,
  overscanColumns = 6,
}: ComputeVisibleTimelineRangeParams): VisibleTimelineRange | null => {
  if (totalColumns <= 0 || columnWidth <= 0) return null;
  if (!Number.isFinite(containerClientWidth) || containerClientWidth <= stickyWidth) return null;

  const viewportWidth = containerClientWidth - stickyWidth;
  const normalizedScrollLeft = Number.isFinite(scrollLeft) ? Math.max(0, scrollLeft) : 0;
  const maxColumnIndex = Math.max(0, totalColumns - 1);
  const start = Math.max(0, Math.floor(normalizedScrollLeft / columnWidth) - overscanColumns);
  const end = Math.min(
    maxColumnIndex,
    Math.ceil((normalizedScrollLeft + viewportWidth) / columnWidth) + overscanColumns
  );

  return { start, end };
};
