import type { Task, TaskSegment, TaskSegmentStatus } from "@/lib/types";
import {
  addCalendarDays,
  alignToTaskWorkingDayForward,
  formatDateKey,
  isWorkingDay,
  parseDateKey,
} from "@/lib/schedule/dates";

const DAY_MS = 24 * 60 * 60 * 1000;

const normalizeToMidnight = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate());

const getCalendarDayDiff = (dateA: Date, dateB: Date) => {
  const diff = normalizeToMidnight(dateA).getTime() - normalizeToMidnight(dateB).getTime();
  return Math.round(diff / DAY_MS);
};

const roundSegmentMetric = (value: number) => Math.round(value * 10) / 10;

const setSegmentMetric = (
  segment: TaskSegment,
  field: "loadHours" | "unitCount",
  value: number | undefined
): TaskSegment =>
  field === "loadHours"
    ? { ...segment, loadHours: value }
    : { ...segment, unitCount: value };

export const normalizeSegmentMetricValue = (value: unknown): number | undefined => {
  if (value === null || value === undefined || value === "") return undefined;
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return undefined;
  return roundSegmentMetric(Math.max(0, numeric));
};

export const deriveSegmentEditStartConstraint = (
  task: Pick<Task, "startDate" | "constraintType" | "constraintDate">,
  scheduleStartDate: Date
) => {
  if (formatDateKey(task.startDate) === formatDateKey(scheduleStartDate)) {
    return {
      constraintType: task.constraintType ?? undefined,
      constraintDate: task.constraintDate ? new Date(task.constraintDate) : undefined,
    };
  }

  return {
    constraintType: "MSO" as const,
    constraintDate: new Date(scheduleStartDate),
  };
};

const mergeSegmentMetricValues = (
  leftValue: unknown,
  rightValue: unknown
): number | undefined => {
  const left = normalizeSegmentMetricValue(leftValue);
  const right = normalizeSegmentMetricValue(rightValue);
  if (left === undefined && right === undefined) return undefined;
  return roundSegmentMetric((left ?? 0) + (right ?? 0));
};

const splitSegmentMetricValue = (
  totalValue: unknown,
  leftDuration: number,
  rightDuration: number
): [number | undefined, number | undefined] => {
  const total = normalizeSegmentMetricValue(totalValue);
  if (total === undefined) return [undefined, undefined];
  const totalDuration = leftDuration + rightDuration;
  if (totalDuration <= 0) return [total, undefined];
  const left = roundSegmentMetric((total * leftDuration) / totalDuration);
  let right = roundSegmentMetric(total - left);
  if (right < 0) {
    right = 0;
  }
  const correction = roundSegmentMetric(total - (left + right));
  if (Math.abs(correction) > 0) {
    right = roundSegmentMetric(Math.max(0, right + correction));
  }
  return [left, right];
};

export const normalizeSegmentDuration = (value: number) => Math.max(1, Math.floor(value || 1));

export const normalizeSegmentStatus = (
  status: TaskSegmentStatus | null | undefined
): TaskSegmentStatus => {
  if (status === "done" || status === "in-progress") return status;
  return "todo";
};

export const nextSegmentStatus = (status: TaskSegmentStatus): TaskSegmentStatus => {
  if (status === "todo") return "in-progress";
  if (status === "in-progress") return "done";
  return "todo";
};

export const normalizeTaskSegments = (
  taskId: string,
  segments: TaskSegment[],
  createSegmentId: (taskId: string, index: number) => string
): TaskSegment[] =>
  (segments || []).map((segment, index) => {
    const loadHours = normalizeSegmentMetricValue(segment.loadHours);
    const unitCount = normalizeSegmentMetricValue(segment.unitCount);
    return {
      id: segment.id || createSegmentId(taskId, index),
      startDate: new Date(segment.startDate),
      duration: normalizeSegmentDuration(segment.duration),
      status: normalizeSegmentStatus(segment.status),
      loadHours,
      unitCount,
    };
  });

