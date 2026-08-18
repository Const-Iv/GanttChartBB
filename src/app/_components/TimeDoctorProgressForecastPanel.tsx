"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

import type { TimeDoctorProgressForecast } from "@/lib/import/timeDoctorProgressForecast";

type Props = {
  forecast: TimeDoctorProgressForecast;
};

const formatPercent = (value: number) =>
  new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(value);

export default function TimeDoctorProgressForecastPanel({ forecast }: Props) {
  const [expanded, setExpanded] = useState(false);
  const reasonsId = "time-doctor-progress-forecast-reasons";
  const reasonCount = forecast.newTasks.length + forecast.reopenedTasks.length;
  const ToggleIcon = expanded ? ChevronUp : ChevronDown;

  return (
    <div
      className="rounded-md border border-brand-gray bg-white px-3 py-2 text-[11px]"
      data-testid="time-doctor-progress-forecast"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-[10px] font-medium uppercase tracking-wide text-brand-black/50">
          Выполнение после импорта
        </span>
        <span className="font-semibold tabular-nums text-brand-black" data-testid="time-doctor-progress-after">
          {formatPercent(forecast.beforePercent)}% → {formatPercent(forecast.afterPercent)}%
        </span>
        <span
          className={`font-medium tabular-nums ${forecast.deltaPercent < 0 ? "text-red-700" : forecast.deltaPercent > 0 ? "text-green-700" : "text-brand-black/55"}`}
          data-testid="time-doctor-progress-delta"
        >
          Δ {forecast.deltaPercent > 0 ? "+" : ""}{formatPercent(forecast.deltaPercent)} п.п.
        </span>
        {reasonCount > 0 && (
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={reasonsId}
            onClick={() => setExpanded(value => !value)}
            className="ml-auto inline-flex items-center gap-1 rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black hover:bg-brand-gray/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-yellow"
          >
            Причины ({reasonCount})
            <ToggleIcon aria-hidden="true" className="h-3 w-3" />
          </button>
        )}
      </div>
      {expanded && reasonCount > 0 && (
        <div id={reasonsId} className="mt-2 grid gap-2 border-t border-brand-gray/60 pt-2 sm:grid-cols-2">
          {forecast.newTasks.length > 0 && (
            <div>
              <div className="text-[10px] font-medium text-brand-black/60">Новые задачи</div>
              <ul className="mt-1 space-y-0.5 text-brand-black">
                {forecast.newTasks.map(task => <li key={task.id}>• {task.name}</li>)}
              </ul>
            </div>
          )}
          {forecast.reopenedTasks.length > 0 && (
            <div>
              <div className="text-[10px] font-medium text-brand-black/60">Переоткрытые задачи</div>
              <ul className="mt-1 space-y-0.5 text-brand-black">
                {forecast.reopenedTasks.map(task => <li key={task.id}>• {task.name}</li>)}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
