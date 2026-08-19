import type { InterfaceReviewOption } from "./interfaceReview";
import { buildDesignReviewImplementationPrompt } from "./implementationPrompt";

export type SaveCalculationStatusReviewSelection = {
  enabledItemIds: string[];
  optionByItemId: Record<string, string>;
  commentByItemId: Record<string, string>;
};

export const SAVE_CALCULATION_STATUS_REVIEW_STORAGE_KEY =
  "gantt-bb:design-review:save-calculation-status:20260819:v1";
export const SAVE_CALCULATION_STATUS_REVIEW_ROUTE =
  "/gant/design-review/save-calculation-status/";
export const SAVE_CALCULATION_STATUS_PLAN =
  "plans/2026-08-19-0849-save-calculation-status.md";
export const SAVE_CALCULATION_STATUS_WORKTREE =
  "`codex/20260819-082727-e048-optimize` at `/Users/constantine.ivshin/.codex/worktrees/20260819-082727-e048/gantt-bb-optimize`";

export const saveCalculationStatusReviewItem = {
  id: "save-calculation-status-surface",
  title: "Статус расчёта и автосохранения в header",
  current:
    "«Расчёт актуален» живёт в строке дат, а transient «Есть изменения / Сохранение…» появляется отдельным заметным блоком. Переключение вкладки меняет сохраняемый viewState и поэтому создаёт этот второй сигнал.",
  why:
    "Нужно убрать новый визуальный слой при обычной навигации, сохранив две независимые гарантии: расчёт может быть актуален, пока viewState ещё сохраняется; ошибка записи не должна скрываться зелёным расчётом.",
  scope:
    "Только status group project header и политика отображения saved/dirty/saving/error/conflict. Autosave payload, debounce, revision semantics, calculation worker, API, backend и SQLite не меняются.",
  source:
    "src/app/page.tsx:21851-21913, 22200-22230, 3237-3297, 3970-3981; src/lib/calculation/projectDataFreshness.ts:14-71",
  evidence:
    "Скриншот владельца + локальный runtime проекта на 2367 задач: separate amber save-state конкурирует с green calculation-state; source подтверждает, что tab входит в persisted viewState.",
  options: [
    {
      id: "compound-status",
      title: "Составной статус из двух сегментов",
      summary:
        "Один постоянный контейнер: слева остаётся действие и состояние расчёта, справа — компактное состояние сохранения. Для view-only dirty/saving нет отдельной плашки; ошибки и конфликт выходят в заметный recovery-state.",
      tradeoff:
        "Чуть шире текущей зелёной кнопки, зато обе гарантии читаются отдельно и не скачет layout. Потребуется явная state matrix и narrow-режим.",
      recommended: true,
    },
    {
      id: "single-label",
      title: "Одна объединённая подпись",
      summary:
        "Текущая кнопка меняет текст: «Расчёт актуален · Сохраняем…», затем возвращается к «Расчёт актуален». Отдельная плашка исчезает.",
      tradeoff:
        "Самый компактный вариант, но зелёный цвет и click-action пересчёта начинают обозначать ещё и запись. Выше риск ошибочного чтения состояния.",
    },
    {
      id: "quiet-save-icon",
      title: "Тихая иконка сохранения рядом",
      summary:
        "«Расчёт актуален» остаётся без изменений; рядом живёт cloud/check/spinner без текста. Подпись появляется только при долгом сохранении, ошибке или конфликте.",
      tradeoff:
        "Минимум шума и ширины, но смысл иконки слабее для нового пользователя и менее доступен без дополнительного tooltip/aria-label.",
    },
  ] satisfies InterfaceReviewOption[],
};

export const createDefaultSaveCalculationStatusReviewSelection =
  (): SaveCalculationStatusReviewSelection => ({
    enabledItemIds: [],
    optionByItemId: {
      [saveCalculationStatusReviewItem.id]:
        saveCalculationStatusReviewItem.options.find((option) => option.recommended)?.id ??
        saveCalculationStatusReviewItem.options[0].id,
    },
    commentByItemId: { [saveCalculationStatusReviewItem.id]: "" },
  });

export const normalizeSaveCalculationStatusReviewSelection = (
  value: unknown,
): SaveCalculationStatusReviewSelection => {
  const defaults = createDefaultSaveCalculationStatusReviewSelection();
  if (!value || typeof value !== "object") return defaults;
  const candidate = value as Partial<SaveCalculationStatusReviewSelection>;
  const enabledItemIds = Array.isArray(candidate.enabledItemIds) &&
      candidate.enabledItemIds.includes(saveCalculationStatusReviewItem.id)
    ? [saveCalculationStatusReviewItem.id]
    : [];
  const candidateOption = candidate.optionByItemId?.[saveCalculationStatusReviewItem.id];
  const optionId = typeof candidateOption === "string" &&
      saveCalculationStatusReviewItem.options.some((option) => option.id === candidateOption)
    ? candidateOption
    : defaults.optionByItemId[saveCalculationStatusReviewItem.id];
  const candidateComment = candidate.commentByItemId?.[saveCalculationStatusReviewItem.id];
  return {
    enabledItemIds,
    optionByItemId: { [saveCalculationStatusReviewItem.id]: optionId },
    commentByItemId: {
      [saveCalculationStatusReviewItem.id]:
        typeof candidateComment === "string" ? candidateComment.slice(0, 2000) : "",
    },
  };
};

export const buildSaveCalculationStatusReviewPrompt = (
  selection: SaveCalculationStatusReviewSelection,
): string => {
  const normalized = normalizeSaveCalculationStatusReviewSelection(selection);
  if (!normalized.enabledItemIds.includes(saveCalculationStatusReviewItem.id)) {
    return "По design-review пока не выбрано ни одного решения.";
  }
  const option = saveCalculationStatusReviewItem.options.find(
    (candidate) =>
      candidate.id === normalized.optionByItemId[saveCalculationStatusReviewItem.id],
  ) ?? saveCalculationStatusReviewItem.options[0];

  return buildDesignReviewImplementationPrompt({
    goal:
      "Убрать отдельную transient-плашку автосохранения при переключении вкладок и показать calculation/save как два независимо читаемых состояния в одном стабильном участке header, не ослабляя error/conflict recovery и не меняя persistence contracts.",
    reviewRoute: SAVE_CALCULATION_STATUS_REVIEW_ROUTE,
    worktreeContext: SAVE_CALCULATION_STATUS_WORKTREE,
    decisions: [{
      title: saveCalculationStatusReviewItem.title,
      optionTitle: option.title,
      summary: option.summary,
      source: saveCalculationStatusReviewItem.source,
      ownerComment: normalized.commentByItemId[saveCalculationStatusReviewItem.id],
    }],
    additionalBoundary:
      `Главный источник product scope и AC: \`${SAVE_CALCULATION_STATUS_PLAN}\`. Сохрани независимую state matrix calculation × save: saved/dirty/saving не делают расчёт stale, error не маскируется зелёным badge, conflict сохраняет download/load-latest recovery. Не меняй autosave payload, debounce, revision semantics, worker math, backend, API или SQLite. Проверки: focused freshness/autosave/header tests после каждого batch, \`npm run qa:agent\`, task preview и browser oracle desktop + 390 px с tab switch, business edit, error и conflict fixtures.`,
  });
};
