"use client";

import { recordCommand } from "@/lib/diagnostics";
import React, { useState } from "react";
import { calculateBudgetReserve, parseBudgetReservePercent } from "@/lib/budgetReserve";
import { resolveWorkspaceSaveStatusPresentation, type WorkspaceSaveStatus } from "@/lib/workspaceSaveStatusPresentation";
import { LockedControl } from "@/app/_components/ProjectAccess";
import { READ_ONLY_MESSAGE } from "@/lib/projectAccess";

const money = (value: number) => value.toLocaleString("en-US", {
  style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2,
});

type Props = {
  savedPercent: number;
  base: number;
  administrativeCost?: number;
  complete: boolean;
  readOnly: boolean;
  accessReadOnly?: boolean;
  saveStatus: WorkspaceSaveStatus;
  onSave: (percent: number) => void;
};

// The parent keys this editor by project and saved percentage to discard stale drafts.
export default function BudgetReserve({ savedPercent, base, administrativeCost = 0, complete, readOnly, accessReadOnly = false, saveStatus, onSave }: Props) {
  const [draft, setDraft] = useState(String(savedPercent));
  const percent = parseBudgetReservePercent(draft);
  const amounts = percent === null ? null : calculateBudgetReserve(base, percent, administrativeCost);
  const dirty = percent !== savedPercent;
  const invalid = percent === null || (complete && amounts === null);
  const isReadOnly = readOnly || accessReadOnly;
  const canSave = !isReadOnly && complete && !invalid && dirty;
  const status = isReadOnly ? "Только просмотр" : dirty
    ? "Черновик — ещё не сохранён"
    : resolveWorkspaceSaveStatusPresentation(saveStatus).label;

  return <>
    <div className="my-2 rounded border border-amber-200 bg-amber-50/60 p-3" data-testid="budget-reserve">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor="budget-reserve-percent" className="text-xs font-semibold">Резерв бюджета, %</label>
        <LockedControl locked={accessReadOnly} label="Резерв бюджета" message={READ_ONLY_MESSAGE}><input id="budget-reserve-percent" inputMode="decimal" type="text" autoComplete="off"
          className={`w-24 min-w-0 rounded border border-brand-gray bg-white ${accessReadOnly ? "pl-2 pr-6" : "px-2"} py-1 text-right text-sm text-black focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black disabled:opacity-60`}
          value={draft} disabled={isReadOnly} aria-invalid={invalid} aria-describedby="budget-reserve-note budget-reserve-error"
          onChange={event => { if (!isReadOnly) setDraft(event.target.value); }} /></LockedControl>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs">
        <span>Сумма резерва</span>
        <output data-testid="budget-reserve-amount" className="font-semibold">{complete && amounts ? money(amounts.reserve) : "—"}</output>
      </div>
      <p id="budget-reserve-note" className="mb-2 text-[10px] leading-4 text-muted-foreground">
        Резерв начисляется на работы и услуги. Администрирование исключено.
      </p>
      <LockedControl locked={accessReadOnly} label="Сохранить резерв" message={READ_ONLY_MESSAGE}><button type="button" disabled={!canSave} onClick={() => { if (canSave && percent !== null) { recordCommand("budgetReserve"); onSave(percent); } }}
        className={`rounded border border-brand-gray bg-white ${accessReadOnly ? "pl-3 pr-6" : "px-3"} py-1.5 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black disabled:opacity-50`}>
        Сохранить резерв
      </button></LockedControl>
      <p className="mt-2 text-[10px]" aria-live="polite" data-testid="budget-reserve-status">{status}</p>
      {!complete && <p className="mt-1 text-[10px]">Суммы появятся после завершения расчёта.</p>}
      <p id="budget-reserve-error" role="alert" className="mt-1 text-[10px] text-red-700">
        {invalid ? "Введите неотрицательный процент, например 15 или 12,5. Значение должно давать конечную сумму бюджета." : ""}
      </p>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2 py-2">
      <div className="text-xs font-semibold">Бюджет с резервом</div>
      <output data-testid="budget-with-reserve" className="bb-kpi-value text-right">{complete && amounts ? money(amounts.total) : "—"}</output>
    </div>
  </>;
}
