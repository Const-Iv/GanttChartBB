"use client";

import { Fragment, type ReactNode, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

import type {
  TimeDoctorImportDecisionEffect,
  TimeDoctorImportDecisionItem,
} from "@/lib/import/timeDoctorImportPlanner";

export type TimeDoctorImportDecisionTableRow = {
  decision: TimeDoctorImportDecisionItem;
  rowNumber: number;
  dateLabel: string;
  resourceLabel: string;
  statusLabel: string;
  statusTone: "neutral" | "success" | "warning" | "danger";
  effect: TimeDoctorImportDecisionEffect | null;
};

type Props = {
  rows: TimeDoctorImportDecisionTableRow[];
  renderDetails: (decision: TimeDoctorImportDecisionItem) => ReactNode;
  formatHoursValue: (hours: number) => string;
  formatMoney: (value: number) => string;
};

const statusClassName = {
  neutral: "border-brand-gray bg-surface-muted text-brand-black/65",
  success: "border-green-200 bg-green-50 text-green-700",
  warning: "border-yellow-200 bg-yellow-50 text-yellow-800",
  danger: "border-red-200 bg-red-50 text-red-700",
} as const;

export default function TimeDoctorImportDecisionTable({
  rows,
  renderDetails,
  formatHoursValue,
  formatMoney,
}: Props) {
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());

  const toggleExpanded = (decisionId: string) => {
    setExpandedIds(current => {
      const next = new Set(current);
      if (next.has(decisionId)) next.delete(decisionId);
      else next.add(decisionId);
      return next;
    });
  };

  return (
    <div
      className="min-h-0 flex-1 overflow-auto rounded-md border border-brand-gray bg-white"
      data-testid="time-doctor-import-decision-table"
    >
      <table className="w-full min-w-[900px] border-collapse text-[11px]">
        <thead className="sticky top-0 z-10 bg-surface-muted text-[9px] uppercase tracking-wide text-brand-black/50">
          <tr className="border-b border-brand-gray">
            <th scope="col" className="w-14 px-2 py-1.5 text-right font-medium">Строка</th>
            <th scope="col" className="w-24 px-2 py-1.5 text-left font-medium">Дата</th>
            <th scope="col" className="w-48 px-2 py-1.5 text-left font-medium">Сотрудник</th>
            <th scope="col" className="px-2 py-1.5 text-left font-medium">Задача</th>
            <th scope="col" className="w-20 px-2 py-1.5 text-right font-medium">В файле</th>
            <th scope="col" className="w-28 px-2 py-1.5 text-right font-medium">Изменение</th>
            <th scope="col" className="w-36 px-2 py-1.5 text-left font-medium">Статус</th>
            <th scope="col" className="w-24 px-2 py-1.5 text-right font-medium">Действие</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-brand-gray/60">
          {rows.map(row => {
            const expanded = expandedIds.has(row.decision.id);
            const detailsId = `time-doctor-decision-details-${row.decision.id}`;
            const deltaHours = row.effect?.deltaHours ?? 0;
            const deltaAmount = row.effect?.deltaAmount ?? 0;
            return (
              <Fragment key={row.decision.id}>
                <tr data-testid="time-doctor-import-decision-row" className="hover:bg-brand-light-gray/40">
                  <td className="px-2 py-1.5 text-right tabular-nums text-brand-black/60">{row.rowNumber}</td>
                  <td className="whitespace-nowrap px-2 py-1.5 tabular-nums text-brand-black/70">{row.dateLabel}</td>
                  <td className="max-w-48 truncate px-2 py-1.5 text-brand-black" title={row.resourceLabel}>
                    {row.resourceLabel}
                  </td>
                  <td className="max-w-72 truncate px-2 py-1.5 font-medium text-brand-black" title={row.decision.effectiveTaskName}>
                    {row.decision.effectiveTaskName}
                  </td>
                  <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums text-brand-black/70">
                    {formatHoursValue(row.effect?.incomingHours ?? row.decision.totalHours)} ч
                  </td>
                  <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums text-brand-black">
                    {deltaHours > 0 ? "+" : deltaHours < 0 ? "−" : ""}
                    {formatHoursValue(Math.abs(deltaHours))} ч
                    <span className="ml-1 text-[9px] text-brand-black/50">
                      {deltaAmount > 0 ? "+" : deltaAmount < 0 ? "−" : ""}
                      {formatMoney(Math.abs(deltaAmount))}
                    </span>
                  </td>
                  <td className="px-2 py-1.5">
                    <span className={`inline-flex rounded border px-1.5 py-0.5 text-[9px] font-medium ${statusClassName[row.statusTone]}`}>
                      {row.statusLabel}
                    </span>
                  </td>
                  <td className="px-2 py-1.5 text-right">
                    <button
                      type="button"
                      aria-expanded={expanded}
                      aria-controls={detailsId}
                      onClick={() => toggleExpanded(row.decision.id)}
                      className="inline-flex items-center gap-1 rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black hover:bg-brand-gray/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-yellow"
                    >
                      {expanded ? "Свернуть" : "Проверить"}
                      {expanded ? <ChevronUp aria-hidden="true" className="h-3 w-3" /> : <ChevronDown aria-hidden="true" className="h-3 w-3" />}
                    </button>
                  </td>
                </tr>
                {expanded && (
                  <tr id={detailsId} data-testid="time-doctor-import-decision-details" className="bg-brand-light-gray/30">
                    <td colSpan={8} className="px-3 py-2">
                      {row.effect && row.effect.assessment.conflictDateKeys.length > 0 && (
                        <div className="mb-2 grid grid-cols-2 gap-px overflow-hidden rounded border border-brand-gray bg-brand-gray sm:grid-cols-4">
                          {[
                            ["Входящее", row.effect.incomingHours, row.effect.incomingAmount],
                            ["Текущее", row.effect.existingHours, row.effect.existingAmount],
                            ["Итог", row.effect.resultingHours, row.effect.resultingAmount],
                            ["Дельта", row.effect.deltaHours, row.effect.deltaAmount],
                          ].map(([label, hours, amount]) => (
                            <div key={String(label)} className="bg-white px-2 py-1.5">
                              <div className="text-[9px] uppercase tracking-wide text-brand-black/45">{label}</div>
                              <div className="mt-0.5 font-medium tabular-nums text-brand-black">
                                {Number(hours) > 0 && label === "Дельта" ? "+" : ""}
                                {formatHoursValue(Number(hours))} ч · {Number(amount) > 0 && label === "Дельта" ? "+" : ""}
                                {formatMoney(Number(amount))}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                      {renderDetails(row.decision)}
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
