import { buildDesignReviewImplementationPrompt } from "./implementationPrompt";

export type ManualPmPlanKpiDetailsReviewOption = {
  id: string;
  title: string;
  summary: string;
  tradeoff: string;
  recommended?: boolean;
};

export type ManualPmPlanKpiDetailsReviewItem = {
  id: string;
  title: string;
  current: string;
  source: string;
  scope: string;
  options: ManualPmPlanKpiDetailsReviewOption[];
};

export type ManualPmPlanKpiDetailsReviewSelection = {
  enabledItemIds: string[];
  optionByItemId: Record<string, string>;
  commentByItemId: Record<string, string>;
};

export const MANUAL_PM_PLAN_KPI_DETAILS_REVIEW_STORAGE_KEY =
  "ganttbb:design-review:manual-pm-plan-kpi-details:v1";

export const manualPmPlanKpiDetailsReviewItems: ManualPmPlanKpiDetailsReviewItem[] = [
  {
    id: "period-date-labels",
    title: "Как показывать даты выбранного KPI-периода",
    current:
      "В KPI selector для недели, цикла и квартала показывает только служебное название периода. Точный диапазон появляется в источнике уже после загрузки KPI и записан в ISO-формате; у своих дат обе границы видны сразу.",
    source:
      "runtime 18.08.2026: MBA RUS, Аналитика, Неделя ОГ 26/27 · 2.2.1; src/app/_components/PmKpiPanel.tsx; src/app/_components/PeriodPlanningPanel.tsx",
    scope:
      "Только подписи существующих week/cycle/quarter и пояснение у custom. Состав периодов, выбранный scope, даты календаря и год не меняются.",
    options: [
      {
        id: "inline-inclusive-range",
        title: "Название + диапазон в одной строке",
        summary:
          "Для каждого отчётного периода показывать «название · дд.мм.гггг–дд.мм.гггг», как уже сделано в Планировании. Под selector явно указать, что даты «с» и «по» включены; у своих дат оставить текущие два поля и ту же подсказку.",
        tradeoff:
          "Строки selector станут длиннее, зато диапазон виден до загрузки KPI и одинаково читается для недели, цикла и квартала. На узком экране control занимает отдельную строку без горизонтального overflow.",
        recommended: true,
      },
    ],
  },
  {
    id: "preview-kpi-metrics",
    title: "Как добавить управленческие KPI в проверку ручного плана",
    current:
      "Перед фиксацией показаны четыре операционных показателя: задачи к завершению, задачи в работе, плановые часы и сотрудники. Плановая стоимость уже рассчитана backend, но не показана; плановый прогресс проекта и стоимость 1% рассчитываются только в Аналитике.",
    source:
      "runtime 18.08.2026: manual preview MBA RUS — 118 / 120 / 85,72 / 8; Analytics week ОГ 26/27 · 2.2.1 — 3,91% и $218.99; src/app/_components/ManualPmPlanDialog.tsx; backend/src/manualPmPlan.js; backend/src/pmKpi.js",
    scope:
      "Readonly-сводка до immutable записи. Добавляются плановый прогресс проекта, плановый бюджет периода (труд + сервисы) и плановая стоимость 1% проекта; блокеры, сотрудники и действие фиксации не меняются. Все три значения обязаны использовать тот же серверный расчёт, что и Аналитика.",
    options: [
      {
        id: "two-metric-bands",
        title: "Две компактные строки показателей",
        summary:
          "Сохранить первую строку из четырёх операционных показателей, а ниже добавить выделенную строку из трёх KPI: «Плановый прогресс проекта», «Плановый бюджет» и «Стоимость 1% проекта». Рядом показать короткую отметку единого расчёта с Аналитикой.",
        tradeoff:
          "Сводка станет выше примерно на одну строку, но менеджер отличит состав плана от его финансовой эффективности и быстро сверит те же значения в Аналитике.",
        recommended: true,
      },
      {
        id: "single-seven-metric-grid",
        title: "Одна сетка из семи показателей",
        summary:
          "Добавить три KPI в существующую сетку без отдельной группы. На desktop показать семь компактных ячеек, на narrow последовательно переносить их по две в строке.",
        tradeoff:
          "Блок будет ниже и формально проще, но операционные числа и финансовые KPI визуально смешаются, а семь равноправных значений медленнее сканировать.",
      },
    ],
  },
];

export const createDefaultManualPmPlanKpiDetailsReviewSelection =
  (): ManualPmPlanKpiDetailsReviewSelection => ({
    enabledItemIds: [],
    optionByItemId: Object.fromEntries(
      manualPmPlanKpiDetailsReviewItems.map((item) => [
        item.id,
        item.options.find((option) => option.recommended)?.id ?? item.options[0].id,
      ]),
    ),
    commentByItemId: {},
  });

export const normalizeManualPmPlanKpiDetailsReviewSelection = (
  candidate: unknown,
): ManualPmPlanKpiDetailsReviewSelection => {
  const fallback = createDefaultManualPmPlanKpiDetailsReviewSelection();
  if (!candidate || typeof candidate !== "object") return fallback;

  const value = candidate as Partial<ManualPmPlanKpiDetailsReviewSelection>;
  const validIds = new Set(manualPmPlanKpiDetailsReviewItems.map((item) => item.id));
  const enabledItemIds = Array.isArray(value.enabledItemIds)
    ? value.enabledItemIds.filter(
        (id): id is string => typeof id === "string" && validIds.has(id),
      )
    : [];
  const optionByItemId = { ...fallback.optionByItemId };
  const commentByItemId: Record<string, string> = {};

  for (const item of manualPmPlanKpiDetailsReviewItems) {
    const optionId = value.optionByItemId?.[item.id];
    if (
      typeof optionId === "string"
      && item.options.some((option) => option.id === optionId)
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

export const buildManualPmPlanKpiDetailsReviewPrompt = (
  selection: ManualPmPlanKpiDetailsReviewSelection,
): string => {
  const normalized = normalizeManualPmPlanKpiDetailsReviewSelection(selection);
  const enabled = new Set(normalized.enabledItemIds);
  const selectedItems = manualPmPlanKpiDetailsReviewItems.filter((item) =>
    enabled.has(item.id),
  );

  if (selectedItems.length === 0) {
    return "По design-review пока не выбрано ни одного решения.";
  }

  return buildDesignReviewImplementationPrompt({
    goal:
      "До ручной фиксации показать project-менеджеру те же плановые KPI, которые он увидит в Аналитике, а при выборе любого настроенного отчётного периода сразу показывать обе включённые даты.",
    reviewRoute: "/gant/design-review/manual-pm-plan-kpi-details/",
    worktreeContext:
      "/Users/constantine.ivshin/.codex/worktrees/20260818-091745-2613/gantt-bb-plan-kpi",
    decisions: selectedItems.map((item) => {
      const option = item.options.find(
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
      "Продолжение продукта из `plans/2026-08-18-0931-ruchnaya-fiksatsiya-plana-kpi.md`. Периоды остаются week/cycle/quarter/custom, без года. Плановый бюджет означает рассчитанную стоимость выбранного плана (труд + сервисы), а введённый PM лимит бюджета остаётся ограничением/blocker и не подменяет KPI. Preview и Аналитика должны получать плановый прогресс, плановую стоимость и стоимость 1% из одного серверного расчёта/формулы; не создавай параллельную формулу и не меняй fact ledger. Даты selector должны использовать канонические start/end существующего reporting calendar, обе границы включительно.",
  });
};
