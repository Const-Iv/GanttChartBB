import { buildDesignReviewImplementationPrompt } from "./implementationPrompt";

export const TRACKER_RESTORE_ROUTE = "/gant/design-review/time-tracker-restore/";
export const TRACKER_RESTORE_STORAGE = "ganttbb:design-review:time-tracker-restore:20261116:v1";
export const TRACKER_RESTORE_PLAN = "plans/2026-11-16-1452-time-tracker-restore-import-flow.md";
export const TRACKER_RESTORE_WORKTREE = "/Users/constantine.ivshin/.codex/worktrees/20261111-153751-1ff3/gantt-bb-timetracker (codex/20261116-145152-02e5-timetracker)";
export const TRACKER_RESTORE_OPTION = "reuse-existing-flow" as const;
export type TrackerRestoreSelection = { optedIn: boolean; optionId: typeof TRACKER_RESTORE_OPTION; comment: string };
export const defaultTrackerRestoreSelection = (): TrackerRestoreSelection => ({ optedIn: false, optionId: TRACKER_RESTORE_OPTION, comment: "" });

export function normalizeTrackerRestoreSelection(value: unknown): TrackerRestoreSelection {
  if (!value || typeof value !== "object") return defaultTrackerRestoreSelection();
  const candidate = value as Partial<TrackerRestoreSelection>;
  return {
    optedIn: candidate.optedIn === true && candidate.optionId === TRACKER_RESTORE_OPTION,
    optionId: TRACKER_RESTORE_OPTION,
    comment: typeof candidate.comment === "string" ? candidate.comment : "",
  };
}

export function buildTrackerRestorePrompt(value: TrackerRestoreSelection): string {
  const selection = normalizeTrackerRestoreSelection(value);
  if (!selection.optedIn) return "Выберите вариант и включите «Взять в работу».";
  return buildDesignReviewImplementationPrompt({
    goal: `Восстанови прежний пользовательский сценарий импорта Time Doctor для Time Tracker по ${TRACKER_RESTORE_PLAN}. Сохрани экраны, оформление, действия и последовательность; замени только необходимое для нового источника данных.`,
    reviewRoute: TRACKER_RESTORE_ROUTE,
    worktreeContext: TRACKER_RESTORE_WORKTREE,
    decisions: [{
      title: "Прежний импорт с новым источником",
      optionTitle: "Переиспользовать существующий сценарий Time Doctor",
      summary: "Верни компактное подключение, прежний поиск проектов с видимыми подсказками и управлением мышью/клавиатурой, календари с согласованием дат, прежнюю таблицу решений, проверку задач, сотрудников, ставок и завершённых задач, обзор влияния на часы/стоимость и явное сохранение. Используй существующие экраны и расчётные представления, а не новый похожий интерфейс. При действующем ключе не показывай инструкцию Keychain и защищённый ввод. Эти действия остаются только при первом подключении или явной замене. Восстанови прежние явные решения по объяснимым пересечениям с проверкой «было → станет»; не суммируй повтор той же записи. Сохрани Time Doctor, файловый импорт, историю и откат. Неподходящий прежний выбор проекта не должен использоваться после изменения поискового запроса.",
      source: "src/app/_components/TimeDoctorConnectDialog.tsx; TimeDoctorImportDecisionTable.tsx; TimeDoctorTargetCandidatePicker.tsx; TimeDoctorEffectSummaryPanel.tsx; TimeDoctorProgressForecastPanel.tsx; src/app/page.tsx. Текущий TimeTrackerConnectDialog.tsx и рабочее окно https://vibe.bbooster.io/gant/p/project-1786598620741-ib2dd/ проверены 16.11.2026: запрос MBA даёт MBA, MBA Rus, mini MBA Uzbekistan, Куратор EMBA, но сохраняет посторонний выбранный проект. Эталон в просмотре — непосредственно существующий компонент TimeDoctorConnectDialog; данные списка взяты из наблюдавшегося рабочего окна, сетевые действия отключены.",
      ownerComment: selection.comment,
    }],
    selectedScopeBoundary: "- Разрешены минимальные изменения UI и обработки импорта, необходимые для восстановления прежнего сценария с независимым источником Time Tracker; новый дизайн, новые зависимости и общий рефакторинг не входят в задачу.",
    additionalBoundary: "Ключ остаётся в Keychain; секрет не читать, не печатать и не сохранять в странице/SQLite. Не маскировать Time Tracker под Time Doctor. Сохранить точные секунды, часовой пояс компании, полные страницы, сверку counted_seconds, повторы, исправления, удаления собственных записей и защиту устаревшего снимка. Предел 93 дня сначала проверить: он задан текущим кодом, а не доказан как запрет внешнего API. Если точное прежнее действие невозможно без потери происхождения/отката, сначала показать владельцу конкретный пример, причину и варианты; не заменять возможность молча блокировкой. Тестировать сохранение только на изолированных QA-данных. Для затронутого горячего пути сначала выполнить требуемую проверку complexity-optimizer. Публикация, деплой, production-миграции, изменение ключей и очистка рабочей папки не разрешены этим prompt.",
  });
}
