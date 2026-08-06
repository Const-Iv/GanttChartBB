"use client";

import Image from "next/image";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clipboard,
  Link2,
  Merge,
  RotateCcw,
  ShieldCheck,
  TableProperties,
  Trash2,
  UserCheck,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  buildResourceSafetyReviewPrompt,
  createDefaultResourceSafetyReviewSelection,
  normalizeResourceSafetyReviewSelection,
  RESOURCE_SAFETY_REVIEW_STORAGE_KEY,
  resourceSafetyReviewItems,
  type ResourceSafetyReviewItem,
  type ResourceSafetyReviewSelection,
} from "@/lib/design-review/resourceSafetyReview";

const focusClassName = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";

const severityClassName = {
  HIGH: "border-red-200 bg-red-50 text-red-700",
  MEDIUM: "border-amber-200 bg-amber-50 text-amber-800",
} as const;

const domainClassName = {
  Import: "border-blue-200 bg-blue-50 text-blue-700",
  Identity: "border-violet-200 bg-violet-50 text-violet-700",
  Deletion: "border-emerald-200 bg-emerald-50 text-emerald-700",
  Merge: "border-amber-200 bg-amber-50 text-amber-800",
  Payments: "border-cyan-200 bg-cyan-50 text-cyan-800",
  Layout: "border-slate-300 bg-slate-100 text-slate-700",
} as const;

function Metric({ label, value, tone = "neutral" }: { label: string; value: string; tone?: "neutral" | "safe" | "danger" }) {
  const toneClass =
    tone === "safe"
      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
      : tone === "danger"
        ? "border-red-200 bg-red-50 text-red-700"
        : "border-slate-200 bg-white text-slate-700";
  return (
    <div className={`rounded-md border px-2.5 py-2 ${toneClass}`}>
      <div className="text-[9px] font-semibold uppercase tracking-wide opacity-70">{label}</div>
      <div className="mt-0.5 text-xs font-bold tabular-nums">{value}</div>
    </div>
  );
}

function MiniModal({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-72 items-center justify-center bg-slate-950/35 p-3 sm:p-5" aria-hidden="true">
      <div className="w-full max-w-[370px] rounded-[10px] bg-white p-4 shadow-xl sm:p-5">{children}</div>
    </div>
  );
}

