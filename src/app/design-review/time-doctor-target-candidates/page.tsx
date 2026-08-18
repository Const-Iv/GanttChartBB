"use client";

import Image from "next/image";
import {
  AlertTriangle,
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  Clipboard,
  FolderTree,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  buildTimeDoctorTargetCandidatesReviewPrompt,
  createDefaultTimeDoctorTargetCandidatesReviewSelection,
  normalizeTimeDoctorTargetCandidatesReviewSelection,
  TIME_DOCTOR_TARGET_CANDIDATES_PLAN_PATH,
  TIME_DOCTOR_TARGET_CANDIDATES_REVIEW_STORAGE_KEY,
  timeDoctorTargetCandidatesReviewItems,
  type TimeDoctorTargetCandidatesReviewItem,
  type TimeDoctorTargetCandidatesReviewSelection,
} from "@/lib/design-review/timeDoctorTargetCandidatesReview";

const focusClassName =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";
const pressClassName =
  "transition-transform active:scale-[0.96] motion-reduce:transition-none motion-reduce:active:scale-100";

const candidates = [
  {
    id: "task-td-1778512065732-i9qnj",
    name: "админ",
    breadcrumb: "Админка → Без эпика",
    assignee: "Полина Ефремова",
    dates: "22 апр · 1 дн",
    status: "Завершено",
    reason: "Ручной поиск",
  },
  {
    id: "task-td-1779104695859-o108t",
    name: "админ",
    breadcrumb: "Админка → Без эпика",
    assignee: "Полина Ефремова",
    dates: "27 апр · 1 дн",
    status: "Завершено",
    reason: "Ручной поиск",
  },
  {
    id: "task-td-1779107004628-73ccr",
    name: "админ",
    breadcrumb: "Админка → Без эпика",
    assignee: "Полина Ефремова",
    dates: "29 апр · 14 дн",
    status: "Завершено",
    reason: "Ручной поиск",
  },
];

function ImportTaskShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-lg border border-slate-200 bg-white p-3 text-[11px] text-slate-700 shadow-sm">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 text-xs font-semibold text-slate-950">
          <span aria-hidden="true" className="mr-2 inline-block rounded-sm bg-[#ffd200] px-1">
            ✓
          </span>
          6.1 Админ — Даша Булатова
        </div>
        <span className="shrink-0 text-[10px] text-slate-500">1 дн · 0:10 ч · 1708.26</span>
      </div>
      <div className="mt-2 truncate text-[10px] text-slate-500">
        TD: <b className="text-slate-700">6.1 Админ</b> → Импорт: <b className="text-slate-700">6.1 Админ</b>
      </div>
      <div className="mt-2 grid min-w-0 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <div className="flex min-h-9 items-center rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-800">
          6.1 Админ
        </div>
        {children}
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5 text-[9px]">
        <span className="rounded border border-emerald-200 bg-emerald-50 px-2 py-1 text-emerald-700">13 кандидатов</span>
        <span className="rounded bg-slate-100 px-2 py-1 text-slate-600">6.1</span>
        <span className="rounded bg-slate-100 px-2 py-1 text-slate-600">админ</span>
      </div>
    </div>
  );
}

function CurrentCandidatePreview() {
  return (
    <div className="bg-[#f5f6f8] p-2 sm:p-3" aria-hidden="true">
      <ImportTaskShell>
        <div className="relative min-w-0">
          <div className="flex min-h-9 items-center justify-between rounded-md border-2 border-[#d4af00] bg-white px-2.5 text-xs text-slate-800">
            <span className="truncate">Создать новую задачу</span>
            <ChevronDown className="h-4 w-4 shrink-0" />
          </div>
          <div className="mt-1 overflow-hidden rounded-md border border-slate-300 bg-white shadow-lg">
            {[
              "Выберите действие",
              "Создать новую задачу",
              "6.1 · Курс №6.1 (в проекте)",
              "админ · Админка (в проекте)",
              "админ · Админка (в проекте)",
              "админ · Админка (в проекте)",
            ].map((label, index) => (
              <div
                key={`${label}-${index}`}
                className={`truncate px-2.5 py-1.5 text-[10px] ${index === 2 ? "bg-blue-600 text-white" : "text-slate-700"}`}
              >
                {label}
              </div>
            ))}
          </div>
        </div>
      </ImportTaskShell>
      <div className="mt-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-[10px] leading-4 text-red-800">
        Одинаковые taskName + groupName неразличимы; scope «в проекте» не объясняет, где именно находится задача.
      </div>
    </div>
  );
}

