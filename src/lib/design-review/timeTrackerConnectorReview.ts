import { buildDesignReviewImplementationPrompt } from "./implementationPrompt";

export const TIME_TRACKER_REVIEW_ROUTE = "/gant/design-review/time-tracker-connector/";
export const TIME_TRACKER_REVIEW_STORAGE = "ganttbb:design-review:time-tracker-connector:20261111:v1";
export const TIME_TRACKER_PLAN = "plans/2026-11-11-1845-time-tracker-connector.md";
export const TIME_TRACKER_WORKTREE = "/Users/constantine.ivshin/.codex/worktrees/20261111-153751-1ff3/gantt-bb-timetracker (codex/20261111-153751-1ff3-timetracker)";
export const TIME_TRACKER_OPTION = "separate-button" as const;
export type TimeTrackerReviewSelection = { optedIn: boolean; optionId: typeof TIME_TRACKER_OPTION; comment: string };
export const defaultTimeTrackerSelection = (): TimeTrackerReviewSelection => ({ optedIn: false, optionId: TIME_TRACKER_OPTION, comment: "" });

export function normalizeTimeTrackerSelection(value: unknown): TimeTrackerReviewSelection {
  const defaults = defaultTimeTrackerSelection();
  if (!value || typeof value !== "object") return defaults;
  const candidate = value as Partial<TimeTrackerReviewSelection>;
  return {
    optedIn: candidate.optionId === TIME_TRACKER_OPTION && candidate.optedIn === true,
    optionId: TIME_TRACKER_OPTION,
    comment: typeof candidate.comment === "string" ? candidate.comment : "",
  };
}

export function buildTimeTrackerReviewPrompt(value: TimeTrackerReviewSelection): string {
  const selection = normalizeTimeTrackerSelection(value);
  if (!selection.optedIn) return "Выберите вариант и включите «Взять в работу».";
  return buildDesignReviewImplementationPrompt({
    goal: `Реализуй продуктовый план ${TIME_TRACKER_PLAN}: независимый импорт фактических часов из Time Tracker с сохранением TimeDoctor. Отправка этого prompt согласует описанные в плане проблему, Job Stories, сценарии, границы, критерии и метрики.`,
    reviewRoute: TIME_TRACKER_REVIEW_ROUTE,
    worktreeContext: TIME_TRACKER_WORKTREE,
    decisions: [{
      title: "Отдельное подключение Time Tracker",
      optionTitle: "Кнопка рядом с TimeDoctor и независимое окно",
      summary: "На вкладке «Бюджет» после Connect TD API добавь Connect Time Tracker API в том же компактном стиле. Сохрани обе кнопки и прежний импорт TimeDoctor. Новое окно читает ключ через локальный сервис из отдельной записи macOS Keychain; до добавления ключа объясняет подготовку и не имитирует подключение. После проверки показывает реальную компанию и её часовой пояс, выбор проекта и включительного периода, затем предварительный просмотр и явное подтверждение сохранения. Начальная дата первого импорта — 11.11.2026, конечная — сегодня; старые периоды доступны. На узком экране действия переносятся на новую строку. Сохрани запрет импорта в проекте только для чтения.",
      source: "src/app/page.tsx: budget-toolbar-actions, openTimeDoctorConnect, submitTimeDoctorConnect; src/app/_components/TimeDoctorConnectDialog.tsx; src/lib/timeDoctorConnection.ts; scripts/time-doctor-companion*.mjs; https://timetracker.bbooster.io/api-docs/quickstart и встроенная OpenAPI, исследованы 11.11.2026. Реальная панель проверена на изолированном QA http://127.0.0.1:62571/gant/p/project-1794401404079-ynel7/?tab=budget (база кода 47918751); снимок output/playwright/time-tracker-current-toolbar.png. Временная QA-база очищена.",
      ownerComment: selection.comment,
    }],
    selectedScopeBoundary: "- Разрешены UI, локальный API-адаптер Time Tracker и минимальные изменения общего импорта/происхождения фактов, прямо необходимые для этого плана. Не превращай Time Tracker в TimeDoctor через ложную метку источника и не делай общий рефакторинг приложения.",
    additionalBoundary: "Секрет владелец внесёт позже в отдельную запись Keychain; не читать и не менять существующие секреты, не запрашивать ключ в чат и не сохранять его в браузере/проекте/SQLite GanttBB. До ключа честно сообщи, что реальное чтение не проверено. Сначала проверь API-контракт из актуальной документации и после появления ключа выполни чтение company/catalog/одного дня без записи. Учитывай counted_seconds, все страницы, часовой пояс компании и исключительную to; ожидающие правки не прибавляй. Повторный импорт не должен увеличивать часы; исправления/исчезновения показывай как разницу. Существующие факты TimeDoctor и ручные часы не заменяй/не суммируй молча: спорные пересечения блокируй до решения в preview. Не загружай активность, приложения или скриншоты. Локальные Origin/Host, допустимый HTTPS upstream, тайм-ауты, лимиты и скрытие секретов обязательны. При затрагивании hot path сначала выполни report-first complexity-optimizer; технические решения и декомпозиция после этого согласования принадлежат агенту. Проверь регрессии TimeDoctor, точность секунд/дат, idempotency, ошибки и отмену, сохранение/reload, desktop/390px, фокус/закрытие/console. Системная регистрация сервиса, публикация, деплой, миграции production и cleanup требуют своих отдельных gates и не разрешены этим prompt.",
  });
}
