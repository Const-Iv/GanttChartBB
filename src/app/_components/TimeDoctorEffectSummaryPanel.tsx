import { ChevronDown, ChevronUp } from "lucide-react";

import type { TimeDoctorImportEffectSummary } from "@/lib/import/timeDoctorImportPlanner";

type TimeDoctorEffectSummaryPanelProps = {
  summary: TimeDoctorImportEffectSummary;
  includedCount: number;
  skippedCount: number;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  formatHoursValue: (hours: number) => string;
  formatMoney: (value: number) => string;
};

export default function TimeDoctorEffectSummaryPanel({
  summary,
  includedCount,
  skippedCount,
  collapsed,
  onToggleCollapsed,
  formatHoursValue,
  formatMoney,
}: TimeDoctorEffectSummaryPanelProps) {
  const rowsId = "time-doctor-effect-summary-rows";
  const ToggleIcon = collapsed ? ChevronDown : ChevronUp;

  return (
    <div
      className="shrink-0 border border-brand-gray rounded-md px-3 py-2 text-[11px]"
      data-testid="time-doctor-effect-summary"
    >
      <div
        className="flex min-h-8 items-center gap-2"
        data-testid="time-doctor-effect-summary-header"
      >
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <div className="shrink-0 text-xs font-semibold text-brand-black">
            <span className="xl:hidden">Итог Time Doctor</span>
            <span className="hidden xl:inline">Итог применения Time Doctor</span>
          </div>
          <div className="hidden truncate text-[10px] text-brand-black/55 2xl:block">
            Только часы, которые реально изменят проект после выбора задач и политики конфликтов.
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2 text-[10px] text-brand-black/55">
          <div className="whitespace-nowrap">
            Добавится:{" "}
            <span className="font-semibold text-brand-black" data-testid="time-doctor-effect-added">
              {includedCount}
            </span>
          </div>
          <div className="whitespace-nowrap">
            Пропущено:{" "}
            <span className="font-semibold text-brand-black" data-testid="time-doctor-effect-skipped">
              {skippedCount}
            </span>
          </div>
          <div className="whitespace-nowrap">
            Часы:{" "}
            <span className="font-semibold text-brand-black" data-testid="time-doctor-effect-hours">
              {formatHoursValue(summary.totalHours)}
            </span>
          </div>
          <div className="whitespace-nowrap">
            Начисление:{" "}
            <span className="font-semibold text-brand-black" data-testid="time-doctor-effect-amount">
              {formatMoney(summary.totalAmount)}
            </span>
          </div>
          <button
            type="button"
            aria-label={collapsed ? "Показать сотрудников" : "Свернуть сотрудников"}
            aria-expanded={!collapsed}
            aria-controls={rowsId}
            data-testid="time-doctor-effect-summary-toggle"
            onClick={onToggleCollapsed}
            className="inline-flex shrink-0 items-center gap-1 rounded border border-brand-gray px-1.5 py-1 text-[10px] text-brand-black hover:bg-brand-gray/20 xl:px-2"
          >
            <ToggleIcon aria-hidden="true" className="h-3 w-3" />
            <span className="hidden xl:inline">Сотрудники</span>
          </button>
        </div>
      </div>
      {!collapsed && (
        <div id={rowsId} className="mt-2 border-t border-brand-gray/60">
          {summary.rows.length > 0 ? (
            <div className="divide-y divide-brand-gray/60">
              {summary.rows.map(row => (
                <div
                  key={row.resourceId}
                  className="grid grid-cols-[minmax(160px,1fr)_96px_112px] gap-3 px-2 py-1.5 text-[10px]"
                  data-testid="time-doctor-effect-row"
                >
                  <div className="truncate text-brand-black">{row.resourceName}</div>
                  <div className="text-right text-brand-black/70">{formatHoursValue(row.hours)} ч</div>
                  <div className="text-right text-brand-black/70">{formatMoney(row.amount)}</div>
                </div>
              ))}
            </div>
          ) : (
            <div className="pt-2 text-[10px] text-brand-black/45">
              Нет применяемых часов по выбранным задачам.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
