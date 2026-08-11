import { buildDesignReviewImplementationPrompt } from "./implementationPrompt";

export type PeriodPlanningPreviewReturnOption = {
  id: string;
  title: string;
  summary: string;
  tradeoff: string;
  recommended?: boolean;
};

export type PeriodPlanningPreviewReturnItem = {
  id: string;
  title: string;
  current: string;
  source: string;
  scope: string;
  options: PeriodPlanningPreviewReturnOption[];
};

export type PeriodPlanningPreviewReturnSelection = {
  enabledItemIds: string[];
  optionByItemId: Record<string, string>;
  commentByItemId: Record<string, string>;
};

export const PERIOD_PLANNING_PREVIEW_RETURN_STORAGE_KEY =
  "ganttbb:design-review:period-planning-preview-return:v1";

export const periodPlanningPreviewReturnItems: PeriodPlanningPreviewReturnItem[] = [
  {
    id: "gantt-return",
    title: "Как вернуться из сравнения на Gantt в тот же Preview",
    current:
      "Кнопка «Открыть сравнение на Gantt» переключает вкладку и размонтирует панель планирования. На Gantt нет явного обратного действия. Возврат через вкладку «Планирование» создаёт панель заново: Preview закрыт, кнопка снова показывает «Построить preview», введённая причина утверждения потеряна.",
    source:
      "runtime 10.08.2026: /gant/p/project-1786000342062-hqh9h/; src/app/page.tsx:1945-1953,26099-26116; src/app/_components/PeriodPlanningPanel.tsx:156-176,496-509",
    scope:
      "Только навигация активной сессии Preview ↔ Gantt и восстановление её UI-контекста. Расчёт, baseline, comparison formula и apply не меняются.",
    options: [
      {
        id: "comparison-session-bar",
        title: "Панель режима сравнения",
        summary:
          "Пока Gantt открыт из Preview, над диаграммой показывается компактная строка «Сравнение с Preview · период» и кнопка «← Вернуться в Preview». Возврат открывает ровно оставленное состояние: выбранную группу и задачу, scroll, название версии и причину утверждения.",
        tradeoff:
          "Маршрут виден сразу и не смешивается с обычной навигацией. Дополнительная строка занимает немного высоты, но показывается только в активном режиме сравнения.",
        recommended: true,
      },
      {
        id: "toolbar-return",
        title: "Кнопка возврата в toolbar",
        summary:
          "Добавить компактную кнопку «← Preview» рядом с переключателем «Сравнить с Preview». Она возвращает ту же сохранённую сессию.",
        tradeoff:
          "Занимает минимум места, но слабее объясняет, что пользователь находится во временной ветке проверки плана.",
      },
      {
        id: "planning-tab-return",
        title: "Возврат через вкладку «Планирование»",
        summary:
          "При активном сравнении нажатие вкладки «Планирование» автоматически открывает сохранённый Preview вместо обычной панели.",
        tradeoff:
          "Не добавляет отдельную строку, но действие остаётся неочевидным для PM, который впервые проходит сценарий.",
      },
    ],
  },
  {
    id: "draft-lifetime",
    title: "Как сохранять процесс планирования между переходами и перезагрузкой",
    current:
      "Период, даты, бюджет, отпуска, правила фиксации, Preview и поля утверждения живут в локальном React state PeriodPlanningPanel/PreviewDialog. Переключение на Gantt размонтирует этот state, а перезагрузка страницы всегда начинает процесс заново.",
    source:
      "runtime 10.08.2026: после Preview → Gantt → Планирование кнопка возвращается к «Построить preview»; src/app/_components/PeriodPlanningPanel.tsx:143-176; src/app/page.tsx:26099-26116",
    scope:
      "Только draft-состояние планирования периода и безопасное восстановление. Не создавать утверждённую версию, не применять план и не менять backend/API/SQLite.",
    options: [
      {
        id: "project-local-draft",
        title: "Локальный черновик проекта",
        summary:
          "Хранить один версионированный черновик на проект в localStorage. Восстанавливать этапы 1–2, рассчитанный Preview, выбранную строку и scroll, название версии, причину утверждения и режим сравнения. При совпадении revision/hash возвращать точную сессию; при расхождении сохранять ввод, помечать Preview устаревшим и запрещать утверждение до пересчёта.",
        tradeoff:
          "Переживает перезагрузку без backend-изменений и не теряет работу PM. Черновик доступен только на этом устройстве и требует schema-version/validation для безопасного чтения.",
        recommended: true,
      },
      {
        id: "session-only-draft",
        title: "Черновик только до перезагрузки",
        summary:
          "Поднять state выше вкладок или не размонтировать панель: переходы Preview ↔ Gantt сохраняют всё, но reload очищает процесс.",
        tradeoff:
          "Проще и меньше сохраняемых данных, но не выполняет выбранное требование восстановления после перезагрузки.",
      },
      {
        id: "server-draft",
        title: "Серверный черновик между устройствами",
        summary:
          "Сохранять незавершённое планирование через новый backend-контракт и восстанавливать его на любом устройстве.",
        tradeoff:
          "Даёт cross-device продолжение, но существенно расширяет scope: API, SQLite, конфликты версий, права доступа и миграция.",
      },
    ],
  },
];

