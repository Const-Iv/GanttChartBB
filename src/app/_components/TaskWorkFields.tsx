"use client";

import { useState } from "react";
import type { Task, WorkNorm } from "@/lib/types";
import { formatWorkHours, formatWorkHoursInput, parseWorkHoursInput } from "@/lib/workHoursFormat";
import { resolveTaskWork, setManualTaskPlan, setNormTaskPlan, setTaskRemaining, taskPlanEditIssue } from "@/lib/schedule/taskWorkPlanning";

type Props = { task: Task; norm: WorkNorm | null; actualHours: number; unallocatedActualHours?: number; onChange: (task: Task) => void };
const fieldClass = "h-8 min-w-0 w-full rounded-md border border-brand-gray bg-white px-2 text-xs text-brand-black focus:outline-2 focus:outline-brand-yellow disabled:bg-surface-muted";

export function TaskWorkFields({ task, norm, actualHours, unallocatedActualHours = 0, onChange }: Props) {
  const [editIssue, setEditIssue] = useState<string | null>(null);
  const { estimate, remaining } = resolveTaskWork(task, norm, actualHours);
  const completed = task.status === "done";
  const stored = estimate.hours ?? estimate.storedHours;
  return <section data-planning-field="work" tabIndex={-1} aria-label="План, факт и остаток задачи" className="space-y-2 text-xs">
    {completed && <div data-planning-field="history" tabIndex={-1} aria-label="История завершённой задачи" className="rounded border border-brand-gray bg-surface-muted p-2 leading-5">
      Задача завершена. Остаток равен нулю. Записанные даты и факт сохранены. Менять план ради расчёта не требуется.
    </div>}
    <label className="block space-y-1">
      <span>Источник плана</span>
      <select className={fieldClass} data-planning-field="source" aria-label="Источник плана" disabled={completed}
        value={estimate.source === "norm" || estimate.source === "manual" ? estimate.source : "unconfirmed"}
        onChange={event => {
          if (event.target.value === "norm" && norm) {
            const next = setNormTaskPlan(task, norm);
            setEditIssue(next === task ? "Нормативный план не покрывает сохранённый план завершённых сегментов. Уточните количество или оставьте ручной план." : null);
            onChange(next);
          }
          if (event.target.value === "manual" && stored !== null) onChange(setManualTaskPlan(task, stored));
        }}>
        <option value="unconfirmed" disabled>{estimate.source === "stored" ? "Сохранённая оценка задачи" : "Источник требует уточнения"}</option>
        <option value="norm" disabled={!norm}>Норматив каталога</option>
        <option value="manual" disabled={stored === null}>Ручной план задачи</option>
      </select>
    </label>
    {estimate.source === "norm" && <p className="text-brand-black/60">{task.workUnits} × {estimate.minutesPerUnit} мин. Норматив сохранён в этой версии плана.</p>}
    {estimate.issue && <p role="status" className="rounded border border-amber-300 bg-amber-50 p-2">
      {estimate.issue === "unconfirmed_estimate_source"
        ? `Сохранено ${formatWorkHours(estimate.storedHours)}, по нормативу — ${formatWorkHours(estimate.normativeHours)}. Выберите источник или введите ручной план.`
        : "Уточните источник и плановые часы задачи."}
    </p>}
    <div className="grid grid-cols-2 gap-2">
      <label className="space-y-1"><span>План задачи</span>
        <input key={`${task.id}:plan:${stored}:${estimate.source}`} data-planning-field="plan" aria-label="План задачи" className={fieldClass}
          disabled={completed} defaultValue={formatWorkHoursInput(stored)} placeholder="Ч:ММ или часы"
          onKeyDown={event => { if (event.key === "Enter") event.currentTarget.blur(); }}
          onBlur={event => {
            const value = parseWorkHoursInput(event.currentTarget.value);
            if (value === null || value < 0) { event.currentTarget.value = formatWorkHoursInput(stored); return; }
            const issue = taskPlanEditIssue(task, value);
            setEditIssue(issue);
            if (issue) { event.currentTarget.value = formatWorkHoursInput(stored); return; }
            if (value !== stored) onChange(setManualTaskPlan(task, value));
          }} />
        <span className="block text-brand-black/60">{formatWorkHours(estimate.hours)}</span>
      </label>
      <div className="space-y-1"><span>Факт задачи</span><div className="flex h-8 items-center rounded-md border border-brand-gray bg-surface-muted px-2">{formatWorkHours(actualHours)}</div></div>
      <label className="space-y-1"><span>Осталось, часы</span>
        <input key={`${task.id}:remaining:${task.remainingHours}`} data-planning-field="remaining" aria-label="Осталось, часы" className={fieldClass}
          disabled={completed} defaultValue={formatWorkHoursInput(task.remainingHours)} placeholder="Ч:ММ или часы"
          onKeyDown={event => { if (event.key === "Enter") event.currentTarget.blur(); }}
          onBlur={event => {
            const raw = event.currentTarget.value.trim();
            const value = parseWorkHoursInput(raw);
            if (raw && (value === null || value < 0)) { event.currentTarget.value = formatWorkHoursInput(task.remainingHours); return; }
            if (value !== (task.remainingHours ?? null)) onChange(setTaskRemaining(task, value, "hours"));
          }} />
      </label>
      <label className="space-y-1"><span>Осталось, единицы</span>
        <input key={`${task.id}:units:${task.remainingUnits}`} data-planning-field="remainingUnits" aria-label="Осталось, единицы" className={fieldClass}
          disabled={completed} inputMode="decimal" defaultValue={task.remainingUnits ?? ""} placeholder="Количество"
          onKeyDown={event => { if (event.key === "Enter") event.currentTarget.blur(); }}
          onBlur={event => {
            const raw = event.currentTarget.value.trim();
            const value = raw ? Number(raw.replace(",", ".")) : null;
            if (value !== null && (!Number.isFinite(value) || value < 0)) { event.currentTarget.value = String(task.remainingUnits ?? ""); return; }
            if (value !== (task.remainingUnits ?? null)) onChange(setTaskRemaining(task, value, "units"));
          }} />
      </label>
      <div>{remaining.source === "plan_minus_actual" ? "Расчётный остаток (план − факт)" : "Остаток работы"}: <strong>{formatWorkHours(remaining.hours)}</strong></div>
      <div>Прогноз всего: <strong>{formatWorkHours(remaining.forecastHours)}</strong></div>
    </div>
    {editIssue && <p role="alert" className="text-amber-800">{editIssue}</p>}
    {unallocatedActualHours > 0 && <p>Факт без однозначного сегмента: {formatWorkHours(unallocatedActualHours)}. Он включён в факт задачи один раз.</p>}
    {remaining.issue && <p role="status" className="text-amber-800">{estimate.hours !== null && actualHours > 0 && actualHours >= estimate.hours
      ? "Плановые часы уже израсходованы, но задача не завершена. Укажите оставшиеся часы или количество единиц."
      : "Остаток неизвестен. Укажите оставшиеся часы или количество единиц."}</p>}
  </section>;
}