function EnrichedSelectPreview() {
  return (
    <div className="bg-[#f5f6f8] p-2 sm:p-3" aria-hidden="true">
      <ImportTaskShell>
        <div className="min-w-0">
          <div className="flex min-h-9 items-center justify-between rounded-md border border-slate-400 bg-white px-2.5 text-[10px] text-slate-800">
            <span className="truncate">админ · Админка → Без эпика · Полина · 22 апр</span>
            <ChevronDown className="h-4 w-4 shrink-0" />
          </div>
          <div className="mt-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-2 text-[9px] leading-4 text-slate-600">
            <b className="text-slate-800">Выбрано:</b> админ · Полина Ефремова · Завершено · 22 апр · 1 дн
          </div>
        </div>
      </ImportTaskShell>
      <div className="mt-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-[10px] leading-4 text-amber-900">
        Минимальный diff, но длинные option-тексты остаются ограничены возможностями браузерного select.
      </div>
    </div>
  );
}

function CandidateRow({ candidate, selected = false }: { candidate: (typeof candidates)[number]; selected?: boolean }) {
  return (
    <div className={`grid min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-2 border-t px-2.5 py-2 ${selected ? "border-[#d4af00] bg-[#fff9d9]" : "border-slate-100 bg-white"}`}>
      <div className="min-w-0">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <span className="font-semibold text-slate-950">{candidate.name}</span>
          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[8px] text-slate-600">{candidate.reason}</span>
        </div>
        <div className="mt-0.5 truncate text-[9px] text-slate-500">{candidate.breadcrumb}</div>
        <div className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5 text-[8px] text-slate-500">
          <span>{candidate.assignee}</span>
          <span>{candidate.dates}</span>
          <span>{candidate.status}</span>
        </div>
      </div>
      <span className={`mt-1 h-3.5 w-3.5 rounded-full border ${selected ? "border-[4px] border-black bg-white" : "border-slate-300 bg-white"}`} />
    </div>
  );
}

function PassportListboxPreview() {
  return (
    <div className="bg-[#f5f6f8] p-2 sm:p-3" aria-hidden="true">
      <ImportTaskShell>
        <div className="min-w-0 overflow-hidden rounded-md border border-slate-300 bg-white shadow-md">
          <div className="flex min-h-9 items-center gap-2 px-2.5">
            <Search className="h-3.5 w-3.5 text-slate-400" />
            <span className="text-[10px] text-slate-500">6.1 админ</span>
          </div>
          <div className="border-t border-slate-200 bg-slate-100 px-2.5 py-1 text-[8px] font-bold uppercase tracking-wide text-slate-500">
            В текущем контексте · нет совпадений
          </div>
          <div className="border-t border-slate-200 bg-slate-100 px-2.5 py-1 text-[8px] font-bold uppercase tracking-wide text-slate-500">
            Другие задачи проекта
          </div>
          <CandidateRow candidate={candidates[0]} selected />
          <CandidateRow candidate={candidates[1]} />
          <CandidateRow candidate={candidates[2]} />
        </div>
      </ImportTaskShell>
      <div className="mt-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-[10px] leading-4 text-emerald-900">
        Рекомендация: разные ID получают видимый паспорт, а project-wide поиск остаётся полным и честно обозначенным.
      </div>
    </div>
  );
}

function CandidateDetailPreview() {
  return (
    <div className="bg-[#f5f6f8] p-2 sm:p-3" aria-hidden="true">
      <ImportTaskShell>
        <div className="grid min-w-0 gap-2 lg:grid-cols-[minmax(0,.9fr)_minmax(0,1.1fr)]">
          <div className="overflow-hidden rounded-md border border-slate-300 bg-white">
            <div className="flex min-h-8 items-center gap-2 px-2"><Search className="h-3 w-3" /><span className="text-[9px]">6.1 админ</span></div>
            <CandidateRow candidate={candidates[0]} selected />
            <CandidateRow candidate={candidates[1]} />
          </div>
          <div className="rounded-md border border-slate-300 bg-white p-2.5">
            <div className="text-xs font-semibold text-slate-950">админ</div>
            <div className="mt-2 space-y-1.5 text-[9px] text-slate-600">
              <div className="flex gap-2"><FolderTree className="h-3 w-3 shrink-0" /> Админка → Без эпика</div>
              <div className="flex gap-2"><UserRound className="h-3 w-3 shrink-0" /> Полина Ефремова</div>
              <div className="flex gap-2"><CalendarDays className="h-3 w-3 shrink-0" /> 22 апр · 1 дн · Завершено</div>
            </div>
            <div className="mt-2 rounded bg-slate-100 px-2 py-1.5 text-[8px] text-slate-600">ID остаётся технической идентичностью и не заменяет понятный контекст.</div>
          </div>
        </div>
      </ImportTaskShell>
      <div className="mt-2 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-[10px] leading-4 text-blue-900">
        Самый подробный вариант, но почти удваивает высоту массового review.
      </div>
    </div>
  );
}

