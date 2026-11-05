"use client";

import { useEffect, useRef, useState } from "react";
import { Dialog } from "@/app/_components/ui/Dialog";
import { LockedControl } from "@/app/_components/ProjectAccess";
import InlineDatePicker from "@/app/_components/InlineDatePicker";
import { parseDateKey } from "@/lib/schedule/dates";
import { formatProjectDateInput } from "@/lib/schedule/projectTimeZone";
import { buildSavedStateDownloadUrl, getScenario, listSavedStates, preflightSavedStateDownload, type SavedStateSummary } from "@/lib/api";
import { READ_ONLY_MESSAGE } from "@/lib/projectAccess";
import type { Scenario } from "@/lib/types";

const button = "min-h-9 rounded border border-brand-gray px-3 py-1 text-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";
const labels: Record<string, string> = {
  id: "ID", name: "Название", title: "Задача", lines: "Строки сценария", createdAt: "Создан", startDate: "Старт",
  catalog: "Сохранённые справочники", inputHash: "Отпечаток входных данных", optimizationProvenance: "Источник результата оптимизации",
  units: "Единицы", taskTypeId: "Тип задачи", roleId: "Роль", workNormId: "Норма", customHoursPerUnit: "Часов на единицу",
  earliestStartDate: "Не раньше", assignments: "Исполнители", resourceId: "Сотрудник", allocation: "Загрузка", dependencies: "Зависимости",
  predecessorLineId: "Предшественник", type: "Тип", lag: "Задержка", epicId: "Эпик", epicName: "Название эпика",
  epicGroupId: "Группа", epicGroupName: "Название группы", epicGroupOrder: "Порядок группы", epicTypeOrder: "Порядок типа", isMilestone: "Веха",
  calculatedSchedule: "Сохранённый расчёт", planningConstraint: "Ограничения планирования", mode: "Режим", slots: "Расписание",
  calculatedAt: "Рассчитан", forecastStart: "Прогноз старта", forecastFinish: "Прогноз завершения", totalDurationDays: "Рабочих дней",
  totalCalendarDays: "Календарных дней", planningMode: "Режим планирования", planningWarnings: "Предупреждения",
  cycleBudgetDiagnostics: "Бюджет по циклам", deadlineDiagnostics: "Диагностика срока", optimizationDiagnostics: "Результаты оптимизации",
  iterationDiagnostics: "Итерации расчёта", repairDiagnostics: "Исправления расчёта", unfixableErrors: "Неразрешённые ошибки",
  finishDate: "Финиш", duration: "Длительность", hours: "Часы", cost: "Стоимость", totalHours: "Всего часов", totalCost: "Общая стоимость",
  budgetLimits: "Лимиты бюджета", deadlineDate: "Срок", budgetReservePercent: "Резерв бюджета, %",
};

