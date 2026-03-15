import { buildTaskScheduleFromSegments } from "@/lib/gantt/segments";
import type { TaskSegment } from "@/lib/types";

export type GanttDragPreview = {
  startDate: Date;
  duration: number;
  breakDates: string[];
  manualWorkingDates: string[];
  segments?: TaskSegment[];
};

export type ActiveGanttDragPreview = GanttDragPreview & {
  taskId: string;
};

const cloneSegments = (segments: TaskSegment[] | undefined) =>
  segments?.map((segment) => ({
    ...segment,
    startDate: new Date(segment.startDate),
  }));

const clonePreview = (preview: GanttDragPreview): GanttDragPreview => ({
  startDate: new Date(preview.startDate),
  duration: preview.duration,
  breakDates: [...preview.breakDates],
  manualWorkingDates: [...preview.manualWorkingDates],
  segments: cloneSegments(preview.segments),
});

export const applyPreviewSegments = (
  preview: GanttDragPreview,
  segments: TaskSegment[]
): GanttDragPreview => {
  if (segments.length === 0) {
    return clonePreview(preview);
  }

  const schedule = buildTaskScheduleFromSegments(segments, preview.manualWorkingDates);
  return {
    startDate: new Date(schedule.startDate),
    duration: schedule.duration,
    breakDates: [...schedule.breakDates],
    manualWorkingDates: [...schedule.manualWorkingDates],
    segments: cloneSegments(schedule.segments),
  };
};

export const selectDropPreview = (params: {
  mode: "move" | "resize-start" | "resize-end";
  taskId: string;
  moved: boolean;
  computedPreview: GanttDragPreview;
  livePreview: ActiveGanttDragPreview | null;
}): GanttDragPreview => {
  const { mode, taskId, moved, computedPreview, livePreview } = params;
  if (mode === "move" && moved && livePreview && livePreview.taskId === taskId) {
    return clonePreview(livePreview);
  }
  return clonePreview(computedPreview);
};
