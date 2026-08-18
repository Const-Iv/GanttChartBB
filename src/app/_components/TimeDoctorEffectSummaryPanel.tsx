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
  const formatSignedHours = (value: number) =>
    `${value > 0 ? "+" : value < 0 ? "−" : ""}${formatHoursValue(Math.abs(value))}`;
  const formatSignedMoney = (value: number) =>
    `${value > 0 ? "+" : value < 0 ? "−" : ""}${formatMoney(Math.abs(value))}`;

  return (
    <div
      className="shrink-0 rounded-md border border-brand-gray bg-white px-3 py-2 text-[11px]"
      data-testid="time-doctor-effect-summary"
    >
      <div
        className="flex min-h-8 flex-wrap items-center gap-x-3 gap-y-2"
        data-testid="time-doctor-effect-summary-header"
      >
        <div className="min-w-[170px] flex-1">
          <div className="text-[10px] font-medium uppercase tracking-wide text-brand-black/50">
            Изменение проекта
          </div>
          <div className="mt-0.5 flex items-baseline gap-2 font-semibold tabular-nums text-brand-black">
            <span className="text-base" data-testid="time-doctor-effect-hours">
              {formatSignedHours(summary.totalHours)} ч
            </span>
            <span className="text-xs" data-testid="time-doctor-effect-amount">
              {formatSignedMoney(summary.totalAmount)}
            </span>
          </div>
        </div>
        <div className="grid min-w-[300px] flex-[1.35] grid-cols-1 divide-y divide-brand-gray/70 rounded border border-brand-gray/70 sm:min-w-[450px] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          <div className="px-2 py-1">
            <div className="text-[10px] text-brand-black/50">В файле</div>
            <div className="mt-0.5 whitespace-nowrap font-medium tabular-nums text-brand-black">
              {formatHoursValue(summary.incomingHours)} ч · {formatMoney(summary.incomingAmount)}
            </div>
          </div>
          <div className="px-2 py-1">
            <div className="text-[10px] text-brand-black/50">Сейчас на затронутых датах</div>
            <div className="mt-0.5 whitespace-nowrap font-medium tabular-nums text-brand-black">
              {formatHoursValue(summary.existingHours)} ч · {formatMoney(summary.existingAmount)}
            </div>
          </div>
          <div className="px-2 py-1">
            <div className="text-[10px] text-brand-black/50">Станет на затронутых датах</div>
            <div className="mt-0.5 whitespace-nowrap font-medium tabular-nums text-brand-black">
              {formatHoursValue(summary.resultingHours)} ч · {formatMoney(summary.resultingAmount)}
            </div>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2 text-[10px] text-brand-black/55">
          <div className="whitespace-nowrap">
            В работу:{" "}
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
          <button
            type="button"
            aria-label={collapsed ? "Показать сотрудников" : "Свернуть сотрудников"}
            aria-expanded={!collapsed}
            aria-controls={rowsId}
            data-testid="time-doctor-effect-summary-toggle"
            onClick={onToggleCollapsed}
            className="inline-flex shrink-0 items-center gap-1 rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black hover:bg-brand-gray/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-yellow"
          >
            <ToggleIcon aria-hidden="true" className="h-3 w-3" />
            <span>Сотрудники</span>
          </button>
        </div>
      </div>
      {!collapsed && (
        <div id={rowsId} className="mt-2 overflow-x-auto border-t border-brand-gray/60">
          {summary.rows.length > 0 ? (
            <div className="min-w-[900px] divide-y divide-brand-gray/60">
              <div className="grid grid-cols-[minmax(160px,1fr)_150px_150px_150px_150px] gap-3 px-2 py-1 text-[9px] uppercase tracking-wide text-brand-black/45">
                <div>Сотрудник</div>
                <div className="text-right">В файле</div>
                <div className="text-right">Сейчас</div>
                <div className="text-right">Станет</div>
                <div className="text-right">Изменение</div>
              </div>
              {summary.rows.map(row => (
                <div
                  key={row.resourceId}
                  className="grid grid-cols-[minmax(160px,1fr)_150px_150px_150px_150px] gap-3 px-2 py-1.5 text-[10px] tabular-nums"
                  data-testid="time-doctor-effect-row"
                >
                  <div className="truncate text-brand-black">{row.resourceName}</div>
                  <div className="text-right text-brand-black/70">
                    {formatHoursValue(row.incomingHours)} ч · {formatMoney(row.incomingAmount)}
                  </div>
                  <div className="text-right text-brand-black/70">
                    {formatHoursValue(row.existingHours)} ч · {formatMoney(row.existingAmount)}
                  </div>
                  <div className="text-right text-brand-black/70">
                    {formatHoursValue(row.resultingHours)} ч · {formatMoney(row.resultingAmount)}
                  </div>
                  <div className="text-right font-medium text-brand-black">
                    {formatSignedHours(row.hours)} ч · {formatSignedMoney(row.amount)}
                  </div>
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