// Expand stored values on demand; opening a record never invokes an editor or calculation.
function StoredValue({ label, value }: { label: string; value: unknown }) {
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(50);
  if (value instanceof Date) return <div><dt className="text-brand-black/55">{label}</dt><dd>{value.toLocaleString("ru-RU")}</dd></div>;
  if (value !== null && typeof value === "object") {
    const entries = Array.isArray(value) ? value.map((item, index) => [String(index + 1), item] as const) : Object.entries(value);
    return <details className="min-w-0 border-l border-brand-gray pl-3" onToggle={event => setOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer py-1 font-medium focus-visible:outline-2 focus-visible:outline-black">{label} · {entries.length}</summary>
      {open && <dl className="min-w-0 space-y-2 py-2">{entries.slice(0, count).map(([key, item]) => <StoredValue key={key} label={labels[key] ?? key} value={item} />)}
        {entries.length > count && <div><button type="button" className={button} onClick={() => setCount(current => current + 50)}>Показать ещё {Math.min(50, entries.length - count)}</button></div>}
      </dl>}
    </details>;
  }
  return <div className="min-w-0"><dt className="text-brand-black/55">{label}</dt><dd className="whitespace-pre-wrap break-words">{value == null ? "—" : typeof value === "boolean" ? value ? "Да" : "Нет" : String(value)}</dd></div>;
}

export type ProjectRecordRequest = { kind: "scenario"; id: string } | { kind: "saves" };

export default function ProjectRecordsDialog({ projectId, request, onClose }: {
  projectId: string; request: ProjectRecordRequest; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [scenario, setScenario] = useState<Scenario | null>(null);
  const [saves, setSaves] = useState<SavedStateSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [date, setDate] = useState("");
  const [downloading, setDownloading] = useState<string | null>(null);
  useEffect(() => {
    const node = dialog.current;
    // Removing the DOM node closes it. A StrictMode cleanup close would emit
    // onClose during the second mount and dismiss the reader immediately.
    if (node && !node.open) node.showModal();
  }, []);
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        if (request.kind === "scenario") {
          const item = await getScenario(request.id, projectId);
          if (!item) throw new Error("Сценарий недоступен.");
          if (active) setScenario(item);
        } else {
          const catalog = await listSavedStates(projectId);
          if (active) setSaves(catalog.items);
        }
      } catch (cause) { if (active) setError(cause instanceof Error ? cause.message : "Не удалось прочитать данные."); }
      finally { if (active) setLoading(false); }
    };
    void load();
    return () => { active = false; };
  }, [projectId, request]);
  const download = async (item: SavedStateSummary) => {
    setDownloading(item.id); setError("");
    try {
      await preflightSavedStateDownload(item.id, projectId);
      const link = document.createElement("a");
      link.href = buildSavedStateDownloadUrl(item.id, projectId);
      link.download = `${item.name}.json`;
      link.click();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Не удалось скачать сохранение."); }
    finally { setDownloading(null); }
  };
  const title = request.kind === "scenario" ? "Просмотр сценария" : "Сохранения проекта · только просмотр";
  return <Dialog ref={dialog} aria-labelledby="project-record-title" onClose={onClose} className="w-[calc(100%_-_2rem)] max-w-4xl max-h-[85vh] overflow-auto rounded-lg p-4" data-testid="project-record-dialog" onClick={event => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (event.target === event.currentTarget && (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom)) event.currentTarget.close();
  }}>
    <div className="mb-3 flex items-center justify-between gap-3"><h2 id="project-record-title" className="text-sm font-semibold">{title}</h2><button type="button" className={button} onClick={() => dialog.current?.close()}>Закрыть</button></div>
    <p className="mb-3 text-xs text-brand-black/60">Только просмотр. Текущий план остаётся без изменений.</p>
    {loading && <p role="status" className="text-xs">Загрузка…</p>}
    {error && <p role="alert" className="mb-3 text-xs text-red-700">{error}</p>}
    {scenario && <dl className="space-y-3 text-xs">{Object.entries(scenario).map(([key, value]) => <StoredValue key={key} label={labels[key] ?? key} value={value} />)}</dl>}
    {request.kind === "saves" && <>
      <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">Фильтр по дате<InlineDatePicker ariaLabel="Фильтр сохранений по дате" value={date ? parseDateKey(date) : null} onChange={value => setDate(value ? formatProjectDateInput(value) : "")} clearable /></div>
      <div className="space-y-2">{saves.filter(item => !date || formatProjectDateInput(new Date(item.createdAt)) === date).map(item => <div key={item.id} data-testid="saved-state-row" className="flex flex-wrap items-center justify-between gap-2 rounded border border-brand-gray p-3 text-xs">
        <div className="min-w-0 break-words"><p className="font-medium">{item.name}</p><p>{new Date(item.createdAt).toLocaleString("ru-RU")} · {item.isPinned ? "Закреплено" : "Обычное"}</p></div>
        <div className="flex flex-wrap gap-2"><button type="button" className={button} disabled={downloading !== null} onClick={() => void download(item)}>{downloading === item.id ? "Скачивание…" : "Скачать"}</button>
          {["Восстановить", item.isPinned ? "Снять закрепление" : "Закрепить", "Удалить сохранение"].map(label => <LockedControl key={label} locked label={label} message={READ_ONLY_MESSAGE}><button type="button" className={button}>{label}</button></LockedControl>)}
        </div>
      </div>)}</div>
      {!loading && saves.length === 0 && <p className="text-xs">Нет сохранённых состояний</p>}
    </>}
  </Dialog>;
}
