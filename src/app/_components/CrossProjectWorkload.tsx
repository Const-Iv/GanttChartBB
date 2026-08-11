"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { ArrowLeft, ChevronDown, ChevronRight, ExternalLink, Loader2, RefreshCw } from "lucide-react";

import InlineDatePicker from "@/app/_components/InlineDatePicker";
import { fetchCrossProjectWorkload } from "@/lib/api";
import {
  alignDateRangeOnBoundaryChange,
  type DateRangeBoundary,
} from "@/lib/dateUtils";
import type {
  CrossWorkloadResponse,
  CrossWorkloadEmployee,
  CrossWorkloadProjectEntry,
  CrossWorkloadTaskEntry,
} from "@/lib/crossWorkload/types";
import { formatWorkHours } from "@/lib/workHoursFormat";

const DAY_WIDTH = 32;
const NAME_COL_WIDTH = 220;

const formatDateInput = (date: Date): string => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

const parseDateInput = (value: string): Date => {
  const [year, month, day] = value.split("-").map((part) => Number.parseInt(part, 10));
  return new Date(year, (month || 1) - 1, day || 1);
};

const formatHoursLabel = (hours: number): string => {
  if (hours <= 0) return "";
  return formatWorkHours(hours);
};

const getLoadCellClass = (percent: number, hasHours: boolean, isAvailable: boolean): string => {
  if (!isAvailable && !hasHours) return "bg-surface-muted";
  if (percent > 100) return "bg-danger-soft";
  if (percent >= 80) return "bg-brand-gray/60";
  if (percent >= 60) return "bg-accent-soft";
  return "bg-success-soft";
};

const getDefaultDateRange = (): { from: string; to: string } => {
  const now = new Date();
  const from = new Date(now.getFullYear(), now.getMonth(), 1);
  const to = new Date(now.getFullYear(), now.getMonth() + 3, 0);
  return { from: formatDateInput(from), to: formatDateInput(to) };
};

const enumerateDays = (from: string, to: string): string[] => {
  const days: string[] = [];
  const d = new Date(from + "T00:00:00");
  const end = new Date(to + "T00:00:00");
  while (d <= end) {
    days.push(formatDateInput(d));
    d.setDate(d.getDate() + 1);
  }
  return days;
};

const DAY_NAMES_SHORT = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];
const MONTH_NAMES_SHORT = ["янв", "фев", "мар", "апр", "май", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];

function HeatmapCell({
  hours,
  capacity,
  title,
}: {
  hours: number;
  capacity: number;
  dateKey: string;
  title?: string;
}) {
  const percent = capacity > 0 ? (hours / capacity) * 100 : 0;
  const hasHours = hours > 0;
  const isAvailable = capacity > 0;
  const cellClass = getLoadCellClass(percent, hasHours, isAvailable);
  const textClass = isAvailable || hasHours ? "text-brand-black/70" : "text-brand-black/40";

  const defaultTitle = isAvailable
    ? `${formatHoursLabel(hours)} ч (${Math.round(percent)}%)`
    : hasHours
    ? `Нерабочий день: ${formatHoursLabel(hours)} ч`
    : "Нерабочий день";

  return (
    <div
      className={`border-r border-brand-gray ${cellClass} flex items-center justify-center text-[10px] font-semibold ${textClass}`}
      style={{ width: `${DAY_WIDTH}px`, minWidth: `${DAY_WIDTH}px`, height: "24px" }}
      title={title ?? defaultTitle}
    >
      {formatHoursLabel(hours)}
    </div>
  );
}

function HeatmapHoursCell({
  hours,
}: {
  hours: number;
  dateKey: string;
}) {
  const hasHours = hours > 0;
  return (
    <div
      className={`border-r border-brand-gray flex items-center justify-center text-[10px] ${
        hasHours ? "text-brand-black/60 bg-brand-yellow/10" : "bg-white"
      }`}
      style={{ width: `${DAY_WIDTH}px`, minWidth: `${DAY_WIDTH}px`, height: "22px" }}
      title={hasHours ? `${formatHoursLabel(hours)} ч` : ""}
    >
      {formatHoursLabel(hours)}
    </div>
  );
}

