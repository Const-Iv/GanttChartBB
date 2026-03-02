export type GanttDragPreview = {
  startDate: Date;
  duration: number;
  breakDates: string[];
  manualWorkingDates: string[];
};

export type ActiveGanttDragPreview = GanttDragPreview & {
  taskId: string;
};

const clonePreview = (preview: GanttDragPreview): GanttDragPreview => ({
  startDate: new Date(preview.startDate),
  duration: preview.duration,
  breakDates: [...preview.breakDates],
  manualWorkingDates: [...preview.manualWorkingDates],
});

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
