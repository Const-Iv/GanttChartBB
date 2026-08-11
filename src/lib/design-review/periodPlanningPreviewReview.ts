import { buildDesignReviewImplementationPrompt } from "./implementationPrompt";

export type PeriodPlanningPreviewReviewOption = {
  id: string;
  title: string;
  summary: string;
  tradeoff: string;
  recommended?: boolean;
};

export type PeriodPlanningPreviewReviewItem = {
  id: string;
  title: string;
  current: string;
  source: string;
  scope: string;
  options: PeriodPlanningPreviewReviewOption[];
};

export type PeriodPlanningPreviewReviewSelection = {
  enabledItemIds: string[];
  optionByItemId: Record<string, string>;
  commentByItemId: Record<string, string>;
};

export const PERIOD_PLANNING_PREVIEW_REVIEW_STORAGE_KEY =
  "ganttbb:design-review:period-planning-preview:v1";

export const periodPlanningPreviewApprovedRequirements = [
  "Показывать короткую сводку «утверждённый baseline → новый план → отклонение» по задачам, сроку, бюджету и команде.",
  "Добавить в основной Gantt выключенный по умолчанию слой сравнения: baseline и новый план показываются разными полосами с явной легендой.",
  "Разделять последствия внутри выбранного периода и каскадные изменения после периода.",
  "Не выдавать недоступное сравнение за отсутствие изменений; объединять одинаковые причины и не блокировать применение округлённым отклонением $0.00.",
] as const;

export const periodPlanningPreviewReviewItems: PeriodPlanningPreviewReviewItem[] = [
  {
    id: "preview-architecture",
    title: "Как устроить Preview для принятия решения",
    current:
      "Один modal одновременно показывает статус, KPI, повторяющиеся предупреждения, пустой реестр изменений и длинный Gantt. В runtime «Сравнение недоступно» соседствует с «изменений нет», хотя Gantt содержит перенесённые задачи.",
    source:
      "runtime 06.08.2026: /gant/p/project-1786000342062-hqh9h/; src/app/_components/PeriodPlanningPreviewDialog.tsx; owner annotations 1–4",
    scope:
      "Шаг 3 «Preview», форма утверждения и дополнительный readonly-слой сравнения в основном Gantt. Этапы 1–2, backend/API/SQLite и применение плана не меняются без отдельного технически необходимого обоснования.",
    options: [
      {
        id: "summary-first",
        title: "Сводка и последствия",
        summary:
          "Сначала показать решение и четыре показателя baseline → новый план → отклонение, затем блокеры и пять главных последствий. Полный реестр и Gantt-сравнение открываются по запросу.",
        tradeoff:
          "Самый быстрый вариант для ежедневного решения, но аудит сотен задач потребует дополнительного раскрытия.",
      },
      {
        id: "change-register",
        title: "Реестр изменений",
        summary:
          "Сделать главным экраном фильтруемую таблицу: задача, причина, было, станет, сдвиг и влияние. Сводка остаётся компактной строкой, а Gantt-сравнение включается из toolbar.",
        tradeoff:
          "Лучше всего масштабируется на сотни изменений, но общий смысл решения считывается медленнее.",
      },
      {
        id: "decision-cockpit",
        title: "Центр принятия решения",
        summary:
          "Совместить короткую сводку, отдельные блокеры, группированный реестр и detail выбранной задачи с мини-Gantt. Полный baseline-слой остаётся дополнительным режимом основного Gantt.",
        tradeoff:
          "Даёт и быстрый ответ, и проверяемую детализацию, но сильнее перестраивает текущую модалку.",
        recommended: true,
      },
    ],
  },
];

export const createDefaultPeriodPlanningPreviewReviewSelection =
  (): PeriodPlanningPreviewReviewSelection => ({
    enabledItemIds: [],
    optionByItemId: Object.fromEntries(
      periodPlanningPreviewReviewItems.map((item) => [
        item.id,
        item.options.find((option) => option.recommended)?.id ?? item.options[0].id,
      ]),
    ),
    commentByItemId: {},
  });

export const normalizePeriodPlanningPreviewReviewSelection = (
  candidate: unknown,
): PeriodPlanningPreviewReviewSelection => {
  const fallback = createDefaultPeriodPlanningPreviewReviewSelection();
  if (!candidate || typeof candidate !== "object") return fallback;

  const value = candidate as Partial<PeriodPlanningPreviewReviewSelection>;
  const validIds = new Set(periodPlanningPreviewReviewItems.map((item) => item.id));
  const enabledItemIds = Array.isArray(value.enabledItemIds)
    ? value.enabledItemIds.filter(
        (id): id is string => typeof id === "string" && validIds.has(id),
      )
    : [];
  const optionByItemId = { ...fallback.optionByItemId };
  const commentByItemId: Record<string, string> = {};

  for (const item of periodPlanningPreviewReviewItems) {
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

export const buildPeriodPlanningPreviewReviewPrompt = (
  selection: PeriodPlanningPreviewReviewSelection,
): string => {
  const normalized = normalizePeriodPlanningPreviewReviewSelection(selection);
  const enabled = new Set(normalized.enabledItemIds);
  const selectedItems = periodPlanningPreviewReviewItems.filter((item) =>
    enabled.has(item.id),
  );
  if (selectedItems.length === 0) {
    return "По design-review пока не выбрано ни одного решения.";
  }

  return buildDesignReviewImplementationPrompt({
    goal:
      "Перестроить Preview планирования периода так, чтобы PM за 30–60 секунд понимал, можно ли утверждать план, что именно изменится и какие последствия требуют проверки.",
    reviewRoute: "/gant/design-review/period-planning-preview/",
    decisions: selectedItems.map((item) => {
      const option =
        item.options.find(
          (candidate) => candidate.id === normalized.optionByItemId[item.id],
        ) ?? item.options[0];
      return {
        title: item.title,
        optionTitle: option.title,
        summary: `${option.summary} Обязательные согласованные требования: ${periodPlanningPreviewApprovedRequirements.join(" ")}`,
        source: item.source,
        ownerComment: normalized.commentByItemId[item.id],
      };
    }),
    additionalBoundary:
      "Сохрани immutable baseline и единую формулу сравнения; этапы выбора периода и ограничений уже понятны владельцу и не входят в редизайн.",
  });
};
