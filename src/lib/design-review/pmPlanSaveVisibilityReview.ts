import { buildDesignReviewImplementationPrompt } from "./implementationPrompt";

export type PmPlanSaveVisibilityReviewOption = {
  id: string;
  title: string;
  summary: string;
  tradeoff: string;
  recommended?: boolean;
};

export type PmPlanSaveVisibilityReviewItem = {
  id: string;
  title: string;
  current: string;
  source: string;
  scope: string;
  options: PmPlanSaveVisibilityReviewOption[];
};

export type PmPlanSaveVisibilityReviewSelection = {
  enabledItemIds: string[];
  optionByItemId: Record<string, string>;
  commentByItemId: Record<string, string>;
};

export const PM_PLAN_SAVE_VISIBILITY_REVIEW_ROUTE =
  "/gant/design-review/pm-plan-save-visibility/";

export const PM_PLAN_SAVE_VISIBILITY_REVIEW_STORAGE_KEY =
  "ganttbb:design-review:pm-plan-save-visibility:v1";

export const pmPlanSaveVisibilityReviewItems: PmPlanSaveVisibilityReviewItem[] = [
  {
    id: "saved-plan-discovery",
    title: "Как показать результат ручной фиксации",
    current:
      "После успешного подтверждения диалог закрывается и появляется короткое сообщение, но созданная недельная версия находится ниже в «Утверждённых планах и версиях». Панель остаётся на независимом фильтре «Цикл», а соседняя «История replan» остаётся пустой.",
    source:
      "Runtime MBA RUS 19.08.2026: Planning, week ОГ 26/27 · 2.2.1; SQLite read-back: pm_plan_versions=0 до подтверждения, period_replans=0; source: PeriodPlanningPanel.tsx:793-820, PmPlanGovernancePanel.tsx:117-152,353-400.",
    scope:
      "Только успешный ручной approve: receipt, синхронизация фильтра `scopeKind/scopeKey` и фокус exact version card. Error flow, автоматический replan, backend/API/SQLite и формулы не меняются.",
    options: [
      {
        id: "receipt-and-exact-focus",
        title: "Адресный receipt и точная карточка версии",
        summary:
          "После успешной записи показать имя, период и статус «Корректная», передать точные `versionId/scopeKind/scopeKey` панели версий, выбрать нужный тип и период и плавно показать выделенную карточку созданной версии.",
        tradeoff:
          "Редкое успешное действие меняет позицию прокрутки, зато PM сразу получает доказательство сохранения. При ошибке позиция и фильтры не меняются.",
        recommended: true,
      },
    ],
  },
  {
    id: "current-week-kpi-default",
    title: "Какой scope открывать первым в KPI project-менеджера",
    current:
      "KPI всегда инициализируется значением «Весь проект». Чтобы увидеть операционный план, PM вручную выбирает «Неделя» и затем текущий отчётный период.",
    source:
      "Owner screenshot 19.08.2026; runtime MBA RUS Analytics; source: PmKpiPanel.tsx and canonical reportingPeriods passed from page.tsx.",
    scope:
      "Только initial/default selection KPI. Ручной выбор пользователя, refresh, API payload, KPI formulas и доступные project/week/cycle/quarter/custom scopes сохраняются.",
    options: [
      {
        id: "canonical-current-week-with-project-fallback",
        title: "Текущая каноническая неделя, иначе весь проект",
        summary:
          "При инициализации найти `week`, в границы которой включительно входит сегодняшняя дата, и выбрать её. Если такой недели нет, оставить безопасный fallback «Весь проект». После инициализации не перетирать ручной выбор PM.",
        tradeoff:
          "Рабочий weekly scope доступен сразу. Вне настроенного календаря продукт не угадывает ближайшую неделю и честно показывает весь проект.",
        recommended: true,
      },
    ],
  },
];

export const createDefaultPmPlanSaveVisibilityReviewSelection =
  (): PmPlanSaveVisibilityReviewSelection => ({
    enabledItemIds: [],
    optionByItemId: Object.fromEntries(
      pmPlanSaveVisibilityReviewItems.map((item) => [
        item.id,
        item.options.find((option) => option.recommended)?.id ?? item.options[0].id,
      ]),
    ),
    commentByItemId: {},
  });

export const normalizePmPlanSaveVisibilityReviewSelection = (
  candidate: unknown,
): PmPlanSaveVisibilityReviewSelection => {
  const fallback = createDefaultPmPlanSaveVisibilityReviewSelection();
  if (!candidate || typeof candidate !== "object") return fallback;
  const value = candidate as Partial<PmPlanSaveVisibilityReviewSelection>;
  const validIds = new Set(pmPlanSaveVisibilityReviewItems.map((item) => item.id));
  const enabledItemIds = Array.isArray(value.enabledItemIds)
    ? value.enabledItemIds.filter(
        (id): id is string => typeof id === "string" && validIds.has(id),
      )
    : [];
  const optionByItemId = { ...fallback.optionByItemId };
  const commentByItemId: Record<string, string> = {};

  for (const item of pmPlanSaveVisibilityReviewItems) {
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

export const buildPmPlanSaveVisibilityReviewPrompt = (
  selection: PmPlanSaveVisibilityReviewSelection,
): string => {
  const normalized = normalizePmPlanSaveVisibilityReviewSelection(selection);
  const enabled = new Set(normalized.enabledItemIds);
  const selectedItems = pmPlanSaveVisibilityReviewItems.filter((item) =>
    enabled.has(item.id),
  );
  if (selectedItems.length === 0) {
    return "По design-review пока не выбрано ни одного решения.";
  }

  return buildDesignReviewImplementationPrompt({
    goal:
      "Реализовать согласованную корректировку ручного PM-плана: успешная фиксация сразу показывает точную approved/correct версию, а KPI project-менеджера по умолчанию открывает текущую каноническую отчётную неделю с безопасным project fallback.",
    reviewRoute: PM_PLAN_SAVE_VISIBILITY_REVIEW_ROUTE,
    worktreeContext:
      "/Users/constantine.ivshin/.codex/worktrees/20260819-140219-2409/gantt-bb-bagi",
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
      "Источник продуктового scope: `plans/2026-08-19-1516-pm-plan-save-visibility-current-week.md`. Не изменяй backend/API/SQLite, формулы KPI, reporting calendar и `Историю replan`. Сохрани без перезаписи уже существующий dirty backend diff по исключению завершённых задач. Реализация должна переиспользовать detail существующего события `gantt-bb:pm-plan-updated` и канонические reporting periods, а не создавать второй источник истины.",
  });
};

