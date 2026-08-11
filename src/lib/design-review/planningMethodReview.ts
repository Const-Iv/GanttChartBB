import { buildDesignReviewImplementationPrompt } from "./implementationPrompt";

export type PlanningMethodReviewOption = {
  id: string;
  title: string;
  summary: string;
  tradeoff: string;
  recommended?: boolean;
};

export type PlanningMethodReviewItem = {
  id: string;
  title: string;
  current: string;
  source: string;
  scope: string;
  options: PlanningMethodReviewOption[];
};

export type PlanningMethodReviewSelection = {
  enabledItemIds: string[];
  optionByItemId: Record<string, string>;
  commentByItemId: Record<string, string>;
};

export const PLANNING_METHOD_REVIEW_STORAGE_KEY =
  "ganttbb:design-review:planning-method:v1";

export const planningMethodReviewItems: PlanningMethodReviewItem[] = [
  {
    id: "project-wip",
    title: "Где менять WIP проекта",
    current:
      "На шаге ограничений видны бюджет и отсутствия, но утверждённый WIP проекта не показан. Поэтому невозможно отличить действующее правило потока от what-if значения Preview.",
    source:
      "runtime 11.08.2026: /gant/p/project-1786000342062-hqh9h/, task preview 3374; src/app/_components/PeriodPlanningPanel.tsx; output/playwright/period-planning-wip-causal-review-current.png",
    scope:
      "Только шаг «Ограничения» планирования периода, draft persistence и атомарный Apply/rollback. Сценарное поле WIP и общий scheduler сохраняются.",
    options: [
      {
        id: "flow-policy-card",
        title: "Карточка правила потока",
        summary:
          "Поставить WIP отдельной компактной карточкой перед бюджетом: «Текущий WIP: 5», числовое поле «Проверить WIP», состояние «5 → 6», кнопка «Вернуть WIP 5» и пояснение, что 6 сохранится только вместе с утверждённым планом.",
        tradeoff:
          "Добавляет один заметный блок в длинную форму, зато не смешивает WIP с деньгами или отсутствиями и ясно показывает lifecycle.",
        recommended: true,
      },
      {
        id: "inline-freeze-row",
        title: "Строка рядом с фиксацией",
        summary:
          "Показать текущий и проверяемый WIP в одной строке под режимом фиксации, с числовым полем и reset-ссылкой.",
        tradeoff:
          "Экономит вертикальное место, но два разных правила — граница прошлого и WIP потока — визуально смешиваются.",
      },
    ],
  },
  {
    id: "causal-summary",
    title: "Как показать причину большого каскада",
    current:
      "Preview показывает итоговый дедлайн, бюджет, объём изменений и первое диагностическое сообщение, но не отделяет общую переукладку хвоста от вклада отпуска, WIP и budget rows.",
    source:
      "runtime 11.08.2026: существующий decision cockpit; src/lib/period-planning/calculatePeriodPlanPreview.ts; src/app/_components/PeriodPlanningDecisionCockpit.tsx",
    scope:
      "Первый экран Preview и раскрываемая causal-детализация. Реестр задач и Gantt-сравнение не перестраиваются.",
    options: [
      {
        id: "summary-first-causal",
        title: "Короткий вывод + раскрытие",
        summary:
          "Сразу после baseline→proposal показать один короткий вывод, full-tail scope, главный изолированный драйвер и interaction effect. Ниже раскрывать таблицу всех входов с Δ срока и бюджета и 3–5 deadline-driving блоками.",
        tradeoff:
          "Быстро отвечает «почему», а полный аудит требует одного раскрытия.",
        recommended: true,
      },
      {
        id: "causal-table-first",
        title: "Таблица факторов сразу",
        summary:
          "Сразу показать baseline, proposal и строки всех изменённых входов: WIP, каждое отсутствие и каждую budget row; interaction — отдельной строкой.",
        tradeoff:
          "Максимально прозрачно без дополнительных действий, но первый экран становится плотнее и хуже читается на 390px.",
      },
    ],
  },
];

export const createDefaultPlanningMethodReviewSelection =
  (): PlanningMethodReviewSelection => ({
    enabledItemIds: [],
    optionByItemId: Object.fromEntries(
      planningMethodReviewItems.map((item) => [
        item.id,
        item.options.find((option) => option.recommended)?.id ?? item.options[0].id,
      ]),
    ),
    commentByItemId: {},
  });

export const normalizePlanningMethodReviewSelection = (
  candidate: unknown,
): PlanningMethodReviewSelection => {
  const fallback = createDefaultPlanningMethodReviewSelection();
  if (!candidate || typeof candidate !== "object") return fallback;
  const value = candidate as Partial<PlanningMethodReviewSelection>;
  const validIds = new Set(planningMethodReviewItems.map((item) => item.id));
  const enabledItemIds = Array.isArray(value.enabledItemIds)
    ? [...new Set(value.enabledItemIds.filter(
        (id): id is string => typeof id === "string" && validIds.has(id),
      ))]
    : [];
  const optionByItemId = { ...fallback.optionByItemId };
  const commentByItemId: Record<string, string> = {};
  planningMethodReviewItems.forEach((item) => {
    const optionId = value.optionByItemId?.[item.id];
    if (typeof optionId === "string" && item.options.some((option) => option.id === optionId)) {
      optionByItemId[item.id] = optionId;
    }
    const comment = value.commentByItemId?.[item.id];
    if (typeof comment === "string") commentByItemId[item.id] = comment;
  });
  return { enabledItemIds, optionByItemId, commentByItemId };
};

export const buildPlanningMethodReviewPrompt = (
  selection: PlanningMethodReviewSelection,
): string => {
  const normalized = normalizePlanningMethodReviewSelection(selection);
  const enabled = new Set(normalized.enabledItemIds);
  const decisions = planningMethodReviewItems
    .filter((item) => enabled.has(item.id))
    .map((item) => {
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
    });
  if (decisions.length === 0) return "По design-review пока не выбрано ни одного решения.";
  return buildDesignReviewImplementationPrompt({
    goal:
      "Завершить единый WIP/TOC-контракт планирования: дать PM безопасно проверить новый WIP и за первый экран понять, почему period-входы изменили весь незавершённый хвост.",
    reviewRoute: "/gant/design-review/planning-method/",
    decisions,
    additionalBoundary:
      "Не менять подтверждённую full-tail логику: период задаёт границу фиксации и датированные входы, а не обрезает горизонт пересчёта.",
  });
};
