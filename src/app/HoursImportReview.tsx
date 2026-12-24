import { useState, useMemo, type ReactNode } from "react";
import type { TimeDoctorImportDecisionItem, TimeDoctorImportPreview } from "@/lib/import/timeDoctorImportPlanner";
import {
  dayRate,
  sameData,
  type HoursAnswers,
  type HoursIssues,
  type HoursProposal,
} from "@/lib/import/hoursReview";
import InlineDatePicker from "@/app/_components/InlineDatePicker";
import { formatProjectDateKey, parseProjectDateKey } from "@/lib/schedule/projectTimeZone";
import { calculatePlannedResourceAllocationFromSnapshot } from "@/lib/schedule/plannedResourceLoadSnapshot";
import { MAX_LEVELING_ALLOCATION_DAYS } from "@/lib/schedule/levelingGuard";
import { calculateSchedule } from "@/lib/schedule/calculateSchedule";
import type { ProjectSnapshot, Task } from "@/lib/types";

export { default as TimeDoctorTargetCandidatePicker } from "./_components/TimeDoctorTargetCandidatePicker";

const money = (value: number) => "$" + value.toFixed(2).replace(".", ",");
const time = (value: number) => {
  const s = Math.round(Math.abs(value));
  return (
    (value < 0 ? "−" : "") +
    [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60]
      .map((n, i) => (i ? String(n).padStart(2, "0") : n))
      .join(":")
  );
};
const toggle = (values: string[], key: string) =>
  values.includes(key) ? values.filter((v) => v !== key) : [...values, key];
const button = "px-2 py-1 border border-brand-gray rounded bg-white hover:bg-brand-yellow/20";
const field = "rounded border border-brand-gray px-2 py-1 max-w-full";
type Decision = TimeDoctorImportDecisionItem;

