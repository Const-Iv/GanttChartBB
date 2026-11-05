"use client";

import { Calendar, X } from "lucide-react";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import CalendarPopover, {
  type CalendarPopoverAction,
  getCalendarPopoverPosition,
  type CalendarPopoverPosition,
} from "@/app/_components/CalendarPopover";
import {
  buildCalendarRows,
  formatCalendarDate,
  type CalendarDisplayFormat,
} from "@/lib/calendarDatePicker";
import {
  createProjectDate,
  getProjectDateParts,
  normalizeProjectDate,
} from "@/lib/schedule/projectTimeZone";

type InlineDatePickerProps = {
  value: Date | null;
  onChange: (date: Date | null) => void;
  placeholder?: string;
  ariaLabel?: string;
  title?: string;
  disabled?: boolean;
  className?: string;
  triggerClassName?: string;
  textClassName?: string;
  iconClassName?: string;
  clearButtonClassName?: string;
  popoverClassName?: string;
  showIcon?: boolean;
  stopPropagation?: boolean;
  clearable?: boolean;
  format?: CalendarDisplayFormat;
  dayKeyPrefix?: string;
  getRowLabel?: (rowStartDate: Date) => string;
  actions?: CalendarPopoverAction[];
  offsetY?: number;
  triggerProps?: Record<string, string | number | boolean | undefined>;
  onOpenChange?: (open: boolean) => void;
};

export default function InlineDatePicker({
  value,
  onChange,
  placeholder = "Выбрать дату",
  ariaLabel,
  title,
  disabled = false,
  className = "",
  triggerClassName = "",
  textClassName = "",
  iconClassName = "",
  clearButtonClassName = "",
  popoverClassName = "",
  showIcon = false,
  stopPropagation = true,
  clearable = false,
  format = "short",
  dayKeyPrefix = "inline-date-picker",
  getRowLabel,
  actions,
  offsetY = 6,
  triggerProps,
  onOpenChange,
}: InlineDatePickerProps) {
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [popupPosition, setPopupPosition] = useState<CalendarPopoverPosition | null>(null);
  const [calendarDate, setCalendarDate] = useState(
    () => normalizeProjectDate(value || new Date()) ?? createProjectDate(1970, 0, 1)
  );
  const [popupContainer, setPopupContainer] = useState<HTMLElement | null>(null);

  const rows = useMemo(
    () => buildCalendarRows(calendarDate, getRowLabel),
    [calendarDate, getRowLabel]
  );

  const displayedValue = formatCalendarDate(value, format);

  useEffect(() => {
    onOpenChange?.(isOpen);
  }, [isOpen, onOpenChange]);

  const updatePopupPosition = useCallback(() => {
    setPopupPosition(getCalendarPopoverPosition(triggerRef.current, offsetY));
  }, [offsetY]);

  useEffect(() => {
    if (!isOpen) return;
    updatePopupPosition();

    const handleMouseDown = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (triggerRef.current?.contains(target) || popoverRef.current?.contains(target)) return;
      setIsOpen(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (triggerRef.current?.closest("dialog")) {
          event.preventDefault();
          event.stopPropagation();
          triggerRef.current.focus();
        }
        setIsOpen(false);
      }
    };

    const handleViewportChange = () => {
      updatePopupPosition();
    };

    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", handleViewportChange);
    window.addEventListener("scroll", handleViewportChange, true);

    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", handleViewportChange);
      window.removeEventListener("scroll", handleViewportChange, true);
    };
  }, [isOpen, updatePopupPosition]);

  const stopEvent = (event: React.MouseEvent) => {
    if (stopPropagation) {
      event.stopPropagation();
    }
  };

  const handleToggle = (event: React.MouseEvent<HTMLButtonElement>) => {
    stopEvent(event);
    if (disabled) return;
    // A native modal makes body portals inert. Keep its calendar in the same top layer.
    setPopupContainer(triggerRef.current?.closest("dialog") ?? null);
    setCalendarDate(normalizeProjectDate(value || new Date()) ?? createProjectDate(1970, 0, 1));
    setIsOpen(open => !open);
  };

  const handleSelectDate = (date: Date) => {
    onChange(date);
    setCalendarDate(date);
    setIsOpen(false);
    if (triggerRef.current?.closest("dialog")) triggerRef.current.focus();
  };

  const defaultActions = useMemo<CalendarPopoverAction[]>(() => {
    if (actions && actions.length > 0) return actions;
    return [
      {
        id: "today",
        label: "Сегодня",
        onClick: () => {
          const today = normalizeProjectDate(new Date()) ?? createProjectDate(1970, 0, 1);
          onChange(today);
          setCalendarDate(today);
          setIsOpen(false);
        },
      },
    ];
  }, [actions, onChange]);

  return (
    <div className={`relative inline-flex items-center gap-1 ${className}`.trim()}>
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        title={title}
        disabled={disabled}
        onMouseDown={stopEvent}
        onClick={handleToggle}
        {...triggerProps}
        className={[
          "inline-flex items-center gap-2 rounded-md border border-brand-gray bg-white px-2 py-1 text-xs text-brand-black transition-colors hover:bg-surface-muted/70 disabled:cursor-not-allowed disabled:opacity-60",
          triggerClassName,
        ].join(" ")}
      >
        {showIcon && (
          <Calendar className={["h-4 w-4 shrink-0 text-brand-black/60", iconClassName].join(" ")} />
        )}
        <span className={displayedValue ? textClassName : `text-brand-black/45 ${textClassName}`.trim()}>
          {displayedValue || placeholder}
        </span>
      </button>

      {clearable && value && (
        <button
          type="button"
          aria-label="Очистить дату"
          title="Очистить дату"
          onMouseDown={stopEvent}
          onClick={(event) => {
            stopEvent(event);
            onChange(null);
            setIsOpen(false);
          }}
          className={[
            "flex h-5 w-5 items-center justify-center rounded-full text-brand-black/45 transition-colors hover:bg-surface-muted hover:text-brand-black",
            clearButtonClassName,
          ].join(" ")}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}

      {isOpen && popupPosition && createPortal(
        <CalendarPopover
          ref={popoverRef}
          calendarDate={calendarDate}
          rows={rows}
          selectedDate={value}
          onPrevMonth={() => setCalendarDate(date => {
            const parts = getProjectDateParts(date);
            return createProjectDate(parts.year, parts.month - 2, 1);
          })}
          onNextMonth={() => setCalendarDate(date => {
            const parts = getProjectDateParts(date);
            return createProjectDate(parts.year, parts.month, 1);
          })}
          onSelectDate={handleSelectDate}
          actions={defaultActions}
          onMouseDown={stopEvent}
          style={{ top: popupPosition.top, left: popupPosition.left }}
          className={popoverClassName}
          dayKeyPrefix={dayKeyPrefix}
        />,
        popupContainer ?? document.body
      )}
    </div>
  );
}
