import { normalizeToLocalMidnight } from "@/lib/dateUtils";
import { shiftTaskWorkingDaysWithBreaks } from "@/lib/schedule/dates";
import type { ConstraintType, Task, TaskViolation } from "@/lib/types";

type ConstraintViolation = Extract<TaskViolation, { kind: "constraint" }>;

export interface TaskConstraintViolationInput extends Pick<Task,"constraintMetadata"|"manualWorkingDates"|"breakDates"> {
  constraintType?: ConstraintType;
  constraintDate?: Date | null;
  actualStart: Date;
  actualFinish: Date;
}

const compareByLocalDay = (left: Date, right: Date) =>
  normalizeToLocalMidnight(left).getTime() - normalizeToLocalMidnight(right).getTime();

const buildConstraintViolation = (
  constraintType: ConstraintType,
  constraintDate: Date,
  actualStart: Date,
  actualFinish: Date
): ConstraintViolation => ({
  kind: "constraint",
  constraintType,
  constraintDate,
  actualStart,
  actualFinish,
});

export const getTaskConstraintViolation = ({
  constraintType,
  constraintDate,
  actualStart,
  actualFinish, constraintMetadata, manualWorkingDates, breakDates,
}: TaskConstraintViolationInput): ConstraintViolation | null => {
  if (!constraintType || !constraintDate) {
    return null;
  }

  const startDayDiff = compareByLocalDay(actualStart, constraintDate);
  const finishDay = constraintMetadata?.finishDayConvention === "inclusive"
    ? shiftTaskWorkingDaysWithBreaks(actualFinish, -1, new Set(breakDates), new Set(manualWorkingDates)) : actualFinish;
  const finishDayDiff = compareByLocalDay(finishDay, constraintDate);

  switch (constraintType) {
    case "SNET":
      return startDayDiff < 0
        ? buildConstraintViolation(constraintType, constraintDate, actualStart, actualFinish)
        : null;
    case "SNLT":
      return startDayDiff > 0
        ? buildConstraintViolation(constraintType, constraintDate, actualStart, actualFinish)
        : null;
    case "MSO":
      return startDayDiff !== 0
        ? buildConstraintViolation(constraintType, constraintDate, actualStart, actualFinish)
        : null;
    case "FNET":
      return finishDayDiff < 0
        ? buildConstraintViolation(constraintType, constraintDate, actualStart, actualFinish)
        : null;
    case "FNLT":
      return finishDayDiff > 0
        ? buildConstraintViolation(constraintType, constraintDate, actualStart, actualFinish)
        : null;
    case "MFO":
      return finishDayDiff !== 0
        ? buildConstraintViolation(constraintType, constraintDate, actualStart, actualFinish)
        : null;
    default:
      return null;
  }
};