function CurrentStalePreview() {
  return (
    <div className="bg-[#f5f6f8] p-2 sm:p-3" aria-hidden="true">
      <ImportTaskShell>
        <div className="min-w-0">
          <div className="flex min-h-9 items-center justify-between rounded-md border border-slate-300 bg-white px-2.5 text-[10px]">
            <span className="truncate">6.1 · Курс №6.1 (в проекте)</span>
            <ChevronDown className="h-4 w-4" />
          </div>
          <div className="mt-1.5 text-[9px] text-slate-500">Выбор продолжает ссылаться на preview snapshot без отдельного live-state статуса.</div>
        </div>
      </ImportTaskShell>
      <div className="mt-2 flex justify-end"><span className="rounded-md bg-[#ffd200] px-3 py-2 text-[10px] font-semibold text-black">Применить импорт</span></div>
    </div>
  );
}

function BlockAndRefreshPreview() {
  return (
    <div className="bg-[#f5f6f8] p-2 sm:p-3" aria-hidden="true">
      <ImportTaskShell>
        <div className="min-w-0">
          <div className="flex min-h-9 items-center justify-between rounded-md border border-red-300 bg-red-50 px-2.5 text-[10px] text-red-900">
            <span className="truncate line-through">6.1 · Курс №6.1</span>
            <AlertTriangle className="h-4 w-4 shrink-0" />
          </div>
          <div className="mt-1.5 rounded-md border border-red-200 bg-red-50 p-2 text-[9px] leading-4 text-red-800">
            <b>Задача была изменена или удалена.</b> Обновите список кандидатов и выберите цель заново.
          </div>
          <span className="mt-2 inline-flex min-h-8 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 text-[9px] font-semibold text-slate-800"><RefreshCw className="h-3 w-3" /> Обновить кандидатов</span>
        </div>
      </ImportTaskShell>
      <div className="mt-2 flex justify-end"><span className="rounded-md bg-slate-300 px-3 py-2 text-[10px] font-semibold text-slate-600">Применить импорт · недоступно</span></div>
    </div>
  );
}

function RevalidateOnApplyPreview() {
  return (
    <div className="bg-[#f5f6f8] p-2 sm:p-3" aria-hidden="true">
      <ImportTaskShell>
        <div className="min-w-0">
          <div className="flex min-h-9 items-center justify-between rounded-md border border-slate-300 bg-white px-2.5 text-[10px]">
            <span className="truncate">Выберите актуальную задачу</span>
            <ChevronDown className="h-4 w-4" />
          </div>
          <div className="mt-1.5 rounded-md border border-amber-200 bg-amber-50 p-2 text-[9px] leading-4 text-amber-900">
            Импорт не применён: 1 выбранная задача изменилась. Проблемная строка возвращена в review со свежими кандидатами.
          </div>
        </div>
      </ImportTaskShell>
      <div className="mt-2 rounded-md border border-slate-200 bg-white px-3 py-2 text-[9px] text-slate-600">Остальные строки, CSV и include/exclude решения сохранены.</div>
    </div>
  );
}

function Preview({ variantId, itemId }: { variantId: string; itemId: string }) {
  if (variantId === "current" && itemId === "candidate-identification") return <CurrentCandidatePreview />;
  if (variantId === "current" && itemId === "stale-target-guard") return <CurrentStalePreview />;
  if (variantId === "enriched-native-select") return <EnrichedSelectPreview />;
  if (variantId === "candidate-passport-listbox") return <PassportListboxPreview />;
  if (variantId === "candidate-list-with-detail") return <CandidateDetailPreview />;
  if (variantId === "block-and-refresh-candidates") return <BlockAndRefreshPreview />;
  if (variantId === "revalidate-on-apply") return <RevalidateOnApplyPreview />;
  return null;
}

