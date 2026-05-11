import type { TaskAssignment } from "@/lib/types";

const roundHoursValue = (value: number, precision = 4) => {
  const factor = 10 ** precision;
  return Math.round(value * factor) / factor;
};

export const getAssignmentActualHours = (assignment: Pick<TaskAssignment, "actualHours" | "actualDaily">) => {
  const actualDaily = assignment.actualDaily;
  if (actualDaily && Object.keys(actualDaily).length > 0) {
    return roundHoursValue(
      Object.values(actualDaily).reduce((sum, value) => sum + (Number.isFinite(value) ? value : 0), 0),
      4
    );
  }

  return Number.isFinite(assignment.actualHours) ? assignment.actualHours || 0 : 0;
};

const parseDateKey = (value: string) => {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, (month || 1) - 1, day || 1);
};

export const getAssignmentActualCost = (
  assignment: Pick<TaskAssignment, "actualHours" | "actualDaily">,
  {
    fallbackDate,
    getHourlyRateForDate,
  }: {
    fallbackDate: Date;
    getHourlyRateForDate: (date: Date) => number;
  }
) => {
  const actualDaily = assignment.actualDaily;
  if (actualDaily && Object.keys(actualDaily).length > 0) {
    return Object.entries(actualDaily).reduce((sum, [dateKey, hours]) => {
      if (!Number.isFinite(hours) || hours <= 0) return sum;
      return sum + hours * getHourlyRateForDate(parseDateKey(dateKey));
    }, 0);
  }

  return getAssignmentActualHours(assignment) * getHourlyRateForDate(fallbackDate);
};
