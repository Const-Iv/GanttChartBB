"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";

import {
  getVisibleHoursDiscrepancy,
  getVisibleMoneyDiscrepancy,
  selectLatestImportHistoryEntries,
} from "@/lib/import/projectImportHistory";
import { getTimeDoctorImportReceiptHistorySummary } from "@/lib/import/timeDoctorImportReceipts";
import { selectLatestImportHistoryEntry } from "@/lib/import/projectImportRollback";
import { DEFAULT_PROJECT_REPORTING_TIMEZONE } from "@/lib/schedule/projectTimeZone";
import type { ProjectImportHistoryEntry } from "@/lib/types";

type Metric = "hours" | "accrued" | "paid";

type Props = {
  entries: readonly ProjectImportHistoryEntry[];
  formatHours: (hours: number) => string;
  formatMoney: (amount: number) => string;
  onRollbackLatest: (entry: ProjectImportHistoryEntry) => void;
  rollbackBusy?: boolean;
};

const formatSigned = (value: number, formatter: (value: number) => string) => {
  if (value > 0) return `+${formatter(value)}`;
  if (value < 0) return `−${formatter(Math.abs(value))}`;
  return formatter(0);
};

const formatImportedAt = (value: Date) => new Intl.DateTimeFormat("ru-RU", {
  day: "2-digit",
  month: "2-digit",
  year: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: DEFAULT_PROJECT_REPORTING_TIMEZONE,
}).format(value);

const sourceLabel = (entry: ProjectImportHistoryEntry) =>
  entry.kind === "time-doctor" ? "Time Doctor" : entry.kind === "time-tracker" ? "Time Tracker" : "Импорт выплат";

const receiptLabel = (entry: ProjectImportHistoryEntry) => {
  if (entry.kind !== "time-doctor" && entry.kind !== "time-tracker") return null;
  const summary = getTimeDoctorImportReceiptHistorySummary(entry);
  if (entry.kind === "time-tracker") return `Строки: ${summary.appliedRowCount} применено · ${summary.duplicateRowCount} без изменений · ${summary.excludedRowCount} исключено · ${summary.removedRowCount ?? 0} удалено`;
  return `Строки: ${summary.appliedRowCount} применено · ${summary.duplicateRowCount} дубликатов · ${summary.excludedRowCount} исключено · ${summary.conflictRowCount} конфликтов`;
};

const metricValues = (entry: ProjectImportHistoryEntry, metric: Metric) => {
  if (metric === "hours") return { preview: entry.previewHours, actual: entry.actualHours };
  if (metric === "accrued") {
    return { preview: entry.previewAccruedAmount, actual: entry.actualAccruedAmount };
  }
  return { preview: entry.previewPaidAmount, actual: entry.actualPaidAmount };
};

