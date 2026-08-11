import { buildDesignReviewImplementationPrompt } from "./implementationPrompt";

export type PeriodPlanningPreviewFollowupOption = {
  id: string;
  title: string;
  summary: string;
  tradeoff: string;
  recommended?: boolean;
};

export type PeriodPlanningPreviewFollowupItem = {
  id: string;
  title: string;
  current: string;
  source: string;
  scope: string;
  options: PeriodPlanningPreviewFollowupOption[];
};

export type PeriodPlanningPreviewFollowupSelection = {
  enabledItemIds: string[];
  optionByItemId: Record<string, string>;
  commentByItemId: Record<string, string>;
};

export const PERIOD_PLANNING_PREVIEW_FOLLOWUP_STORAGE_KEY =
  "ganttbb:design-review:period-planning-preview-followup:v1";

export const periodPlanningPreviewFollowupItems: PeriodPlanningPreviewFollowupItem[] = [
  {
    id: "preview-height",
    title: "Как использовать свободную высоту Preview",
    current:
      "На desktop центральная область modal имеет 965 px высоты, а Decision Cockpit занимает 668 px. Реестр ограничен max-height 270 px, поэтому перед формой утверждения остаётся около 297 px пустого пространства.",
    source:
      "runtime 10.08.2026: /gant/p/project-1786000342062-hqh9h/ при viewport 1745×1226; src/app/_components/PeriodPlanningPreviewDialog.tsx; src/app/_components/PeriodPlanningDecisionCockpit.tsx",
    scope:
      "Только вертикальная компоновка Decision Cockpit и внутренний scroll реестра. Сводка, формулы, число строк и sticky-форма утверждения не меняются.",
    options: [
      {
        id: "stretch-work-area",
        title: "Рабочая область на всю высоту",
        summary:
          "Растянуть блок «Что конкретно изменится» и detail выбранной задачи до формы утверждения. Реестр получает всю доступную высоту и прокручивается внутри; пустая зона исчезает.",
        tradeoff:
          "Лучше использует большой экран и показывает больше задач сразу; нужно аккуратно сохранить внутренний scroll и reflow на narrow viewport.",
        recommended: true,
      },
      {
        id: "content-height-dialog",
        title: "Modal по высоте содержимого",
        summary:
          "Убрать растягивание центральной области: modal заканчивается сразу после cockpit, а форма утверждения идёт следом без пустого промежутка.",
        tradeoff:
          "Пустоты не будет, но на большом экране PM увидит меньше строк и чаще будет прокручивать весь modal.",
      },
    ],
  },
  {
    id: "gantt-more-row",
    title: "Что делать со строкой «Ещё» над Gantt",
    current:
      "Disclosure «Ещё» открыт по умолчанию и создаёт отдельную рамку и строку над масштабом, сворачиванием и зависимостями. Его добавили 03.08.2026 в 7b0ae57e по согласованной идее «редкие команды — в Ещё», но внутрь попали регулярно используемые controls.",
    source:
      "git 7b0ae57e (03.08.2026); src/app/page.tsx, data-testid=gantt-more-menu; runtime 10.08.2026: /gant/p/project-1786000342062-hqh9h/",
    scope:
      "Только оболочка вторичной строки Gantt. Масштаб, сворачивание, зависимости и optional «Сравнить с Preview» сохраняют поведение и состояние.",
    options: [
      {
        id: "flat-secondary-row",
        title: "Компактная строка без «Ещё»",
        summary:
          "Удалить disclosure и его пустой заголовок. Масштаб, сворачивание и переключатели остаются одной компактной рабочей строкой прямо над Gantt.",
        tradeoff:
          "Самое прямое исправление и меньше занимаемой высоты; все controls постоянно видимы на desktop.",
        recommended: true,
      },
      {
        id: "named-disclosure",
        title: "Осмысленное раскрытие «Вид и масштаб»",
        summary:
          "На широком экране показывать controls сразу, а при нехватке ширины сворачивать их под кнопку «Вид и масштаб» с явным chevron и состоянием раскрытия.",
        tradeoff:
          "Лучше адаптируется к narrow viewport, но добавляет responsive-поведение и отдельный keyboard-contract disclosure.",
      },
    ],
  },
  {
    id: "preview-exit",
    title: "Как обозначить выход из Preview",
    current:
      "В правом верхнем углу стоит «× Закрыть». Кнопка закрывает modal и возвращает focus на «Построить preview», но видимый текст не говорит, что PM вернётся к настройкам периода без применения плана.",
    source:
      "runtime 10.08.2026: /gant/p/project-1786000342062-hqh9h/; src/app/_components/PeriodPlanningPreviewDialog.tsx",
    scope:
      "Только видимый label, иконка, accessible name и placement выхода. Закрытие по Escape/overlay и сохранение draft-настроек остаются без изменений.",
    options: [
      {
        id: "return-to-settings",
        title: "Вернуться к настройкам периода",
        summary:
          "Заменить «× Закрыть» на кнопку со стрелкой «Вернуться к настройкам периода». После закрытия focus возвращается на «Построить preview», введённые ограничения сохраняются.",
        tradeoff:
          "Назначение однозначно даже при первом использовании; label длиннее и на narrow должен переноситься или сокращаться без потери accessible name.",
        recommended: true,
      },
      {
        id: "return-to-planning",
        title: "Назад к планированию",
        summary:
          "Показать короткую кнопку со стрелкой «Назад к планированию» в header Preview и сохранить пояснение в accessible name.",
        tradeoff:
          "Компактнее, но менее точно указывает, что пользователь вернётся именно к настройкам периода, а не в другой раздел.",
      },
    ],
  },
];

