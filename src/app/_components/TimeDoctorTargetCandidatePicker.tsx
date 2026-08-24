"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import type {
  TimeDoctorTaskMatchCandidate,
  TimeDoctorTargetPassport,
} from "@/lib/import/timeDoctorImportPlanner";

const SCOPE_LABELS: Record<TimeDoctorTaskMatchCandidate["scope"], string> = {
  resource: "В текущем контексте",
  project: "Другие задачи проекта",
  catalog: "Из каталога",
};

const STATUS_LABELS: Record<TimeDoctorTargetPassport["status"], string> = {
  todo: "К выполнению",
  "in-progress": "В работе",
  done: "Завершена",
};

export const groupTimeDoctorTargetCandidates = (candidates: TimeDoctorTaskMatchCandidate[]) =>
  (["resource", "project", "catalog"] as const)
    .map(scope => ({
      scope,
      label: SCOPE_LABELS[scope],
      candidates: candidates.filter(candidate => candidate.scope === scope),
    }));

export const getTimeDoctorCandidateMatchReason = (candidate: TimeDoctorTaskMatchCandidate) => {
  switch (candidate.matchEvidence) {
    case "literal":
      return "Точное название";
    case "canonical":
      return "Каноническое совпадение";
    case "course-rule":
      return "Правило курса";
    case "name":
      return "Совпадение названия";
    case "similar":
      return `Похожее название · ${Math.round(candidate.score * 100)}%`;
    case "manual":
    default:
      return "Ручной поиск";
  }
};

const formatDateKey = (value: string | null) => {
  if (!value) return "не указано";
  const [year, month, day] = value.split("-");
  return year && month && day ? `${day}.${month}.${year}` : value;
};

const getDateRangeLabel = (passport: TimeDoctorTargetPassport) => {
  const start = formatDateKey(passport.startDateKey);
  const end = formatDateKey(passport.endDateKey);
  return start === end ? start : `${start} – ${end}`;
};

const getOptionId = (pickerId: string, value: string) =>
  `${pickerId}-option-${encodeURIComponent(value).replaceAll("%", "-")}`;

const CandidatePassport = ({
  candidate,
  summary = false,
}: {
  candidate: TimeDoctorTaskMatchCandidate;
  summary?: boolean;
}) => {
  const passport = candidate.passport;
  if (!passport) {
    return (
      <div className={summary ? "text-[10px] text-brand-black/60" : "mt-0.5 text-[10px] text-brand-black/55"}>
        Из каталога · {getTimeDoctorCandidateMatchReason(candidate)}
      </div>
    );
  }
  const hierarchy = `${passport.groupName} → ${passport.epicName || "без epic"}`;
  const assignees = passport.assigneeNames.length > 0 ? passport.assigneeNames.join(", ") : "не указано";
  const details = `${assignees} · ${getDateRangeLabel(passport)} · ${STATUS_LABELS[passport.status]}`;

  return (
    <>
      <div className="mt-0.5 truncate text-[10px] text-brand-black/65" title={hierarchy}>
        {hierarchy}
      </div>
      <div className="truncate text-[10px] text-brand-black/55" title={details}>
        {details}
      </div>
      <div className="text-[10px] font-medium text-brand-black/70">
        {getTimeDoctorCandidateMatchReason(candidate)}
      </div>
    </>
  );
};

type TimeDoctorTargetCandidatePickerProps = {
  id: string;
  candidates: TimeDoctorTaskMatchCandidate[];
  selectedValue: string;
  createNewValue: string;
  onSelect: (candidateId: string) => void;
  focusOnMount?: boolean;
};

