import { buildDesignReviewImplementationPrompt } from "./implementationPrompt";

export type PlanningOptimizationProgressReviewOption = {
  id: string;
  title: string;
  summary: string;
  benefit: string;
  tradeoff: string;
  recommended?: boolean;
};

export type PlanningOptimizationProgressReviewItem = {
  id: string;
  title: string;
  current: string;
  source: string;
  scope: string;
  ownerApprovalNote: string;
  options: PlanningOptimizationProgressReviewOption[];
};

export type PlanningOptimizationProgressReviewSelection = {
  enabledItemIds: string[];
  optionByItemId: Record<string, string>;
  commentByItemId: Record<string, string>;
};

export const PLANNING_OPTIMIZATION_PROGRESS_REVIEW_ROUTE =
  "/gant/design-review/planning-optimization-progress/";

export const PLANNING_OPTIMIZATION_PROGRESS_REVIEW_STORAGE_KEY =
  "ganttbb:design-review:planning-optimization-progress:20260831:v2";

export const planningOptimizationProgressReviewItems: PlanningOptimizationProgressReviewItem[] = [
  {
    id: "wip-progress",
    title: "Как показывать перебор WIP и продолжение расчёта",
    current:
      "После первых восьми вариантов экран сообщает о достижении лимита блока и предлагает нажать «Продолжить». Внутренняя граница сохранения выглядит как содержательная остановка расчёта.",
    source:
      "Live run planning-demo-optimization-progress: screen showed 8 candidates; saved checkpoint later contained 16 candidates and continuationCount=1. Period adapter generates WIP up to 50 and uses candidateBlocksPerRun=8 for a normal slice.",
    scope:
      "Автоматический диапазон WIP, общий прогресс и штатное продолжение. Ручная настройка WIP выше автоматического диапазона остаётся доступной.",
    ownerApprovalNote:
      "Не подтверждено. Владелец отклонил диапазон 1–30 и предложил автоматический диапазон WIP 1–15.",
    options: [
      {
        id: "automatic-wip-1-15",
        title: "Один запуск: автоматически проверить WIP 1–15",
        summary:
          "Экран показывает только общий прогресс по WIP: например, «Проверено WIP: 8 из 15». Система сама переходит к следующему WIP. Внутренние сохранения не показываются как остановка или лимит.",
        benefit:
          "Автоматический расчёт быстрее и проверяет достаточный для работы диапазон без ручных продолжений.",
        tradeoff:
          "Автоматически не сравниваются WIP 16 и выше; их по-прежнему можно задать вручную.",
        recommended: true,
      },
    ],
  },
  {
    id: "candidate-checks",
    title: "Как объяснить проверку конфликтов и уплотнение",
    current:
      "Суммы «Попытки перестроения 8» и «Проходы уплотнения 8» выглядят как два достигнутых лимита. При этом attemptsUsed=1 может означать первую успешную проверку без фактического исправления.",
    source:
      "scenarioPageSeams runs validate/fix before compaction. Validation increments attemptsUsed before checking validity; compaction starts only for a valid schedule. Limits are 50 validation/fix iterations and 8 compaction passes per WIP candidate.",
    scope:
      "Подписи, вторичный итог и доступные подсказки. Порядок scheduler, repair/compaction limits 50/8 и формула результата не меняются.",
    ownerApprovalNote:
      "Не подтверждено. Владелец отклонил суммарные 8 проверок и 8 проходов как непонятные и запросил новую поэтапную схему.",
    options: [
      {
        id: "stages-with-exception-only-counters",
        title: "Показывать этапы, а технические счётчики — только при проблеме",
        summary:
          "Для каждого WIP система строит план, устраняет конфликты, уплотняет корректный план, сохраняет результат и переходит к следующему WIP. В обычном состоянии суммы проверок и проходов не показываются. Число и лимит появляются только тогда, когда конкретный WIP действительно упёрся в ограничение. Для уплотнения разрешено до 10 проходов на один WIP.",
        benefit:
          "Экран объясняет ход расчёта, но не заставляет разбираться во внутренних технических счётчиках.",
        tradeoff:
          "Подробное число проверок не видно в обычном состоянии; оно остаётся в диагностике и появляется при достижении лимита.",
        recommended: true,
      },
    ],
  },
  {
    id: "confirmed-limitations",
    title: "Как показывать подтверждённые ограничения плана",
    current:
      "Большая таблица открыта сразу. В текущем run строки без diagnostic evidence показывают способ пересчёта в колонке «Что ограничивает» и «Ограничение не подтверждено» в колонке действия.",
    source:
      "Current PlanningOptimizationWorkspace falls back to issue.reason and renders visibleIssueRows even without a matched diagnostic. Live owner screenshot contains only evidence-free rows; therefore the truthful current confirmed count is zero.",
    scope:
      "Начальное раскрытие, фильтрация строк и названия двух смысловых колонок. Формирование scheduler diagnostics не меняется.",
    ownerApprovalNote:
      "Не подтверждено в текущем review. Предложение сохранено без реализации.",
    options: [
      {
        id: "collapsed-confirmed-only",
        title: "Свёрнутый блок только с подтверждёнными причинами",
        summary:
          "На первом экране: «Подтверждённые ограничения — 0» и кнопка «Показать». После раскрытия при нуле: «Расчёт не нашёл подтверждённых ограничений». Если evidence есть, колонки называются «Подтверждённая причина» и «Что можно изменить».",
        benefit:
          "Большая техническая таблица не оттесняет варианты, а неподтверждённая гипотеза не выглядит фактом.",
        tradeoff:
          "Для просмотра редких диагностик нужен один дополнительный клик.",
        recommended: true,
      },
    ],
  },
];