function Drilldown({ render }: { render: () => ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className={button} aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? "Свернуть" : "Задача, перенос и пересечения"}
      </button>
      {open && render()}
    </>
  );
}
export function HoursQuestions({
  review,
  answers,
  preview,
  change,
  include,
  newRate,
  card,
  draft,
}: {
  review: HoursIssues;
  answers: HoursAnswers;
  preview: TimeDoctorImportPreview;
  change: (answers: HoursAnswers) => void;
  include: (ids: string[], value: boolean) => void;
  newRate: (id: string, rate: number) => void;
  card: (item: Decision) => ReactNode;
  draft: string;
}) {
  const [tab, setTab] = useState(-1);
  const [retained, retain] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const report = preview.timeTracker?.report;
  const bins = ["Нужно решение", "Внимание", "Готово", "Исключено"];
  const groups = new Map<string, HoursIssues["issues"]>();
  for (const row of review.issues) {
    const key = row.task?.id ?? row.d.id;
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }
  const byLevel = bins.map((_, index) =>
    [...groups.values()].filter((rows) => Math.min(...rows.map((r) => r.level)) === index),
  );
  const visible =
    tab < 0
      ? undefined
      : [...groups.values()].filter(
          (rows) =>
            (byLevel[tab].includes(rows) || rows.some((r) => retained.includes(r.d.id))) &&
            rows.some((row) =>
              [row.location, row.d.resourceName, row.d.sourceTaskName, ...row.d.dateKeys]
                .join(" ")
                .toLowerCase()
                .includes(search.trim().toLowerCase()),
            ),
        );
  const setCuts = (ids: string[], action: string) => {
    change({
      ...answers,
      cuts: [...answers.cuts.filter((id) => !ids.includes(id)), ...(action === "accept" ? ids : [])],
    });
    include(ids, action !== "keep");
  };
  return (
    <section aria-label="Проверка отчёта" className="shrink-0 text-xs min-w-0 space-y-1">
      <div className="flex gap-2 flex-wrap items-center">
        {bins.map((name, i) => (
          <button
            key={name}
            aria-pressed={tab === i}
            onClick={() => {
              retain(byLevel[i].flatMap((rows) => rows.map((r) => r.d.id)));
              setTab(tab === i ? -1 : i);
            }}
            className={
              button +
              (tab === i ? " ring-2 ring-brand-yellow" : "") +
              (i === 0 && byLevel[i].length ? " text-red-700 font-semibold" : "")
            }
          >
            {name} · {byLevel[i].length}
          </button>
        ))}
        <span className="text-[11px]">{draft}</span>
      </div>
      {visible && (
        <div className="max-h-[32vh] overflow-auto space-y-2 p-2 bg-surface-muted rounded [overflow-wrap:anywhere]">
          {report && (
            <div>
              {report.projectName} · {report.from} — {report.to} · {report.companyTimezone} ·{" "}
              {report.complete ? "Полный отчёт" : "Неполный отчёт"} · {time(report.countedSeconds)}
            </div>
          )}
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className={field}
            aria-label="Поиск в проверке"
            placeholder="Задача, имя или дата"
          />
          {!visible.length && <p>В этом разделе нет записей</p>}
          {visible.map((rows) => {
            const { task, location } = rows[0];
            const team = task && review.members.get(task.id);
            const chosen = (task && review.teams.get(task.id)) || [];
            const reductions = rows.filter((row) => review.cuts.has(row.d.id) && row.d.include);
            const batch = reductions.map((row) => row.d.id);
            const homogeneous =
              new Set(reductions.map((row) => row.id + "|" + Number(row.d.totalHours > 0))).size === 1;
            return (
              <article
                key={task?.id ?? rows[0].d.id}
                className="p-2 rounded bg-white border border-brand-gray/60 space-y-2"
              >
                <strong>{location}</strong>
                {task && team && team.size > 1 && (
                  <fieldset className="space-y-1">
                    <legend>Кто продолжит работу по плану</legend>
                    {[...team].map((id) => (
                      <label key={id} className="mr-3 inline-block">
                        <input
                          type="checkbox"
                          checked={chosen.includes(id)}
                          onChange={() =>
                            change({ ...answers, teams: { ...answers.teams, [task.id]: toggle(chosen, id) } })
                          }
                        />{" "}
                        {review.names.get(id)}
                      </label>
                    ))}
                    <p>
                      Остаток распределится поровну между выбранными. Факт и начисления останутся у каждого автора.
                    </p>
                  </fieldset>
                )}
                {task && team && (
                  <label className="block">
                    <input
                      type="checkbox"
                      checked={answers.adjust.includes(task.id)}
                      onChange={() => change({ ...answers, adjust: toggle(answers.adjust, task.id) })}
                    />{" "}
                    Перестроить план по факту · сейчас с {formatProjectDateKey(task.startDate)}, {task.duration}{" "}
                    дн. Последствия видны в итоге.
                  </label>
                )}
                {homogeneous && batch.length > 1 && (
                  <div className="flex flex-wrap gap-1">
                    <button className={button} onClick={() => setCuts(batch, "accept")}>
                      Снять {time(batch.reduce((n, id) => n + review.cuts.get(id)!, 0))} за {batch.length} строк
                    </button>
                    <button className={button} onClick={() => setCuts(batch, "keep")}>
                      Сохранить прежние часы группы
                    </button>
                    <button className={button} onClick={() => setCuts(batch, "")}>
                      Сбросить выбор группы
                    </button>
                  </div>
                )}
                {rows.map(({ d, id, reasons, warnings, assessment, zero }) => {
                  const date = d.dateKeys[0];
                  const rate = review.rate(id, date);
                  const edit = answers.rates[id] ?? { date: review.firstDates.get(id) ?? date, amount: rate };
                  const old = d.sourceRows?.[0]?.timeTracker?.previous;
                  const assignment = preview.assignmentsSnapshot.find(
                    (a) => a.taskId === task?.id && a.resourceId === id,
                  );
                  const admin =
                    d.administrativeCategory &&
                    preview.administrativeWorkloadFactsSnapshot?.find(
                      (f) =>
                        f.resourceId === id &&
                        f.category === d.administrativeCategory &&
                        formatProjectDateKey(f.date) === date,
                    );
                  const refs = admin ? admin.provenance : assignment?.actualProvenance?.[date];
                  const hours = (admin ? admin.hours : assignment?.actualDaily?.[date]) ?? 0;
                  const tt = refs?.reduce((n, r) => n + (r.source === "time-tracker" ? r.seconds : 0), 0) ?? 0;
                  const td = refs?.reduce((n, r) => n + (r.source === "time-doctor" ? r.seconds : 0), 0) ?? 0;
                  return (
                    <div key={d.id} className="border-t border-brand-gray/60 pt-2 space-y-1">
                      <div className="font-medium">
                        {d.resourceName} → {review.names.get(id)} · {date} · {time(d.totalHours * 3600)} ·{" "}
                        {money(rate * d.totalHours)}
                      </div>
                      <p>
                        {d.sourceProjectName} / {d.sourceTaskName} ·{" "}
                        {d.include ? warnings.join(" · ") : "Не войдёт в импорт"}
                      </p>
                      {!!reasons.length && <p className="text-red-700">{reasons.join(" · ")}</p>}
                      {answers.recheck[d.id] && (
                        <button
                          className={button}
                          onClick={() =>
                            change({
                              ...answers,
                              recheck: Object.fromEntries(
                                Object.entries(answers.recheck).filter(([id]) => id !== d.id),
                              ),
                            })
                          }
                        >
                          Проверил изменения строки
                        </button>
                      )}
                      {old && (
                        <p>
                          Было · {review.tasks.get(old.taskId ?? "")?.name || old.category} ·{" "}
                          {review.names.get(old.resourceId)} · {old.dateKey} · {time(old.reference.seconds)} →{" "}
                          {time(d.totalHours * 3600)}
                        </p>
                      )}
                      {hours > 0 && (
                        <p>
                          {admin ? "Административные часы" : "Состав дня"} · Time Tracker {time(tt)} · Time Doctor{" "}
                          {time(td)} · вручную или без источника {time(hours * 3600 - tt - td)}
                          {assessment?.requiresCollisionPolicy && (
                            <>
                              {" "}
                              · при замене снимется {time(Math.max(0, hours * 3600 - tt))} (
                              {money(Math.max(0, hours - tt / 3600) * rate)})
                            </>
                          )}
                        </p>
                      )}
                      {review.cuts.has(d.id) && (
                        <select
                          aria-label="Снятие часов"
                          className={field}
                          value={!d.include ? "keep" : answers.cuts.includes(d.id) ? "accept" : ""}
                          onChange={(e) => setCuts([d.id], e.target.value)}
                        >
                          <option value="">Выберите действие</option>
                          <option value="accept">
                            Снять {time(review.cuts.get(d.id)!)} · {money((review.cuts.get(d.id)! * rate) / 3600)}
                          </option>
                          <option value="keep">Сохранить прежние часы</option>
                        </select>
                      )}
                      {d.include && d.totalHours > 0 && (
                        <div className="flex items-center flex-wrap gap-2">
                          <label>
                            Ставка в час{" "}
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              className={field + " w-24"}
                              value={review.people.has(id) ? edit.amount : rate}
                              onChange={(e) => {
                                const amount = Math.max(0, Number(e.target.value));
                                if (!review.people.has(id)) newRate(id, amount);
                                else
                                  change({
                                    ...answers,
                                    rates: { ...answers.rates, [id]: { ...edit, amount } },
                                    zero: answers.zero.filter((key) => key !== id),
                                  });
                              }}
                            />
                          </label>
                          {review.people.has(id) && (
                            <div className="flex items-center gap-1">
                              с
                              <InlineDatePicker
                                ariaLabel="Дата начала ставки"
                                format="long"
                                showIcon
                                value={parseProjectDateKey(edit.date)}
                                onChange={(selected) => {
                                  if (selected)
                                    change({
                                      ...answers,
                                      rates: { ...answers.rates, [id]: { ...edit, date: formatProjectDateKey(selected) } },
                                    });
                                }}
                              />
                            </div>
                          )}
                          {answers.rates[id] && (
                            <button
                              className={button}
                              onClick={() =>
                                change({
                                  ...answers,
                                  rates: Object.fromEntries(
                                    Object.entries(answers.rates).filter(([key]) => key !== id),
                                  ),
                                })
                              }
                            >
                              Вернуть ставку
                            </button>
                          )}
                          {zero && (
                            <label>
                              <input
                                type="checkbox"
                                checked={answers.zero.includes(id)}
                                onChange={() => change({ ...answers, zero: toggle(answers.zero, id) })}
                              />{" "}
                              Подтверждаю нулевую ставку для {review.names.get(id)}
                            </label>
                          )}
                        </div>
                      )}
                      <div className="flex flex-wrap gap-2">
                        <button className={button} onClick={() => include([d.id], !d.include)}>
                          {d.include ? "Исключить из импорта" : "Вернуть в импорт"}
                        </button>
                        <Drilldown render={() => card(d)} />
                      </div>
                    </div>
                  );
                })}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

const labels: Record<string, string> = {
  tasksData: "Задачи",
  resources: "Сотрудники",
  resourceRates: "Ставки",
  resourceLoads: "Загрузка",
  resourceCalendars: "Календари",
  assignments: "Назначения и факт",
  groups: "Группы",
  administrativeWorkloadFacts: "Административная работа",
  status: "Статус",
  progress: "Выполнение, %",
  assignedResources: "Плановая команда",
  actualStart: "Начало факта",
  actualFinish: "Конец факта",
  startDate: "Начало плана",
  duration: "Длительность",
  segments: "Сегменты",
  actualDaily: "По дням",
  actualHours: "Часы",
  units: "Загрузка, %",
  hourlyRate: "Ставка",
  effectiveDate: "Действует с",
  actualProvenance: "Источники",
  name: "Название",
  work: "План, ч",
  taskTypeId: "Тип задачи",
  groupId: "Группа",
  nickname: "Имя",
  aliases: "Варианты имени",
  manualWorkingDates: "Рабочие дни",
  breakDates: "Перерывы",
};
const status: Record<string, string> = {
  todo: "Не начата",
  "in-progress": "В работе",
  done: "Завершена",
  excluded: "Исключено",
  applied: "Учтено",
  duplicate: "Повтор",
  blocked: "Отклонено",
};
type Data = Record<string, unknown>;
const display = (value: unknown): string =>
  value == null
    ? "—"
    : value instanceof Date
      ? formatProjectDateKey(value)
      : typeof value === "object"
        ? JSON.stringify(value)
        : (status[String(value)] ?? String(value));

function differences(before: ProjectSnapshot, after: ProjectSnapshot) {
  const result: { title: string; fields: [string, unknown, unknown][] }[] = [];
  const names = new Map([...before.tasksData, ...after.tasksData, ...after.groups, ...after.taskTypes].map((t) => [t.id, t.name]));
  for (const person of after.resources)
    names.set(person.id, (person.firstName + " " + person.lastName).trim() || person.nickname || person.id);
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (key === "importHistory") continue;
    const a = (before as unknown as Data)[key],
      b = (after as unknown as Data)[key];
    if (sameData(a, b)) continue;
    if (!Array.isArray(a) || !Array.isArray(b)) {
      result.push({ title: labels[key] ?? key, fields: [[key, a, b]] });
      continue;
    }
    const index = (list: Data[]) =>
      new Map(list.map((r, i) => [String(r.id ?? (r.resourceId ? [r.taskId, r.resourceId].join("|") : i)), r]));
    const left = index(a),
      right = index(b);
    for (const id of new Set([...left.keys(), ...right.keys()])) {
      const old = left.get(id) ?? {},
        next = right.get(id) ?? {};
      const row = right.get(id) ?? old;
      const labelValue = (field:string, value:unknown) => {
        if(field === "assignedResources" && Array.isArray(value)) return value.map(id => names.get(id) || id).join(", ") || "—";
        if (field.endsWith("Id") && typeof value==="string") return names.get(value) || value;
        return value;
      };
      const fields: [string, unknown, unknown][] = [];
      for (const field of new Set([...Object.keys(old), ...Object.keys(next)]))
        if (!sameData(old[field], next[field])) fields.push([labels[field] ?? field, labelValue(field,old[field]), labelValue(field,next[field])]);
      if (fields.length)
        result.push({
          title: [
            labels[key] ?? key,
            !left.has(id) ? "создание" : !right.has(id) ? "удаление" : "",
            names.get(id),
            names.get(String(row.taskId)),
            names.get(String(row.resourceId)),
          ]
            .filter(Boolean)
            .join(" · "),
          fields,
        });
    }
  }
  return result;
}

function scheduleImpact(before: ProjectSnapshot, after: ProjectSnapshot) {
  const schedule = (state: ProjectSnapshot): Task[] =>
    calculateSchedule(structuredClone(state.tasksData), state.projectStartDate ?? new Date(0));
  const first = schedule(before),
    last = schedule(after);
  const old = new Map(first.map((task) => [task.id, task]));
  const dates = last.flatMap((task) => {
    const previous = old.get(task.id);
    const range = (t: Task) =>
      [t.earlyStart ?? t.startDate, t.earlyFinish]
        .filter(Boolean)
        .map((d) => formatProjectDateKey(d!))
        .join(" — ");
    if (!previous || range(previous) === range(task)) return [];
    return [task.name + " · " + range(previous) + " → " + range(task)];
  });
  const load = (state: ProjectSnapshot, tasks: Task[]) =>
    calculatePlannedResourceAllocationFromSnapshot({
      ...state,
      tasks,
      resourceCalendars: state.resourceCalendars ?? [],
      maxAllocationDays: MAX_LEVELING_ALLOCATION_DAYS,
    }).resourceLoadMap;
  const a = load(before, first),
    b = load(after, last);
  const loads = after.resources.flatMap((person) => {
    const prev = a.get(person.id) ?? {},
      next = b.get(person.id) ?? {};
    return [...new Set([...Object.keys(prev), ...Object.keys(next)])].sort().flatMap((date) => {
      if ((prev[date] ?? 0) === (next[date] ?? 0)) return [];
      return [
        [person.firstName, person.lastName, date].join(" ") +
          " · " +
          time(3600 * (prev[date] ?? 0)) +
          " → " +
          time(3600 * (next[date] ?? 0)),
      ];
    });
  });
  return { dates, loads };
}

function dailyImpact(state: ProjectSnapshot) {
  const result = new Map<string, { name: string; seconds: number; rate: number; cost: number }>();
  const people = new Map(state.resources.map((r) => [r.id, r]));
  const tasks = new Map(state.tasksData.map((t) => [t.id, t.name]));
  const add = (id: string, resourceId: string, date: string, hours: number, label: string) => {
    const person = people.get(resourceId);
    const rate = dayRate(state.resourceRates, resourceId, date, person?.hourlyRate);
    const key = JSON.stringify([id, resourceId, date]);
    result.set(key, {
      name: [label, person?.firstName, person?.lastName, date].join(" "),
      rate,
      seconds: Math.round(hours * 3600),
      cost: Math.round(hours * rate * 100) / 100,
    });
  };
  for (const assignment of state.assignments)
    for (const [date, hours] of Object.entries(assignment.actualDaily ?? {})) {
      add(
        assignment.taskId,
        assignment.resourceId,
        date,
        hours,
        tasks.get(assignment.taskId) ?? assignment.taskId,
      );
    }
  for (const fact of state.administrativeWorkloadFacts ?? [])
    add(
      "admin:" + fact.category,
      fact.resourceId,
      formatProjectDateKey(fact.date),
      fact.hours,
      "Административные часы · " + fact.category,
    );
  return result;
}
export function HoursResult({
  proposal,
  preview,
  back,
  apply,
  busy,
  unknown,
}: {
  proposal: HoursProposal;
  preview: TimeDoctorImportPreview;
  back: () => void;
  apply: () => void;
  busy: boolean;
  unknown: boolean;
}) {
  const { before, after, entry } = proposal;
  const rows = entry.rowReceipts ?? [];
  const changes = useMemo(() => differences(before, after), [before, after]);
  const schedule = useMemo(() => scheduleImpact(before, after), [before, after]);
  const days = useMemo(() => {
    const a = dailyImpact(before),
      b = dailyImpact(after);
    return [...new Set([...a.keys(), ...b.keys()])].flatMap((key) => {
      const initial = a.get(key),
        final = b.get(key);
      if (sameData(initial, final)) return [];
      const format = (day: typeof initial) =>
        day ? time(day.seconds) + " × " + money(day.rate) + "/ч = " + money(day.cost) : "—";
      return [(initial?.name ?? final?.name) + " · " + format(initial) + " → " + format(final)];
    });
  }, [before, after]);
  const names = new Map(after.resources.map((r) => [r.id, (r.firstName + " " + r.lastName).trim() || r.nickname]));
  const tasks = new Map(after.tasksData.map((t) => [t.id, t.name]));
  const sources = new Map(
    preview.decisions.flatMap((d) => (d.sourceRows ?? []).map((row) => [row.sourceRowId, d] as const)),
  );
  const summary = entry.receiptSummary;
  const amount = (snapshot: ProjectSnapshot, id: string, date: string, hours: number) =>
    hours *
    dayRate(snapshot.resourceRates ?? [], id, date, snapshot.resources.find((r) => r.id === id)?.hourlyRate);
  return (
    <>
      <div
        className="overflow-auto min-h-0 space-y-3 text-sm [overflow-wrap:anywhere]"
        data-testid="hours-import-result"
      >
        <h4 className="font-semibold">
          Итог проверки · версия {proposal.expectedRevision} → {proposal.revision}
        </h4>
        <p>
          Строк источника {summary?.sourceRowCount} · решений {preview.decisions.length} · задач{" "}
          {new Set(rows.filter((r) => r.taskId && r.status === "applied").map((r) => r.taskId)).size} · исключено{" "}
          {summary?.excludedRowCount} · отклонено {summary?.blockedRowCount} · повторов{" "}
          {summary?.duplicateRowCount}
        </p>
        <div className="bg-surface-muted rounded p-3 font-semibold">
          Изменение проекта · {time((entry.actualHours ?? 0) * 3600)} · {money(entry.actualAccruedAmount ?? 0)}
        </div>
        <p>В отчёте {time(summary?.sourceSeconds??0)} · учтено из отчёта {time(summary?.appliedSeconds??0)}
          {preview.timeTracker && <> · {preview.timeTracker.report.companyTimezone} · {preview.timeTracker.report.from} — {preview.timeTracker.report.to}</>}
        </p>
        <details open>
          <summary className="cursor-pointer font-semibold">Было → станет · {changes.length}</summary>
          {changes.map(({ title, fields }, i) => (
            <details key={i} className="border-b py-2">
              <summary className="cursor-pointer">
                {title} · {fields.map(([label]) => label).join(", ")}
              </summary>
              {fields.map(([key, a, b]) => (
                <div key={key} className="grid sm:grid-cols-[1fr_2fr_2fr] gap-2 border-t p-1 text-xs">
                  <strong>{key}</strong>
                  <span>{display(a)}</span>
                  <span>→ {display(b)}</span>
                </div>
              ))}
            </details>
          ))}
        </details>
        <details>
          <summary className="cursor-pointer font-semibold">Строки, исключения и переносы · {rows.length}</summary>
          {rows.map((r) => {
            const d = sources.get(r.sourceRowId);
            return (
              <div key={r.sourceRowId} className="border-t py-2 text-xs">
                № {r.rowNumber} · {status[r.status] ?? r.status} · {r.dateKey} · {d?.sourceTaskName} ·{" "}
                {d?.resourceName}
                {r.previous && (
                  <>
                    {" "}
                    · {tasks.get(r.previous.taskId ?? "") ?? r.previous.category} /{" "}
                    {names.get(r.previous.resourceId)} · {time(r.previousSeconds ?? 0)} (
                    {money(
                      amount(before, r.previous.resourceId, r.previous.dateKey, (r.previousSeconds ?? 0) / 3600),
                    )}
                    )
                  </>
                )}
                {" → "}
                {tasks.get(r.taskId ?? "") ?? d?.administrativeCategory} / {names.get(r.resourceId ?? "")} ·{" "}
                {time(r.seconds)} ({money(amount(after, r.resourceId ?? "", r.dateKey ?? "", r.seconds / 3600))}){" "}
                {r.reason}
              </div>
            );
          })}
        </details>
        {[
          ["Часы и начисления по дням", days],
          ["Расчётные даты и зависимости", schedule.dates],
          ["Плановая загрузка по дням", schedule.loads],
        ].map(([title, lines]) => (
          <details key={String(title)}>
            <summary className="cursor-pointer font-semibold">
              {title} · {lines.length}
            </summary>
            {Array.isArray(lines) &&
              lines.map((line, i) => (
                <p key={i} className="text-xs py-1">
                  {line}
                </p>
              ))}
          </details>
        ))}
        <p>Запись в истории · {entry.sourceFileName}. При изменении проекта потребуется новая проверка.</p>
      </div>
      <div className="flex justify-end gap-2 border-t pt-3">
        <button className={button} disabled={busy || unknown} onClick={back}>
          Назад
        </button>
        <button
          className="bg-brand-yellow rounded px-4 py-2 text-sm disabled:opacity-60"
          disabled={busy}
          onClick={apply}
        >
          {unknown ? "Повторить сверку" : "Применить импорт"}
        </button>
      </div>
    </>
  );
}
