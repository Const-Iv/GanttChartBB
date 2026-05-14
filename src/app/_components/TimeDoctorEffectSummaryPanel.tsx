import { ChevronDown, ChevronUp } from "lucide-react";

import type { TimeDoctorImportEffectSummary } from "@/lib/import/timeDoctorImportPlanner";

type TimeDoctorEffectSummaryPanelProps = {
  summary: TimeDoctorImportEffectSummary;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  formatHoursValue: (hours: number) => string;
  formatMoney: (value: number) => string;
};

export default function TimeDoctorEffectSummaryPanel({
  summary,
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
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-brand-black">Итог применения Time Doctor</div>
          <div className="text-[10px] text-brand-black/55">
            Только часы, которые реально изменят проект после выбора задач и политики конфликтов.
          </div>
        </div>
        <button
          type="button"
          aria-expanded={!collapsed}
          aria-controls={rowsId}
          data-testid="time-doctor-effect-summary-toggle"
          onClick={onToggleCollapsed}
          className="inline-flex shrink-0 items-center gap-1 rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black hover:bg-brand-gray/20"
        >
          <ToggleIcon aria-hidden="true" className="h-3 w-3" />
          {collapsed ? "Показать сотрудников" : "Свернуть сотрудников"}
        </button>
      </div>
      <div className="mt-2 grid grid-cols-[minmax(160px,1fr)_96px_112px] gap-3 border-y border-brand-gray/60 bg-surface-muted/40 px-2 py-1.5">
        <div className="min-w-0">
          <div className="text-[10px] text-brand-black/55">Сотрудников</div>
          <div className="text-xs font-semibold text-brand-black" data-testid="time-doctor-effect-employees">
            {summary.employeeCount}
          </div>
        </div>
        <div className="text-right">
          <div className="text-[10px] text-brand-black/55">Часы</div>
          <div className="text-xs font-semibold text-brand-black" data-testid="time-doctor-effect-hours">
            {formatHoursValue(summary.totalHours)}
          </div>
        </div>
        <div className="text-right">
          <div className="text-[10px] text-brand-black/55">Начисление</div>
          <div className="text-xs font-semibold text-brand-black" data-testid="time-doctor-effect-amount">
            {formatMoney(summary.totalAmount)}
          </div>
        </div>
      </div>
      {!collapsed && (
        <div id={rowsId}>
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
            <div className="mt-2 border-t border-brand-gray/60 pt-2 text-[10px] text-brand-black/45">
              Нет применяемых часов по выбранным задачам.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
