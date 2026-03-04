import { getCalendarDaySpanInclusive } from "@/lib/dateUtils";
import type { Group, Task } from "@/lib/types";

export type MilestoneMarker = {
  taskId: string;
  taskName: string;
  groupName: string;
  dayIndex: number;
};

export type MilestoneAggregate = {
  milestoneCount: number;
  milestoneTitle: string;
  milestones: MilestoneMarker[];
};

export type MilestoneMarkers = {
  byDayIndex: Map<number, MilestoneMarker[]>;
  getDayAggregate: (dayIndex: number) => MilestoneAggregate;
  getRangeAggregate: (startIndex: number, endIndex: number) => MilestoneAggregate;
};

type BuildMilestoneMarkersInput = {
  tasks: Task[];
  projectStartDate: Date;
  totalProjectDays: number;
  groups: Group[];
  titleLimit?: number;
};

const DEFAULT_TITLE_LIMIT = 8;
const FALLBACK_GROUP_NAME = "Без группы";

const createEmptyAggregate = (): MilestoneAggregate => ({
  milestoneCount: 0,
  milestoneTitle: "",
  milestones: [],
});

const buildMilestoneTitle = (
  milestones: MilestoneMarker[],
  titleLimit: number
): string => {
  if (milestones.length === 0) return "";

  const lines = milestones
    .slice(0, titleLimit)
    .map(milestone => `◆ ${milestone.taskName} (${milestone.groupName})`);
  const hiddenCount = milestones.length - lines.length;

  if (hiddenCount > 0) {
    lines.push(`+${hiddenCount} еще`);
  }

  return [`Вехи: ${milestones.length}`, ...lines].join("\n");
};

const createAggregate = (
  milestones: MilestoneMarker[],
  titleLimit: number
): MilestoneAggregate => ({
  milestoneCount: milestones.length,
  milestoneTitle: buildMilestoneTitle(milestones, titleLimit),
  milestones: [...milestones],
});

export const buildMilestoneMarkers = ({
  tasks,
  projectStartDate,
  totalProjectDays,
  groups,
  titleLimit = DEFAULT_TITLE_LIMIT,
}: BuildMilestoneMarkersInput): MilestoneMarkers => {
  const safeTotalProjectDays = Number.isFinite(totalProjectDays)
    ? Math.max(0, Math.floor(totalProjectDays))
    : 0;
  const safeTitleLimit = Number.isFinite(titleLimit)
    ? Math.max(1, Math.floor(titleLimit))
    : DEFAULT_TITLE_LIMIT;

  const emptyAggregate = createEmptyAggregate();
  const byDayIndex = new Map<number, MilestoneMarker[]>();
  const dayAggregates = new Map<number, MilestoneAggregate>();

  if (safeTotalProjectDays <= 0 || tasks.length === 0) {
    return {
      byDayIndex,
      getDayAggregate: () => emptyAggregate,
      getRangeAggregate: () => emptyAggregate,
    };
  }

  const groupNameById = new Map(groups.map(group => [group.id, group.name]));

  tasks.forEach(task => {
    if (task.isMilestone !== true || task.isParent) return;

    const dayIndex = getCalendarDaySpanInclusive(projectStartDate, task.startDate) - 1;
    if (dayIndex < 0 || dayIndex >= safeTotalProjectDays) return;

    const marker: MilestoneMarker = {
      taskId: task.id,
      taskName: task.name,
      groupName: groupNameById.get(task.groupId) ?? FALLBACK_GROUP_NAME,
      dayIndex,
    };

    const existing = byDayIndex.get(dayIndex);
    if (existing) {
      existing.push(marker);
      return;
    }

    byDayIndex.set(dayIndex, [marker]);
  });

  byDayIndex.forEach((milestones, dayIndex) => {
    dayAggregates.set(dayIndex, createAggregate(milestones, safeTitleLimit));
  });

  return {
    byDayIndex,
    getDayAggregate: (dayIndex: number): MilestoneAggregate => {
      return dayAggregates.get(dayIndex) ?? emptyAggregate;
    },
    getRangeAggregate: (startIndex: number, endIndex: number): MilestoneAggregate => {
      if (!Number.isFinite(startIndex) || !Number.isFinite(endIndex)) {
        return emptyAggregate;
      }

      const from = Math.max(0, Math.min(startIndex, endIndex));
      const to = Math.min(
        safeTotalProjectDays - 1,
        Math.max(startIndex, endIndex)
      );

      if (from > to) return emptyAggregate;

      const milestones: MilestoneMarker[] = [];
      for (let dayIndex = from; dayIndex <= to; dayIndex += 1) {
        const dayMilestones = byDayIndex.get(dayIndex);
        if (dayMilestones && dayMilestones.length > 0) {
          milestones.push(...dayMilestones);
        }
      }

      return createAggregate(milestones, safeTitleLimit);
    },
  };
};