export const collectSegmentWorkingDates = (
  segment: TaskSegment,
  manualSet: Set<string>,
  allowWeekend: boolean
) => {
  const dates: Date[] = [];
  if (!segment.startDate || segment.duration <= 0) return dates;
  const cursor = new Date(segment.startDate);
  let safety = 0;
  while (dates.length < segment.duration && safety < 10000) {
    safety += 1;
    const key = formatDateKey(cursor);
    const weekend = !isWorkingDay(cursor);
    if (!weekend) {
      dates.push(new Date(cursor));
    } else if (allowWeekend || manualSet.has(key)) {
      manualSet.add(key);
      dates.push(new Date(cursor));
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return dates;
};

export const getSegmentEndDate = (
  segment: TaskSegment,
  manualWorkingDates: string[],
  allowWeekend: boolean
) => {
  const manualSet = new Set(manualWorkingDates);
  const dates = collectSegmentWorkingDates(segment, manualSet, allowWeekend);
  return dates[dates.length - 1] ?? new Date(segment.startDate);
};

export const buildSegmentsFromWorkingDates = (
  taskId: string,
  workingDates: Date[],
  createSegmentId: (taskId: string, index: number) => string
) => {
  if (workingDates.length === 0) return [];
  const segments: TaskSegment[] = [];
  let segmentStartIndex = 0;

  for (let i = 1; i <= workingDates.length; i += 1) {
    const prev = workingDates[i - 1];
    const current = workingDates[i];
    const isBreak = !current || (current.getTime() - prev.getTime()) / DAY_MS !== 1;
    if (!isBreak) continue;

    segments.push({
      id: createSegmentId(taskId, segments.length),
      startDate: new Date(workingDates[segmentStartIndex]),
      duration: i - segmentStartIndex,
      status: "todo",
    });
    segmentStartIndex = i;
  }

  return segments;
};

export const buildTaskScheduleFromSegments = (
  segments: TaskSegment[],
  existingManualWorkingDates: string[] | undefined
) => {
  const normalizedSegments = segments.map((segment) => {
    const loadHours = normalizeSegmentMetricValue(segment.loadHours);
    const unitCount = normalizeSegmentMetricValue(segment.unitCount);
    return {
      ...segment,
      startDate: new Date(segment.startDate),
      duration: normalizeSegmentDuration(segment.duration),
      status: normalizeSegmentStatus(segment.status),
      loadHours,
      unitCount,
    };
  });

  const manualSet = new Set(existingManualWorkingDates ?? []);
  const workingDateKeys = new Set<string>();

  normalizedSegments.forEach((segment) => {
    const allowWeekend = !isWorkingDay(segment.startDate);
    const dates = collectSegmentWorkingDates(segment, manualSet, allowWeekend);
    dates.forEach((date) => workingDateKeys.add(formatDateKey(date)));
  });

  const allWorkingDates = Array.from(workingDateKeys)
    .map(parseDateKey)
    .sort((a, b) => a.getTime() - b.getTime());

  const startDate = allWorkingDates[0] ? new Date(allWorkingDates[0]) : new Date();
  const duration = normalizedSegments.reduce((sum, segment) => sum + segment.duration, 0);

  const breakDates: string[] = [];
  if (allWorkingDates.length > 0) {
    const endDate = allWorkingDates[allWorkingDates.length - 1];
    const cursor = new Date(startDate);
    let safety = 0;
    while (cursor.getTime() <= endDate.getTime() && safety < 10000) {
      safety += 1;
      const key = formatDateKey(cursor);
      const potentialWorking = isWorkingDay(cursor) || manualSet.has(key);
      if (potentialWorking && !workingDateKeys.has(key)) {
        breakDates.push(key);
      }
      cursor.setDate(cursor.getDate() + 1);
    }
  }

  const nextManualWorkingDates = Array.from(manualSet)
    .filter((key) => workingDateKeys.has(key))
    .filter((key) => !isWorkingDay(parseDateKey(key)))
    .sort();

  return {
    startDate,
    duration,
    breakDates,
    manualWorkingDates: nextManualWorkingDates,
    segments: normalizedSegments,
  };
};

export const rebalanceSegmentMetricTotal = (
  segments: TaskSegment[],
  field: "loadHours" | "unitCount",
  totalValue: unknown
) => {
  const normalizedSegments = segments.map((segment) => {
    const loadHours = normalizeSegmentMetricValue(segment.loadHours);
    const unitCount = normalizeSegmentMetricValue(segment.unitCount);
    return {
      ...segment,
      startDate: new Date(segment.startDate),
      duration: normalizeSegmentDuration(segment.duration),
      status: normalizeSegmentStatus(segment.status),
      loadHours,
      unitCount,
    };
  });

  const existingValues = normalizedSegments.map((segment) => normalizeSegmentMetricValue(segment[field]));
  const hasExplicitMetric = existingValues.some((value) => value !== undefined);
  if (!hasExplicitMetric) {
    return normalizedSegments;
  }

  const normalizedTotal = normalizeSegmentMetricValue(totalValue);
  if (normalizedTotal === undefined || normalizedTotal <= 0) {
    return normalizedSegments.map((segment) => setSegmentMetric(segment, field, undefined));
  }

  const positiveIndexes = existingValues.flatMap((value, index) => (value && value > 0 ? [index] : []));
  if (positiveIndexes.length === 0) {
    const totalDuration = normalizedSegments.reduce((sum, segment) => sum + segment.duration, 0);
    if (totalDuration <= 0) {
      return normalizedSegments;
    }

    let allocated = 0;
    return normalizedSegments.map((segment, index) => {
      const rawValue =
        index === normalizedSegments.length - 1
          ? normalizedTotal - allocated
          : (normalizedTotal * segment.duration) / totalDuration;
      const value = roundSegmentMetric(Math.max(0, rawValue));
      allocated = roundSegmentMetric(allocated + value);
      return setSegmentMetric(segment, field, value > 0 ? value : undefined);
    });
  }

  const currentTotal = positiveIndexes.reduce((sum, index) => sum + (existingValues[index] ?? 0), 0);
  if (currentTotal <= 0) {
    return normalizedSegments;
  }

  const lastPositiveIndex = positiveIndexes[positiveIndexes.length - 1];
  let allocated = 0;
  return normalizedSegments.map((segment, index) => {
    const currentValue = existingValues[index];
    if (currentValue === undefined || currentValue <= 0) {
      return setSegmentMetric(segment, field, undefined);
    }

    const rawValue =
      index === lastPositiveIndex
        ? normalizedTotal - allocated
        : (normalizedTotal * currentValue) / currentTotal;
    const value = roundSegmentMetric(Math.max(0, rawValue));
    allocated = roundSegmentMetric(allocated + value);
    return setSegmentMetric(segment, field, value > 0 ? value : undefined);
  });
};

export const distributeSegmentMetricTotalByDuration = (
  segments: TaskSegment[],
  field: "loadHours" | "unitCount",
  totalValue: unknown
) => {
  const normalizedSegments = segments.map((segment) => {
    const loadHours = normalizeSegmentMetricValue(segment.loadHours);
    const unitCount = normalizeSegmentMetricValue(segment.unitCount);
    return {
      ...segment,
      startDate: new Date(segment.startDate),
      duration: normalizeSegmentDuration(segment.duration),
      status: normalizeSegmentStatus(segment.status),
      loadHours,
      unitCount,
    };
  });

  const normalizedTotal = normalizeSegmentMetricValue(totalValue);
  if (normalizedTotal === undefined || normalizedTotal <= 0) {
    return normalizedSegments.map((segment) => setSegmentMetric(segment, field, undefined));
  }

  const totalDuration = normalizedSegments.reduce((sum, segment) => sum + segment.duration, 0);
  if (totalDuration <= 0) {
    return normalizedSegments;
  }

  let allocated = 0;
  return normalizedSegments.map((segment, index) => {
    const rawValue =
      index === normalizedSegments.length - 1
        ? normalizedTotal - allocated
        : (normalizedTotal * segment.duration) / totalDuration;
    const value = roundSegmentMetric(Math.max(0, rawValue));
    allocated = roundSegmentMetric(allocated + value);
    return setSegmentMetric(segment, field, value > 0 ? value : undefined);
  });
};

export const appendTaskSegment = (params: {
  taskId: string;
  segments: TaskSegment[];
  manualWorkingDates?: string[];
  createSegmentUid: (taskId: string) => string;
}) => {
  const { taskId, segments, manualWorkingDates, createSegmentUid } = params;
  const normalizedSegments = segments.map((segment) => {
    const loadHours = normalizeSegmentMetricValue(segment.loadHours);
    const unitCount = normalizeSegmentMetricValue(segment.unitCount);
    return {
      ...segment,
      startDate: new Date(segment.startDate),
      duration: normalizeSegmentDuration(segment.duration),
      status: normalizeSegmentStatus(segment.status),
      loadHours,
      unitCount,
    };
  });

  const manualSet = new Set(manualWorkingDates ?? []);
  const lastSegment = normalizedSegments[normalizedSegments.length - 1];
  const nextStartDate = lastSegment
    ? alignToTaskWorkingDayForward(
        addCalendarDays(
          getSegmentEndDate(
            lastSegment,
            manualWorkingDates ?? [],
            !isWorkingDay(lastSegment.startDate)
          ),
          1
        ),
        new Set(),
        manualSet
      )
    : alignToTaskWorkingDayForward(new Date(), new Set(), manualSet);

  return [
    ...normalizedSegments,
    {
      id: createSegmentUid(taskId),
      startDate: nextStartDate,
      duration: 1,
      status: "todo" as const,
      loadHours: undefined,
      unitCount: undefined,
    },
  ];
};

export const removeTaskSegment = (
  segments: TaskSegment[],
  segmentIndex: number
) => {
  const normalizedSegments = segments.map((segment) => {
    const loadHours = normalizeSegmentMetricValue(segment.loadHours);
    const unitCount = normalizeSegmentMetricValue(segment.unitCount);
    return {
      ...segment,
      startDate: new Date(segment.startDate),
      duration: normalizeSegmentDuration(segment.duration),
      status: normalizeSegmentStatus(segment.status),
      loadHours,
      unitCount,
    };
  });

  if (
    segmentIndex < 0 ||
    segmentIndex >= normalizedSegments.length ||
    normalizedSegments.length <= 1
  ) {
    return normalizedSegments;
  }

  return normalizedSegments.filter((_, index) => index !== segmentIndex);
};

export const shiftSegmentsByDays = (segments: TaskSegment[], deltaDays: number) =>
  segments.map((segment) => ({
    ...segment,
    startDate: addCalendarDays(segment.startDate, deltaDays),
  }));

export const mergeSegmentStatus = (statuses: TaskSegmentStatus[]): TaskSegmentStatus => {
  if (statuses.length === 0) return "todo";
  return statuses.every((status) => status === "done") ? "done" : "todo";
};

export const mergeTwoSegments = (
  left: TaskSegment,
  right: TaskSegment,
  manualWorkingDates: string[]
) => {
  const leftDates = collectSegmentWorkingDates(
    left,
    new Set(manualWorkingDates),
    !isWorkingDay(left.startDate)
  );
  const rightDates = collectSegmentWorkingDates(
    right,
    new Set(manualWorkingDates),
    !isWorkingDay(right.startDate)
  );

  const mergedKeys = new Set<string>([
    ...leftDates.map(formatDateKey),
    ...rightDates.map(formatDateKey),
  ]);
  const mergedDates = Array.from(mergedKeys)
    .map(parseDateKey)
    .sort((a, b) => a.getTime() - b.getTime());

  if (mergedDates.length === 0) {
    const mergedLoadHours = mergeSegmentMetricValues(left.loadHours, right.loadHours);
    const mergedUnitCount = mergeSegmentMetricValues(left.unitCount, right.unitCount);
    return {
      ...left,
      duration: normalizeSegmentDuration(left.duration + right.duration),
      status: mergeSegmentStatus([left.status, right.status]),
      loadHours: mergedLoadHours,
      unitCount: mergedUnitCount,
    };
  }

  const mergedLoadHours = mergeSegmentMetricValues(left.loadHours, right.loadHours);
  const mergedUnitCount = mergeSegmentMetricValues(left.unitCount, right.unitCount);
  return {
    ...left,
    startDate: new Date(mergedDates[0]),
    duration: mergedDates.length,
    status: mergeSegmentStatus([left.status, right.status]),
    loadHours: mergedLoadHours,
    unitCount: mergedUnitCount,
  };
};

export const mergeOverlappingSegmentsFromIndex = (
  segments: TaskSegment[],
  startIndex: number,
  manualWorkingDates: string[]
) => {
  if (startIndex < 0 || startIndex >= segments.length) return segments;
  let current = segments[startIndex];
  let cursorIndex = startIndex + 1;
  let currentEnd = getSegmentEndDate(current, manualWorkingDates, !isWorkingDay(current.startDate));

  while (cursorIndex < segments.length) {
    const next = segments[cursorIndex];
    if (next.startDate.getTime() > currentEnd.getTime()) break;
    current = mergeTwoSegments(current, next, manualWorkingDates);
    currentEnd = getSegmentEndDate(current, manualWorkingDates, !isWorkingDay(current.startDate));
    cursorIndex += 1;
  }

  return [...segments.slice(0, startIndex), current, ...segments.slice(cursorIndex)];
};

export const buildSegmentsAfterMove = (params: {
  manualWorkingDates: string[];
  segments: TaskSegment[];
  movedIndex: number;
  proposedStartDate: Date;
  allowWeekend: boolean;
}) => {
  const { manualWorkingDates, segments, movedIndex, proposedStartDate, allowWeekend } = params;
  const manualSet = new Set(manualWorkingDates);

  const nextSegments = segments.map((segment, index) =>
    index === movedIndex ? { ...segment, startDate: new Date(proposedStartDate) } : segment
  );

  let adjustedStartDate = new Date(proposedStartDate);
  if (!allowWeekend && !isWorkingDay(adjustedStartDate)) {
    adjustedStartDate = alignToTaskWorkingDayForward(adjustedStartDate, new Set(), manualSet);
    nextSegments[movedIndex] = {
      ...nextSegments[movedIndex],
      startDate: adjustedStartDate,
    };
  }

  if (movedIndex > 0) {
    const previous = nextSegments[movedIndex - 1];
    const prevEnd = getSegmentEndDate(
      previous,
      manualWorkingDates,
      !isWorkingDay(previous.startDate)
    );
    if (adjustedStartDate.getTime() <= prevEnd.getTime()) {
      const candidate = addCalendarDays(prevEnd, 1);
      adjustedStartDate = allowWeekend
        ? candidate
        : alignToTaskWorkingDayForward(candidate, new Set(), manualSet);
      nextSegments[movedIndex] = {
        ...nextSegments[movedIndex],
        startDate: adjustedStartDate,
      };
    }
  }

  const movedSegment = nextSegments[movedIndex];
  const movedEnd = getSegmentEndDate(
    movedSegment,
    manualWorkingDates,
    allowWeekend || !isWorkingDay(movedSegment.startDate)
  );
  const overlapsNext =
    movedIndex < nextSegments.length - 1 &&
    nextSegments[movedIndex + 1].startDate.getTime() <= movedEnd.getTime();

  const deltaDays = getCalendarDayDiff(adjustedStartDate, segments[movedIndex].startDate);
  return { segments: nextSegments, overlapsNext, deltaDays };
};

export const buildSegmentsAfterDurationChange = (params: {
  manualWorkingDates: string[];
  segments: TaskSegment[];
  segmentIndex: number;
  proposedDuration: number;
}) => {
  const { manualWorkingDates, segments, segmentIndex, proposedDuration } = params;
  if (segmentIndex < 0 || segmentIndex >= segments.length) {
    return segments;
  }

  const manualSet = new Set(manualWorkingDates);
  const nextSegments = segments.map((segment, index) => {
    const loadHours = normalizeSegmentMetricValue(segment.loadHours);
    const unitCount = normalizeSegmentMetricValue(segment.unitCount);
    return {
      ...segment,
      startDate: new Date(segment.startDate),
      duration:
        index === segmentIndex
          ? normalizeSegmentDuration(proposedDuration)
          : normalizeSegmentDuration(segment.duration),
      status: normalizeSegmentStatus(segment.status),
      loadHours,
      unitCount,
    };
  });

  if (segmentIndex === nextSegments.length - 1) {
    return nextSegments;
  }

  let previousEnd = getSegmentEndDate(
    nextSegments[segmentIndex],
    manualWorkingDates,
    !isWorkingDay(nextSegments[segmentIndex].startDate)
  );

  for (let index = segmentIndex + 1; index < nextSegments.length; index += 1) {
    const segment = nextSegments[index];
    if (segment.startDate.getTime() > previousEnd.getTime()) {
      previousEnd = getSegmentEndDate(segment, manualWorkingDates, !isWorkingDay(segment.startDate));
      continue;
    }

    const candidateStart = addCalendarDays(previousEnd, 1);
    const allowWeekend = !isWorkingDay(segment.startDate);
    const adjustedStart = allowWeekend
      ? candidateStart
      : alignToTaskWorkingDayForward(candidateStart, new Set(), manualSet);

    nextSegments[index] = {
      ...segment,
      startDate: adjustedStart,
    };
    previousEnd = getSegmentEndDate(nextSegments[index], manualWorkingDates, allowWeekend);
  }

  return nextSegments;
};

export const buildSegmentsAfterSplitShift = (params: {
  taskId: string;
  manualWorkingDates: string[];
  segments: TaskSegment[];
  segmentIndex: number;
  splitOffset: number;
  offsetDays: number;
  allowWeekend: boolean;
  createSegmentUid: (taskId: string) => string;
}) => {
  const {
    taskId,
    manualWorkingDates,
    segments,
    segmentIndex,
    splitOffset,
    offsetDays,
    allowWeekend,
    createSegmentUid,
  } = params;

  const sourceSegment = segments[segmentIndex];
  if (!sourceSegment) return null;
  if (offsetDays === 0) {
    return {
      segments,
      movedIndex: segmentIndex,
      deltaDays: 0,
      overlapsNext: false,
    };
  }

  const leftDuration = Math.max(1, Math.min(splitOffset, sourceSegment.duration - 1));
  const rightDuration = sourceSegment.duration - leftDuration;
  if (rightDuration <= 0) return null;

  const segmentDates = collectSegmentWorkingDates(
    sourceSegment,
    new Set(manualWorkingDates),
    !isWorkingDay(sourceSegment.startDate)
  );
  const rightStartOriginal = segmentDates[leftDuration];
  if (!rightStartOriginal) return null;

  const leftEndDate = segmentDates[leftDuration - 1] ?? new Date(sourceSegment.startDate);
  let rightStartDate = addCalendarDays(rightStartOriginal, offsetDays);
  if (!allowWeekend && !isWorkingDay(rightStartDate)) {
    rightStartDate = alignToTaskWorkingDayForward(rightStartDate, new Set(), new Set(manualWorkingDates));
  }

  if (rightStartDate.getTime() <= leftEndDate.getTime()) {
    const candidate = addCalendarDays(leftEndDate, 1);
    rightStartDate = allowWeekend
      ? candidate
      : alignToTaskWorkingDayForward(candidate, new Set(), new Set(manualWorkingDates));
  }

  const leftSegment: TaskSegment = {
    ...sourceSegment,
    duration: leftDuration,
    status: sourceSegment.status,
  };

  const [leftLoadHours, rightLoadHours] = splitSegmentMetricValue(
    sourceSegment.loadHours,
    leftDuration,
    rightDuration
  );
  const [leftUnitCount, rightUnitCount] = splitSegmentMetricValue(
    sourceSegment.unitCount,
    leftDuration,
    rightDuration
  );
  leftSegment.loadHours = leftLoadHours;
  leftSegment.unitCount = leftUnitCount;

  const rightSegment: TaskSegment = {
    id: createSegmentUid(taskId),
    startDate: rightStartDate,
    duration: rightDuration,
    status: "todo",
    loadHours: rightLoadHours,
    unitCount: rightUnitCount,
  };

  const nextSegments = [
    ...segments.slice(0, segmentIndex),
    leftSegment,
    rightSegment,
    ...segments.slice(segmentIndex + 1),
  ];

  const rightEnd = getSegmentEndDate(
    rightSegment,
    manualWorkingDates,
    allowWeekend || !isWorkingDay(rightSegment.startDate)
  );

  const overlapsNext =
    segmentIndex + 1 < nextSegments.length - 1 &&
    nextSegments[segmentIndex + 2]?.startDate.getTime() <= rightEnd.getTime();

  const deltaDays = getCalendarDayDiff(rightStartDate, rightStartOriginal);
  return {
    segments: nextSegments,
    movedIndex: segmentIndex + 1,
    deltaDays,
    overlapsNext,
  };
};

const clampProgress = (value: number) => Math.max(0, Math.min(100, Math.round(value)));

const segmentStatusWeight = (status: TaskSegmentStatus) => {
  if (status === "done") return 1;
  if (status === "in-progress") return 0.5;
  return 0;
};

export const calculateTaskProgressFromSegments = (segments: TaskSegment[]) => {
  const normalized = segments.map((segment) => ({
    ...segment,
    duration: normalizeSegmentDuration(segment.duration),
    status: normalizeSegmentStatus(segment.status),
  }));
  const total = normalized.reduce((sum, segment) => sum + segment.duration, 0);
  if (total <= 0) return 0;

  const weightedDone = normalized.reduce(
    (sum, segment) => sum + segment.duration * segmentStatusWeight(segment.status),
    0
  );
  return clampProgress((weightedDone / total) * 100);
};

export const deriveTaskStatusFromProgress = (progress: number): "todo" | "in-progress" | "done" => {
  if (progress <= 0) return "todo";
  if (progress >= 100) return "done";
  return "in-progress";
};

export const distributeSegmentStatusesByProgress = (
  segments: TaskSegment[],
  progress: number
): TaskSegment[] => {
  const safeProgress = clampProgress(progress);
  const normalized = segments.map((segment) => {
    const loadHours = normalizeSegmentMetricValue(segment.loadHours);
    const unitCount = normalizeSegmentMetricValue(segment.unitCount);
    return {
      ...segment,
      duration: normalizeSegmentDuration(segment.duration),
      status: normalizeSegmentStatus(segment.status),
      loadHours,
      unitCount,
    };
  });

  const totalDuration = normalized.reduce((sum, segment) => sum + segment.duration, 0);
  if (totalDuration <= 0) return normalized;

  let remaining = (totalDuration * safeProgress) / 100;
  let inProgressAssigned = false;

  return normalized.map((segment) => {
    if (remaining >= segment.duration - 1e-9) {
      remaining -= segment.duration;
      return { ...segment, status: "done" };
    }

    if (remaining > 1e-9 && !inProgressAssigned) {
      inProgressAssigned = true;
      remaining = 0;
      return { ...segment, status: "in-progress" };
    }

    return { ...segment, status: "todo" };
  });
};
