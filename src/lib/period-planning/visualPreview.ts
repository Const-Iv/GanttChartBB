import type {
  PeriodPlanningDeadlineDriver,
  PeriodPlanningPreview,
  PeriodPlanningRequest,
  PeriodPlanningTaskChange,
} from "@/lib/period-planning/types";
import type { Group, ProjectSnapshot, Task } from "@/lib/types";
import { parseProjectDateKey } from "@/lib/schedule/projectTimeZone";

export interface PeriodPlanningVisualTaskRow {
  taskId: string;
  taskName: string;
  groupId: string;
  groupName: string;
  groupColor: string;
  groupOrder: number;
  parentId: string | null;
  parentName: string | null;
  taskOrder: number;
  level: number;
  resourceName: string;
  previousStartDate: string | null;
  previousEndDate: string | null;
  nextStartDate: string | null;
  nextEndDate: string | null;
  reason: string;
  workHours: number;
  isAutoVisible: boolean;
}

export interface PeriodPlanningVisualFilterOption {
  id: string;
  label: string;
  isAutoVisible: boolean;
}

export interface PeriodPlanningVisualResourceLoadRow {
  resourceName: string;
  taskCount: number;
  workHours: number;
  isAutoVisible: boolean;
}

export interface PeriodPlanningVisualPreviewModel {
  rangeStartDate: string;
  rangeEndDate: string;
  autoVisibleTaskIds: string[];
  rows: PeriodPlanningVisualTaskRow[];
  deadlineDrivers: PeriodPlanningDeadlineDriver[];
  groupOptions: PeriodPlanningVisualFilterOption[];
  resourceOptions: PeriodPlanningVisualFilterOption[];
  resourceLoadRows: PeriodPlanningVisualResourceLoadRow[];
}

const parseDateKey = (value: string | null | undefined): number | null => {
  if (!value) return null;
  const parsed = parseProjectDateKey(value);
  return Number.isFinite(parsed.getTime()) ? parsed.getTime() : null;
};

const getInclusiveDayCount = (startTime: number, endTime: number): number =>
  Math.max(1, Math.round((endTime - startTime) / (24 * 60 * 60 * 1000)) + 1);

const dateRangeTouches = ({
  start,
  end,
  rangeStart,
  rangeEnd,
}: {
  start: string | null;
  end: string | null;
  rangeStart: string;
  rangeEnd: string;
}): boolean => {
  const startTime = parseDateKey(start);
  const endTime = parseDateKey(end);
  const rangeStartTime = parseDateKey(rangeStart);
  const rangeEndTime = parseDateKey(rangeEnd);
  if (startTime === null || endTime === null || rangeStartTime === null || rangeEndTime === null) return false;
  return startTime <= rangeEndTime && endTime >= rangeStartTime;
};

const getResourceLabel = (snapshot: ProjectSnapshot, task: Task | undefined, change: PeriodPlanningTaskChange): string => {
  if (change.resourceName) return change.resourceName;
  const resourceId = task?.assignedResources?.[0];
  const resource = resourceId ? snapshot.resources.find((item) => item.id === resourceId) : null;
  if (!resource) return "Без исполнителя";
  const fullName = `${resource.firstName} ${resource.lastName}`.trim();
  return resource.nickname || fullName || resource.id;
};

const getGroup = (snapshot: ProjectSnapshot, groupId: string): Group => {
  const group = snapshot.groups.find((item) => item.id === groupId);
  return group ?? { id: groupId, name: groupId || "Без группы", color: "#e5e7eb", isCollapsed: false, order: 9999 };
};

const getPlannedHoursInRange = (
  task: Task | undefined,
  rangeStart: string,
  rangeEnd: string
): number | null => {
  const entries = Object.entries(task?.plannedDailyHours ?? {});
  if (entries.length === 0) return null;
  const rangeStartTime = parseDateKey(rangeStart);
  const rangeEndTime = parseDateKey(rangeEnd);
  if (rangeStartTime === null || rangeEndTime === null) return null;

  return entries.reduce((sum, [dateKey, hours]) => {
    const time = parseDateKey(dateKey);
    if (time === null || time < rangeStartTime || time > rangeEndTime) return sum;
    return sum + (Number.isFinite(hours) ? Math.max(0, hours) : 0);
  }, 0);
};

const getFallbackHoursInRange = (row: PeriodPlanningVisualTaskRow, request: PeriodPlanningRequest): number => {
  const startTime = parseDateKey(row.nextStartDate);
  const endTime = parseDateKey(row.nextEndDate);
  const rangeStartTime = parseDateKey(request.range.startDate);
  const rangeEndTime = parseDateKey(request.range.endDate);
  if (startTime === null || endTime === null || rangeStartTime === null || rangeEndTime === null) return 0;

  const overlapStart = Math.max(startTime, rangeStartTime);
  const overlapEnd = Math.min(endTime, rangeEndTime);
  if (overlapStart > overlapEnd) return 0;

  const taskDays = getInclusiveDayCount(startTime, endTime);
  const overlapDays = getInclusiveDayCount(overlapStart, overlapEnd);
  return (row.workHours * overlapDays) / taskDays;
};