function EmployeeRow({
  employee,
  days,
  basePath,
}: {
  employee: CrossWorkloadEmployee;
  days: string[];
  basePath: string;
}) {
  const [expanded, setExpanded] = useState(false);

  const overloadDays = useMemo(() => {
    let count = 0;
    for (const dk of days) {
      const cap = employee.dailyCapacity[dk] ?? 0;
      const load = employee.dailyLoad[dk] ?? 0;
      if (cap > 0 && load > cap) count++;
    }
    return count;
  }, [days, employee]);

  return (
    <>
      <div
        className={`flex border-b border-brand-gray cursor-pointer hover:bg-brand-yellow/5 ${expanded ? "bg-brand-yellow/5" : ""}`}
        onClick={() => setExpanded(!expanded)}
      >
        <div
          className="flex items-center gap-2 px-3 border-r border-brand-gray bg-white sticky left-0 z-10"
          style={{ width: `${NAME_COL_WIDTH}px`, minWidth: `${NAME_COL_WIDTH}px` }}
        >
          {expanded ? (
            <ChevronDown className="w-3.5 h-3.5 shrink-0 text-brand-black/50" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 shrink-0 text-brand-black/50" />
          )}
          <div
            className="w-3.5 h-3.5 rounded-full shrink-0"
            style={{ backgroundColor: employee.color }}
          />
          <span className="text-xs text-brand-black truncate font-medium">
            {employee.lastName} {employee.firstName}
          </span>
          {overloadDays > 0 && (
            <span className="ml-auto text-[10px] text-red-600 font-semibold shrink-0">
              {overloadDays}д
            </span>
          )}
        </div>
        <div className="flex">
          {days.map((dk) => (
            <HeatmapCell
              key={dk}
              hours={employee.dailyLoad[dk] ?? 0}
              capacity={employee.dailyCapacity[dk] ?? 0}
              dateKey={dk}
            />
          ))}
        </div>
      </div>

      {expanded &&
        employee.projectBreakdown.map((proj) => (
          <ProjectBreakdownRow
            key={`${employee.matchKey}-${proj.projectId}`}
            project={proj}
            days={days}
            basePath={basePath}
          />
        ))}
    </>
  );
}

function ProjectBreakdownRow({
  project,
  days,
  basePath,
}: {
  project: CrossWorkloadProjectEntry;
  days: string[];
  basePath: string;
}) {
  const [expanded, setExpanded] = useState(false);

  return (
    <>
      <div
        className="flex border-b border-brand-gray/50 cursor-pointer hover:bg-brand-yellow/5"
        onClick={() => setExpanded(!expanded)}
      >
        <div
          className="flex items-center gap-2 px-3 pl-8 border-r border-brand-gray bg-white sticky left-0 z-10"
          style={{ width: `${NAME_COL_WIDTH}px`, minWidth: `${NAME_COL_WIDTH}px` }}
        >
          {expanded ? (
            <ChevronDown className="w-3 h-3 shrink-0 text-brand-black/40" />
          ) : (
            <ChevronRight className="w-3 h-3 shrink-0 text-brand-black/40" />
          )}
          <span className="text-[11px] text-brand-black/70 truncate">
            {project.projectName}
          </span>
          <a
            href={`${basePath}/p/${encodeURIComponent(project.projectId)}/`}
            target="_blank"
            rel="noopener noreferrer"
            className="ml-auto shrink-0 text-brand-black/30 hover:text-brand-black/60"
            title="Открыть проект"
            onClick={(e) => e.stopPropagation()}
          >
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
        <div className="flex">
          {days.map((dk) => (
            <HeatmapHoursCell
              key={dk}
              hours={project.dailyLoad[dk] ?? 0}
              dateKey={dk}
            />
          ))}
        </div>
      </div>

      {expanded &&
        project.tasks.map((task) => (
          <TaskRow
            key={`${project.projectId}-${task.taskId}`}
            task={task}
            projectId={project.projectId}
            days={days}
            basePath={basePath}
          />
        ))}
    </>
  );
}

function TaskRow({
  task,
  projectId,
  days,
  basePath,
}: {
  task: CrossWorkloadTaskEntry;
  projectId: string;
  days: string[];
  basePath: string;
}) {
  const statusLabel =
    task.status === "in-progress"
      ? "В работе"
      : task.status === "done"
      ? "Готово"
      : "Не начато";

  return (
    <div className="flex border-b border-brand-gray/30">
      <div
        className="flex items-center gap-1.5 px-3 pl-14 border-r border-brand-gray bg-white sticky left-0 z-10"
        style={{ width: `${NAME_COL_WIDTH}px`, minWidth: `${NAME_COL_WIDTH}px` }}
      >
        <span
          className="text-[10px] truncate text-brand-black/50"
          title={`${task.groupPath} / ${task.taskName} — ${statusLabel} (${Math.round(task.progress * 100)}%)`}
        >
          {task.taskName}
        </span>
        <a
          href={`${basePath}/p/${encodeURIComponent(projectId)}/?tab=gantt`}
          target="_blank"
          rel="noopener noreferrer"
          className="ml-auto shrink-0 text-brand-black/20 hover:text-brand-black/50"
          title="Открыть в Gantt"
          onClick={(e) => e.stopPropagation()}
        >
          <ExternalLink className="w-2.5 h-2.5" />
        </a>
      </div>
      <div className="flex">
        {days.map((dk) => (
          <HeatmapHoursCell
            key={dk}
            hours={task.dailyLoad[dk] ?? 0}
            dateKey={dk}
          />
        ))}
      </div>
    </div>
  );
}

