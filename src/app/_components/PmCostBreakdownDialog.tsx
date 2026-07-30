"use client";

import { AlertTriangle, X } from "lucide-react";

import type { PmCostBreakdown } from "@/lib/types";

type BreakdownColumn = {
  label: string;
  value: PmCostBreakdown;
};

type Props = {
  title: string;
  subtitle: string;
  notice?: string;
  columns: BreakdownColumn[];
  onClose: () => void;
};

const formatMoney = (value: number | null) => value === null
  ? "—"
  : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(value);

const formatNumber = (value: number, digits = 2) =>
  value.toLocaleString("ru-RU", { maximumFractionDigits: digits });

const formatDate = (value: string | null) => {
  if (!value) return "—";
  const [year, month, day] = value.slice(0, 10).split("-");
  return year && month && day ? `${day}.${month}.${year}` : value;
};

const getRateSourceLabel = (source: PmCostBreakdown["laborRows"][number]["rateSource"]) => {
  if (source === "resource_rate") return "История ставок";
  if (source === "resource_base") return "Карточка сотрудника";
  return "Ставка не найдена";
};

const BreakdownSection = ({ label, value }: BreakdownColumn) => {
  const outliers = value.laborRows.filter((row) => row.isRateOutlier);
  return (
    <section className="rounded-lg border border-brand-gray/70 bg-white" data-testid={`pm-cost-breakdown-${label.toLowerCase()}`}>
      <div className="grid gap-2 border-b border-brand-gray/70 bg-surface-muted px-3 py-3 sm:grid-cols-5">
        <div><div className="text-[9px] text-brand-black/50">{label}</div><div className="text-sm font-semibold">{formatMoney(value.totalCost)}</div></div>
        <div><div className="text-[9px] text-brand-black/50">Труд</div><div className="text-xs font-medium">{formatMoney(value.laborCost)}</div></div>
        <div><div className="text-[9px] text-brand-black/50">Сервисы</div><div className="text-xs font-medium">{formatMoney(value.serviceCost)}</div></div>
        <div><div className="text-[9px] text-brand-black/50">Прогресс</div><div className="text-xs font-medium">{value.progressDelta === null ? "—" : `${formatNumber(value.progressDelta)}%`}</div></div>
        <div><div className="text-[9px] text-brand-black/50">Стоимость 1%</div><div className="text-xs font-semibold">{formatMoney(value.costPerProgressPercent)}</div></div>
      </div>

      <div className="px-3 py-2 text-[10px] text-brand-black/65">
        Формула: ({formatMoney(value.laborCost)} труд + {formatMoney(value.serviceCost)} сервисы) ÷ {value.progressDelta === null ? "—" : `${formatNumber(value.progressDelta)}%`}.
      </div>

      {outliers.length > 0 && (
        <div className="mx-3 mb-2 flex gap-2 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-[10px] text-amber-900">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <div><b>Проверьте ставку:</b> {outliers.map((row) => `${row.resourceLabel} — ${formatMoney(row.hourlyRate)}/ч`).join(", ")}. Она заметно выше остальных ставок проекта и сильно влияет на итог.</div>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] table-fixed text-[10px]">
          <thead className="border-y border-brand-gray/70 bg-surface-muted text-left text-brand-black/55">
            <tr><th className="w-[24%] px-3 py-2">Сотрудник</th><th className="w-[17%] px-2 py-2">Даты</th><th className="w-[9%] px-2 py-2 text-right">Задач</th><th className="w-[10%] px-2 py-2 text-right">Часы</th><th className="w-[12%] px-2 py-2 text-right">Ставка</th><th className="w-[14%] px-2 py-2 text-right">Сумма</th><th className="w-[14%] px-2 py-2">Источник</th></tr>
          </thead>
          <tbody>
            {value.laborRows.map((row, index) => (
              <tr key={`${row.resourceId || "none"}-${row.hourlyRate}-${row.rateEffectiveDate || "base"}-${index}`} className={`border-b border-brand-gray/50 ${row.isRateOutlier ? "bg-amber-50" : ""}`}>
                <td className="px-3 py-2 font-medium">{row.resourceLabel}{row.hasUndatedHours && <div className="text-[8px] font-normal text-amber-700">Есть часы без дневной разбивки</div>}</td>
                <td className="px-2 py-2">{formatDate(row.dateFrom)}{row.dateTo !== row.dateFrom ? ` — ${formatDate(row.dateTo)}` : ""}</td>
                <td className="px-2 py-2 text-right">{row.taskCount}</td>
                <td className="px-2 py-2 text-right">{formatNumber(row.hours, 4)}</td>
                <td className="px-2 py-2 text-right font-medium">{formatMoney(row.hourlyRate)}/ч</td>
                <td className="px-2 py-2 text-right font-semibold">{formatMoney(row.cost)}</td>
                <td className="px-2 py-2 text-brand-black/55">{getRateSourceLabel(row.rateSource)}{row.rateEffectiveDate && <div className="text-[8px]">с {formatDate(row.rateEffectiveDate)}</div>}</td>
              </tr>
            ))}
            {value.laborRows.length === 0 && <tr><td colSpan={7} className="px-3 py-4 text-center text-brand-black/45">Трудовых затрат в выбранном диапазоне нет.</td></tr>}
          </tbody>
          <tfoot className="bg-surface-muted font-semibold"><tr><td className="px-3 py-2">Итого труд</td><td /><td /><td className="px-2 py-2 text-right">{formatNumber(value.laborHours, 4)}</td><td /><td className="px-2 py-2 text-right">{formatMoney(value.laborCost)}</td><td /></tr></tfoot>
        </table>
      </div>

      <div className="border-t border-brand-gray/70 px-3 py-3">
        <div className="text-[10px] font-semibold">Сервисные расходы</div>
        {value.serviceRows.length > 0 ? value.serviceRows.map((row) => (
          <div key={row.id} className="mt-1 grid grid-cols-[1fr_auto_auto] gap-3 text-[10px]"><span>{row.name}</span><span className="text-brand-black/55">{formatDate(row.date)}</span><b>{formatMoney(row.amount)}</b></div>
        )) : <div className="mt-1 text-[10px] text-brand-black/45">В этой версии и диапазоне сервисных расходов нет.</div>}
      </div>
    </section>
  );
};

export default function PmCostBreakdownDialog({ title, subtitle, notice, columns, onClose }: Props) {
  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/40 p-3" role="dialog" aria-modal="true" aria-label={title} data-testid="pm-cost-breakdown-dialog">
      <div className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-brand-gray/70 px-4 py-3">
          <div><h4 className="text-sm font-semibold">{title}</h4><p className="mt-1 text-[10px] text-brand-black/60">{subtitle}</p></div>
          <button type="button" onClick={onClose} className="rounded p-1 hover:bg-surface-muted" aria-label="Закрыть расшифровку"><X className="h-4 w-4" /></button>
        </div>
        <div className="space-y-3 overflow-y-auto bg-surface-muted/30 p-3">
          {notice && (
            <div className="flex gap-2 rounded border border-brand-yellow bg-brand-yellow/15 px-3 py-2 text-[10px] text-brand-black/75" data-testid="pm-cost-breakdown-notice">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <div>{notice}</div>
            </div>
          )}
          {columns.map((column) => <BreakdownSection key={column.label} {...column} />)}
        </div>
      </div>
    </div>
  );
}
