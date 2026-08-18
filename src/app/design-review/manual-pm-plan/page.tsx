"use client";

import Image from "next/image";
import {
  AlertTriangle,
  Check,
  Clipboard,
  Clock3,
  FileLock2,
  ListChecks,
  RotateCcw,
  Users,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import {
  buildManualPmPlanReviewPrompt,
  createDefaultManualPmPlanReviewSelection,
  MANUAL_PM_PLAN_REVIEW_STORAGE_KEY,
  manualPmPlanReviewItems,
  normalizeManualPmPlanReviewSelection,
  type ManualPmPlanReviewSelection,
} from "@/lib/design-review/manualPmPlanReview";

const focusRing =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";

const employeeRows = [
  { name: "Илья Чернышев", tasks: 61, hours: "51,2" },
  { name: "Даша Булатова", tasks: 27, hours: "40,08" },
  { name: "Полина Ефремова", tasks: 36, hours: "26,54" },
  { name: "Евгения Баварова", tasks: 16, hours: "16,18" },
  { name: "Екатерина Кругляк", tasks: 14, hours: "8,7" },
] as const;

function Surface({ children }: { children: ReactNode }) {
  return (
    <div className="min-w-0 overflow-hidden rounded-lg border border-slate-300 bg-white shadow-sm">
      {children}
    </div>
  );
}

function PeriodTabs({ includeYear = false }: { includeYear?: boolean }) {
  const labels = ["Неделя", "Цикл", "Квартал", ...(includeYear ? ["Год"] : []), "Свои даты"];
  return (
    <div className="flex flex-wrap gap-1" aria-label="Пример выбора периода">
      {labels.map((label) => (
        <span
          key={label}
          className={`rounded border px-2 py-1 text-[10px] font-medium ${label === "Цикл" ? "border-black bg-black text-white" : "border-slate-300 bg-white text-slate-800"}`}
        >
          {label}
        </span>
      ))}
    </div>
  );
}

function PeriodSummary({ action }: { action?: ReactNode }) {
  return (
    <div className="space-y-2 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <PeriodTabs />
        <span className="text-[10px] text-slate-500">Период</span>
        <span className="rounded border border-slate-300 bg-white px-2 py-1 text-[10px] font-medium">
          ОГ 26/27 · 1.1
        </span>
        {action}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 rounded border border-slate-200 bg-slate-50 px-2 py-1.5 text-[10px]">
        <span><span className="text-slate-500">Диапазон </span><b>01.04.2026 — 28.04.2026</b></span>
        <span><span className="text-slate-500">Дней </span><b>28</b></span>
        <span className="inline-flex items-center gap-1 text-emerald-700"><Check className="h-3 w-3" /> Проект сохранён</span>
      </div>
    </div>
  );
}

function CurrentEntrySurface() {
  return (
    <Surface>
      <div className="border-b border-slate-200 px-3 py-2 text-xs font-semibold">Планирование периода</div>
      <div className="grid grid-cols-4 gap-1 border-b border-slate-200 p-2 text-[10px] font-semibold">
        <span className="rounded bg-[#ffd200] px-2 py-1">1 Период</span>
        <span className="rounded bg-[#ffd200] px-2 py-1">2 Ограничения</span>
        <span className="rounded border border-slate-200 px-2 py-1 text-slate-500">3 Preview</span>
        <span className="rounded border border-slate-200 px-2 py-1 text-slate-500">4 Утверждение</span>
      </div>
      <PeriodSummary />
      <div className="border-t border-slate-200 bg-slate-50 px-3 py-2 text-[10px] leading-4 text-slate-600">
        Ручная версия для KPI находится после WIP, бюджета, отсутствий, автоматического Preview и планов команды.
      </div>
    </Surface>
  );
}

function ExistingLifecycle() {
  return (
    <Surface>
      <div className="border-b border-slate-200 px-3 py-2">
        <div className="text-xs font-semibold">Версии плана и KPI</div>
        <div className="mt-0.5 text-[10px] text-slate-500">Текущий ручной путь</div>
      </div>
      <div className="grid gap-2 p-3 sm:grid-cols-3">
        {[
          ["1", "Создать черновик", "Задать название"],
          ["2", "Утвердить", "Указать причину"],
          ["3", "Назначить корректной", "Ещё раз указать причину"],
        ].map(([step, title, detail]) => (
          <div key={step} className="rounded border border-slate-200 bg-slate-50 p-2">
            <div className="text-[9px] font-bold uppercase text-slate-500">Шаг {step}</div>
            <div className="mt-1 text-[11px] font-semibold">{title}</div>
            <div className="mt-1 text-[10px] text-slate-500">{detail}</div>
          </div>
        ))}
      </div>
      <div className="border-t border-slate-200 px-3 py-2 text-[10px] text-slate-600">
        До записи нет сводки «сотрудник → задачи → часы».
      </div>
    </Surface>
  );
}

function CurrentCoverage() {
  const rows = [
    ["Неделя", true, true],
    ["Цикл", true, true],
    ["Квартал", true, true],
    ["Год", false, false],
    ["Свои даты", true, false],
  ] as const;
  return (
    <Surface>
      <div className="grid grid-cols-[1fr_86px_86px] border-b border-slate-200 bg-slate-50 px-3 py-2 text-[10px] font-semibold">
        <span>Scope</span><span>Планирование</span><span>KPI</span>
      </div>
      {rows.map(([label, planning, kpi]) => (
        <div key={label} className="grid grid-cols-[1fr_86px_86px] border-b border-slate-100 px-3 py-2 text-[10px] last:border-b-0">
          <span className="font-medium">{label}</span>
          <span className={planning ? "text-emerald-700" : "text-slate-400"}>{planning ? "Есть" : "Нет"}</span>
          <span className={kpi ? "text-emerald-700" : "text-slate-400"}>{kpi ? "Есть" : "Нет"}</span>
        </div>
      ))}
    </Surface>
  );
}

function CurrentVisual({ itemId }: { itemId: string }) {
  if (itemId === "entry-action") return <CurrentEntrySurface />;
  if (itemId === "confirmation-density") return <ExistingLifecycle />;
  return <CurrentCoverage />;
}

function TopShortcutPreview() {
  return (
    <Surface>
      <div className="border-b border-slate-200 px-3 py-2 text-xs font-semibold">Планирование периода</div>
      <PeriodSummary
        action={(
          <button type="button" className="ml-auto min-h-9 rounded border border-black bg-white px-3 text-[10px] font-semibold">
            <FileLock2 className="mr-1 inline h-3.5 w-3.5" />
            Зафиксировать ручной план
          </button>
        )}
      />
      <div className="border-t border-slate-200 bg-amber-50 px-3 py-2 text-[10px] text-amber-900">
        Риск: WIP, бюджет и отсутствия находятся ниже и к моменту запуска могут быть ещё не заполнены.
      </div>
    </Surface>
  );
}

function PlanningMethodPreview() {
  return (
    <Surface>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3 py-2">
        <div className="text-xs font-semibold">Способ планирования</div>
        <div className="inline-flex rounded border border-slate-300 p-0.5 text-[10px]">
          <span className="rounded bg-black px-2 py-1 text-white">Вручную</span>
          <span className="px-2 py-1">Автоматически</span>
        </div>
      </div>
      <PeriodSummary />
      <div className="grid gap-2 border-t border-slate-200 bg-slate-50 p-3 text-[10px] sm:grid-cols-3">
        <span className="rounded bg-white p-2"><b>WIP</b><br />используется в обоих режимах</span>
        <span className="rounded bg-white p-2"><b>Бюджет</b><br />проверяется, если задан</span>
        <span className="rounded bg-white p-2"><b>Отсутствия</b><br />заполняются PM</span>
      </div>
      <div className="flex justify-end border-t border-slate-200 p-3">
        <span className="rounded bg-[#ffd200] px-3 py-2 text-[10px] font-semibold">Проверить и зафиксировать</span>
      </div>
    </Surface>
  );
}

function BottomActionPreview() {
  return (
    <Surface>
      <PeriodSummary />
      <div className="grid gap-2 border-y border-slate-200 bg-slate-50 p-3 text-[10px] sm:grid-cols-3">
        <div className="rounded border border-slate-200 bg-white p-2">
          <div className="font-semibold">WIP</div>
          <div className="mt-1 text-slate-600">Лимиты команды заполнены</div>
        </div>
        <div className="rounded border border-slate-200 bg-white p-2">
          <div className="font-semibold">Бюджет</div>
          <div className="mt-1 text-slate-600">Проверяется, если PM задал лимит</div>
        </div>
        <div className="rounded border border-slate-200 bg-white p-2">
          <div className="font-semibold">Отпуска и больничные</div>
          <div className="mt-1 text-slate-600">Заполнены PM для периода</div>
        </div>
      </div>
      <div className="bg-blue-50 px-3 py-2 text-[10px] leading-4 text-blue-950">
        Оба действия используют выбранный период и данные формы. Ручная фиксация сначала проверяет конфликты.
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2 p-3">
        <span className="rounded border border-black bg-white px-3 py-2 text-[10px] font-semibold">Зафиксировать ручной план</span>
        <span className="rounded bg-[#ffd200] px-3 py-2 text-[10px] font-semibold">Построить preview</span>
      </div>
    </Surface>
  );
}

function Metric({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="rounded border border-slate-200 bg-white p-2">
      <div className="flex items-center gap-1 text-[9px] text-slate-500">{icon}{label}</div>
      <div className="mt-1 text-base font-bold tabular-nums">{value}</div>
    </div>
  );
}

function CompactConfirmationPreview({ full = false, twoStep = false }: { full?: boolean; twoStep?: boolean }) {
  return (
    <Surface>
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-200 px-3 py-2.5">
        <div>
          <div className="text-xs font-semibold">Проверка ручного плана</div>
          <div className="mt-0.5 text-[10px] text-slate-500">Период уже выбран в форме — повторно подтверждать его не нужно</div>
        </div>
        {twoStep && <span className="rounded bg-slate-100 px-2 py-1 text-[9px] font-semibold">Шаг 1 из 2</span>}
      </div>
      <div className="space-y-2 border-t border-red-200 bg-red-50 px-3 py-2.5 text-[10px] leading-4 text-red-950">
        <div className="flex items-center gap-1.5 font-semibold">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          Пример результата: нельзя зафиксировать · 2 блокера
        </div>
        <ul className="list-disc space-y-1 pl-5">
          <li>Задача стоит на вторник, когда исполнитель в отпуске.</li>
          <li>Плановая стоимость превышает заданный PM лимит бюджета.</li>
        </ul>
        <div className="rounded border border-amber-200 bg-amber-50 px-2 py-1.5 text-amber-950">
          Предупреждение WIP: проверьте превышение лимита параллельных задач.
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 bg-slate-50 p-3 sm:grid-cols-4">
        <Metric icon={<ListChecks className="h-3 w-3" />} label="К завершению" value="213" />
        <Metric icon={<FileLock2 className="h-3 w-3" />} label="В работе" value="174" />
        <Metric icon={<Clock3 className="h-3 w-3" />} label="Плановые часы" value="155,6" />
        <Metric icon={<Users className="h-3 w-3" />} label="Сотрудники" value="9" />
      </div>
      <div className="border-t border-slate-200">
        <div className="grid grid-cols-[1fr_64px_64px] bg-slate-50 px-3 py-1.5 text-[9px] font-semibold text-slate-500">
          <span>Сотрудник</span><span className="text-right">Задачи</span><span className="text-right">Часы</span>
        </div>
        {employeeRows.slice(0, full ? employeeRows.length : 3).map((row) => (
          <div key={row.name} className="grid grid-cols-[1fr_64px_64px] border-t border-slate-100 px-3 py-1.5 text-[10px]">
            <span className="truncate font-medium">{row.name}</span>
            <span className="text-right tabular-nums">{row.tasks}</span>
            <span className="text-right tabular-nums">{row.hours}</span>
          </div>
        ))}
        {!full && <div className="border-t border-slate-100 px-3 py-1.5 text-[10px] font-medium text-blue-700">Показать ещё 6 сотрудников и задачи</div>}
        {full && (
          <div className="max-h-24 overflow-y-auto border-t border-slate-200 bg-slate-50 px-3 py-2 text-[10px] leading-5 text-slate-600">
            <b>Реестр задач:</b> 2.1.1 Проверка слайдов · 4.4.4 Проверка видео · Daily · Weekly · ещё 170 строк…
          </div>
        )}
      </div>
      <div className="flex items-start gap-2 border-t border-amber-200 bg-amber-50 px-3 py-2 text-[10px] leading-4 text-amber-900">
        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        После исправления блокеров новая версия станет основной для KPI, а предыдущая останется в истории.
      </div>
      <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 p-3 text-[10px] font-semibold">
        <span className="rounded border border-slate-300 px-3 py-2">Вернуться к ограничениям</span>
        <span className="rounded bg-slate-200 px-3 py-2 text-slate-500" aria-disabled="true">{twoStep ? "Далее: проверить задачи" : "Зафиксировать план"}</span>
      </div>
    </Surface>
  );
}

function CoveragePreview({ complete }: { complete: boolean }) {
  const scopes = complete
    ? ["Неделя", "Цикл", "Квартал", "Год", "Свои даты"]
    : ["Неделя", "Цикл", "Квартал", "Свои даты"];
  return (
    <Surface>
      <div className="border-b border-slate-200 px-3 py-2 text-xs font-semibold">Ручной план и KPI</div>
      <div className="p-3">
        <div className="flex flex-wrap gap-1.5">
          {scopes.map((scope) => (
            <span key={scope} className="rounded border border-emerald-300 bg-emerald-50 px-2 py-1 text-[10px] font-medium text-emerald-900">
              <Check className="mr-1 inline h-3 w-3" />{scope}
            </span>
          ))}
          {!complete && <span className="rounded border border-dashed border-slate-300 px-2 py-1 text-[10px] text-slate-400">Год — позже</span>}
        </div>
        <div className="mt-3 rounded border border-slate-200 bg-slate-50 p-2 text-[10px] leading-4 text-slate-600">
          Автоматический Preview остаётся: неделя · цикл · квартал · свои даты. Новый scope применяется только к ручной фиксации и KPI.
        </div>
      </div>
    </Surface>
  );
}

function OptionVisual({ itemId, optionId }: { itemId: string; optionId: string }) {
  if (itemId === "entry-action") {
    if (optionId === "period-shortcut") return <TopShortcutPreview />;
    if (optionId === "planning-method") return <PlanningMethodPreview />;
    return <BottomActionPreview />;
  }
  if (itemId === "confirmation-density") {
    if (optionId === "full-register") return <CompactConfirmationPreview full />;
    if (optionId === "two-step-check") return <CompactConfirmationPreview twoStep />;
    return <CompactConfirmationPreview />;
  }
  return <CoveragePreview complete={optionId === "all-owner-scopes"} />;
}

export default function ManualPmPlanReviewPage() {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const [selection, setSelection] = useState<ManualPmPlanReviewSelection>(
    () => createDefaultManualPmPlanReviewSelection(),
  );
  const [hydrated, setHydrated] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(MANUAL_PM_PLAN_REVIEW_STORAGE_KEY);
      if (raw) {
        setSelection(normalizeManualPmPlanReviewSelection(JSON.parse(raw)));
      }
    } catch {
      setStatusMessage("Сохранённый выбор не удалось прочитать. Показаны рекомендуемые варианты.");
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(
        MANUAL_PM_PLAN_REVIEW_STORAGE_KEY,
        JSON.stringify(selection),
      );
    } catch {
      setStatusMessage("Браузер запретил локальное сохранение. Выбор действует до закрытия страницы.");
    }
  }, [hydrated, selection]);

  const prompt = useMemo(() => buildManualPmPlanReviewPrompt(selection), [selection]);
  const selectedCount = selection.enabledItemIds.length;

  const updateEnabled = (itemId: string, enabled: boolean) => {
    setSelection((current) => ({
      ...current,
      enabledItemIds: enabled
        ? [...new Set([...current.enabledItemIds, itemId])]
        : current.enabledItemIds.filter((id) => id !== itemId),
    }));
    setStatusMessage(enabled ? "Решение добавлено в prompt." : "Решение исключено из prompt.");
  };

  const copyPrompt = async () => {
    if (!promptRef.current || selectedCount === 0) return;
    promptRef.current.focus();
    promptRef.current.select();
    try {
      await navigator.clipboard.writeText(prompt);
      promptRef.current.focus();
      promptRef.current.select();
      setStatusMessage("Prompt скопирован и оставлен выделенным целиком.");
    } catch {
      promptRef.current.focus();
      promptRef.current.select();
      setStatusMessage("Prompt выделен целиком. Нажмите Cmd/Ctrl+C, чтобы скопировать его вручную.");
    }
  };

  return (
    <div className="min-h-screen overflow-x-clip bg-[#f5f6f8] text-slate-950">
      <a href="#manual-pm-plan-review-main" className="sr-only fixed left-3 top-3 z-50 rounded bg-black px-3 py-2 text-sm text-white focus:not-sr-only">
        Перейти к содержанию
      </a>
      <header className="border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
        <div className="mx-auto flex max-w-[1220px] flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <Image src={`${basePath}/logo-bb.png`} alt="Business Booster Logo" width={84} height={38} priority className="h-auto w-[84px] shrink-0" />
            <div className="min-w-0 border-l border-slate-200 pl-3">
              <div className="truncate text-sm font-semibold">Design review · ручной план KPI</div>
              <div className="text-[11px] text-slate-500">task preview · 18.08.2026 · данные не меняются</div>
            </div>
          </div>
          <a href={`${basePath}/p/project-1785321373650-1145a/`} className={`inline-flex min-h-11 items-center rounded-md border border-slate-300 px-3 text-xs font-semibold hover:bg-slate-50 ${focusRing}`}>
            Открыть текущее планирование
          </a>
        </div>
      </header>

      <main id="manual-pm-plan-review-main" className="mx-auto max-w-[1220px] space-y-5 px-4 py-6 sm:px-6">
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="max-w-4xl">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-amber-700">Продуктовый checkpoint · рабочий UI ещё не изменён</div>
            <h1 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">Как зафиксировать ручной план для KPI PM</h1>
            <p className="mt-3 text-sm leading-6 text-slate-700">
              Связь с charter: PM должен зафиксировать точное обещание из сохранённого Gantt и затем честно сравнивать его с фактом — без отдельной таблицы и без подмены плана живым состоянием. Ниже показано реальное текущее устройство и три решения с визуальными вариантами.
            </p>
          </div>
          <div className="mt-4 grid gap-2 text-xs sm:grid-cols-3">
            <div className="rounded-lg bg-slate-50 p-3"><b>Цель:</b> рабочий KPI до готовности автопланирования</div>
            <div className="rounded-lg bg-slate-50 p-3"><b>Данные:</b> только сохранённая server revision</div>
            <div className="rounded-lg bg-slate-50 p-3"><b>Запись:</b> один immutable PM-план, не новая сущность</div>
          </div>
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs leading-5 text-blue-950">
            <FileLock2 className="mt-0.5 h-4 w-4 shrink-0" />
            Эта страница сохраняет только ваш выбор и комментарии в localStorage браузера. Она не меняет Gantt, SQLite, KPI или production.
          </div>
          <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs leading-5 text-emerald-950">
            <b>Уточнено владельцем:</b> рекомендуемое действие находится внизу общей формы. Период и даты повторно не подтверждаются; WIP, отпуска, больничные и заданный бюджет проверяются до записи, а блокеры запрещают фиксацию.
          </div>
        </section>

        {manualPmPlanReviewItems.map((item, index) => {
          const enabled = selection.enabledItemIds.includes(item.id);
          const selectedOption = selection.optionByItemId[item.id];
          return (
            <article key={item.id} className={`overflow-hidden rounded-xl border bg-white shadow-sm ${enabled ? "border-amber-400 ring-1 ring-amber-300" : "border-slate-200"}`}>
              <div className="border-b border-slate-200 p-5 sm:p-6">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Решение {index + 1} из {manualPmPlanReviewItems.length}</div>
                    <h2 className="mt-2 text-lg font-semibold">{item.title}</h2>
                    <p className="mt-2 max-w-4xl text-xs leading-5 text-slate-600"><b>Scope:</b> {item.scope}</p>
                  </div>
                  <label className={`inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-md border px-3 text-xs font-semibold ${enabled ? "border-amber-400 bg-[#fff3a3]" : "border-slate-300 bg-white"}`}>
                    <input type="checkbox" checked={enabled} onChange={(event) => updateEnabled(item.id, event.target.checked)} className={`h-5 w-5 accent-black ${focusRing}`} />
                    Взять в работу
                  </label>
                </div>

                <div className="mt-4 grid gap-3 xl:grid-cols-[minmax(260px,0.42fr)_minmax(0,1.58fr)]">
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                    <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Сейчас</div>
                    <p className="mt-2 text-xs leading-5 text-slate-700">{item.current}</p>
                    <p className="mt-3 text-[10px] leading-4 text-slate-500"><b>Evidence:</b> {item.source}</p>
                  </div>
                  <div className="min-w-0 rounded-lg border border-dashed border-slate-300 bg-[#fafafa] p-3">
                    <CurrentVisual itemId={item.id} />
                  </div>
                </div>
              </div>

              <div className="space-y-4 p-5 sm:p-6">
                {item.options.map((option, optionIndex) => (
                  <label key={option.id} className={`block min-w-0 cursor-pointer overflow-hidden rounded-lg border ${selectedOption === option.id ? "border-slate-950 ring-1 ring-slate-950" : "border-slate-200"} ${!enabled ? "opacity-75" : ""}`}>
                    <div className="flex gap-3 p-4">
                      <input
                        type="radio"
                        name={`option-${item.id}`}
                        value={option.id}
                        checked={selectedOption === option.id}
                        disabled={!enabled}
                        onChange={() => setSelection((current) => ({
                          ...current,
                          optionByItemId: { ...current.optionByItemId, [item.id]: option.id },
                        }))}
                        className={`mt-0.5 h-5 w-5 shrink-0 accent-black ${focusRing}`}
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold">Вариант {optionIndex + 1}. {option.title}</span>
                          {option.recommended && <span className="rounded-full bg-[#fff3a3] px-2 py-0.5 text-[9px] font-bold uppercase">Рекомендую</span>}
                        </div>
                        <p className="mt-1 text-xs leading-5 text-slate-600">{option.summary}</p>
                      </div>
                    </div>
                    <div className="min-w-0 border-y border-slate-200 bg-slate-50 p-3 sm:p-4">
                      <OptionVisual itemId={item.id} optionId={option.id} />
                    </div>
                    <div className="p-4 text-[11px] leading-5 text-slate-600"><b>Компромисс:</b> {option.tradeoff}</div>
                  </label>
                ))}
              </div>

              <div className="border-t border-slate-200 px-5 py-4 sm:px-6">
                <label htmlFor={`comment-${item.id}`} className="text-xs font-semibold">Комментарий владельца к решению</label>
                <textarea
                  id={`comment-${item.id}`}
                  value={selection.commentByItemId[item.id] ?? ""}
                  onChange={(event) => setSelection((current) => ({
                    ...current,
                    commentByItemId: { ...current.commentByItemId, [item.id]: event.target.value },
                  }))}
                  rows={2}
                  placeholder="Например: название кнопки оставить короче или показать конкретное предупреждение"
                  className={`mt-2 w-full resize-y rounded-md border border-slate-300 bg-white p-3 text-base leading-6 text-black sm:text-sm ${focusRing}`}
                />
              </div>
            </article>
          );
        })}

        <section className="rounded-xl border border-slate-300 bg-white p-5 shadow-sm sm:p-6" aria-labelledby="manual-plan-prompt-title">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-600">Ваш выбор · {selectedCount} из {manualPmPlanReviewItems.length}</div>
              <h2 id="manual-plan-prompt-title" className="mt-2 text-xl font-semibold text-black">Готовый prompt для нового чата</h2>
              <p className="mt-1 text-sm leading-6 text-slate-700">Отметьте решения, оставьте комментарии и скопируйте prompt. Только отправка этого prompt в новом чате текущего worktree разрешает реализацию.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => { setSelection(createDefaultManualPmPlanReviewSelection()); setStatusMessage("Выбор и комментарии очищены."); }} className={`inline-flex min-h-11 items-center gap-2 rounded-md border border-slate-300 px-3 text-xs font-semibold hover:bg-slate-50 ${focusRing}`}>
                <RotateCcw className="h-4 w-4" /> Очистить
              </button>
              <button type="button" onClick={() => void copyPrompt()} disabled={selectedCount === 0} className={`inline-flex min-h-11 items-center gap-2 rounded-md bg-[#ffd200] px-3 text-xs font-semibold text-black hover:bg-[#ffe04d] disabled:cursor-not-allowed disabled:opacity-50 ${focusRing}`}>
                <Clipboard className="h-4 w-4" /> Скопировать prompt
              </button>
            </div>
          </div>
          <label htmlFor="manual-plan-implementation-prompt" className="mt-5 block text-xs font-semibold text-slate-900">Prompt для реализации</label>
          <textarea
            id="manual-plan-implementation-prompt"
            ref={promptRef}
            readOnly
            value={prompt}
            rows={Math.min(34, Math.max(12, prompt.split("\n").length))}
            className={`mt-2 w-full max-w-full resize-y overflow-x-hidden rounded-lg border border-slate-300 bg-white p-4 font-mono text-sm leading-6 text-black shadow-inner ${focusRing}`}
          />
          <div role="status" aria-live="polite" className="mt-3 min-h-5 text-xs leading-5 text-slate-700">
            {statusMessage || (hydrated ? "Выбор и комментарии сохраняются локально в этом браузере." : "Загружаю сохранённый выбор…")}
          </div>
        </section>
      </main>
    </div>
  );
}
