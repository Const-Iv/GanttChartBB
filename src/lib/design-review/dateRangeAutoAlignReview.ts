import { buildDesignReviewImplementationPrompt } from "./implementationPrompt";

export type DateRangeAutoAlignReviewOption = {
  id: string;
  title: string;
  summary: string;
  tradeoff: string;
  recommended?: boolean;
};

export type DateRangeAutoAlignReviewItem = {
  id: string;
  title: string;
  current: string;
  source: string;
  scope: string;
  options: DateRangeAutoAlignReviewOption[];
};

export type DateRangeAutoAlignReviewSelection = {
  enabledItemIds: string[];
  optionByItemId: Record<string, string>;
  commentByItemId: Record<string, string>;
};

export const DATE_RANGE_AUTO_ALIGN_REVIEW_ROUTE =
  "/gant/design-review/date-range-auto-align/";

export const DATE_RANGE_AUTO_ALIGN_REVIEW_STORAGE_KEY =
  "ganttbb:design-review:date-range-auto-align:v1";

export const dateRangeAutoAlignReviewItems: DateRangeAutoAlignReviewItem[] = [
  {
    id: "start-after-end-behavior",
    title: "Что делать, когда новая дата «С» позже текущей «По»",
    current:
      "Интерфейс оставляет противоречивую пару дат. В воспроизведённом отсутствии сохраняется «С: 11.08.2026» и «По: 10.08.2026», а при добавлении появляется ошибка «Дата окончания отсутствия должна быть не раньше даты начала».",
    source:
      "Runtime 10.08.2026: /gant/p/project-1786000342062-hqh9h/, Planning -> Отсутствия сотрудников; source inventory: PeriodPlanningPanel.tsx, page.tsx, CrossProjectWorkload.tsx, TimeDoctorConnectDialog.tsx, WeeklyReportPanel.tsx.",
    scope:
      "Все ориентированные пары редактируемых дат одного интервала: произвольный период и отсутствие в Планировании, исключения календаря, cross-project workload, Time Doctor, weekly profile, сверка выплат, командный и аналитический интервалы. Single-date поля и неориентированные фильтры, которые уже сортируют две даты, не меняются.",
    options: [
      {
        id: "clamp-end-to-start",
        title: "Сделать «По» равной новой «С»",
        summary:
          "Если пользователь переносит «С» позже текущей «По», сразу установить обе границы на новую дату «С». При «С <= По» и при пустой «По» ничего дополнительно не менять.",
        tradeoff:
          "Точно соответствует запросу и создаёт минимальный валидный однодневный интервал. Пользователь при необходимости отдельно расширяет «По» вперёд.",
        recommended: true,
      },
      {
        id: "preserve-duration",
        title: "Сдвинуть весь интервал",
        summary:
          "При переносе «С» позже «По» сдвинуть «По» на тот же календарный шаг и сохранить прежнюю длительность интервала.",
        tradeoff:
          "Удобно для переноса готового окна, но продукт сам выбирает новую конечную дату и может неожиданно захватить дни, которые пользователь не собирался включать.",
      },
      {
        id: "block-late-start",
        title: "Не разрешать позднюю дату «С»",
        summary:
          "В календаре начала сделать даты после текущей «По» недоступными и оставить прежний интервал без изменений.",
        tradeoff:
          "Не возникает скрытого изменения «По», но пользователь не может начать перенос с естественного первого поля и вынужден сначала менять конец интервала.",
      },
    ],
  },
];

export const createDefaultDateRangeAutoAlignReviewSelection =
  (): DateRangeAutoAlignReviewSelection => ({
    enabledItemIds: [],
    optionByItemId: Object.fromEntries(
      dateRangeAutoAlignReviewItems.map((item) => [
        item.id,
        item.options.find((option) => option.recommended)?.id ?? item.options[0].id,
      ]),
    ),
    commentByItemId: {},
  });

export const normalizeDateRangeAutoAlignReviewSelection = (
  candidate: unknown,
): DateRangeAutoAlignReviewSelection => {
  const fallback = createDefaultDateRangeAutoAlignReviewSelection();
  if (!candidate || typeof candidate !== "object") return fallback;
  const value = candidate as Partial<DateRangeAutoAlignReviewSelection>;
  const validIds = new Set(dateRangeAutoAlignReviewItems.map((item) => item.id));
  const enabledItemIds = Array.isArray(value.enabledItemIds)
    ? value.enabledItemIds.filter(
        (id): id is string => typeof id === "string" && validIds.has(id),
      )
    : [];
  const optionByItemId = { ...fallback.optionByItemId };
  const commentByItemId: Record<string, string> = {};

  for (const item of dateRangeAutoAlignReviewItems) {
    const optionId = value.optionByItemId?.[item.id];
    if (
      typeof optionId === "string" &&
      item.options.some((option) => option.id === optionId)
    ) {
      optionByItemId[item.id] = optionId;
    }
    const comment = value.commentByItemId?.[item.id];
    if (typeof comment === "string") commentByItemId[item.id] = comment;
  }

  return {
    enabledItemIds: [...new Set(enabledItemIds)],
    optionByItemId,
    commentByItemId,
  };
};

export const buildDateRangeAutoAlignReviewPrompt = (
  selection: DateRangeAutoAlignReviewSelection,
): string => {
  const normalized = normalizeDateRangeAutoAlignReviewSelection(selection);
  const enabled = new Set(normalized.enabledItemIds);
  const selectedItems = dateRangeAutoAlignReviewItems.filter((item) =>
    enabled.has(item.id),
  );
  if (selectedItems.length === 0) {
    return "По design-review пока не выбрано ни одного решения.";
  }

  return buildDesignReviewImplementationPrompt({
    goal:
      "Реализовать behavior change из `plans/2026-08-10-1426-auto-align-date-range-end.md`: во всех подтверждённых ориентированных интервалах GanttBB изменение даты «С» не оставляет дату «По» раньше неё, при этом single-date поля, ручное изменение «По», backend/API/SQLite и несвязанные dirty changes сохраняют текущие контракты.",
    reviewRoute: DATE_RANGE_AUTO_ALIGN_REVIEW_ROUTE,
    decisions: selectedItems.map((item) => {
      const option =
        item.options.find(
          (candidate) => candidate.id === normalized.optionByItemId[item.id],
        ) ?? item.options[0];
      return {
        title: item.title,
        optionTitle: option.title,
        summary: option.summary,
        source: item.source,
        ownerComment: normalized.commentByItemId[item.id],
      };
    }),
    additionalBoundary:
      "Scope consumers: произвольный период и отсутствие в `PeriodPlanningPanel`, calendar exceptions, cross-project workload, Time Doctor report range, weekly profile kickoff/deadline, custom payment reconciliation, team interval и analytics interval. Сначала подтвердить актуальный список source-инвентаризацией; применить один общий testable invariant, не менять single-date pickers и не выполнять deploy.",
  });
};
