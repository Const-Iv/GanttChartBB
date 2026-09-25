import workHoursFormat from "../../backend/src/lib/workHoursFormat";

const WORK_HOURS_INPUT_PATTERN = /^([+-])?(\d+):([0-5]\d)(?::([0-5]\d))?$/;
const DECIMAL_HOURS_INPUT_PATTERN = /^[+-]?(?:\d+|\d*[.,]\d+)(?:e[+-]?\d+)?$/i;

export const { formatWorkHours, formatWorkDuration } = workHoursFormat;

// Editable values must survive focus/blur without display rounding changing work.
export const formatWorkHoursInput = (hours: number | null | undefined): string => {
  if (typeof hours !== "number" || !Number.isFinite(hours)) return "";
  const seconds = Math.round(Math.abs(hours) * 3600);
  if (seconds / 3600 !== Math.abs(hours)) return String(hours);
  const value = `${hours < 0 ? "-" : ""}${Math.floor(seconds / 3600)}:${String(Math.floor(seconds / 60) % 60).padStart(2, "0")}`;
  return seconds % 60 ? `${value}:${String(seconds % 60).padStart(2, "0")}` : value;
};

export const parseWorkHours = (raw: string): number => {
  const parsedInput = parseWorkHoursInput(raw);
  if (parsedInput !== null) return parsedInput;

  return 0;
};

export const parseWorkHoursInput = (raw: string): number | null => {
  const value = String(raw || "").trim();
  if (!value) return null;

  const timeMatch = value.match(WORK_HOURS_INPUT_PATTERN);
  if (timeMatch) {
    const sign = timeMatch[1] === "-" ? -1 : 1;
    const hours = Number(timeMatch[2]);
    const minutes = Number(timeMatch[3]);
    const seconds = Number(timeMatch[4] || 0);
    const totalSeconds = hours * 3600 + minutes * 60 + seconds;
    return Number.isFinite(totalSeconds) ? sign * (totalSeconds / 3600) : null;
  }

  if (!DECIMAL_HOURS_INPUT_PATTERN.test(value)) return null;

  const parsed = Number(value.replace(",", "."));
  return Number.isFinite(parsed) ? parsed : null;
};
