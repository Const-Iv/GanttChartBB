"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import React, { forwardRef } from "react";

import {
  CALENDAR_WEEK_DAYS,
  type CalendarGridRow,
  formatCalendarDate,
  formatCalendarMonthLabel,
  isSameCalendarDay,
} from "@/lib/calendarDatePicker";
import { createProjectDate, getProjectDateParts } from "@/lib/schedule/projectTimeZone";

export type CalendarPopoverAction = {
  id: string;
  label: string;
  onClick: () => void;
  variant?: "primary" | "secondary";
};

type CalendarPopoverProps = {
  calendarDate: Date;
  rows: CalendarGridRow[];
  selectedDate?: Date | null;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onSelectDate: (date: Date) => void;
  actions?: CalendarPopoverAction[];
  onMouseDown?: React.MouseEventHandler<HTMLDivElement>;
  style?: React.CSSProperties;
  className?: string;
  dayKeyPrefix?: string;
};

export type CalendarPopoverPosition = {
  top: number;
  left: number;
};

type CalendarPopoverAnchorRect = {
  bottom: number;
  left: number;
};

type CalendarPopoverViewport = {
  height: number;
  width: number;
};

export const DEFAULT_CALENDAR_POPOVER_Z_INDEX = 2100;
export const CALENDAR_POPOVER_LAYER_CLASS = "z-[2100]";
export const CALENDAR_POPOVER_MAX_WIDTH = 512;
export const CALENDAR_POPOVER_MAX_HEIGHT = 560;
export const CALENDAR_POPOVER_VIEWPORT_GUTTER = 12;

const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(value, max));

export const getCalendarPopoverPositionForRect = (
  rect: CalendarPopoverAnchorRect,
  viewport: CalendarPopoverViewport,
  offsetY = 6
): CalendarPopoverPosition => {
  const availableWidth = Math.max(0, viewport.width - CALENDAR_POPOVER_VIEWPORT_GUTTER * 2);
  const availableHeight = Math.max(0, viewport.height - CALENDAR_POPOVER_VIEWPORT_GUTTER * 2);
  const popoverWidth = Math.min(CALENDAR_POPOVER_MAX_WIDTH, availableWidth);
  const popoverHeight = Math.min(CALENDAR_POPOVER_MAX_HEIGHT, availableHeight);
  const maxLeft = Math.max(
    CALENDAR_POPOVER_VIEWPORT_GUTTER,
    viewport.width - popoverWidth - CALENDAR_POPOVER_VIEWPORT_GUTTER
  );
  const maxTop = Math.max(
    CALENDAR_POPOVER_VIEWPORT_GUTTER,
    viewport.height - popoverHeight - CALENDAR_POPOVER_VIEWPORT_GUTTER
  );

  return {
    top: clamp(rect.bottom + offsetY, CALENDAR_POPOVER_VIEWPORT_GUTTER, maxTop),
    left: clamp(rect.left, CALENDAR_POPOVER_VIEWPORT_GUTTER, maxLeft),
  };
};

export const getCalendarPopoverPosition = (
  trigger: HTMLElement | null,
  offsetY = 6
): CalendarPopoverPosition | null => {
  if (!trigger || typeof window === "undefined") return null;
  const rect = trigger.getBoundingClientRect();
  return getCalendarPopoverPositionForRect(
    {
      bottom: rect.bottom,
      left: rect.left,
    },
    {
      height: window.innerHeight,
      width: window.innerWidth,
    },
    offsetY
  );
};

export const getCalendarPopoverClassName = (className = "") =>
  [
    "fixed",
    CALENDAR_POPOVER_LAYER_CLASS,
    "w-[min(32rem,calc(100vw-24px))]",
    "max-h-[calc(100vh-24px)]",
    "overflow-y-auto",
    "rounded-[24px]",
    "border",
    "border-brand-gray/80",
    "bg-white",
    "p-5",
    "shadow-[0_18px_48px_rgba(15,23,42,0.18)]",
    className,
  ]
    .filter(Boolean)
    .join(" ");

