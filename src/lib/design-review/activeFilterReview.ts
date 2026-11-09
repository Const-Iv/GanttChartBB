import { buildDesignReviewImplementationPrompt } from "./implementationPrompt";

export const ACTIVE_FILTER_ROUTE = "/gant/design-review/active-filter/";
export const ACTIVE_FILTER_STORAGE = "ganttbb:design-review:active-filter:20261109:v1";
export const ACTIVE_FILTER_WORKTREE = "/Users/constantine.ivshin/.codex/worktrees/20261109-094903-0d65/gantt-bb-filtr (codex/20261109-094903-0d65-filtr)";
export const ACTIVE_FILTER_OPTIONS = [
  { id: "filled", title: "Заполненная воронка", summary: "При активном фильтре контурная воронка становится сплошной чёрной.", tradeoff: "Самое тихое изменение; в размере 14 px его легче пропустить." },
  { id: "dot", title: "Воронка с точкой", summary: "У воронки появляется чёрная точка с белой обводкой справа сверху.", tradeoff: "Не меняет фон кнопки; точку можно принять за уведомление." },
  { id: "check", title: "Воронка с галочкой", summary: "У воронки появляется чёрная галочка справа снизу.", tradeoff: "Различима без цвета; может восприниматься как успешное действие." },
  { id: "tile", title: "Воронка на жёлтой плашке", summary: "Сплошная чёрная воронка получает жёлтую плашку только под иконкой; текст и фон кнопки остаются прежними.", tradeoff: "Самый заметный вариант; добавляет небольшой цветовой акцент в панель." },
] as const;
export type ActiveFilterOption = typeof ACTIVE_FILTER_OPTIONS[number]["id"];
export type ActiveFilterSelection = { optedIn: boolean; optionId: ActiveFilterOption; comment: string };
export const defaultActiveFilterSelection = (): ActiveFilterSelection => ({ optedIn: false, optionId: "tile", comment: "" });
export function normalizeActiveFilterSelection(value: unknown): ActiveFilterSelection {
  const defaults = defaultActiveFilterSelection();
  if (!value || typeof value !== "object") return defaults;
  const candidate = value as Partial<ActiveFilterSelection>;
  const valid = ACTIVE_FILTER_OPTIONS.some(option => option.id === candidate.optionId);
  return { optedIn: valid && candidate.optedIn === true, optionId: valid ? candidate.optionId! : defaults.optionId, comment: typeof candidate.comment === "string" ? candidate.comment : "" };
}
export function buildActiveFilterPrompt(value: ActiveFilterSelection): string {
  const selection = normalizeActiveFilterSelection(value);
  if (!selection.optedIn) return "Выберите вариант и включите «Взять в работу».";
  const option = ACTIVE_FILTER_OPTIONS.find(item => item.id === selection.optionId)!;
  return buildDesignReviewImplementationPrompt({
    goal: "Пользователь видит по иконке «Фильтр», что применено ограничение по группам, сотрудникам (включая «Без сотрудника») или скрыты завершённые задачи. Реализуй продуктовый план plans/2026-11-09-0955-active-filter-indicator.md с выбранным ниже оформлением.",
    reviewRoute: ACTIVE_FILTER_ROUTE,
    worktreeContext: ACTIVE_FILTER_WORKTREE,
    decisions: [{ title: "Индикатор применённого фильтра задач", optionTitle: option.title, summary: option.summary, source: "src/app/page.tsx: openTaskViewFilter, applyTaskViewFilter, resetTaskViewFilterDraft, taskViewFilteredTasks и три кнопки «Фильтр»; src/lib/gantt/filters.ts; src/lib/projectViewState.ts. Живой интерфейс MBA RUS 09.11.2026: скрыты завершённые, выбран не весь список сотрудников; иконка нейтральна. База 8138d657.", ownerComment: selection.comment }],
    additionalBoundary: "План и выбранный вариант согласуются отправкой этого prompt. Меняй только индикатор и его доступное описание во всех трёх местах: иерархический и плоский Гант, Таймлайн. Учитывай применённое состояние, не черновик: «Отмена» ничего не меняет, «Сбросить» снимает индикатор только после «Применить». Полный явный выбор равен отсутствию ограничения; пустой явный выбор — активное ограничение, даже при нуле результатов. Проверяй группы, сотрудников, «Без сотрудника», завершённые, комбинации, восстановление после reload; при обходе фильтров через planningDataTaskIds не показывай их как действующие. Сохрани размеры кнопки, подпись «Фильтр», порядок controls и существующее окно; не добавляй счётчики. Нужны понятная подсказка и доступное имя с состоянием, без aria-pressed для кнопки открытия окна. Не меняй расчёт или сохранение фильтров. Публикация, деплой и очистка не входят в эту команду.",
  });
}
