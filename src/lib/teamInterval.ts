import {
  formatProjectDateKey,
  parseProjectDateKey,
} from "@/lib/schedule/projectTimeZone";

export type ProjectToTodayInterval = {
  start: Date;
  end: Date;
  projectStartsAfterToday: boolean;
};

export const buildProjectToTodayInterval = (
  projectStartDate: Date,
  now = new Date()
): ProjectToTodayInterval => {
  const projectStartKey = formatProjectDateKey(projectStartDate);
  const todayKey = formatProjectDateKey(now);

  if (projectStartKey > todayKey) {
    const today = parseProjectDateKey(todayKey);
    return {
      start: today,
      end: today,
      projectStartsAfterToday: true,
    };
  }

  return {
    start: parseProjectDateKey(projectStartKey),
    end: parseProjectDateKey(todayKey),
    projectStartsAfterToday: false,
  };
};
