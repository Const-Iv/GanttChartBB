export const CALENDAR_WEEK_START = 3;
export const CALENDAR_WEEK_DAYS = ["Ср", "Чт", "Пт", "Сб", "Вс", "Пн", "Вт"] as const;

export type CalendarGridRow = {
  label: string;
  cells: Array<number | null>;
};

export type CalendarDisplayFormat = "short" | "long" | "iso";

const pad = (value: number) => String(value).padStart(2, "0");

export const formatCalendarDate = (date: Date | null, format: CalendarDisplayFormat = "short") => {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return "";
  const day = pad(date.getDate());
  const month = pad(date.getMonth() + 1);
  const year = date.getFullYear();

  if (format === "iso") {
    return `${year}-${month}-${day}`;
  }
  if (format === "long") {
    return `${day}.${month}.${year}`;
  }
  return `${day}.${month}.${String(year).slice(-2)}`;
};

export const formatCalendarMonthLabel = (date: Date) =>
  date.toLocaleString("ru-RU", { month: "long", year: "numeric" });

export const isSameCalendarDay = (left: Date | null | undefined, right: Date | null | undefined) => {
  if (!(left instanceof Date) || Number.isNaN(left.getTime())) return false;
  if (!(right instanceof Date) || Number.isNaN(right.getTime())) return false;
  return (
    left.getFullYear() === right.getFullYear()
    && left.getMonth() === right.getMonth()
    && left.getDate() === right.getDate()
  );
};

export const buildCalendarRows = (
  calendarDate: Date,
  getRowLabel?: (rowStartDate: Date) => string
): CalendarGridRow[] => {
  const year = calendarDate.getFullYear();
  const month = calendarDate.getMonth();
  const firstDay = new Date(year, month, 1);
  const offset = (firstDay.getDay() - CALENDAR_WEEK_START + 7) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const totalCells = offset + daysInMonth;
  const rowCount = Math.ceil(totalCells / 7);

  return Array.from({ length: rowCount }, (_, rowIndex) => {
    const rowStartDayNumber = rowIndex * 7 - offset + 1;
    const rowStartDate = new Date(year, month, rowStartDayNumber);
    const cells = Array.from({ length: 7 }, (_, cellIndex) => {
      const dayNumber = rowStartDayNumber + cellIndex;
      if (dayNumber < 1 || dayNumber > daysInMonth) return null;
      return dayNumber;
    });

    return {
      label: getRowLabel?.(rowStartDate) || "",
      cells,
    };
  });
};
