import { buildDesignReviewImplementationPrompt } from "./implementationPrompt";

export type ScenarioDependencyPickerReviewOption = {
  id: string;
  title: string;
  summary: string;
  tradeoff: string;
  recommended?: boolean;
};

export type ScenarioDependencyPickerReviewItem = {
  id: string;
  title: string;
  current: string;
  why: string;
  scope: string;
  source: string;
  evidence: string;
  options: ScenarioDependencyPickerReviewOption[];
};

export type ScenarioDependencyPickerReviewSelection = {
  enabledItemIds: string[];
  optionByItemId: Record<string, string>;
  commentByItemId: Record<string, string>;
};

export const SCENARIO_DEPENDENCY_PICKER_REVIEW_STORAGE_KEY =
  "ganttbb:design-review:scenario-dependency-picker:20260813:v1";

export const SCENARIO_DEPENDENCY_PICKER_REVIEW_ROUTE =
  "/gant/design-review/scenario-dependency-picker/";

export const scenarioDependencyPickerReviewItems: ScenarioDependencyPickerReviewItem[] = [
  {
    id: "scenario-dependency-context",
    title: "Как выбирать предшествующую задачу в сценарии",
    current:
      "Один плоский список показывает все строки всех курсов только по названию задачи. Повторяющиеся «Перевод», «Вычитка» и «Монтаж» визуально неотличимы, а принадлежность к курсу и эпику скрыта.",
    why:
      "Зависимость влияет на весь расчёт сроков. Выбор не должен требовать помнить порядок созданных курсов или угадывать, какая из одинаковых строк относится к текущему курсу.",
    scope:
      "Только сценарное поле «Зависимость»: состав, подписи, группировка и способ выбора предшественника. Тип связи, lag, существующие зависимости, перенос сценария в проект, формулы, backend, API и данные не меняются.",
    source:
      "src/app/page.tsx:28744-28781; src/app/page.tsx:29213-29246; src/lib/types.ts:766-795; screenshot владельца 13.08.2026",
    evidence:
      "Обе ветки сценарной таблицы строят options через `scenarioLines.filter(...).map(...)` и рендерят только `label`. При этом каждая строка уже содержит `epicGroupId`, `epicGroupName`, `epicId` и `epicName`, достаточные для контекстной подписи без миграции данных.",
    options: [
      {
        id: "current-course-first-disclosure",
        title: "Текущий курс первым + «Другие курсы» по запросу",
        summary:
          "Заменить плоский select на компактный поисковый выбор. Сразу показывать задачи текущего курса, сгруппированные по эпику и в порядковом контексте. Остальные курсы держать в отдельном свёрнутом блоке «Другие курсы»; при раскрытии каждая строка получает подпись `Курс → эпик → задача`. Выбранную внешнюю зависимость всегда показывать с полным контекстом. Исключать текущую строку и варианты, создающие цикл.",
        tradeoff:
          "Лучше всего защищает от ошибочного выбора и не забирает межкурсовые зависимости. Потребуется небольшой custom listbox/combobox с полноценной клавиатурной навигацией и тестами вместо нативного select.",
        recommended: true,
      },
      {
        id: "native-optgroups",
        title: "Нативный select с группами курсов",
        summary:
          "Сохранить обычный select, но разделить пункты через optgroup по курсам, текущий курс поставить первым, а в тексте каждой задачи добавить эпик. Исключать текущую строку и варианты, создающие цикл.",
        tradeoff:
          "Самая маленькая и надёжная правка с нативной клавиатурой. Но длинный список всё равно раскрывается целиком, поиск отсутствует, а оформление optgroup зависит от браузера.",
      },
      {
        id: "two-step-course-task",
        title: "Сначала курс, затем задача",
        summary:
          "Разделить выбор на два связанных поля: `Курс` и `Задача`. По умолчанию выбирать текущий курс; второе поле показывает только его задачи с названием эпика. Исключать текущую строку и варианты, создающие цикл.",
        tradeoff:
          "Контекст всегда однозначен и реализация остаётся на нативных controls. Зато поле занимает больше ширины, а межкурсовая зависимость требует двух действий вместо одного.",
      },
    ],
  },
];

export const createDefaultScenarioDependencyPickerReviewSelection =
  (): ScenarioDependencyPickerReviewSelection => ({
    enabledItemIds: [],
    optionByItemId: Object.fromEntries(
      scenarioDependencyPickerReviewItems.map((item) => [
        item.id,
        item.options.find((option) => option.recommended)?.id ?? item.options[0]?.id ?? "",
      ]),
    ),
    commentByItemId: Object.fromEntries(
      scenarioDependencyPickerReviewItems.map((item) => [item.id, ""]),
    ),
  });

export const normalizeScenarioDependencyPickerReviewSelection = (
  value: unknown,
): ScenarioDependencyPickerReviewSelection => {
  const defaults = createDefaultScenarioDependencyPickerReviewSelection();
  if (!value || typeof value !== "object") return defaults;

  const candidate = value as Partial<ScenarioDependencyPickerReviewSelection>;
  const validItemIds = new Set(scenarioDependencyPickerReviewItems.map((item) => item.id));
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

  for (const item of scenarioDependencyPickerReviewItems) {
    const optionId = candidate.optionByItemId?.[item.id];
    if (
      typeof optionId === "string" &&
      item.options.some((option) => option.id === optionId)
    ) {
      optionByItemId[item.id] = optionId;
    }

    const comment = candidate.commentByItemId?.[item.id];
    if (typeof comment === "string") {
      commentByItemId[item.id] = comment.slice(0, 2000);
    }
  }

  return { enabledItemIds, optionByItemId, commentByItemId };
};

export const buildScenarioDependencyPickerReviewPrompt = (
  selection: ScenarioDependencyPickerReviewSelection,
): string => {
  const normalized = normalizeScenarioDependencyPickerReviewSelection(selection);
  const enabledItemIds = new Set(normalized.enabledItemIds);
  const selectedItems = scenarioDependencyPickerReviewItems.filter((item) =>
    enabledItemIds.has(item.id),
  );

  if (selectedItems.length === 0) {
    return "По design-review пока не выбрано ни одного решения.";
  }

  return buildDesignReviewImplementationPrompt({
    goal:
      "Сделать выбор предшественника в сценарии однозначным: показывать курс и эпик, отдавать приоритет текущему контексту и предотвращать случайный выбор одноимённой задачи без изменения расчётной модели.",
    reviewRoute: SCENARIO_DEPENDENCY_PICKER_REVIEW_ROUTE,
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
      "Сохрани текущие ID и уже сохранённые зависимости, типы FS/SS/FF/SF, lag и порядок строк. Не удаляй возможность межкурсовой связи. Общий helper выбора должен использоваться в обеих ветках сценарной таблицы; добавь guard от циклов и focused regression tests.",
  });
};