export const createDefaultPeriodPlanningPreviewFollowupSelection =
  (): PeriodPlanningPreviewFollowupSelection => ({
    enabledItemIds: [],
    optionByItemId: Object.fromEntries(
      periodPlanningPreviewFollowupItems.map((item) => [
        item.id,
        item.options.find((option) => option.recommended)?.id ?? item.options[0].id,
      ]),
    ),
    commentByItemId: {},
  });

export const normalizePeriodPlanningPreviewFollowupSelection = (
  candidate: unknown,
): PeriodPlanningPreviewFollowupSelection => {
  const fallback = createDefaultPeriodPlanningPreviewFollowupSelection();
  if (!candidate || typeof candidate !== "object") return fallback;

  const value = candidate as Partial<PeriodPlanningPreviewFollowupSelection>;
  const validIds = new Set(periodPlanningPreviewFollowupItems.map((item) => item.id));
  const enabledItemIds = Array.isArray(value.enabledItemIds)
    ? value.enabledItemIds.filter(
        (id): id is string => typeof id === "string" && validIds.has(id),
      )
    : [];
  const optionByItemId = { ...fallback.optionByItemId };
  const commentByItemId: Record<string, string> = {};

  for (const item of periodPlanningPreviewFollowupItems) {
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

export const buildPeriodPlanningPreviewFollowupPrompt = (
  selection: PeriodPlanningPreviewFollowupSelection,
): string => {
  const normalized = normalizePeriodPlanningPreviewFollowupSelection(selection);
  const enabled = new Set(normalized.enabledItemIds);
  const selectedItems = periodPlanningPreviewFollowupItems.filter((item) =>
    enabled.has(item.id),
  );
  if (selectedItems.length === 0) {
    return "По design-review пока не выбрано ни одного решения.";
  }

  return buildDesignReviewImplementationPrompt({
    goal:
      "Убрать лишнюю пустоту и неоднозначные controls в потоке планирования периода, не меняя расчёт, baseline или применение плана.",
    reviewRoute: "/gant/design-review/period-planning-preview-followup/",
    decisions: selectedItems.map((item) => {
      const option =
        item.options.find(
          (candidate) => candidate.id === normalized.optionByItemId[item.id],
        ) ?? item.options[0];
      return {
        title: item.title,
        optionTitle: option.title,
        summary: option.summary,
        source: `${item.source}; scope: ${item.scope}`,
        ownerComment: normalized.commentByItemId[item.id],
      };
    }),
    additionalBoundary:
      "Сохрани уже реализованный Decision Cockpit, immutable baseline, единую формулу сравнения, данные проекта и текущую бизнес-логику. Не меняй backend, API или SQLite для этих визуальных решений.",
  });
};