export const createDefaultPlanningOptimizationProgressReviewSelection =
  (): PlanningOptimizationProgressReviewSelection => ({
    enabledItemIds: [],
    optionByItemId: Object.fromEntries(
      planningOptimizationProgressReviewItems.map((item) => [
        item.id,
        item.options.find((option) => option.recommended)?.id ?? item.options[0].id,
      ]),
    ),
    commentByItemId: {},
  });

export const normalizePlanningOptimizationProgressReviewSelection = (
  candidate: unknown,
): PlanningOptimizationProgressReviewSelection => {
  const fallback = createDefaultPlanningOptimizationProgressReviewSelection();
  if (!candidate || typeof candidate !== "object") return fallback;
  const value = candidate as Partial<PlanningOptimizationProgressReviewSelection>;
  const validIds = new Set(planningOptimizationProgressReviewItems.map((item) => item.id));
  const enabledItemIds = Array.isArray(value.enabledItemIds)
    ? value.enabledItemIds.filter(
        (id): id is string => typeof id === "string" && validIds.has(id),
      )
    : [];
  const optionByItemId = { ...fallback.optionByItemId };
  const commentByItemId: Record<string, string> = {};

  for (const item of planningOptimizationProgressReviewItems) {
    const optionId = value.optionByItemId?.[item.id];
    if (typeof optionId === "string" && item.options.some((option) => option.id === optionId)) {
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

export const buildPlanningOptimizationProgressReviewPrompt = (
  selection: PlanningOptimizationProgressReviewSelection,
): string => {
  const normalized = normalizePlanningOptimizationProgressReviewSelection(selection);
  const enabled = new Set(normalized.enabledItemIds);
  const selectedItems = planningOptimizationProgressReviewItems.filter((item) => enabled.has(item.id));
  if (selectedItems.length === 0) return "По design-review пока не выбрано ни одного решения.";

  return buildDesignReviewImplementationPrompt({
    goal:
      "Сделать автоматическую проверку WIP непрерывной и понятной: один запуск проверяет WIP 1–15, интерфейс показывает этапы расчёта без бессмысленных суммарных счётчиков, а неподтверждённые ограничения не перегружают первый экран.",
    reviewRoute: PLANNING_OPTIMIZATION_PROGRESS_REVIEW_ROUTE,
    worktreeContext:
      "/Users/constantine.ivshin/.codex/worktrees/20260821-111528-63a7/gantt-bb-avtoplan",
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
    selectedScopeBoundary:
      "- Реализуй только автоматический WIP 1–15, его честный progress/status, поэтапное presentation repair/compaction без штатных суммарных счётчиков и свёрнутую evidence-only диагностику. Сохрани ручной WIP >15, checkpoint/reload и partial/stale/apply safety.",
    additionalBoundary:
      "Источник продуктового scope: `plans/2026-08-31-1405-planning-optimization-progress-clarity.md`. Внутренние batches могут сохраняться, но не требуют пользовательского действия и не называются проблемой. Не показывай штатные суммы validation/compaction как показатели результата: лимит 50 проверок или 10 проходов называй только при его достижении конкретным WIP. Не меняй эти предохранители, scheduler/frontier methodology, SQLite schema или production data. attemptsUsed=1 может означать первую успешную validation без фактического repair — не называй это одним исправлением.",
  });
};
