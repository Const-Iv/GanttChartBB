import { buildDesignReviewImplementationPrompt } from "./implementationPrompt";

export type UnifiedAdaptiveOptimizerReviewOption = {
  id: string;
  title: string;
  summary: string;
  benefit: string;
  tradeoff: string;
  recommended?: boolean;
};

export type UnifiedAdaptiveOptimizerReviewItem = {
  id: string;
  question: string;
  situation: string;
  problem: string;
  desiredOutcome: string;
  currentScreen: string;
  source: string;
  evidence: string;
  options: UnifiedAdaptiveOptimizerReviewOption[];
};

export type UnifiedAdaptiveOptimizerReviewSelection = {
  enabledItemIds: string[];
  optionByItemId: Record<string, string>;
  commentByItemId: Record<string, string>;
};

export const UNIFIED_ADAPTIVE_OPTIMIZER_REVIEW_STORAGE_KEY =
  "ganttbb:design-review:unified-adaptive-optimizer:20260824:v2";

export const UNIFIED_ADAPTIVE_OPTIMIZER_REVIEW_ROUTE =
  "/gant/design-review/unified-adaptive-optimizer/";

export const unifiedAdaptiveOptimizerReviewItems: UnifiedAdaptiveOptimizerReviewItem[] = [
  {
    id: "calculation-place",
    question: "Где вы будете видеть расчёт и его результат?",
    situation:
      "Вы запускаете поиск лучшего плана либо из сравнения сценариев, либо из «Планирования периода».",
    problem:
      "Сейчас это два разных по устройству экрана. Статус, результат и действия находятся в разных местах, поэтому непонятно, работает ли в обоих случаях одна и та же методика.",
    desiredOutcome:
      "Вы остаётесь в знакомом разделе GanttBB и в обоих случаях видите одинаковый порядок: что считаем, что уже получилось и что можно сделать дальше.",
    currentScreen:
      "В сценариях открывается небольшое окно «Оптимизация сценария». В планировании периода — большой экран «Проверка плана перед утверждением».",
    source:
      "src/app/page.tsx:23358-23753,31399; src/app/_components/PeriodPlanningPanel.tsx:1508; PeriodPlanningPreviewDialog.tsx:60-330",
    evidence:
      "Текущие точки входа и экраны раздельны. Согласованный план требует общий расчёт, но не требует менять привычную навигацию разделов.",
    options: [
      {
        id: "inside-current-screens",
        title: "Оставить текущие экраны и встроить в них одинаковую панель расчёта",
        summary:
          "В сценариях панель остаётся внутри нынешнего окна оптимизации. В планировании периода она появляется в верхней части нынешней проверки плана. Содержание и порядок действий одинаковые, окружение — знакомое.",
        benefit:
          "Не нужно осваивать новый раздел: сразу понятно, к какому сценарию или периоду относится расчёт.",
        tradeoff:
          "Одну панель придётся адаптировать к двум размерам экрана, но смысл и действия останутся одинаковыми.",
        recommended: true,
      },
      {
        id: "separate-workspace",
        title: "Открывать отдельный полноэкранный раздел расчёта",
        summary:
          "Из сценариев и планирования периода вы переходите на отдельный экран «Расчёт плана», где больше места для прогресса, вариантов и объяснений.",
        benefit:
          "На одном большом экране проще разместить сложный расчёт и длинную историю продолжений.",
        tradeoff:
          "Появляется ещё один раздел и дополнительный переход между расчётом и исходным экраном.",
      },
    ],
  },
  {
    id: "progress-and-pause",
    question: "Что вы увидите, пока расчёт идёт или временно остановился?",
    situation:
      "Расчёт может закончить один безопасный блок, найти улучшение и остановиться, чтобы не перегружать приложение.",
    problem:
      "Сейчас видны только общая загрузка или итоговый текст. Нельзя понять, идёт ли работа, найдено ли улучшение и продолжится ли расчёт с этого же места.",
    desiredOutcome:
      "Одной фразой понятно текущее состояние, ниже виден реальный прогресс, а рядом доступны только безопасные действия: продолжить, включить автоматическое продолжение или остановить.",
    currentScreen:
      "В окне сценария после запуска остаётся строка результата. Отдельного прогресса, паузы и продолжения нет.",
    source:
      "src/app/page.tsx:23358-23467; scenarioIterationOptimizer.ts:31,763; approved plan AC-29–AC-34, AC-43–AC-44",
    evidence:
      "Текущий интерфейс не показывает счётчики блока, накопленный прогресс, контрольную точку или продолжение того же расчёта.",
    options: [
      {
        id: "plain-status-with-progress",
        title: "Понятный статус, две полосы прогресса и действия рядом",
        summary:
          "Вверху — фраза «Расчёт остановился после улучшения». Ниже — сколько проверок закончено в текущем блоке и сколько вариантов рассмотрено всего. Кнопки «Продолжить», «Продолжать автоматически» и «Остановить» находятся здесь же.",
        benefit:
          "Состояние и следующий шаг видны сразу, без расшифровки внутренних кодов.",
        tradeoff:
          "Панель занимает больше места, зато долгий расчёт остаётся понятным и управляемым.",
        recommended: true,
      },
      {
        id: "compact-status-with-details",
        title: "Короткая строка состояния, подробности — по кнопке",
        summary:
          "На основном экране остаются одна полоса прогресса и главное действие. Все счётчики и история продолжений открываются в блоке «Как шёл расчёт».",
        benefit: "Экран выглядит спокойнее и занимает меньше места.",
        tradeoff:
          "Чтобы проверить, почему расчёт остановился, придётся раскрыть детали.",
      },
    ],
  },
  {
    id: "no-better-result",
    question: "Что показать, если система не нашла вариант лучше?",
    situation:
      "Расчёт проверил разрешённые изменения, но срок или бюджет упираются в конкретное ограничение.",
    problem:
      "Сейчас появляется общий текст вроде «главный ограничитель: Контент». Он не показывает, на чём основан вывод и куда перейти, чтобы исправить причину.",
    desiredOutcome:
      "Вы видите конкретную причину, подтверждающие факты и одно безопасное действие, которое открывает нужную настройку и не теряет уже полученный результат.",
    currentScreen:
      "В окне сценария показывается один абзац. В проверке периода риски и блокеры находятся отдельно от действий.",
    source:
      "src/app/page.tsx:23460+; PeriodPlanningDecisionCockpit.tsx:180+; approved plan diagnostics table and AC-40–AC-42",
    evidence:
      "Общего объяснения причины с доказательством и переходом к нужному управляющему элементу сейчас нет.",
    options: [
      {
        id: "reason-card-with-action",
        title: "Отдельная карточка «Почему лучше не получилось»",
        summary:
          "Карточка называет ограничение простыми словами, показывает затронутые задачи и проверенный диапазон, а затем предлагает одно действие: например, открыть загрузку команды или изменить WIP.",
        benefit:
          "Причина и следующий шаг собраны в одном месте; случайных советов и «попробуйте ещё раз» нет.",
        tradeoff:
          "Карточка занимает отдельный блок, но её можно быстро просканировать сверху вниз.",
        recommended: true,
      },
      {
        id: "highlight-inside-table",
        title: "Подсветить причину прямо в таблице задач или команды",
        summary:
          "В результате сразу открывается таблица, где проблемные строки выделены и рядом с каждой показано, что именно ограничивает план.",
        benefit:
          "Удобно, когда нужно сразу разбирать несколько конкретных задач.",
        tradeoff:
          "Общий вывод и главный следующий шаг заметны хуже, особенно на узком экране.",
      },
    ],
  },
  {
    id: "compare-results",
    question: "Как сравнивать найденные варианты и текущий план?",
    situation:
      "Расчёт может найти несколько допустимых вариантов: быстрее, дешевле или сбалансированнее.",
    problem:
      "Сейчас цель выбирается до расчёта, а результат не показывает текущий план и найденные варианты в одном понятном сравнении. Можно решить, что переключение цели запускает новый поиск.",
    desiredOutcome:
      "Текущий план всегда виден как точка сравнения. Переключатель «Срок / Бюджет / Баланс» только меняет рекомендацию, а не пересчитывает варианты.",
    currentScreen:
      "В окне сценария три большие кнопки цели находятся над запуском. В периоде сравнение срока, бюджета и команды расположено в другом формате.",
    source:
      "src/app/page.tsx:23390+; src/lib/scenarios/optimizer.ts:1184; PeriodPlanningPreviewDialog.tsx:90+; approved plan AC-9–AC-13",
    evidence:
      "Текущий план не является полноценной строкой общего списка вариантов, а режим фильтрует результат до построения сравнения.",
    options: [
      {
        id: "comparison-table",
        title: "Одна компактная таблица: текущий план и найденные варианты",
        summary:
          "Каждая строка показывает срок, бюджет, риск и главное изменение. Текущий план закреплён первым. Переключатель цели только подсвечивает рекомендуемую строку.",
        benefit:
          "Варианты сравниваются по одинаковым колонкам — так же, как другие рабочие таблицы GanttBB.",
        tradeoff:
          "На узком экране таблица превращается в вертикальные строки-карточки.",
        recommended: true,
      },
      {
        id: "result-cards",
        title: "Отдельная карточка для каждого варианта",
        summary:
          "Срок, бюджет, риски и использованные изменения собраны в больших карточках; текущий план стоит первым.",
        benefit:
          "Каждый вариант легче изучать отдельно, особенно на телефоне.",
        tradeoff:
          "Одновременное сравнение трёх и более вариантов требует прокрутки и запоминания значений.",
      },
    ],
  },
  {
    id: "draft-and-apply",
    question: "Как отличить незавершённый черновик от плана, который можно применить?",
    situation:
      "Расчёт уже нашёл допустимое улучшение, но поиск ещё не закончен. Результат полезен, однако применять его к проекту рано.",
    problem:
      "Сейчас сценарий можно скопировать, а период — утвердить, но общего ясного правила для незавершённого, устаревшего или прерванного результата нет.",
    desiredOutcome:
      "На экране прямо написано, изменится ли проект. Незавершённый результат можно сохранить и продолжить, а применение доступно только после полной повторной проверки.",
    currentScreen:
      "В сценарии внизу находится «Копировать вариант в сценарии». В периоде — «Утвердить план периода». Причины недоступности действий оформлены по-разному.",
    source:
      "src/app/page.tsx:23720+; PeriodPlanningPreviewDialog.tsx:300+; backend/src/db.js:3799; approved plan AC-24, AC-36, AC-39",
    evidence:
      "Сейчас сервер не проверяет единый финальный результат расчёта перед применением, а сохранённый черновик не содержит общей контрольной точки.",
    options: [
      {
        id: "persistent-action-bar",
        title: "Постоянная нижняя панель с объяснением каждого действия",
        summary:
          "Слева написано «Проект не изменён». Рядом доступны «Сохранить черновик» и «Продолжить расчёт». Кнопка применения остаётся на месте, но до полной проверки выключена и объясняет причину.",
        benefit:
          "Всегда видно, что безопасно сделать сейчас и почему применение пока недоступно.",
        tradeoff:
          "Нижняя панель занимает постоянное место, зато действия не прыгают между состояниями.",
        recommended: true,
      },
      {
        id: "separate-final-check",
        title: "Отдельный финальный шаг перед применением",
        summary:
          "После выбора варианта открывается короткая проверка: результат актуален, допустим и расчёт завершён. Только затем появляется применение.",
        benefit:
          "На основном экране меньше выключенных кнопок и пояснений.",
        tradeoff:
          "Появляется дополнительный шаг, а до него не сразу ясно, когда именно станет доступно применение.",
      },
    ],
  },
];