const CalendarPopover = forwardRef<HTMLDivElement, CalendarPopoverProps>(function CalendarPopover(
  {
    calendarDate,
    rows,
    selectedDate = null,
    onPrevMonth,
    onNextMonth,
    onSelectDate,
    actions = [],
    onMouseDown,
    style,
    className = "",
    dayKeyPrefix = "calendar",
  },
  ref
) {
  const today = new Date();
  const showRowLabels = rows.some(row => row.label);
  const headerGridClassName = showRowLabels
    ? "grid grid-cols-[54px_repeat(7,minmax(0,1fr))] gap-x-2 gap-y-3"
    : "grid grid-cols-7 gap-x-2 gap-y-3";

  return (
    <div
      ref={ref}
      data-calendar-popover="true"
      data-calendar-month-key={formatCalendarDate(calendarDate, "iso").slice(0, 7)}
      onMouseDown={onMouseDown}
      className={getCalendarPopoverClassName(className)}
      style={style}
    >
      <div className="mb-5 flex items-center justify-between gap-3">
        <button
          type="button"
          data-calendar-nav="prev"
          onClick={onPrevMonth}
          className="flex h-10 w-10 items-center justify-center rounded-full text-brand-black transition-colors hover:bg-surface-muted"
          aria-label="Предыдущий месяц"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <div className="text-lg font-semibold text-brand-black capitalize">
          {formatCalendarMonthLabel(calendarDate)}
        </div>
        <button
          type="button"
          data-calendar-nav="next"
          onClick={onNextMonth}
          className="flex h-10 w-10 items-center justify-center rounded-full text-brand-black transition-colors hover:bg-surface-muted"
          aria-label="Следующий месяц"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      </div>

      <div className={`${headerGridClassName} mb-3`}>
        {showRowLabels && (
          <div className="py-1 text-center text-[13px] font-medium text-brand-black/45">
            Н/ЦЦ
          </div>
        )}
        {CALENDAR_WEEK_DAYS.map((day) => (
          <div
            key={`${dayKeyPrefix}-weekday-${day}`}
            className="py-1 text-center text-[15px] font-medium text-brand-black/55"
          >
            {day}
          </div>
        ))}
      </div>

      <div className={headerGridClassName}>
        {rows.map((row, rowIndex) => (
          <React.Fragment key={`${dayKeyPrefix}-row-${rowIndex}`}>
            {showRowLabels && (
              <div className="flex items-center justify-center py-1 text-[13px] text-brand-black/45">
                {row.label || "—"}
              </div>
            )}
            {row.cells.map((day, cellIndex) => {
              if (day === null) {
                return <div key={`${dayKeyPrefix}-empty-${rowIndex}-${cellIndex}`} />;
              }

              const calendarParts = getProjectDateParts(calendarDate);
              const cellDate = createProjectDate(
                calendarParts.year,
                calendarParts.month - 1,
                day
              );
              const isSelected = isSameCalendarDay(cellDate, selectedDate);
              const isToday = isSameCalendarDay(cellDate, today);

              return (
                <button
                  key={`${dayKeyPrefix}-day-${rowIndex}-${cellIndex}`}
                  type="button"
                  data-calendar-day-key={formatCalendarDate(cellDate, "iso")}
                  onClick={() => onSelectDate(cellDate)}
                  className={[
                    "h-11 rounded-xl text-[15px] text-brand-black transition-colors",
                    isSelected
                      ? "bg-brand-yellow font-semibold shadow-[inset_0_0_0_1px_rgba(0,0,0,0.04)]"
                      : isToday
                      ? "bg-brand-yellow/15 font-medium"
                      : "hover:bg-surface-muted",
                  ].join(" ")}
                >
                  {day}
                </button>
              );
            })}
          </React.Fragment>
        ))}
      </div>

      {actions.length > 0 && (
        <div className="mt-5 flex flex-col gap-2">
          {actions.map((action) => (
            <button
              key={action.id}
              type="button"
              onClick={action.onClick}
              className={[
                "min-h-12 rounded-2xl px-4 text-base font-medium transition-colors",
                action.variant === "secondary"
                  ? "border border-brand-gray bg-white text-brand-black hover:bg-surface-muted"
                  : "bg-brand-yellow text-brand-black hover:bg-brand-yellow/85",
              ].join(" ")}
            >
              {action.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
});

export default CalendarPopover;