function DecisionCard({
  item,
  itemIndex,
  selection,
  onEnabledChange,
  onOptionChange,
  onCommentChange,
}: {
  item: TimeDoctorTargetCandidatesReviewItem;
  itemIndex: number;
  selection: TimeDoctorTargetCandidatesReviewSelection;
  onEnabledChange: (enabled: boolean) => void;
  onOptionChange: (optionId: string) => void;
  onCommentChange: (comment: string) => void;
}) {
  const enabled = selection.enabledItemIds.includes(item.id);
  return (
    <article id={item.id} className="scroll-mt-24 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-col gap-4 border-b border-slate-200 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5">
        <div className="min-w-0">
          <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">
            Решение {itemIndex + 1} · Сейчас → {item.options.length} варианта
          </div>
          <h2 className="mt-2 text-lg font-semibold tracking-tight text-slate-950">{item.title}</h2>
          <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-600">{item.why}</p>
        </div>
        <label className={`flex min-h-11 shrink-0 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm font-semibold has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-black ${enabled ? "border-[#d4af00] bg-[#fff7c2]" : "border-slate-200 bg-white hover:bg-slate-50"}`}>
          <input type="checkbox" checked={enabled} onChange={(event) => onEnabledChange(event.target.checked)} className="h-5 w-5 accent-[#ffd200]" />
          Взять в работу
        </label>
      </div>

      <div className="grid min-w-0 gap-4 p-4 lg:grid-cols-2 sm:p-5">
        <section className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
          <div className="border-b border-slate-200 px-4 py-3">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Сейчас</div>
            <p className="mt-1 text-sm leading-5 text-slate-700">{item.current}</p>
          </div>
          <Preview variantId="current" itemId={item.id} />
          <div className="border-t border-slate-200 px-4 py-3 text-[11px] leading-5 text-slate-500">
            <div><span className="font-semibold text-slate-700">Затронутый scope: </span>{item.scope}</div>
            <div className="mt-2"><span className="font-semibold text-slate-700">Evidence: </span>{item.evidence}</div>
            <code className="mt-2 block [overflow-wrap:anywhere] text-[10px]">{item.source}</code>
          </div>
        </section>

        <div className="min-w-0 space-y-3">
          {item.options.map((option, optionIndex) => {
            const checked = selection.optionByItemId[item.id] === option.id;
            return (
              <label key={option.id} className={`block cursor-pointer overflow-hidden rounded-xl border bg-white has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-black ${checked ? "border-slate-950 ring-1 ring-slate-950" : "border-slate-200 hover:border-slate-400"}`}>
                <div className="flex gap-3 border-b border-slate-200 px-4 py-3">
                  <input type="radio" name={`time-doctor-target-${item.id}`} value={option.id} checked={checked} onChange={() => onOptionChange(option.id)} className="mt-0.5 h-5 w-5 shrink-0 accent-black" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-slate-950">Вариант {optionIndex + 1}. {option.title}</span>
                      {option.recommended && <span className="rounded-full bg-[#fff3a3] px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-slate-700">Рекомендую</span>}
                    </div>
                    <p className="mt-1 text-xs leading-5 text-slate-600">{option.summary}</p>
                  </div>
                </div>
                <Preview variantId={option.id} itemId={item.id} />
                <div className="border-t border-slate-200 px-4 py-3 text-[11px] leading-5 text-slate-500"><span className="font-semibold text-slate-700">Компромисс: </span>{option.tradeoff}</div>
              </label>
            );
          })}

          <label className="block rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs font-semibold text-slate-800">
            Комментарий владельца
            <textarea
              value={selection.commentByItemId[item.id] ?? ""}
              onChange={(event) => onCommentChange(event.target.value)}
              rows={3}
              maxLength={2000}
              placeholder="Например: что обязательно видеть в паспорте кандидата…"
              className={`mt-2 w-full max-w-full resize-y rounded-md border border-slate-300 bg-white p-3 text-base font-normal leading-6 text-black sm:text-[14px] ${focusClassName}`}
            />
          </label>
        </div>
      </div>
    </article>
  );
}