function DateHeader({ days }: { days: string[] }) {
  // Group days by month for top header
  const months: { label: string; count: number }[] = [];
  let prevMonth = "";
  for (const dk of days) {
    const d = new Date(dk + "T00:00:00");
    const monthLabel = `${MONTH_NAMES_SHORT[d.getMonth()]} ${d.getFullYear()}`;
    if (monthLabel !== prevMonth) {
      months.push({ label: monthLabel, count: 1 });
      prevMonth = monthLabel;
    } else {
      months[months.length - 1].count++;
    }
  }

  return (
    <div className="sticky top-0 z-20 bg-white border-b border-brand-gray">
      {/* Month row */}
      <div className="flex">
        <div
          className="border-r border-brand-gray bg-white sticky left-0 z-30"
          style={{ width: `${NAME_COL_WIDTH}px`, minWidth: `${NAME_COL_WIDTH}px`, height: "20px" }}
        />
        <div className="flex">
          {months.map((m, i) => (
            <div
              key={`${m.label}-${i}`}
              className="text-[10px] text-brand-black/60 text-center border-r border-brand-gray bg-brand-gray/10 flex items-center justify-center"
              style={{ width: `${m.count * DAY_WIDTH}px`, height: "20px" }}
            >
              {m.label}
            </div>
          ))}
        </div>
      </div>
      {/* Day row */}
      <div className="flex">
        <div
          className="border-r border-brand-gray bg-white px-3 flex items-center sticky left-0 z-30"
          style={{ width: `${NAME_COL_WIDTH}px`, minWidth: `${NAME_COL_WIDTH}px`, height: "22px" }}
        >
          <span className="text-[10px] text-brand-black/50">Сотрудник</span>
        </div>
        <div className="flex">
          {days.map((dk) => {
            const d = new Date(dk + "T00:00:00");
            const dow = d.getDay();
            const dayNum = d.getDate();
            const isWe = dow === 0 || dow === 6;
            return (
              <div
                key={dk}
                className={`border-r border-brand-gray flex flex-col items-center justify-center text-[9px] leading-tight ${
                  isWe ? "bg-brand-gray/20 text-brand-black/40" : "bg-white text-brand-black/60"
                }`}
                style={{ width: `${DAY_WIDTH}px`, minWidth: `${DAY_WIDTH}px`, height: "22px" }}
                title={`${DAY_NAMES_SHORT[dow]}, ${dk}`}
              >
                <span>{dayNum}</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function SummaryBar({ employees, days }: { employees: CrossWorkloadEmployee[]; days: string[] }) {
  const stats = useMemo(() => {
    let overloaded = 0;
    let totalOverloadDays = 0;
    for (const emp of employees) {
      let empOverload = false;
      for (const dk of days) {
        const cap = emp.dailyCapacity[dk] ?? 0;
        const load = emp.dailyLoad[dk] ?? 0;
        if (cap > 0 && load > cap) {
          totalOverloadDays++;
          empOverload = true;
        }
      }
      if (empOverload) overloaded++;
    }
    return { total: employees.length, overloaded, totalOverloadDays };
  }, [employees, days]);

  return (
    <div className="flex items-center gap-4 px-4 py-2 text-xs text-brand-black/70 bg-brand-gray/5 border-b border-brand-gray">
      <span>Сотрудников: {stats.total}</span>
      {stats.overloaded > 0 && (
        <span className="text-red-600 font-semibold">
          Перегружено: {stats.overloaded} ({stats.totalOverloadDays} дн.)
        </span>
      )}
    </div>
  );
}

export default function CrossProjectWorkload() {
  const router = useRouter();
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

  const defaults = useRef(getDefaultDateRange());
  const [fromDate, setFromDate] = useState(defaults.current.from);
  const [toDate, setToDate] = useState(defaults.current.to);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<CrossWorkloadResponse | null>(null);

  const applyCrossWorkloadDateRangeBoundary = (boundary: DateRangeBoundary, value: Date | null) => {
    if (!value) return;
    const next = alignDateRangeOnBoundaryChange(
      { start: parseDateInput(fromDate), end: parseDateInput(toDate) },
      boundary,
      value,
    );
    if (next.start) setFromDate(formatDateInput(next.start));
    if (next.end) setToDate(formatDateInput(next.end));
  };

  const loadData = useCallback(async (from: string, to: string) => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchCrossProjectWorkload(from, to);
      if (!result) {
        setError("Не удалось загрузить данные.");
        return;
      }
      setData(result as CrossWorkloadResponse);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Ошибка загрузки.";
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData(fromDate, toDate);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleRefresh = useCallback(() => {
    void loadData(fromDate, toDate);
  }, [fromDate, toDate, loadData]);

  const days = useMemo(() => {
    if (!data) return enumerateDays(fromDate, toDate);
    return enumerateDays(data.dateRange.from, data.dateRange.to);
  }, [data, fromDate, toDate]);

  return (
    <div className="bb-design-scope flex min-h-screen flex-col bg-white">
      {/* Header */}
      <div className="bb-app-header sticky top-0 z-30 flex flex-wrap items-center gap-3 px-4 py-3 xl:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <Image
            src={`${basePath}/logo-bb.png`}
            alt="Business Booster Logo"
            width={110}
            height={50}
            priority
            className="bb-logo-mark"
            style={{ width: 110, height: "auto" }}
          />
          <button
            type="button"
            onClick={() => router.push("/")}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-brand-gray/80 bg-white text-brand-black/70 hover:bg-surface-muted hover:text-brand-black"
            title="Назад к проектам"
            aria-label="Назад к проектам"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <h1 className="truncate text-xl font-semibold text-brand-black">Загрузка сотрудников</h1>
        </div>

        <div className="bb-toolbar ml-auto flex flex-wrap items-center gap-1 p-1">
          <div className="flex h-8 items-center gap-1 rounded px-2">
            <span className="text-[11px] text-brand-black/60">С:</span>
            <InlineDatePicker
              value={parseDateInput(fromDate)}
              onChange={(date) => applyCrossWorkloadDateRangeBoundary("start", date)}
              ariaLabel="Дата начала диапазона"
              title="Дата начала диапазона"
              triggerClassName="h-7 min-w-[104px] justify-between rounded border border-brand-gray px-1.5 py-0.5 text-xs text-brand-black"
              textClassName="text-xs text-brand-black"
              format="short"
              dayKeyPrefix="cross-workload-from"
            />
          </div>
          <div className="flex h-8 items-center gap-1 rounded px-2">
            <span className="text-[11px] text-brand-black/60">По:</span>
            <InlineDatePicker
              value={parseDateInput(toDate)}
              onChange={(date) => applyCrossWorkloadDateRangeBoundary("end", date)}
              ariaLabel="Дата конца диапазона"
              title="Дата конца диапазона"
              triggerClassName="h-7 min-w-[104px] justify-between rounded border border-brand-gray px-1.5 py-0.5 text-xs text-brand-black"
              textClassName="text-xs text-brand-black"
              format="short"
              dayKeyPrefix="cross-workload-to"
            />
          </div>
          <button
            type="button"
            onClick={handleRefresh}
            disabled={loading}
            className="inline-flex h-8 items-center gap-1.5 rounded bg-brand-yellow px-3 text-xs font-semibold text-brand-black hover:bg-brand-yellow/85 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            Обновить
          </button>
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="px-4 py-2 bg-red-50 border-b border-red-200 text-xs text-red-700">
          {error}
        </div>
      )}

      {/* Loading state */}
      {loading && !data && (
        <div className="flex-1 flex items-center justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-brand-black/40" />
        </div>
      )}

      {/* Empty state */}
      {!loading && data && data.employees.length === 0 && (
        <div className="flex-1 flex items-center justify-center text-sm text-brand-black/50">
          Нет данных о загрузке за выбранный период.
        </div>
      )}

      {/* Data table */}
      {data && data.employees.length > 0 && (
        <div className="flex-1 overflow-auto">
          <div style={{ minWidth: `${NAME_COL_WIDTH + days.length * DAY_WIDTH}px` }}>
            <SummaryBar employees={data.employees} days={days} />
            <DateHeader days={days} />
            <div>
              {data.employees.map((emp) => (
                <EmployeeRow
                  key={emp.matchKey}
                  employee={emp}
                  days={days}
                  basePath={basePath}
                />
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Legend */}
      {data && data.employees.length > 0 && (
        <div className="flex items-center gap-4 px-4 py-2 border-t border-brand-gray text-[10px] text-brand-black/60">
          <div className="flex items-center gap-1">
            <div className="w-3 h-3 rounded bg-success-soft border border-brand-gray" />
            &lt; 60%
          </div>
          <div className="flex items-center gap-1">
            <div className="w-3 h-3 rounded bg-accent-soft border border-brand-gray" />
            60–80%
          </div>
          <div className="flex items-center gap-1">
            <div className="w-3 h-3 rounded bg-brand-gray/60 border border-brand-gray" />
            80–100%
          </div>
          <div className="flex items-center gap-1">
            <div className="w-3 h-3 rounded bg-danger-soft border border-brand-gray" />
            &gt; 100%
          </div>
          <div className="flex items-center gap-1">
            <div className="w-3 h-3 rounded bg-surface-muted border border-brand-gray" />
            Нерабочий
          </div>
        </div>
      )}
    </div>
  );
}