function PreviewCanvas({ itemId, variantId }: { itemId: string; variantId: string }) {
  const isCurrent = variantId === "current";

  if (itemId === "selected-import-materialization") {
    return (
      <div className="min-h-72 bg-[#f5f6f8] p-3 text-[10px] text-slate-700 sm:p-5" aria-hidden="true">
        <div className="mx-auto max-w-[390px] rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-2">
            <span className="font-bold text-slate-950">Импорт Time Doctor</span>
            <span className="rounded-full bg-slate-100 px-2 py-1">Шаг 2/2</span>
          </div>
          <div className="mt-3 space-y-2">
            <div className="rounded-md border border-slate-200 p-2.5">
              <div className="flex items-start gap-2">
                <span className="mt-0.5 flex h-4 w-4 items-center justify-center rounded border border-slate-300 bg-white text-transparent">✓</span>
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-slate-900">Andrey Salkov</div>
                  <div className="mt-0.5 text-slate-500">Другой проект · строка выключена</div>
                </div>
              </div>
            </div>
            <div className={`rounded-md border p-2.5 ${isCurrent ? "border-red-200 bg-red-50" : "border-emerald-200 bg-emerald-50"}`}>
              <div className="font-semibold text-slate-950">После подтверждения</div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <Metric label="Применено строк" value="0" tone="safe" />
                <Metric label="Новых сотрудников" value={isCurrent ? "1" : "0"} tone={isCurrent ? "danger" : "safe"} />
              </div>
              <div className="mt-2 leading-4 text-slate-600">
                {isCurrent
                  ? "Карточка, ставка, загрузка и календарь всё равно сохраняются."
                  : "Ни одна сущность сотрудника не материализуется."}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (itemId === "order-independent-identity") {
    return (
      <div className="min-h-72 bg-[#f5f6f8] p-3 text-[10px] text-slate-700 sm:p-5" aria-hidden="true">
        <div className="mx-auto max-w-[390px] space-y-2">
          {isCurrent ? (
            <>
              <div className="rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
                <div className="font-bold text-slate-950">Гудзовский Игорь</div>
                <div className="mt-1 text-slate-500">Платёжный импорт · 2 выплаты · $58</div>
              </div>
              <div className="flex items-center justify-center gap-2 text-red-700">
                <Link2 className="h-3.5 w-3.5" /> score 0.676 · совпадение не найдено
              </div>
              <div className="rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
                <div className="font-bold text-slate-950">Igor Gudzovkiy</div>
                <div className="mt-1 text-slate-500">Time Doctor · 7 задач · 5:30 факта</div>
              </div>
            </>
          ) : (
            <div className="rounded-lg border border-emerald-200 bg-white p-3 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-bold text-slate-950">Гудзовский Игорь</div>
                  <div className="mt-1 text-slate-500">Основная карточка</div>
                </div>
                <span className="rounded-full bg-emerald-100 px-2 py-1 font-semibold text-emerald-800">1 identity</span>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2">
                <Metric label="Задачи" value="7" tone="safe" />
                <Metric label="Факт" value="5:30" tone="safe" />
                <Metric label="Выплаты" value="$58" tone="safe" />
              </div>
              <div className="mt-3 rounded-md bg-slate-50 px-2.5 py-2 leading-4">
                Alias: <span className="font-semibold text-slate-900">Igor Gudzovkiy</span>
                <br />Порядок токенов и транслитерация не создают новую карточку.
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (itemId === "empty-resource-preflight") {
    return (
      <MiniModal>
        <div className="flex items-center gap-2">
          {!isCurrent && <CheckCircle2 className="h-5 w-5 text-emerald-600" />}
          <div className="text-sm font-bold text-slate-950">{isCurrent ? "Удаление сотрудника" : "Проверка перед удалением"}</div>
        </div>
        <div className="mt-2 text-xs text-slate-600">Andrey Salkov</div>
        {isCurrent ? (
          <p className="mt-4 text-xs leading-5 text-slate-600">Сотрудник еще не был задействован в проекте. Подтверждаете удаление?</p>
        ) : (
          <>
            <div className="mt-3 rounded-md border border-emerald-200 bg-emerald-50 p-2.5 text-xs font-semibold text-emerald-800">
              Проверено: сотрудника можно удалить
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2">
              <Metric label="Задачи" value="0" tone="safe" />
              <Metric label="Факт" value="0:00" tone="safe" />
              <Metric label="Выплаты" value="0" tone="safe" />
            </div>
            <div className="mt-3 rounded-md border border-slate-200 bg-slate-50 p-2.5 text-[10px] leading-4 text-slate-600">
              Автоматически очистятся: 1 ставка, 1 запись загрузки, 1 календарь. Сервер повторит проверку при подтверждении.
            </div>
          </>
        )}
        <div className="mt-4 flex justify-end gap-2">
          <span className="rounded-md border border-slate-200 bg-white px-3 py-2 text-[10px] font-semibold">Отмена</span>
          <span className="inline-flex items-center gap-1.5 rounded-md bg-red-500 px-3 py-2 text-[10px] font-semibold text-white">
            <Trash2 className="h-3 w-3" /> Удалить
          </span>
        </div>
      </MiniModal>
    );
  }

  if (itemId === "linked-resource-block-and-merge") {
    return (
      <MiniModal>
        <div className="flex items-center gap-2">
          {!isCurrent && <AlertTriangle className="h-5 w-5 text-red-600" />}
          <div className="text-sm font-bold text-slate-950">{isCurrent ? "Удаление сотрудника" : "Удаление запрещено"}</div>
        </div>
        <div className="mt-2 text-xs text-slate-600">Igor Gudzovkiy</div>
        <div className="mt-3 grid grid-cols-3 gap-2">
          <Metric label="Задачи" value="7" tone="danger" />
          <Metric label="Факт" value="5:30" tone="danger" />
          <Metric label="Выплаты" value={isCurrent ? "—" : "$58*"} tone={isCurrent ? "neutral" : "danger"} />
        </div>
        <div className={`mt-3 rounded-md border p-2.5 text-[10px] leading-4 ${isCurrent ? "border-slate-200 bg-slate-50 text-slate-600" : "border-red-200 bg-red-50 text-red-700"}`}>
          {isCurrent
            ? "Показаны названия задач и доступна деактивация; статус запрета и путь ремонта дубля не объяснены."
            : "Hard delete заблокирован backend. Найден вероятный дубль с выплатами: «Гудзовский Игорь»."}
        </div>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <span className="rounded-md border border-slate-200 bg-white px-3 py-2 text-[10px] font-semibold">Отмена</span>
          <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-[10px] font-semibold">
            <UserCheck className="h-3 w-3" /> Деактивировать
          </span>
          {!isCurrent && (
            <span className="inline-flex items-center gap-1.5 rounded-md bg-[#ffd200] px-3 py-2 text-[10px] font-semibold text-black">
              <Merge className="h-3 w-3" /> Объединить
            </span>
          )}
        </div>
        {!isCurrent && <div className="mt-2 text-right text-[9px] text-slate-500">* Выплаты находятся на выбранной основной карточке.</div>}
      </MiniModal>
    );
  }

  if (itemId === "team-payment-interval-clarity") {
    const showTotalColumn = variantId === "total-and-interval-columns";
    const showProjectPreset = variantId === "project-start-through-today";
    return (
      <div className="min-h-72 bg-[#f5f6f8] p-3 text-[10px] text-slate-700 sm:p-5" aria-hidden="true">
        <div className="mx-auto max-w-[520px] overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 p-3">
            <span className="font-semibold text-slate-500">Интервал сверки</span>
            <span className={`rounded-md border px-2 py-1 font-semibold ${showProjectPreset ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-slate-200 bg-white"}`}>
              {showProjectPreset ? "С 23.04.26 — По 05.08.26" : "С 23.04.26 — По 23.04.26"}
            </span>
            <span className={`rounded-md border px-2 py-1 font-semibold ${showProjectPreset ? "border-[#d4af00] bg-[#fff7c2] text-slate-900" : "border-slate-200 bg-white text-slate-600"}`}>
              С начала проекта по сегодня
            </span>
          </div>
          <div className="overflow-x-auto">
            <div className={`grid min-w-[470px] ${showTotalColumn ? "grid-cols-[1fr_110px_110px]" : "grid-cols-[1fr_140px]"} border-b border-slate-200 bg-slate-100 px-3 py-2 font-semibold text-slate-600`}>
              <span>Сотрудник</span>
              {showTotalColumn && <span className="text-right">Выплачено всего</span>}
              <span className="text-right">Выплачено интервал</span>
            </div>
            <div className={`grid min-w-[470px] items-center ${showTotalColumn ? "grid-cols-[1fr_110px_110px]" : "grid-cols-[1fr_140px]"} px-3 py-4`}>
              <div>
                <div className="font-bold text-slate-950">Гудзовский Игорь</div>
                <div className="mt-1 text-slate-500">Модалка удаления: 2 выплаты за всю историю · $58</div>
              </div>
              {showTotalColumn && <span className="text-right text-sm font-bold text-emerald-700">$58.0</span>}
              <span className={`text-right text-sm font-bold ${showProjectPreset ? "text-emerald-700" : "text-slate-950"}`}>
                {showProjectPreset ? "$58.0" : "$0.0"}
              </span>
            </div>
          </div>
          <div className={`border-t px-3 py-2 leading-4 ${isCurrent ? "border-red-200 bg-red-50 text-red-700" : "border-emerald-200 bg-emerald-50 text-emerald-800"}`}>
            {isCurrent
              ? "Данные сохранены, но экран не связывает исторические 2 выплаты с апрельским интервалом $0."
              : showTotalColumn
                ? "История и интервал видны одновременно; текущий интервал остаётся ручным."
                : "Preset включает обе июльские выплаты и явно показывает активные границы."}
          </div>
        </div>
      </div>
    );
  }

  if (itemId === "team-table-sticky-header") {
    const bounded = variantId === "bounded-table-viewport";
    const sticky = !isCurrent;
    const columns = ["Цвет", "Имя", "Роль", "Часы", "Начислено", "Выплачено", "Разница"];
    return (
      <div className="min-h-72 bg-[#f5f6f8] p-3 text-[9px] text-slate-700 sm:p-5" aria-hidden="true">
        <div className="mx-auto max-w-[560px] rounded-lg border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2">
            <span className="font-bold text-slate-950">Команда · нижние строки</span>
            <span className="inline-flex items-center gap-1 text-slate-500"><TableProperties className="h-3.5 w-3.5" />17 столбцов</span>
          </div>
          <div className={bounded ? "max-h-52 overflow-auto" : "overflow-hidden"}>
            {sticky && (
              <div className="sticky top-0 z-10 grid grid-cols-7 gap-2 border-b border-slate-300 bg-slate-100 px-3 py-2 font-semibold text-slate-700 shadow-[0_1px_0_rgb(0_0_0_/_0.05)]">
                {columns.map((column) => <span key={column}>{column}</span>)}
              </div>
            )}
            {!sticky && (
              <div className="border-b border-dashed border-red-200 bg-red-50 px-3 py-2 text-center font-semibold text-red-700">
                Заголовки остались выше viewport
              </div>
            )}
            {Array.from({ length: bounded ? 8 : 5 }, (_, index) => (
              <div key={index} className="grid grid-cols-7 gap-2 border-b border-slate-100 px-3 py-3 last:border-b-0">
                <span className="h-3 w-3 rounded bg-[#ffd200]" />
                <span>{index === 3 ? "Гудзовский" : `Сотрудник ${index + 8}`}</span>
                <span>Без роли</span>
                <span>{index === 3 ? "0:00" : "12:30"}</span>
                <span>{index === 3 ? "$0" : "$112"}</span>
                <span>{index === 3 ? "$58" : "$40"}</span>
                <span>{index === 3 ? "-$58" : "$72"}</span>
              </div>
            ))}
          </div>
          <div className="border-t border-slate-200 px-3 py-2 text-slate-500">
            {isCurrent
              ? "При прокрутке приходится возвращаться вверх, чтобы вспомнить смысл чисел."
              : bounded
                ? "Шапка закреплена, строки прокручиваются внутри отдельного окна."
                : "Шапка закреплена в текущем page/table scroll и движется вместе с колонками."}
          </div>
        </div>
      </div>
    );
  }

  return null;
}

function DecisionCard({
  item,
  selection,
  onEnabledChange,
  onOptionChange,
  onCommentChange,
}: {
  item: ResourceSafetyReviewItem;
  selection: ResourceSafetyReviewSelection;
  onEnabledChange: (enabled: boolean) => void;
  onOptionChange: (optionId: string) => void;
  onCommentChange: (comment: string) => void;
}) {
  const enabled = selection.enabledItemIds.includes(item.id);
  return (
    <article id={item.id} className="scroll-mt-24 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-col gap-4 border-b border-slate-200 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${severityClassName[item.severity]}`}>{item.severity}</span>
            <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${domainClassName[item.domain]}`}>{item.domain}</span>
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
          <PreviewCanvas itemId={item.id} variantId="current" />
          <div className="border-t border-slate-200 px-4 py-3 text-[11px] leading-5 text-slate-500">
            <div className="font-semibold text-slate-700">Source/runtime evidence</div>
            <div>{item.evidence}</div>
            <code className="mt-2 block [overflow-wrap:anywhere] text-[10px]">{item.source}</code>
          </div>
        </section>

        <div className="min-w-0 space-y-3">
          {item.options.map((option) => {
            const checked = selection.optionByItemId[item.id] === option.id;
            return (
              <label key={option.id} className={`block cursor-pointer overflow-hidden rounded-xl border bg-white has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-black ${checked ? "border-slate-950 ring-1 ring-slate-950" : "border-slate-200 hover:border-slate-400"}`}>
                <div className="flex gap-3 border-b border-slate-200 px-4 py-3">
                  <input type="radio" name={`resource-safety-${item.id}`} value={option.id} checked={checked} onChange={() => onOptionChange(option.id)} className="mt-0.5 h-5 w-5 shrink-0 accent-black" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-slate-950">{option.title}</span>
                      {option.recommended && <span className="rounded-full bg-[#fff3a3] px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-slate-700">Рекомендую</span>}
                    </div>
                    <p className="mt-1 text-xs leading-5 text-slate-600">{option.summary}</p>
                  </div>
                </div>
                <PreviewCanvas itemId={item.id} variantId={option.id} />
                <div className="border-t border-slate-200 px-4 py-3 text-[11px] leading-5 text-slate-500">
                  <span className="font-semibold text-slate-700">Компромисс: </span>{option.tradeoff}
                </div>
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
              placeholder="Уточнение к выбранному решению…"
              className={`mt-2 w-full resize-y rounded-md border border-slate-300 bg-white p-3 text-sm font-normal leading-6 text-black ${focusClassName}`}
            />
          </label>
        </div>
      </div>
    </article>
  );
}

export default function ResourceSafetyDesignReviewPage() {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const [selection, setSelection] = useState<ResourceSafetyReviewSelection>(() => createDefaultResourceSafetyReviewSelection());
  const [hydrated, setHydrated] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(RESOURCE_SAFETY_REVIEW_STORAGE_KEY);
      if (raw) setSelection(normalizeResourceSafetyReviewSelection(JSON.parse(raw)));
    } catch {
      setStatusMessage("Сохранённый выбор не удалось прочитать. Показаны рекомендуемые варианты.");
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(RESOURCE_SAFETY_REVIEW_STORAGE_KEY, JSON.stringify(selection));
    } catch {
      setStatusMessage("Браузер запретил локальное сохранение. Выбор действует до закрытия страницы.");
    }
  }, [hydrated, selection]);

  const prompt = useMemo(() => buildResourceSafetyReviewPrompt(selection), [selection]);

  const updateEnabled = (itemId: string, enabled: boolean) => {
    setSelection((current) => ({
      ...current,
      enabledItemIds: enabled
        ? [...new Set([...current.enabledItemIds, itemId])]
        : current.enabledItemIds.filter((id) => id !== itemId),
    }));
    setStatusMessage(enabled ? "Решение добавлено в implementation scope." : "Решение исключено из implementation scope.");
  };

  const updateOption = (itemId: string, optionId: string) => {
    setSelection((current) => ({ ...current, optionByItemId: { ...current.optionByItemId, [itemId]: optionId } }));
    setStatusMessage("Вариант обновлён и сохранён в этом браузере.");
  };

  const updateComment = (itemId: string, comment: string) => {
    setSelection((current) => ({ ...current, commentByItemId: { ...current.commentByItemId, [itemId]: comment } }));
    setStatusMessage("Комментарий сохранён локально в этом браузере.");
  };

  const resetSelection = () => {
    setSelection(createDefaultResourceSafetyReviewSelection());
    setStatusMessage("Выбор и комментарии очищены. Рекомендуемые варианты оставлены по умолчанию.");
  };

  const copyPrompt = async () => {
    promptRef.current?.focus();
    promptRef.current?.select();
    try {
      await navigator.clipboard.writeText(prompt);
      setStatusMessage("Implementation prompt скопирован и оставлен выделенным.");
    } catch {
      setStatusMessage("Prompt выделен целиком. Нажмите Cmd/Ctrl+C, чтобы скопировать его вручную.");
    }
  };

  return (
    <div className="bb-design-scope min-h-screen overflow-x-hidden bg-[#f5f6f8] text-slate-950">
      <a href="#resource-review-main" className="sr-only fixed left-4 top-4 z-[100] rounded-md bg-black px-3 py-2 text-sm font-semibold text-white focus:not-sr-only">Перейти к содержанию</a>
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 px-3 py-3 backdrop-blur sm:px-6">
        <div className="mx-auto flex max-w-[1420px] flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <Image src={`${basePath}/logo-bb.png`} alt="Business Booster Logo" width={88} height={40} priority className="h-auto w-[76px] shrink-0 object-contain sm:w-[88px]" />
            <div className="min-w-0 border-l border-slate-200 pl-3">
              <div className="truncate text-sm font-semibold">Команда, выплаты и безопасность данных</div>
              <div className="text-[11px] text-slate-500">Design review · MBA RUS · 05.08.2026</div>
            </div>
          </div>
          <nav aria-label="Навигация review" className="flex flex-wrap items-center gap-2">
            <a href={`${basePath}/design-review/`} className={`inline-flex min-h-10 items-center rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 ${focusClassName}`}>Все review</a>
            <a href={`${basePath}/`} className={`inline-flex min-h-10 items-center gap-2 rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 ${focusClassName}`}><ArrowLeft className="h-4 w-4" />GanttBB</a>
          </nav>
        </div>
      </header>

      <main id="resource-review-main" className="mx-auto max-w-[1420px] space-y-5 px-3 py-5 sm:px-6 sm:py-8">
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="grid gap-5 p-4 lg:grid-cols-[minmax(0,1fr)_360px] lg:p-7">
            <div className="min-w-0">
              <div className="inline-flex items-center gap-2 rounded-full bg-emerald-100 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-emerald-800"><ShieldCheck className="h-3.5 w-3.5" />Working UI не меняется</div>
              <h1 className="mt-4 max-w-4xl text-2xl font-semibold tracking-tight sm:text-3xl">Команда без потерянного контекста: identity, выплаты и длинная таблица</h1>
              <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-600 sm:text-base sm:leading-7">Слева — реальное текущее поведение MBA RUS, справа — конкретное системное решение. Отметьте «Взять в работу», оставьте комментарии и скопируйте готовый prompt в новый чат этого же worktree.</p>
            </div>
            <aside className="rounded-xl border border-slate-200 bg-[#f8f9fb] p-4">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Проверенный scope</div>
              <div className="mt-2 text-sm font-semibold">Time Doctor · payment matching · интервал сверки · Catalog table · SQLite references</div>
              <div className="mt-3 space-y-2 text-xs leading-5 text-slate-600">
                <div>Runtime: localhost:3175, MBA RUS</div>
                <div>Пустой пример: Andrey Salkov</div>
                <div>Связанный дубль: Igor Gudzovkiy → Гудзовский Игорь</div>
                <div>Интервал: 23.04.26-23.04.26 · выплаты: 2 на $58 в июле</div>
              </div>
              <div className="mt-4 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-800">Production apply не входит в этот checkpoint и потребует свежего read-back, backup и отдельного подтверждения.</div>
            </aside>
          </div>
        </section>

        <section className="grid gap-2 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-3" aria-label="Ключевые факты">
          <Metric label="Пустые карточки" value="6 локально" tone="danger" />
          <Metric label="Igor actual" value="7 задач · 5:30" tone="danger" />
          <Metric label="Русская карточка" value="2 выплаты · $58" tone="safe" />
          <Metric label="Текущий интервал" value="23.04 · 1 день" tone="danger" />
          <Metric label="Таблица команды" value="17 столбцов" tone="neutral" />
          <Metric label="Сотрудников" value="12 строк" tone="neutral" />
        </section>

        {resourceSafetyReviewItems.map((item) => (
          <DecisionCard
            key={item.id}
            item={item}
            selection={selection}
            onEnabledChange={(enabled) => updateEnabled(item.id, enabled)}
            onOptionChange={(optionId) => updateOption(item.id, optionId)}
            onCommentChange={(comment) => updateComment(item.id, comment)}
          />
        ))}

        <section className="rounded-xl border border-slate-300 bg-white p-4 shadow-sm sm:p-6" aria-labelledby="resource-prompt-title">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-700">Ваш выбор</div>
              <h2 id="resource-prompt-title" className="mt-2 text-xl font-semibold tracking-tight text-black">Готовый prompt для нового чата</h2>
              <p className="mt-1 text-sm leading-6 text-slate-700">Выбрано: {selection.enabledItemIds.length} из {resourceSafetyReviewItems.length}. Prompt включает только отмеченные решения и комментарии.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={resetSelection} className={`inline-flex min-h-11 items-center gap-2 rounded-md border border-slate-300 px-3 text-xs font-semibold text-slate-900 hover:bg-slate-100 ${focusClassName}`}><RotateCcw className="h-4 w-4" />Очистить</button>
              <button type="button" onClick={copyPrompt} className={`inline-flex min-h-11 items-center gap-2 rounded-md bg-[#ffd200] px-3 text-xs font-semibold text-black hover:bg-[#ffe04d] ${focusClassName}`}><Clipboard className="h-4 w-4" />Скопировать prompt</button>
            </div>
          </div>
          <label htmlFor="resource-implementation-prompt" className="mt-5 block text-xs font-semibold text-slate-900">Prompt для реализации</label>
          <textarea
            id="resource-implementation-prompt"
            data-testid="resource-implementation-prompt"
            ref={promptRef}
            readOnly
            value={prompt}
            rows={Math.min(34, Math.max(12, prompt.split("\n").length))}
            className={`mt-2 w-full resize-y rounded-lg border border-slate-300 bg-white p-4 font-mono text-sm leading-6 text-black shadow-inner ${focusClassName}`}
          />
          <div role="status" aria-live="polite" className="mt-3 min-h-5 text-xs text-slate-700">{statusMessage || (hydrated ? "Выбор и комментарии сохраняются локально в этом браузере." : "Загружаю сохранённый выбор…")}</div>
        </section>

        <footer className="flex flex-wrap items-center justify-between gap-3 px-1 pb-4 text-[11px] text-slate-500">
          <span>Source: current UI + local SQLite read-only audit</span>
          <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5" />Production data untouched</span>
        </footer>
      </main>
    </div>
  );
}
