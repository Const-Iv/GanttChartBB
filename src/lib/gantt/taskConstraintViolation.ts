import { normalizeToLocalMidnight } from "@/lib/dateUtils";
import type { ConstraintType, TaskViolation } from "@/lib/types";

type ConstraintViolation = Extract<TaskViolation, { kind: "constraint" }>;

export interface TaskConstraintViolationInput {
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
  actualFinish,
}: TaskConstraintViolationInput): ConstraintViolation | null => {
  if (!constraintType || !constraintDate) {
    return null;
  }

  const startDayDiff = compareByLocalDay(actualStart, constraintDate);
  const finishDayDiff = compareByLocalDay(actualFinish, constraintDate);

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
