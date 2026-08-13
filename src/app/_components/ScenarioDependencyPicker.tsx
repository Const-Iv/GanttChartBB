"use client";

import { Check, ChevronDown, Search } from "lucide-react";
import {
  type KeyboardEvent as ReactKeyboardEvent,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import type { ScenarioLine } from "@/lib/types";
import {
  buildScenarioDependencyPickerModel,
  type ScenarioDependencyPickerCourse,
  type ScenarioDependencyPickerOption,
} from "@/lib/scenarios/scenarioDependencyPicker";

type PopupPosition = {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
  translateAbove: boolean;
};

type ScenarioDependencyPickerProps = {
  lines: readonly ScenarioLine[];
  currentLineId: string;
  value: string | null;
  onChange: (predecessorLineId: string | null) => void;
  taskTypeNameById: ReadonlyMap<string, string>;
  epicNameById: ReadonlyMap<string, string>;
  courseNameById: ReadonlyMap<string, string>;
};

const POPUP_WIDTH = 360;
const POPUP_MAX_HEIGHT = 380;
const VIEWPORT_GUTTER = 8;
const TRIGGER_GAP = 4;
const PICKER_OPEN_EVENT = "ganttbb:scenario-dependency-picker-open";

const getPopupPosition = (trigger: HTMLButtonElement | null): PopupPosition | null => {
  if (!trigger || typeof window === "undefined") return null;

  const rect = trigger.getBoundingClientRect();
  const viewport = window.visualViewport;
  const viewportLeft = viewport?.offsetLeft ?? 0;
  const viewportTop = viewport?.offsetTop ?? 0;
  const viewportWidth = viewport?.width ?? window.innerWidth;
  const viewportHeight = viewport?.height ?? window.innerHeight;
  const viewportRight = viewportLeft + viewportWidth;
  const viewportBottom = viewportTop + viewportHeight;
  const width = Math.max(0, Math.min(POPUP_WIDTH, viewportWidth - VIEWPORT_GUTTER * 2));
  const left = Math.max(
    viewportLeft + VIEWPORT_GUTTER,
    Math.min(rect.left, viewportRight - width - VIEWPORT_GUTTER)
  );
  const availableBelow = viewportBottom - rect.bottom - TRIGGER_GAP - VIEWPORT_GUTTER;
  const availableAbove = rect.top - viewportTop - TRIGGER_GAP - VIEWPORT_GUTTER;
  const opensAbove = availableBelow < 240 && availableAbove > availableBelow;
  const maxHeight = Math.max(0, Math.min(POPUP_MAX_HEIGHT, opensAbove ? availableAbove : availableBelow));

  return {
    top: opensAbove ? rect.top - TRIGGER_GAP : rect.bottom + TRIGGER_GAP,
    left,
    width,
    maxHeight,
    translateAbove: opensAbove,
  };
};

const stopPropagation = (event: React.SyntheticEvent) => event.stopPropagation();

export default function ScenarioDependencyPicker({
  lines,
  currentLineId,
  value,
  onChange,
  taskTypeNameById,
  epicNameById,
  courseNameById,
}: ScenarioDependencyPickerProps) {
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popupRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const popupId = useId();
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [otherCoursesOpen, setOtherCoursesOpen] = useState(false);
  const [popupPosition, setPopupPosition] = useState<PopupPosition | null>(null);

  const unfilteredModel = useMemo(
    () =>
      buildScenarioDependencyPickerModel({
        lines,
        currentLineId,
        selectedLineId: value,
        taskTypeNameById,
        epicNameById,
        courseNameById,
    }),
    [courseNameById, currentLineId, epicNameById, lines, taskTypeNameById, value]
  );
  const model = useMemo(() => {
    if (!query.trim()) return unfilteredModel;
    return buildScenarioDependencyPickerModel({
      lines,
      currentLineId,
      selectedLineId: value,
      query,
      taskTypeNameById,
      epicNameById,
      courseNameById,
    });
  }, [courseNameById, currentLineId, epicNameById, lines, query, taskTypeNameById, unfilteredModel, value]);
  const selected = unfilteredModel.selected;
  const hasSearchQuery = Boolean(query.trim());
  const visibleOtherCourses = hasSearchQuery ? model.otherCourses : unfilteredModel.otherCourses;
  const showOtherCourses = (hasSearchQuery || otherCoursesOpen) && visibleOtherCourses.length > 0;
  const otherCourseTaskCount = visibleOtherCourses.reduce(
    (sum, course) => sum + course.epics.reduce((epicSum, epic) => epicSum + epic.options.length, 0),
    0
  );

  const updatePosition = useCallback(() => {
    setPopupPosition(getPopupPosition(triggerRef.current));
  }, []);

  const closePicker = useCallback((restoreFocus: boolean) => {
    setIsOpen(false);
    setQuery("");
    if (restoreFocus) {
      window.requestAnimationFrame(() => triggerRef.current?.focus());
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;

    updatePosition();
    window.requestAnimationFrame(() => searchRef.current?.focus());

    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (triggerRef.current?.contains(target) || popupRef.current?.contains(target)) return;
      closePicker(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      closePicker(true);
    };
    const handleViewportChange = () => updatePosition();
    const handleOtherPickerOpen = (event: Event) => {
      if (!(event instanceof CustomEvent) || event.detail === currentLineId) return;
      closePicker(false);
    };
    const visualViewport = window.visualViewport;

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", handleViewportChange);
    window.addEventListener("scroll", handleViewportChange, true);
    window.addEventListener(PICKER_OPEN_EVENT, handleOtherPickerOpen);
    visualViewport?.addEventListener("resize", handleViewportChange);
    visualViewport?.addEventListener("scroll", handleViewportChange);

    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", handleViewportChange);
      window.removeEventListener("scroll", handleViewportChange, true);
      window.removeEventListener(PICKER_OPEN_EVENT, handleOtherPickerOpen);
      visualViewport?.removeEventListener("resize", handleViewportChange);
      visualViewport?.removeEventListener("scroll", handleViewportChange);
    };
  }, [closePicker, currentLineId, isOpen, updatePosition]);

  const openPicker = () => {
    window.dispatchEvent(new CustomEvent(PICKER_OPEN_EVENT, { detail: currentLineId }));
    setQuery("");
    setOtherCoursesOpen(false);
    setPopupPosition(getPopupPosition(triggerRef.current));
    setIsOpen(true);
  };

  const handleSelect = (nextValue: string | null) => {
    onChange(nextValue);
    closePicker(true);
  };

  const handlePopupKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const popup = popupRef.current;
    if (!popup) return;

    const optionButtons = Array.from(
      popup.querySelectorAll<HTMLButtonElement>('[data-scenario-dependency-focusable="true"]')
    ).filter(control => control.getClientRects().length > 0);

    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (optionButtons.length === 0) return;
      event.preventDefault();
      const currentIndex = optionButtons.findIndex(control => control === document.activeElement);
      const direction = event.key === "ArrowDown" ? 1 : -1;
      const fallbackIndex = direction > 0 ? 0 : optionButtons.length - 1;
      const nextIndex = currentIndex < 0
        ? fallbackIndex
        : (currentIndex + direction + optionButtons.length) % optionButtons.length;
      optionButtons[nextIndex]?.focus();
      return;
    }

    if ((event.key === "Home" || event.key === "End") && document.activeElement !== searchRef.current) {
      if (optionButtons.length === 0) return;
      event.preventDefault();
      optionButtons[event.key === "Home" ? 0 : optionButtons.length - 1]?.focus();
      return;
    }

    if (event.key !== "Tab") return;
    const focusableControls = [searchRef.current, ...optionButtons].filter(
      (control): control is HTMLInputElement | HTMLButtonElement => Boolean(control)
    );
    if (focusableControls.length === 0) return;

    const currentIndex = focusableControls.findIndex(control => control === document.activeElement);
    const atStart = currentIndex <= 0;
    const atEnd = currentIndex === focusableControls.length - 1;
    if ((event.shiftKey && atStart) || (!event.shiftKey && atEnd)) {
      event.preventDefault();
      focusableControls[event.shiftKey ? focusableControls.length - 1 : 0]?.focus();
    }
  };

  const renderOption = (option: ScenarioDependencyPickerOption, showFullContext: boolean) => {
    const isSelected = value === option.id;
    return (
      <button
        key={option.id}
        type="button"
        data-scenario-dependency-option={option.id}
        data-scenario-dependency-external={option.isExternal ? "true" : "false"}
        aria-pressed={isSelected}
        title={option.fullLabel}
        onClick={() => handleSelect(option.id)}
        data-scenario-dependency-focusable="true"
        className={`grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-2 py-1 text-left text-[11px] leading-4 transition-colors hover:bg-brand-gray focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-yellow/80 ${
          isSelected ? "bg-brand-yellow/20 font-semibold" : "bg-white"
        }`}
      >
        <span className="min-w-0 truncate text-brand-black">
          {showFullContext ? option.fullLabel : option.taskLabel}
        </span>
        <span className="flex shrink-0 items-center gap-1 text-[9px] text-brand-black/45">
          {!showFullContext && `строка ${option.sourceIndex + 1}`}
          {isSelected && <Check aria-hidden="true" className="h-3 w-3 text-brand-black" />}
        </span>
      </button>
    );
  };

  const renderCourse = (course: ScenarioDependencyPickerCourse, showFullContext: boolean) => (
    <div key={course.id} data-scenario-dependency-course={course.id}>
      {showFullContext && (
        <div className="border-b border-brand-gray/70 bg-surface-muted px-2 py-1 text-[10px] font-semibold text-brand-black/70">
          {course.label}
        </div>
      )}
      {course.epics.map(epic => (
        <div key={`${course.id}-${epic.id}`}>
          <div className="px-2 pb-0.5 pt-1.5 text-[9px] font-semibold uppercase tracking-wide text-brand-black/45">
            {epic.label}
          </div>
          {epic.options.map(option => renderOption(option, showFullContext))}
        </div>
      ))}
    </div>
  );

  return (
    <div className="min-w-0">
      <button
        ref={triggerRef}
        type="button"
        data-scenario-dependency-trigger={currentLineId}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-controls={isOpen ? popupId : undefined}
        title={selected?.fullLabel ?? "Нет зависимости"}
        onMouseDown={stopPropagation}
        onClick={() => (isOpen ? closePicker(false) : openPicker())}
        className="flex w-full min-w-0 items-center justify-between gap-1 rounded border border-brand-gray bg-white px-2 py-1 text-left text-xs text-brand-black transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-yellow/70"
      >
        <span className={`min-w-0 truncate ${selected ? "" : "text-brand-black/55"}`}>
          {selected?.fullLabel ?? "Нет"}
        </span>
        <ChevronDown aria-hidden="true" className={`h-3 w-3 shrink-0 transition-transform ${isOpen ? "rotate-180" : ""}`} />
      </button>

      {isOpen &&
        popupPosition &&
        createPortal(
          <div
            ref={popupRef}
            id={popupId}
            role="dialog"
            aria-label="Выбор предшествующей задачи"
            data-scenario-dependency-popover={currentLineId}
            onMouseDown={stopPropagation}
            onKeyDown={handlePopupKeyDown}
            className="fixed z-[1400] overflow-hidden rounded-md border border-brand-gray bg-white text-brand-black shadow-xl"
            style={{
              top: popupPosition.top,
              left: popupPosition.left,
              width: popupPosition.width,
              maxHeight: popupPosition.maxHeight,
              maxWidth: `calc(100vw - ${VIEWPORT_GUTTER * 2}px)`,
              transform: popupPosition.translateAbove ? "translateY(-100%)" : undefined,
            }}
          >
            <div className="border-b border-brand-gray bg-white p-2">
              <label className="relative block">
                <span className="sr-only">Найти задачу, эпик или курс</span>
                <Search aria-hidden="true" className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-brand-black/40" />
                <input
                  ref={searchRef}
                  type="search"
                  value={query}
                  onChange={event => setQuery(event.target.value)}
                  placeholder="Найти задачу, эпик или курс…"
                  className="w-full rounded border border-brand-gray bg-white py-1.5 pl-7 pr-2 text-base text-brand-black placeholder:text-brand-black/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-yellow/70 sm:text-xs"
                />
              </label>
            </div>

            <div className="overflow-y-auto overscroll-contain" style={{ maxHeight: Math.max(0, popupPosition.maxHeight - 50) }}>
              <button
                type="button"
                data-scenario-dependency-focusable="true"
                aria-pressed={!value}
                onClick={() => handleSelect(null)}
                className={`grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-b border-brand-gray/70 px-2 py-1.5 text-left text-[11px] hover:bg-brand-gray focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-yellow/80 ${
                  !value ? "bg-brand-yellow/20 font-semibold" : "bg-white"
                }`}
              >
                <span>Нет</span>
                {!value && <Check aria-hidden="true" className="h-3 w-3" />}
              </button>

              {model.currentCourse && (
                <section aria-label={`Текущий курс: ${model.currentCourse.label}`}>
                  <div className="border-b border-brand-gray/70 bg-brand-yellow/25 px-2 py-1.5 text-[10px] font-semibold text-brand-black">
                    Текущий курс · {model.currentCourse.label}
                  </div>
                  {renderCourse(model.currentCourse, false)}
                </section>
              )}

              {visibleOtherCourses.length > 0 && (
                <section aria-label="Другие курсы">
                  <button
                    type="button"
                    data-scenario-dependency-focusable="true"
                    aria-expanded={showOtherCourses}
                    onClick={() => setOtherCoursesOpen(open => !open)}
                    className="flex w-full items-center justify-between gap-2 border-y border-brand-gray/70 bg-surface-muted px-2 py-1.5 text-left text-[10px] font-semibold text-brand-black/75 hover:bg-brand-gray focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-yellow/80"
                  >
                    <span>{query.trim() ? "Другие курсы · результаты" : "Другие курсы"}</span>
                    <span className="flex shrink-0 items-center gap-1 font-normal text-brand-black/45">
                      {visibleOtherCourses.length} курс.
                      <span aria-hidden="true">·</span>
                      {otherCourseTaskCount} задач
                      <ChevronDown aria-hidden="true" className={`h-3 w-3 transition-transform ${showOtherCourses ? "rotate-180" : "-rotate-90"}`} />
                    </span>
                  </button>
                  {showOtherCourses && visibleOtherCourses.map(course => renderCourse(course, true))}
                </section>
              )}

              {!model.hasMatches && query.trim() && (
                <div className="px-2 py-3 text-center text-[10px] text-brand-black/50">Ничего не найдено</div>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
