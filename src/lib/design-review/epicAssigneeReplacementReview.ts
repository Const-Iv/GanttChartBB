import { buildDesignReviewImplementationPrompt } from "./implementationPrompt";

export type EpicReplacementReviewOption = {
  id: string;
  title: string;
  summary: string;
  tradeoff: string;
  recommended?: boolean;
};

export type EpicReplacementReviewItem = {
  id: string;
  title: string;
  current: string;
  source: string;
  scope: string;
  options: EpicReplacementReviewOption[];
};

export type EpicReplacementReviewSelection = {
  enabledItemIds: string[];
  optionByItemId: Record<string, string>;
  commentByItemId: Record<string, string>;
};

export const EPIC_REPLACEMENT_REVIEW_STORAGE_KEY = "ganttbb:design-review:epic-assignee-replacement:v1";

export const epicReplacementReviewItems: EpicReplacementReviewItem[] = [
  {
    id: "entry-point",
    title: "Где запускать замену",
    current: "В drawer родительского эпика есть действия «Добавить подзадачу» и «Дублировать эпик…». Массовой замены сотрудника нет.",
    source: "runtime /gant/p/codex-demo-budget-playground-20260423/ и src/app/page.tsx: блок «Действия» parent-эпика",
    scope: "Только drawer родительского эпика; строки задач, toolbar и drawer обычной задачи не меняются.",
    options: [
      {
        id: "drawer-action",
        title: "Отдельное действие в блоке «Действия»",
        summary: "Добавить «Заменить сотрудника…» рядом с дублированием и коротко объяснить, что перед применением будет preview.",
        tradeoff: "Drawer станет на одну строку длиннее, зато действие находится в контексте выбранного эпика и не перегружает общий toolbar.",
        recommended: true,
      },
      {
        id: "employees-link",
        title: "Ссылка внутри блока «Сотрудники»",
        summary: "Показать «Заменить в задачах эпика…» непосредственно под текущими сотрудниками parent-эпика.",
        tradeoff: "Связь с людьми заметнее, но управляющее действие смешивается с информационным списком сотрудников.",
      },
    ],
  },
  {
    id: "preview-flow",
    title: "Как показать объём и исключения до применения",
    current: "Сотрудник меняется отдельно в каждой задаче. Existing bulk mapping есть только при дублировании эпика и не показывает защищённый факт, done и конфликты target.",
    source: "src/app/_components/EpicCreationDialog.tsx: bulk mapping; локальная БД: 124 эпика с фактом и 63 с несколькими исполнителями",
    scope: "Один выбранный эпик, source и target; preview не меняет данные до явного подтверждения.",
    options: [
      {
        id: "full-preview",
        title: "Один modal с итогами и списком причин",
        summary: "В одном экране выбрать source/target, увидеть счётчики «Будет изменено / Пропущено / Конфликт» и раскрываемый список задач с причинами.",
        tradeoff: "Modal содержательнее, но пользователь видит весь безопасный scope до необратимого шага и не должен переходить между экранами.",
        recommended: true,
      },
      {
        id: "two-step-preview",
        title: "Два шага: выбор → проверка",
        summary: "Сначала выбрать source/target, затем перейти на отдельный шаг с итогами, причинами и подтверждением.",
        tradeoff: "Первый экран проще, но сравнивать выбор с результатом сложнее и требуется дополнительный переход назад.",
      },
    ],
  },
  {
    id: "result-undo",
    title: "Где показать результат и отмену",
    current: "Массовой операции нет, поэтому нет общего результата, причин пропуска и немедленной Undo для последней замены.",
    source: "утверждённый product plan plans/2026-08-04-1617-epic-assignee-replacement.md; текущий runtime drawer",
    scope: "Только последняя успешная замена в текущем эпике; Undo недоступна после несовместимого изменения данных.",
    options: [
      {
        id: "modal-result",
        title: "Результат остаётся в modal",
        summary: "После применения заменить preview на точный итог, список пропусков и кнопку «Отменить замену», затем закрывать modal вручную.",
        tradeoff: "Результат нельзя пропустить, но modal остаётся открытым до решения пользователя.",
        recommended: true,
      },
      {
        id: "gantt-banner",
        title: "Закрыть modal и показать banner над Gantt",
        summary: "Вернуться к диаграмме и показать компактный итог с «Отменить» под toolbar.",
        tradeoff: "Изменения сразу видны на диаграмме, но banner занимает постоянное место и может конкурировать с другими статусами проекта.",
      },
    ],
  },
];

export const createDefaultEpicReplacementReviewSelection = (): EpicReplacementReviewSelection => ({
  enabledItemIds: [],
  optionByItemId: Object.fromEntries(
    epicReplacementReviewItems.map((item) => [item.id, item.options.find((option) => option.recommended)?.id ?? item.options[0].id]),
  ),
  commentByItemId: {},
});

export const normalizeEpicReplacementReviewSelection = (candidate: unknown): EpicReplacementReviewSelection => {
  const fallback = createDefaultEpicReplacementReviewSelection();
  if (!candidate || typeof candidate !== "object") return fallback;
  const value = candidate as Partial<EpicReplacementReviewSelection>;
  const validIds = new Set(epicReplacementReviewItems.map((item) => item.id));
  const enabledItemIds = Array.isArray(value.enabledItemIds)
    ? value.enabledItemIds.filter((id): id is string => typeof id === "string" && validIds.has(id))
    : [];
  const optionByItemId = { ...fallback.optionByItemId };
  const commentByItemId: Record<string, string> = {};

  for (const item of epicReplacementReviewItems) {
    const optionId = value.optionByItemId?.[item.id];
    if (typeof optionId === "string" && item.options.some((option) => option.id === optionId)) optionByItemId[item.id] = optionId;
    const comment = value.commentByItemId?.[item.id];
    if (typeof comment === "string") commentByItemId[item.id] = comment;
  }

  return { enabledItemIds: [...new Set(enabledItemIds)], optionByItemId, commentByItemId };
};

export const buildEpicReplacementReviewPrompt = (selection: EpicReplacementReviewSelection): string => {
  const normalized = normalizeEpicReplacementReviewSelection(selection);
  const enabled = new Set(normalized.enabledItemIds);
  const selectedItems = epicReplacementReviewItems.filter((item) => enabled.has(item.id));
  if (selectedItems.length === 0) return "По design-review пока не выбрано ни одного решения.";

  return buildDesignReviewImplementationPrompt({
    goal: "Реализовать утверждённую массовую замену сотрудника в безопасных назначениях задач выбранного эпика согласно product plan `plans/2026-08-04-1617-epic-assignee-replacement.md`.",
    reviewRoute: "/gant/design-review/epic-assignee-replacement/",
    decisions: selectedItems.map((item) => {
      const option = item.options.find((candidate) => candidate.id === normalized.optionByItemId[item.id]) ?? item.options[0];
      return {
        title: item.title,
        optionTitle: option.title,
        summary: option.summary,
        source: item.source,
        ownerComment: normalized.commentByItemId[item.id],
      };
    }),
    additionalBoundary: "Product scope уже утверждён: done, факт/Time Doctor provenance и target-конфликты явно пропускаются; не меняй эту политику без нового product approval.",
  });
};
