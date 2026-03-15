import type { WeeklyReportProfile } from "@/lib/types";

export type ProjectStartDateSyncInput = {
  previousProjectStartDate: Date;
  nextProjectStartDate: Date;
  projectDeadlineDate: Date | null;
  weeklyProfile: WeeklyReportProfile | null;
  teamIntervalStart: Date | null;
  analyticsIntervalStart: Date | null;
  analyticsIntervalEnd: Date | null;
  analyticsIntervalIsDefault: boolean;
};

export type ProjectStartDateSyncResult = {
  weeklyProfile: WeeklyReportProfile | null;
  teamIntervalStart: Date | null;
  analyticsIntervalStart: Date | null;
  analyticsIntervalEnd: Date | null;
};

const normalizeLocalMidnight = (value: Date) =>
  new Date(value.getFullYear(), value.getMonth(), value.getDate());

const cloneDate = (value: Date | null) => (value ? new Date(value) : null);

const isSameLocalDate = (left: Date | null, right: Date | null) => {
  if (!left || !right) return false;
  return normalizeLocalMidnight(left).getTime() === normalizeLocalMidnight(right).getTime();
};

export const syncProjectStartDateDefaults = ({
  previousProjectStartDate,
  nextProjectStartDate,
  projectDeadlineDate,
  weeklyProfile,
  teamIntervalStart,
  analyticsIntervalStart,
  analyticsIntervalEnd,
  analyticsIntervalIsDefault,
}: ProjectStartDateSyncInput): ProjectStartDateSyncResult => {
  const nextProjectStartClone = new Date(nextProjectStartDate);
  const deadlineFallback = projectDeadlineDate ? new Date(projectDeadlineDate) : new Date(nextProjectStartDate);

  const nextWeeklyProfile = weeklyProfile
    ? {
        ...weeklyProfile,
        kickoffDate:
          weeklyProfile.kickoffDate === null || isSameLocalDate(weeklyProfile.kickoffDate, previousProjectStartDate)
            ? nextProjectStartClone
            : cloneDate(weeklyProfile.kickoffDate),
        deadlineDate: cloneDate(weeklyProfile.deadlineDate),
      }
    : null;

  const nextTeamIntervalStart =
    teamIntervalStart && isSameLocalDate(teamIntervalStart, previousProjectStartDate)
      ? nextProjectStartClone
      : cloneDate(teamIntervalStart);

  return {
    weeklyProfile: nextWeeklyProfile,
    teamIntervalStart: nextTeamIntervalStart,
    analyticsIntervalStart: analyticsIntervalIsDefault ? nextProjectStartClone : cloneDate(analyticsIntervalStart),
    analyticsIntervalEnd: analyticsIntervalIsDefault ? deadlineFallback : cloneDate(analyticsIntervalEnd),
  };
};
