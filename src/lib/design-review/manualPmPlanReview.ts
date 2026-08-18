import { buildDesignReviewImplementationPrompt } from "./implementationPrompt";

export type ManualPmPlanReviewOption = {
  id: string;
  title: string;
  summary: string;
  tradeoff: string;
  recommended?: boolean;
};

export type ManualPmPlanReviewItem = {
  id: string;
  title: string;
  current: string;
  source: string;
  scope: string;
  options: ManualPmPlanReviewOption[];
};

export type ManualPmPlanReviewSelection = {
  enabledItemIds: string[];
  optionByItemId: Record<string, string>;
  commentByItemId: Record<string, string>;
};

export const MANUAL_PM_PLAN_REVIEW_STORAGE_KEY =
  "ganttbb:design-review:manual-pm-plan:v1";

export const manualPmPlanReviewItems: ManualPmPlanReviewItem[] = [
  {
    id: "entry-action",
    title: "Где и как запускать ручную фиксацию",
    current:
      "Выбор периода расположен в начале «Планирования», автоматический Preview — внизу длинной формы, а ручная PM-версия создаётся ещё ниже отдельным черновиком и требует двух последующих действий.",
    source:
      "runtime 18.08.2026: MBA RUS, /gant/p/project-1785321373650-1145a/; src/app/_components/PeriodPlanningPanel.tsx; src/app/_components/PmPlanGovernancePanel.tsx",
    scope:
      "Точка входа и формулировка действия. WIP, бюджет и отсутствия остаются в общей форме и становятся обязательными входами проверки ручного плана; автоматический Preview и история версий не меняются.",
    options: [
      {
        id: "period-shortcut",
        title: "Действие у выбранного периода",
        summary:
          "Показать справа в блоке периода отдельную вторичную кнопку «Зафиксировать ручной план». Она запускает проверку до того, как PM заполнит расположенные ниже WIP, бюджет и отсутствия.",
        tradeoff:
          "Кнопка заметна сразу, но создаёт преждевременный путь: ограничения ещё не заполнены, поэтому проверка либо неполная, либо вынуждена возвращать PM вниз формы.",
      },
      {
        id: "planning-method",
        title: "Переключатель «Ручной / Автоматический»",
        summary:
          "Над периодом выбрать способ планирования. Оба режима используют один период и одни ограничения, но показывают разные завершающие действия.",
        tradeoff:
          "Ясно разделяет способы, но сильнее перестраивает существующий экран и добавляет режим там, где достаточно двух разных действий над одними данными.",
      },
      {
        id: "bottom-action",
        title: "Два действия внизу формы",
        summary:
          "Оставить выбор периода без изменений. После WIP, бюджета и отсутствий рядом с «Построить preview» добавить «Зафиксировать ручной план»: оба действия используют выбранный период и введённые ограничения.",
        tradeoff:
          "PM доходит до действия только после заполнения формы, зато ручной план нельзя случайно зафиксировать без проверки отпусков, больничных, WIP и заданного бюджета.",
        recommended: true,
      },
    ],
  },
  {
    id: "confirmation-density",
    title: "Как проверить план перед неизменяемой фиксацией",
    current:
      "Текущий lifecycle показывает в карточке версии только общее число задач и часов, а утверждение и назначение основной версии запрашивают причину отдельными шагами. Сводки по сотрудникам до записи нет.",
    source:
      "src/app/_components/PmPlanGovernancePanel.tsx; backend/src/pmKpi.js; backend/src/periodPlans.js; runtime cycle ОГ 26/27 · 1.1: 155,6 ч, 9 сотрудников",
    scope:
      "Readonly-проверка до записи. Она не предлагает заново выбирать или подтверждать период и даты: использует значения формы, показывает блокеры и не даёт записать конфликтный план.",
    options: [
      {
        id: "compact-summary",
        title: "Короткая сводка + сотрудники",
        summary:
          "Не повторять выбор периода и дат. Сначала показать статус готовности, блокеры по отсутствиям и бюджету и предупреждения WIP; затем четыре показателя и таблицу «сотрудник / задачи / часы». При блокерах фиксация недоступна.",
        tradeoff:
          "Причина остановки считывается быстро, но полный список задач открывается дополнительным раскрытием. После исправления блокеров та же сводка даёт одно действие фиксации.",
        recommended: true,
      },
      {
        id: "full-register",
        title: "Полный реестр задач",
        summary:
          "Сначала показать блокеры и итог по сотрудникам, затем сразу вывести каждую задачу, исполнителя, даты, часы и конфликтующее ограничение.",
        tradeoff:
          "Максимальная проверяемость на одном экране, но десятки и сотни строк затруднят быстрое подтверждение.",
      },
      {
        id: "two-step-check",
        title: "Двухшаговая проверка",
        summary:
          "Шаг 1 — блокеры, предупреждения и сотрудники; шаг 2 — задачи с конфликтующими ограничениями. Период и даты повторно не выбираются.",
        tradeoff:
          "Снижает риск пропустить детали, но добавляет обязательный шаг к временному простому сценарию.",
      },
    ],
  },
  {
    id: "period-coverage",
    title: "Какие периоды поддержать в ручном плане и KPI",
    current:
      "Планирование предлагает неделю, цикл, квартал и произвольные даты; KPI — проект, неделю, цикл и квартал; год есть в отчётном календаре, но не проходит сквозь эти два интерфейса.",
    source:
      "src/app/_components/PeriodPlanningPanel.tsx; src/app/_components/PmKpiPanel.tsx; src/lib/types.ts; backend/src/db.js",
    scope:
      "Только ручная фиксация и чтение KPI. Автоматический replan сохраняет текущий набор периодов и алгоритм.",
    options: [
      {
        id: "all-owner-scopes",
        title: "Неделя, цикл, квартал, год и свои даты",
        summary:
          "Сделать ручной lifecycle сквозным для всех пяти запросившихся scope. Для года и произвольного диапазона использовать точные даты и устойчивый scope key; автоматический планировщик не расширять.",
        tradeoff:
          "Полностью покрывает управленческий сценарий, но требует синхронно расширить типы, API, хранилище и KPI fixtures.",
        recommended: true,
      },
      {
        id: "current-planning-scopes",
        title: "Неделя, цикл, квартал и свои даты",
        summary:
          "Запустить ручной путь на уже доступных в планировании scope, а год добавить отдельной задачей после проверки первых KPI-периодов.",
        tradeoff:
          "Меньше первый diff, но год останется несогласованным исключением и исходный запрос будет покрыт не полностью.",
      },
    ],
  },
];