export default function TimeDoctorTargetCandidatesReviewPage() {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const [selection, setSelection] = useState<TimeDoctorTargetCandidatesReviewSelection>(() =>
    createDefaultTimeDoctorTargetCandidatesReviewSelection(),
  );
  const [hydrated, setHydrated] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(TIME_DOCTOR_TARGET_CANDIDATES_REVIEW_STORAGE_KEY);
      if (raw) {
        setSelection(normalizeTimeDoctorTargetCandidatesReviewSelection(JSON.parse(raw)));
      }
    } catch {
      setStatusMessage("Сохранённый выбор не удалось прочитать. Показаны рекомендации по умолчанию.");
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(
        TIME_DOCTOR_TARGET_CANDIDATES_REVIEW_STORAGE_KEY,
        JSON.stringify(selection),
      );
    } catch {
      setStatusMessage("Браузер запретил локальное сохранение. Выбор действует до закрытия страницы.");
    }
  }, [hydrated, selection]);

  const prompt = useMemo(
    () => buildTimeDoctorTargetCandidatesReviewPrompt(selection),
    [selection],
  );
  const latestPromptRef = useRef(prompt);
  latestPromptRef.current = prompt;
  const selectedCount = selection.enabledItemIds.length;

  const updateEnabled = (itemId: string, enabled: boolean) => {
    setSelection((current) => ({
      ...current,
      enabledItemIds: enabled
        ? [...new Set([...current.enabledItemIds, itemId])]
        : current.enabledItemIds.filter((id) => id !== itemId),
    }));
    setStatusMessage(enabled ? "Решение добавлено в prompt для реализации." : "Решение исключено из prompt.");
  };

  const updateOption = (itemId: string, optionId: string) => {
    setSelection((current) => ({
      ...current,
      optionByItemId: { ...current.optionByItemId, [itemId]: optionId },
    }));
    setStatusMessage("Вариант обновлён и сохранён в этом браузере.");
  };

  const updateComment = (itemId: string, comment: string) => {
    setSelection((current) => ({
      ...current,
      commentByItemId: { ...current.commentByItemId, [itemId]: comment },
    }));
    setStatusMessage("Комментарий сохранён локально в этом браузере.");
  };

  const resetSelection = () => {
    setSelection(createDefaultTimeDoctorTargetCandidatesReviewSelection());
    setStatusMessage("Выбор и комментарии очищены. Рекомендации оставлены, но не взяты в работу.");
  };

  const selectEntirePrompt = () => {
    const textarea = promptRef.current;
    if (!textarea) return null;
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, textarea.value.length);
    return textarea;
  };

  const copyPrompt = async () => {
    if (selectedCount === 0) {
      setStatusMessage("Сначала отметьте хотя бы одно решение «Взять в работу».");
      return;
    }
    const textarea = selectEntirePrompt();
    if (!textarea) return;
    const promptSnapshot = textarea.value;
    try {
      await navigator.clipboard.writeText(promptSnapshot);
      if (latestPromptRef.current !== promptSnapshot) {
        selectEntirePrompt();
        setStatusMessage("Выбор изменился после копирования. Обновлённый prompt выделен; скопируйте его заново.");
        return;
      }
      selectEntirePrompt();
      setStatusMessage("Prompt скопирован и оставлен выделенным целиком.");
    } catch {
      selectEntirePrompt();
      setStatusMessage("Prompt выделен целиком. Нажмите Cmd/Ctrl+C, чтобы скопировать его вручную.");
    }
  };

  return (
    <div className="bb-design-scope min-h-screen overflow-x-hidden bg-[#f5f6f8] text-slate-950">
      <a href="#time-doctor-target-review-main" className="sr-only fixed left-3 top-3 z-50 rounded-md bg-black px-3 py-2 text-sm font-semibold text-white focus:not-sr-only">Перейти к содержанию</a>
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 px-3 py-3 backdrop-blur sm:px-6">
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <a href={`${basePath}/design-review/`} className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white hover:bg-slate-50 ${focusClassName} ${pressClassName}`} aria-label="Назад к design review"><ArrowLeft className="h-4 w-4" /></a>
            <Image src={`${basePath}/logo-bb.png`} alt="Business Booster" width={96} height={38} className="h-9 w-auto object-contain" priority />
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">GanttBB · focused design review</div>
              <div className="truncate text-sm font-semibold text-slate-950">Кандидаты склейки Time Doctor</div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[10px]">
            <span className="rounded-full border border-slate-200 bg-white px-2.5 py-1.5">2 решения</span>
            <span className="rounded-full border border-slate-200 bg-white px-2.5 py-1.5">5 вариантов</span>
            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-emerald-800">Данные не меняются</span>
          </div>
        </div>
      </header>

      <main id="time-doctor-target-review-main" className="mx-auto max-w-[1280px] space-y-5 px-3 py-5 sm:px-6 sm:py-7">
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="grid gap-5 p-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(280px,.75fr)] sm:p-6">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500"><ShieldCheck className="h-4 w-4" /> Связь с charter · безопасный импорт факта</div>
              <h1 className="mt-3 text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">Показывать не номер, а конкретную задачу проекта</h1>
              <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-600">PM должен до склейки понять, куда попадут часы. Сохраняем полный поиск по проекту, но даём каждому кандидату различимый контекст и останавливаем apply, если выбранная цель успела измениться.</p>
              <p className="mt-3 text-xs leading-5 text-slate-500">План: <code className="[overflow-wrap:anywhere] text-slate-700">{TIME_DOCTOR_TARGET_CANDIDATES_PLAN_PATH}</code></p>
            </div>
            <div className="grid grid-cols-2 gap-2 text-center">
              {[
                ["93", "duplicate label sets"],
                ["311", "лишних дублей"],
                ["project-wide", "поиск сохраняем"],
                ["fail-closed", "при drift"],
              ].map(([value, label]) => (
                <div key={label} className="min-w-0 rounded-lg border border-slate-200 bg-slate-50 px-2 py-3">
                  <div className="truncate text-base font-bold tabular-nums text-slate-950 sm:text-lg">{value}</div>
                  <div className="mt-1 text-[9px] text-slate-500">{label}</div>
                </div>
              ))}
            </div>
          </div>
          <div className="border-t border-emerald-200 bg-emerald-50 px-4 py-3 text-xs leading-5 text-emerald-900 sm:px-6">
            <b>Рекомендация:</b> компактный listbox с паспортом кандидата + явная блокировка и обновление выдачи при stale target. Это закрывает непонятные дубли, не пряча задачи из других групп.
          </div>
        </section>

        {timeDoctorTargetCandidatesReviewItems.map((item, itemIndex) => (
          <DecisionCard
            key={item.id}
            item={item}
            itemIndex={itemIndex}
            selection={selection}
            onEnabledChange={(enabled) => updateEnabled(item.id, enabled)}
            onOptionChange={(optionId) => updateOption(item.id, optionId)}
            onCommentChange={(comment) => updateComment(item.id, comment)}
          />
        ))}

        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
            <div>
              <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500"><CheckCircle2 className="h-4 w-4 text-emerald-600" /> Готовый prompt для нового чата</div>
              <h2 className="mt-2 text-lg font-semibold text-slate-950">Prompt для реализации</h2>
              <p className="mt-1 text-xs leading-5 text-slate-500">Отметьте нужные решения, выберите по одному варианту и при необходимости добавьте комментарии. Только отправка полученного prompt является командой на реализацию.</p>
            </div>
            <button type="button" onClick={resetSelection} className={`flex min-h-11 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 ${focusClassName} ${pressClassName}`}><RotateCcw className="h-4 w-4" /> Сбросить выбор</button>
          </div>
          <div className="space-y-3 p-4 sm:p-5">
            <label htmlFor="time-doctor-target-implementation-prompt" className="block text-xs font-semibold text-slate-900">Prompt для реализации</label>
            <textarea id="time-doctor-target-implementation-prompt" ref={promptRef} readOnly value={prompt} aria-label="Prompt для реализации" className={`min-h-80 w-full max-w-full resize-y rounded-lg border border-slate-300 bg-white p-4 font-mono text-[14px] leading-6 text-black ${focusClassName}`} />
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-h-5 text-xs leading-5 text-slate-600" role="status" aria-live="polite">{statusMessage || (!hydrated ? "Загружаю сохранённый выбор…" : selectedCount === 0 ? "Выбор ещё не добавлен в prompt." : "Prompt готов к копированию.")}</div>
              <button type="button" onClick={() => void copyPrompt()} disabled={selectedCount === 0} className={`flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[#ffd200] px-4 py-2 text-sm font-semibold text-black hover:bg-[#f2c800] disabled:cursor-not-allowed disabled:opacity-45 ${focusClassName} ${pressClassName}`}><Clipboard className="h-4 w-4" /> Скопировать prompt</button>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