function HistoryColumn({
  title,
  metric,
  entries,
  formatter,
  bordered = false,
}: {
  title: string;
  metric: Metric;
  entries: readonly ProjectImportHistoryEntry[];
  formatter: (value: number) => string;
  bordered?: boolean;
}) {
  const selected = selectLatestImportHistoryEntries(entries, metric);
  const testId = metric === "accrued" ? "budget" : metric === "paid" ? "payments" : "hours";
  return (
    <section
      className={`min-w-0 px-4 py-3 ${bordered ? "border-t border-brand-gray/70 md:border-l md:border-t-0" : ""}`}
      data-testid={`budget-import-history-${testId}`}
    >
      <h3 className="text-xs font-semibold text-brand-black">{title}</h3>
      {selected.length === 0 ? (
        <p className="mt-3 text-xs text-brand-black/45">Импортов пока нет</p>
      ) : (
        <div className="mt-2 divide-y divide-brand-gray/70">
          {selected.map(entry => {
            const { preview, actual } = metricValues(entry, metric);
            if (preview === null || actual === null) return null;
            const discrepancy = metric === "hours"
              ? getVisibleHoursDiscrepancy(preview, actual)
              : getVisibleMoneyDiscrepancy(preview, actual);
            return (
              <div className="py-2" data-testid="budget-import-history-row" key={`${metric}-${entry.id}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[11px] text-brand-black/70">{formatImportedAt(entry.importedAt)}</div>
                    <div className="text-[10px] text-brand-black/50">{sourceLabel(entry)}</div>
                    {metric === "hours" && (entry.kind === "time-doctor" || entry.kind === "time-tracker") && (
                      <div className="mt-1 text-[10px] leading-tight text-brand-black/45" data-testid="budget-import-history-receipt">
                        <div>{receiptLabel(entry)}</div>
                        <div>{entry.sourceFileName || "файл без имени"} · receipt {entry.receiptSummary?.parity === "verified" ? "проверен" : "legacy"}</div>
                        {entry.sourceHash && <div className="truncate" title={entry.sourceHash}>hash {entry.sourceHash.slice(0, 12)}…</div>}
                      </div>
                    )}
                  </div>
                  <div className="shrink-0 text-sm font-semibold text-green-700">
                    {formatSigned(actual, formatter)}
                  </div>
                </div>
                {discrepancy !== null ? (
                  <div className="mt-1 text-[10px] leading-tight" data-testid="budget-import-history-discrepancy">
                    <div className="text-amber-700">Расхождение с превью {formatSigned(discrepancy, formatter)}</div>
                    <div className="text-brand-black/45">ожидалось {formatter(preview)}</div>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

export default function BudgetImportHistoryPanel({
  entries,
  formatHours,
  formatMoney,
  onRollbackLatest,
  rollbackBusy = false,
}: Props) {
  const [expanded, setExpanded] = useState(true);
  if (entries.length === 0) return null;
  const latest = selectLatestImportHistoryEntry(entries);
  const rollbackAvailable = latest?.rollbackAvailable === true;

  return (
    <section className="bb-kpi-card overflow-hidden" data-testid="budget-import-history">
      <div className="flex items-center justify-between border-b border-brand-gray/70 px-4 py-3">
        <h2 className="text-sm font-semibold text-brand-black">Последние импорты</h2>
        <div className="flex items-center gap-1">
          <button
            aria-label={rollbackAvailable
              ? `Удалить последний импорт: ${latest ? sourceLabel(latest) : ""}`
              : "Откат недоступен: импорт создан до поддержки безопасного отката"}
            className="inline-flex h-7 w-7 items-center justify-center rounded text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:text-brand-black/25 disabled:hover:bg-transparent"
            data-testid="budget-import-history-rollback"
            disabled={!rollbackAvailable || rollbackBusy}
            onClick={() => latest && rollbackAvailable && onRollbackLatest(latest)}
            title={rollbackAvailable
              ? "Удалить последний импорт и откатить его изменения"
              : "Для этого импорта нет безопасной резервной копии"}
            type="button"
          >
            <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
          </button>
          <button
            aria-controls="budget-import-history-content"
            aria-expanded={expanded}
            aria-label={expanded ? "Свернуть последние импорты" : "Развернуть последние импорты"}
            className="inline-flex h-7 w-7 items-center justify-center rounded text-brand-black/60 hover:bg-brand-gray/50"
            data-testid="budget-import-history-toggle"
            onClick={() => setExpanded(value => !value)}
            type="button"
          >
            <span aria-hidden="true" className={`text-sm transition-transform ${expanded ? "rotate-180" : ""}`}>⌄</span>
          </button>
        </div>
      </div>
      {expanded ? (
        <div className="grid grid-cols-1 md:grid-cols-3" data-testid="budget-import-history-content" id="budget-import-history-content">
          <HistoryColumn entries={entries} formatter={formatHours} metric="hours" title="Часы" />
          <HistoryColumn bordered entries={entries} formatter={formatMoney} metric="accrued" title="Бюджет" />
          <HistoryColumn bordered entries={entries} formatter={formatMoney} metric="paid" title="Выплаты" />
        </div>
      ) : null}
    </section>
  );
}