export default function TimeDoctorTargetCandidatePicker({
  id,
  candidates,
  selectedValue,
  createNewValue,
  onSelect,
  focusOnMount = false,
}: TimeDoctorTargetCandidatePickerProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const groupedCandidates = useMemo(() => groupTimeDoctorTargetCandidates(candidates), [candidates]);
  const orderedCandidates = useMemo(
    () => groupedCandidates.flatMap(group => group.candidates),
    [groupedCandidates]
  );
  const selectableValues = useMemo(
    () => ["", createNewValue, ...orderedCandidates.map(candidate => candidate.id)],
    [createNewValue, orderedCandidates]
  );
  const optionIndexById = useMemo(
    () => new Map(orderedCandidates.map((candidate, index) => [candidate.id, index + 2])),
    [orderedCandidates]
  );
  const selectedCandidate = candidates.find(candidate => candidate.id === selectedValue) ?? null;
  const selectedIndex = selectableValues.indexOf(selectedValue);
  const initialActiveIndex = selectedIndex >= 0 ? selectedIndex : 0;
  const activeIndexRef = useRef(initialActiveIndex);
  const [activeIndex, setActiveIndex] = useState(initialActiveIndex);
  const boundedActiveIndex = Math.min(activeIndex, Math.max(0, selectableValues.length - 1));
  const listboxId = `${id}-listbox`;

  const updateActiveIndex = (nextIndex: number) => {
    activeIndexRef.current = nextIndex;
    setActiveIndex(nextIndex);
  };

  useEffect(() => {
    if (focusOnMount) triggerRef.current?.focus();
  }, [focusOnMount]);

  useEffect(() => {
    if (!open) return;
    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    return () => document.removeEventListener("pointerdown", closeOnOutsidePointer);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const activeValue = selectableValues[boundedActiveIndex];
    if (activeValue === undefined) return;
    document.getElementById(getOptionId(id, activeValue))?.scrollIntoView({ block: "nearest" });
  }, [boundedActiveIndex, id, open, selectableValues]);

  const chooseActive = () => {
    const currentIndex = Math.min(activeIndexRef.current, Math.max(0, selectableValues.length - 1));
    const value = selectableValues[currentIndex];
    if (value === undefined) return;
    onSelect(value);
    setOpen(false);
  };

  const moveActive = (direction: 1 | -1) => {
    setOpen(true);
    const normalizedCurrent = open
      ? Math.min(activeIndexRef.current, selectableValues.length - 1)
      : selectedIndex >= 0
      ? selectedIndex
      : 0;
    const next = normalizedCurrent + direction;
    updateActiveIndex(next < 0 ? selectableValues.length - 1 : next >= selectableValues.length ? 0 : next);
  };

  const renderOption = (candidate: TimeDoctorTaskMatchCandidate) => {
    const optionIndex = optionIndexById.get(candidate.id) ?? 0;
    const isSelected = selectedValue === candidate.id;
    const isActive = boundedActiveIndex === optionIndex;
    return (
      <li
        id={getOptionId(id, candidate.id)}
        key={candidate.id}
        role="option"
        aria-selected={isSelected}
        onMouseDown={event => event.preventDefault()}
        onMouseEnter={() => updateActiveIndex(optionIndex)}
        onClick={() => {
          onSelect(candidate.id);
          setOpen(false);
        }}
        className={`cursor-pointer border-t border-brand-gray/50 px-2 py-1.5 text-left first:border-t-0 ${
          isActive ? "bg-brand-yellow/15" : "bg-white hover:bg-brand-light-gray"
        } ${isSelected ? "shadow-[inset_3px_0_0_#ffd200]" : ""}`}
      >
        <div className="truncate text-[11px] font-semibold text-brand-black" title={candidate.taskName}>
          {candidate.taskName}
        </div>
        <CandidatePassport candidate={candidate} />
      </li>
    );
  };

  return (
    <div ref={rootRef} className="contents">
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-label="Склеить с задачей"
        aria-haspopup="listbox"
        aria-controls={listboxId}
        aria-expanded={open}
        aria-activedescendant={open ? getOptionId(id, selectableValues[boundedActiveIndex] ?? "") : undefined}
        onClick={() => {
          if (!open) updateActiveIndex(selectedIndex >= 0 ? selectedIndex : 0);
          setOpen(current => !current);
        }}
        onKeyDown={event => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            moveActive(1);
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            moveActive(-1);
          } else if (event.key === "Home") {
            event.preventDefault();
            setOpen(true);
            updateActiveIndex(0);
          } else if (event.key === "End") {
            event.preventDefault();
            setOpen(true);
            updateActiveIndex(selectableValues.length - 1);
          } else if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            if (open) chooseActive();
            else {
              updateActiveIndex(selectedIndex >= 0 ? selectedIndex : 0);
              setOpen(true);
            }
          } else if (event.key === "Escape") {
            event.preventDefault();
            setOpen(false);
          } else if (event.key === "Tab") {
            setOpen(false);
          }
        }}
        className="flex h-7 w-full min-w-0 items-center justify-between gap-2 rounded border border-brand-gray bg-white px-2 py-1 text-left text-xs text-brand-black focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-black"
      >
        <span className="truncate">
          {selectedValue === createNewValue
            ? "Создать новую задачу"
            : selectedCandidate?.taskName || "Выберите действие"}
        </span>
        <ChevronDown className={`h-3.5 w-3.5 shrink-0 ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>

      {open && (
        <ul
          id={listboxId}
          role="listbox"
          aria-label="Кандидаты для склейки"
          className="col-span-2 max-h-72 overflow-y-auto rounded border border-brand-gray bg-white shadow-lg"
        >
          <li
            id={getOptionId(id, "")}
            role="option"
            aria-selected={selectedValue === ""}
            onMouseDown={event => event.preventDefault()}
            onMouseEnter={() => updateActiveIndex(0)}
            onClick={() => {
              onSelect("");
              setOpen(false);
            }}
            className={`cursor-pointer px-2 py-1.5 text-[11px] text-brand-black/70 ${
              boundedActiveIndex === 0 ? "bg-brand-yellow/15" : "hover:bg-brand-light-gray"
            }`}
          >
            Выберите действие
          </li>
          <li
            id={getOptionId(id, createNewValue)}
            role="option"
            aria-selected={selectedValue === createNewValue}
            onMouseDown={event => event.preventDefault()}
            onMouseEnter={() => updateActiveIndex(1)}
            onClick={() => {
              onSelect(createNewValue);
              setOpen(false);
            }}
            className={`cursor-pointer border-t border-brand-gray/50 px-2 py-1.5 text-[11px] font-semibold text-brand-black ${
              boundedActiveIndex === 1 ? "bg-brand-yellow/15" : "hover:bg-brand-light-gray"
            }`}
          >
            Создать новую задачу
          </li>
          {groupedCandidates.map(group => {
            return (
              <li key={group.scope} role="presentation" className="border-t border-brand-gray">
                <div className="bg-brand-light-gray px-2 py-1 text-[10px] font-semibold text-brand-black/65">
                  {group.label}{group.candidates.length === 0 ? " · нет совпадений" : ""}
                </div>
                {group.candidates.length > 0 && (
                  <ul role="group" aria-label={group.label}>
                    {group.candidates.map(candidate => renderOption(candidate))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {selectedCandidate?.passport && (
        <div
          data-testid={`time-doctor-selected-target-${id}`}
          className="col-span-2 rounded border border-brand-gray/70 bg-brand-light-gray/55 px-2 py-1.5"
        >
          <div className="truncate text-[10px] font-semibold text-brand-black" title={selectedCandidate.taskName}>
            Выбрано: {selectedCandidate.taskName}
          </div>
          <CandidatePassport candidate={selectedCandidate} summary />
        </div>
      )}
    </div>
  );
}
