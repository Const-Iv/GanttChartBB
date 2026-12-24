"use client";

import { recordCommand } from "@/lib/diagnostics";
import { useEffect, useMemo, useRef } from "react";
import type { ProjectSnapshot } from "@/lib/types";
import { buildPlanningDataRows, type PlanningDataTarget, type PlanningDataListState } from "@/lib/period-planning/dataIssueNavigation";
import type { WorkDiagnosticIssue } from "@/lib/period-planning/workDiagnostics";

export type { PlanningDataListState } from "@/lib/period-planning/dataIssueNavigation";
export const defaultPlanningDataListState: PlanningDataListState = { search: "", limit: 20, collapsed: [], scrollTop: 0 };

function groupRows(rows: ReturnType<typeof buildPlanningDataRows>) {
  const result = new Map<string, typeof rows>();
  for (const row of rows) {
    const group = result.get(row.groupId) ?? [];
    group.push(row);
    result.set(row.groupId, group);
  }
  return [...result.values()];
}

export default function PlanningDataIssues({ issues, snapshot, state, onChange, onOpen, onRecheck, disabled, status, active = true }: {
  issues: WorkDiagnosticIssue[]; snapshot: ProjectSnapshot; state: PlanningDataListState;
  onChange: (state: PlanningDataListState) => void; onOpen?: (target: PlanningDataTarget) => void;
  onRecheck?: () => void; disabled: boolean; status?: string; active?: boolean;
}) {
  const lastAction = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (!active || !lastAction.current) return;
    let second = 0;
    const first = window.requestAnimationFrame(() => { second = window.requestAnimationFrame(() => lastAction.current?.focus()); });
    return () => { window.cancelAnimationFrame(first); window.cancelAnimationFrame(second); };
  }, [active]);
  const rows = useMemo(() => buildPlanningDataRows(issues, snapshot), [issues, snapshot]);
  const sections = useMemo(() => {
    const blockers = rows.filter(row => !row.warning);
    const history = rows.filter(row => row.historical);
    const warnings = rows.filter(row => row.warning && !row.historical);
    const query = state.search.trim().toLocaleLowerCase("ru");
    const matched = blockers.filter(row => !query || `${row.title} ${row.path} ${row.parameter} ${row.date ?? ""} ${row.reason}`.toLocaleLowerCase("ru").includes(query));
    return { blockers, matched, history, warnings };
  }, [rows, state.search]);
  const renderRows = (sectionRows: typeof rows, category: string) => {
    const groups = groupRows(sectionRows);
    const matchedCount = sectionRows.length;
    const titleCounts = new Map<string, number>();
    for (const group of groups) titleCounts.set(group[0].title, (titleCounts.get(group[0].title) ?? 0) + 1);
    let remaining = state.limit;
    const shownGroups = groups.flatMap(group => {
      if (remaining <= 0) return [];
      const shown = group.slice(0, remaining);
      remaining -= shown.length;
      return [{ group, shown }];
    });
    return <>
      {shownGroups.map(({ group, shown }) => {
        const first = group[0];
        const collapseId = category === "blockers" ? first.groupId : `${category}:${first.groupId}`;
        const collapsed = state.collapsed.includes(collapseId);
        return <article key={first.groupId} className="mb-2 rounded border border-brand-gray p-3">
          <button type="button" aria-expanded={!collapsed} onClick={() => onChange({ ...state, collapsed: collapsed ? state.collapsed.filter(id => id !== collapseId) : [...state.collapsed, collapseId] })} className="w-full break-words text-left font-semibold focus-visible:outline-2 focus-visible:outline-brand-yellow">{collapsed ? "▸" : "▾"} {first.title} · {group.length}</button>
          <p className="mt-1 break-words text-brand-black/60">{first.path || first.groupId}</p>
          {(titleCounts.get(first.title) ?? 0) > 1 && <p className="mt-1 break-all text-brand-black/60">ID: {first.groupId}</p>}
          {!collapsed && shown.map(row => <div key={row.id} className="mt-3 border-t border-brand-gray/60 pt-2">
            <p className="font-medium">{row.parameter}{row.date ? ` · ${row.date}` : ""}</p>
            <p className="mt-1 break-words leading-5">{row.reason}</p>
            {row.values && <p className="mt-1 break-words leading-5 text-brand-black/70">{row.values}</p>}
            <p className="my-1 text-brand-black/60">{row.warning ? "Предупреждение · не блокирует расчёт" : "Нужны данные для расчёта"}</p>
            {row.target && onOpen ? <button type="button" data-planning-target-id={row.target.id} className="min-h-8 text-left underline decoration-brand-yellow decoration-2 underline-offset-4 focus-visible:outline-2 focus-visible:outline-brand-yellow" onClick={event => { lastAction.current = event.currentTarget; if (row.target) onOpen(row.target); }}>{row.historical ? "Посмотреть историю" : `Открыть ${row.target.kind === "task" ? "поле задачи" : "запись каталога"}`} →</button> : <p>Точный адрес поля недоступен. Причина сохранена для проверки.</p>}
            {row.catalogTarget && onOpen && <button type="button" className="ml-3 min-h-8 underline focus-visible:outline-2 focus-visible:outline-brand-yellow" onClick={event => { lastAction.current = event.currentTarget; if (row.catalogTarget) onOpen(row.catalogTarget); }}>Норматив типа задачи →</button>}
          </div>)}
        </article>;
      })}
      {groups.length === 0 && <p className="py-3">По этому запросу ничего не найдено.</p>}
      {matchedCount > state.limit && <button type="button" className="min-h-9 rounded border border-brand-gray px-3" onClick={() => onChange({ ...state, limit: state.limit + 20 })}>Показать ещё 20 параметров · показано {Math.min(state.limit, matchedCount)} из {matchedCount}</button>}
    </>;
  };
  return <section aria-label="Вопросы к данным" className="min-w-0 border-t border-brand-gray bg-white px-3 py-3 text-xs text-brand-black sm:px-5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-semibold">Вопросы для расчёта: {sections.blockers.length}</h2>
      <button type="button" disabled={disabled || !onRecheck} onClick={() => { recordCommand("issueCheck"); onRecheck?.(); }} className="min-h-9 rounded border border-brand-gray bg-brand-yellow px-3 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-brand-black">Проверить данные снова</button>
    </div>
    {status && <p role="status" className="mt-2">{status}</p>}
    {sections.blockers.length === 0 && <p className="mt-2">Нет блокирующих вопросов. История и предупреждения не мешают расчёту.</p>}
    <label className="mt-3 block">Поиск по блокирующим вопросам
      <input value={state.search} onChange={event => onChange({ ...state, search: event.target.value, limit: 20, scrollTop: 0 })} className="mt-1 h-9 w-full rounded border border-brand-gray bg-white px-2 text-black focus-visible:outline-2 focus-visible:outline-brand-yellow" />
    </label>
    <p className="my-2 text-brand-black/60">Найдено вопросов: {sections.matched.length} из {sections.blockers.length}.</p>
    <div className="max-h-[48vh] overflow-y-auto" ref={node => { if (node && Math.abs(node.scrollTop - state.scrollTop) > 1) node.scrollTop = state.scrollTop; }} onScroll={event => onChange({ ...state, scrollTop: event.currentTarget.scrollTop })}>
      {sections.blockers.length > 0 && renderRows(sections.matched, "blockers")}
      {sections.warnings.length > 0 && <section aria-label="Другие предупреждения" className="mt-3">
        <h3 className="mb-2 font-semibold">Другие предупреждения: {sections.warnings.length} · не блокируют расчёт</h3>
        {renderRows(sections.warnings, "warnings")}
      </section>}
      {sections.history.length > 0 && <section aria-label="История завершённых задач" className="mt-3">
        <button type="button" aria-expanded={!!state.historyExpanded} onClick={() => onChange({ ...state, historyExpanded: !state.historyExpanded })} className="min-h-9 w-full break-words text-left font-semibold focus-visible:outline-2 focus-visible:outline-brand-yellow">{state.historyExpanded ? "▾" : "▸"} История завершённых задач: {sections.history.length}</button>
        <p className="my-2 leading-5">Исторические замечания не мешают расчёту. Остаток завершённых задач равен нулю; даты и факт сохранены. Менять план ради расчёта не требуется.</p>
        {state.historyExpanded && renderRows(sections.history, "history")}
      </section>}
    </div>
  </section>;
}