export const createDefaultUnifiedAdaptiveOptimizerReviewSelection =
  (): UnifiedAdaptiveOptimizerReviewSelection => ({
    enabledItemIds: [],
    optionByItemId: Object.fromEntries(
      unifiedAdaptiveOptimizerReviewItems.map((item) => [
        item.id,
        item.options.find((option) => option.recommended)?.id ?? item.options[0]?.id ?? "",
      ]),
    ),
    commentByItemId: Object.fromEntries(
      unifiedAdaptiveOptimizerReviewItems.map((item) => [item.id, ""]),
    ),
  });

export const normalizeUnifiedAdaptiveOptimizerReviewSelection = (
  value: unknown,
): UnifiedAdaptiveOptimizerReviewSelection => {
  const defaults = createDefaultUnifiedAdaptiveOptimizerReviewSelection();
  if (!value || typeof value !== "object") return defaults;

  const candidate = value as Partial<UnifiedAdaptiveOptimizerReviewSelection>;
  const validItemIds = new Set(unifiedAdaptiveOptimizerReviewItems.map((item) => item.id));
  const enabledItemIds = Array.isArray(candidate.enabledItemIds)
    ? [
        ...new Set(
          candidate.enabledItemIds.filter(
            (id): id is string => typeof id === "string" && validItemIds.has(id),
          ),
        ),
      ]
    : [];
  const optionByItemId = { ...defaults.optionByItemId };
  const commentByItemId = { ...defaults.commentByItemId };

  for (const item of unifiedAdaptiveOptimizerReviewItems) {
    const optionId = candidate.optionByItemId?.[item.id];
    if (typeof optionId === "string" && item.options.some((option) => option.id === optionId)) {
      optionByItemId[item.id] = optionId;
    }

    const comment = candidate.commentByItemId?.[item.id];
    if (typeof comment === "string") commentByItemId[item.id] = comment.slice(0, 2000);
  }

  return { enabledItemIds, optionByItemId, commentByItemId };
};