const getRowPeriodWorkHours = (
  row: PeriodPlanningVisualTaskRow,
  plannedTask: Task | undefined,
  request: PeriodPlanningRequest
): number => {
  const plannedHours = getPlannedHoursInRange(plannedTask, request.range.startDate, request.range.endDate);
  if (plannedHours !== null) return plannedHours;
  return getFallbackHoursInRange(row, request);
};

const isTaskAutoVisible = (change: PeriodPlanningTaskChange, request: PeriodPlanningRequest): boolean =>
  dateRangeTouches({
    start: change.previousStartDate,
    end: change.previousEndDate,
    rangeStart: request.range.startDate,
    rangeEnd: request.range.endDate,
  }) ||
  dateRangeTouches({
    start: change.nextStartDate,
    end: change.nextEndDate,
    rangeStart: request.range.startDate,
    rangeEnd: request.range.endDate,
  });

const sortRows = (left: PeriodPlanningVisualTaskRow, right: PeriodPlanningVisualTaskRow): number =>
  left.groupOrder - right.groupOrder ||
  left.parentName?.localeCompare(right.parentName ?? "", "ru") ||
  left.taskOrder - right.taskOrder ||
  left.taskName.localeCompare(right.taskName, "ru");

export const buildPeriodPlanningVisualPreview = ({
  snapshot,
  preview,
  request,
}: {
  snapshot: ProjectSnapshot;
  preview: PeriodPlanningPreview;
  request: PeriodPlanningRequest;
}): PeriodPlanningVisualPreviewModel => {
  const taskById = new Map(snapshot.tasksData.map((task) => [task.id, task]));
  const afterTaskById = new Map(preview.application?.afterProjectState.tasksData.map((task) => [task.id, task]) ?? []);
  const rows = preview.taskChanges
    .map((change): PeriodPlanningVisualTaskRow => {
      const task = taskById.get(change.taskId);
      const group = getGroup(snapshot, task?.groupId ?? "");
      const parent = task?.parentId ? taskById.get(task.parentId) ?? null : null;
      return {
        taskId: change.taskId,
        taskName: change.taskName,
        groupId: group.id,
        groupName: group.name,
        groupColor: group.color,
        groupOrder: group.order,
        parentId: task?.parentId ?? null,
        parentName: parent?.name ?? null,
        taskOrder: task?.order ?? 9999,
        level: task?.level ?? 0,
        resourceName: getResourceLabel(snapshot, task, change),
        previousStartDate: change.previousStartDate,
        previousEndDate: change.previousEndDate,
        nextStartDate: change.nextStartDate,
        nextEndDate: change.nextEndDate,
        reason: change.reason,
        workHours: change.workHours,
        isAutoVisible: isTaskAutoVisible(change, request),
      };
    })
    .sort(sortRows);

  const autoVisibleTaskIds = rows.filter((row) => row.isAutoVisible).map((row) => row.taskId);
  const autoGroupIds = new Set(rows.filter((row) => row.isAutoVisible).map((row) => row.groupId));
  const autoResourceNames = new Set(rows.filter((row) => row.isAutoVisible).map((row) => row.resourceName));

  const groupOptions = Array.from(new Map(rows.map((row) => [row.groupId, row])).values())
    .map((row) => ({
      id: row.groupId,
      label: row.groupName,
      isAutoVisible: autoGroupIds.has(row.groupId),
    }))
    .sort((left, right) => left.label.localeCompare(right.label, "ru"));

  const resourceOptions = Array.from(new Set(rows.map((row) => row.resourceName)))
    .map((resourceName) => ({
      id: resourceName,
      label: resourceName,
      isAutoVisible: autoResourceNames.has(resourceName),
    }))
    .sort((left, right) => left.label.localeCompare(right.label, "ru"));

  const resourceLoadRows = Array.from(
    rows.reduce((map, row) => {
      const periodWorkHours = getRowPeriodWorkHours(row, afterTaskById.get(row.taskId), request);
      if (periodWorkHours <= 0.005) return map;
      const current =
        map.get(row.resourceName) ??
        ({
          resourceName: row.resourceName,
          taskCount: 0,
          workHours: 0,
          isAutoVisible: false,
        } satisfies PeriodPlanningVisualResourceLoadRow);
      current.taskCount += 1;
      current.workHours = Number((current.workHours + periodWorkHours).toFixed(2));
      current.isAutoVisible ||= row.isAutoVisible;
      map.set(row.resourceName, current);
      return map;
    }, new Map<string, PeriodPlanningVisualResourceLoadRow>())
  ).map(([, row]) => row);

  return {
    rangeStartDate: request.range.startDate,
    rangeEndDate: request.range.endDate,
    autoVisibleTaskIds,
    rows,
    deadlineDrivers: preview.deadlineExplanation.deadlineHolderTasks,
    groupOptions,
    resourceOptions,
    resourceLoadRows,
  };
};