export const createDefaultManualPmPlanReviewSelection =
  (): ManualPmPlanReviewSelection => ({
    enabledItemIds: [],
    optionByItemId: Object.fromEntries(
      manualPmPlanReviewItems.map((item) => [
        item.id,
        item.options.find((option) => option.recommended)?.id ?? item.options[0].id,
      ]),
    ),
    commentByItemId: {},
  });

export const normalizeManualPmPlanReviewSelection = (
  candidate: unknown,
): ManualPmPlanReviewSelection => {
  const fallback = createDefaultManualPmPlanReviewSelection();
  if (!candidate || typeof candidate !== "object") return fallback;

  const value = candidate as Partial<ManualPmPlanReviewSelection>;
  const validIds = new Set(manualPmPlanReviewItems.map((item) => item.id));
  const enabledItemIds = Array.isArray(value.enabledItemIds)
    ? value.enabledItemIds.filter(
        (id): id is string => typeof id === "string" && validIds.has(id),
      )
    : [];
  const optionByItemId = { ...fallback.optionByItemId };
  const commentByItemId: Record<string, string> = {};

  for (const item of manualPmPlanReviewItems) {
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

export const buildManualPmPlanReviewPrompt = (
  selection: ManualPmPlanReviewSelection,
): string => {
  const normalized = normalizeManualPmPlanReviewSelection(selection);
  const enabled = new Set(normalized.enabledItemIds);
  const selectedItems = manualPmPlanReviewItems.filter((item) =>
    enabled.has(item.id),
  );

  if (selectedItems.length === 0) {
    return "По design-review пока не выбрано ни одного решения.";
  }

  return buildDesignReviewImplementationPrompt({
    goal:
      "Дать project-менеджеру простой ручной путь к рабочему KPI: выбрать период, заполнить WIP, отсутствия и при необходимости бюджет, проверить сохранённое состояние Gantt на конфликты и одним подтверждением зафиксировать валидный план как неизменяемую утверждённую основную версию.",
    reviewRoute: "/gant/design-review/manual-pm-plan/",
    worktreeContext:
      "/Users/constantine.ivshin/.codex/worktrees/20260818-091745-2613/gantt-bb-plan-kpi",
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
      "Источник продуктового scope: `plans/2026-08-18-0931-ruchnaya-fiksatsiya-plana-kpi.md`. Зафиксированные требования владельца: не добавляй повторный выбор или отдельное подтверждение периода/дат — используй уже выбранные значения формы; ручная фиксация обязана учитывать введённые PM отпуска и больничные, WIP и бюджет, если лимит задан; конфликт задачи с отсутствием или превышение бюджета являются блокерами и запрещают запись до исправления. Ручной и автоматический способы должны сходиться в одном immutable `pm_plan_versions` lifecycle; не создавай отдельную сущность или формулу KPI. До записи используй только сохранённую серверную ревизию, а создание approved/correct версии сделай атомарным и идемпотентным. Backend/API/SQLite можно менять только в объёме, необходимом для выбранного ручного lifecycle; формулы KPI, автоматический replan и исторический fact ledger не меняй.",
  });
};