export const createDefaultPeriodPlanningPreviewReturnSelection =
  (): PeriodPlanningPreviewReturnSelection => ({
    enabledItemIds: [],
    optionByItemId: Object.fromEntries(
      periodPlanningPreviewReturnItems.map((item) => [
        item.id,
        item.options.find((option) => option.recommended)?.id ?? item.options[0].id,
      ]),
    ),
    commentByItemId: {},
  });

export const normalizePeriodPlanningPreviewReturnSelection = (
  candidate: unknown,
): PeriodPlanningPreviewReturnSelection => {
  const fallback = createDefaultPeriodPlanningPreviewReturnSelection();
  if (!candidate || typeof candidate !== "object") return fallback;

  const value = candidate as Partial<PeriodPlanningPreviewReturnSelection>;
  const validIds = new Set(periodPlanningPreviewReturnItems.map((item) => item.id));
  const enabledItemIds = Array.isArray(value.enabledItemIds)
    ? value.enabledItemIds.filter(
        (id): id is string => typeof id === "string" && validIds.has(id),
      )
    : [];
  const optionByItemId = { ...fallback.optionByItemId };
  const commentByItemId: Record<string, string> = {};

  for (const item of periodPlanningPreviewReturnItems) {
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

export const buildPeriodPlanningPreviewReturnPrompt = (
  selection: PeriodPlanningPreviewReturnSelection,
): string => {
  const normalized = normalizePeriodPlanningPreviewReturnSelection(selection);
  const enabled = new Set(normalized.enabledItemIds);
  const decisions = periodPlanningPreviewReturnItems.flatMap((item) => {
    if (!enabled.has(item.id)) return [];
    const option = item.options.find(
      (candidate) => candidate.id === normalized.optionByItemId[item.id],
    );
    if (!option) return [];
    return [{
      title: item.title,
      optionTitle: option.title,
      summary: option.summary,
      source: `${item.source}; scope: ${item.scope}`,
      ownerComment: normalized.commentByItemId[item.id],
    }];
  });

  if (decisions.length === 0) {
    return "По design-review пока не выбрано ни одного решения.";
  }

  return buildDesignReviewImplementationPrompt({
    goal:
      "Сделать Preview планирования периода возвратным и сохраняемым процессом: PM может уйти в сравнение на Gantt, вернуться в точное состояние Preview и продолжить работу после перезагрузки без потери введённых данных.",
    reviewRoute: "/gant/design-review/period-planning-preview-return/",
    decisions,
    additionalBoundary:
      "Сохрани immutable baseline и единую формулу сравнения; локальный черновик не является утверждённой версией. Не разрешай apply восстановленного Preview при revision/hash mismatch и не меняй backend, API или SQLite для варианта localStorage.",
  });
};
