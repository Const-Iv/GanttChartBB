const WORK_HOURS_INPUT_PATTERN = /^([+-])?(\d+):([0-5]\d)(?::([0-5]\d))?$/;
const DECIMAL_HOURS_INPUT_PATTERN = /^[+-]?(?:\d+|\d*[.,]\d+)$/;

export const formatWorkHours = (hours: number): string => {
  if (!Number.isFinite(hours)) return "0:00";

  const totalMinutes = Math.round(Math.abs(hours) * 60);
  const wholeHours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const sign = hours < 0 && totalMinutes > 0 ? "-" : "";

  return `${sign}${wholeHours}:${String(minutes).padStart(2, "0")}`;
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
    const totalMinutes = Math.round((hours * 3600 + minutes * 60 + seconds) / 60);
    return sign * (totalMinutes / 60);
  }

  if (!DECIMAL_HOURS_INPUT_PATTERN.test(value)) return null;

  const parsed = Number(value.replace(",", "."));
  return Number.isFinite(parsed) ? parsed : null;
};
