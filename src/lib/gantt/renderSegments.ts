import { getCalendarDaySpanInclusive } from "@/lib/dateUtils";
import { collectSegmentWorkingDates } from "@/lib/gantt/segments";
import { getTaskWorkingDates, isWorkingDay } from "@/lib/schedule/dates";
import type { Task, TaskSegment } from "@/lib/types";

const DAY_MS = 24 * 60 * 60 * 1000;

export interface GanttRenderSegment {
  startDate: Date;
  endDate: Date;
  days: number;
  segmentIndex: number;
  segmentDayOffset: number;
  segmentId: string;
}

const buildContinuousParentSegment = (
  task: Task,
  segmentId: string
): GanttRenderSegment | null => {
  const workingDates = getTaskWorkingDates(task);
  if (workingDates.length === 0) return null;

  const startDate = new Date(workingDates[0]);
  const endDate = new Date(workingDates[workingDates.length - 1]);

  return {
    startDate,
    endDate,
    days: getCalendarDaySpanInclusive(startDate, endDate),
    segmentIndex: 0,
    segmentDayOffset: 0,
    segmentId,
  };
};

const buildLeafSegments = (
  segments: TaskSegment[],
  manualWorkingDates: string[]
): GanttRenderSegment[] => {
  const renderSegments: GanttRenderSegment[] = [];

  segments.forEach((segment, segmentIndex) => {
    const workingDates = collectSegmentWorkingDates(
      segment,
      new Set(manualWorkingDates),
      !isWorkingDay(segment.startDate)
    );
    if (workingDates.length === 0) return;

    let blockStartIndex = 0;
    for (let i = 1; i <= workingDates.length; i += 1) {
      const prev = workingDates[i - 1];
      const current = workingDates[i];
      const isBreak = !current || (current.getTime() - prev.getTime()) / DAY_MS !== 1;
      if (!isBreak) continue;

      renderSegments.push({
        startDate: new Date(workingDates[blockStartIndex]),
        endDate: new Date(workingDates[i - 1]),
        days: i - blockStartIndex,
        segmentIndex,
        segmentDayOffset: blockStartIndex,
        segmentId: segment.id,
      });
      blockStartIndex = i;
    }
  });

  return renderSegments;
};

export const buildTaskRenderSegments = (
  task: Task,
  segments: TaskSegment[],
  manualWorkingDates: string[]
): GanttRenderSegment[] => {
  if (task.isParent) {
    const summarySegment = buildContinuousParentSegment(
      { ...task, manualWorkingDates },
      segments[0]?.id ?? `${task.id}-summary`
    );
    if (summarySegment) {
      return [summarySegment];
    }
  }

  return buildLeafSegments(segments, manualWorkingDates);
};