export const buildUnifiedAdaptiveOptimizerReviewPrompt = (
  selection: UnifiedAdaptiveOptimizerReviewSelection,
): string => {
  const normalized = normalizeUnifiedAdaptiveOptimizerReviewSelection(selection);
  const enabledItemIds = new Set(normalized.enabledItemIds);
  const selectedItems = unifiedAdaptiveOptimizerReviewItems.filter((item) =>
    enabledItemIds.has(item.id),
  );

  if (selectedItems.length === 0) return "По design-review пока не выбрано ни одного решения.";

  return buildDesignReviewImplementationPrompt({
    implementationInstruction:
      "Реализуй полностью согласованный продуктовый план «Единый адаптивный оптимизатор сценариев и периодов» и выбранные решения design-review в проекте GanttBB.",
    selectedScopeBoundary:
      "- Полный функциональный scope задаёт согласованный план `plans/2026-08-24-1113-edinyy-adaptivnyy-optimizator-planirovaniya.md`; выбранные решения фиксируют только UI и не сокращают core/API/QA scope плана. Не добавляй других UI-решений.",
    goal:
      "Довести T0–T12 согласованного плана: один protocol/evaluator/registry/checkpoint store для scenario и period, безопасный resume и Apply, доказательная диагностика, общий frontier, risk/contribution и выбранный owner-visible UI.",
    reviewRoute: UNIFIED_ADAPTIVE_OPTIMIZER_REVIEW_ROUTE,
    worktreeContext:
      "`/Users/constantine.ivshin/.codex/worktrees/20260821-111528-63a7/gantt-bb-avtoplan`, branch `codex/20260821-111528-63a7-avtoplan`",
    decisions: selectedItems.map((item) => {
      const option =
        item.options.find((candidate) => candidate.id === normalized.optionByItemId[item.id]) ??
        item.options[0];
      return {
        title: item.question,
        optionTitle: option.title,
        summary: option.summary,
        source: item.source,
        ownerComment: normalized.commentByItemId[item.id],
      };
    }),
    additionalBoundary:
      "До изменения `50/8` сними baseline/replay; сохрани fixed past и unrelated `tsconfig.json`; recheck `origin/main` drift перед T3/T10/T11; не используй CP-SAT/MILP и не выполняй merge/push/deploy/commit/cleanup.",
  });
};
