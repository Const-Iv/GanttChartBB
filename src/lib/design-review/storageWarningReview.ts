import { buildDesignReviewImplementationPrompt } from "./implementationPrompt";

export const STORAGE_WARNING_REVIEW_ROUTE = "/gant/design-review/storage-warning/";
export const STORAGE_WARNING_REVIEW_KEY = "ganttbb:design-review:storage-warning:20261111:v1";
export const STORAGE_WARNING_PLAN = "plans/2026-11-10-1921-low-disk-user-warning.md";
export type StorageWarningChoice = { optedIn: boolean; optionId: "dialog-copy"; comment: string };
export const defaultStorageWarningChoice = (): StorageWarningChoice => ({ optedIn: false, optionId: "dialog-copy", comment: "" });

export function normalizeStorageWarningChoice(value: unknown): StorageWarningChoice {
  if (!value || typeof value !== "object") return defaultStorageWarningChoice();
  const candidate = value as Partial<StorageWarningChoice>;
  return { optedIn: candidate.optedIn === true && candidate.optionId === "dialog-copy", optionId: "dialog-copy", comment: typeof candidate.comment === "string" ? candidate.comment : "" };
}

export function buildStorageWarningReviewPrompt(value: StorageWarningChoice): string {
  const choice = normalizeStorageWarningChoice(value);
  if (!choice.optedIn) return "Включите «Взять в работу», чтобы получить prompt для реализации.";
  return buildDesignReviewImplementationPrompt({
    goal: `Реализуй согласованный продуктовый план ${STORAGE_WARNING_PLAN}: предупреждение всем вошедшим пользователям при свободном месте строго меньше 10 000 000 000 байт, не чаще одного раза в 12 часов и максимум два за любые 24 часа на аккаунт, включая другие устройства. Сценарий и текст согласованы владельцем 11.11.2026 сообщением «реализуй».`,
    reviewRoute: STORAGE_WARNING_REVIEW_ROUTE,
    worktreeContext: "/Users/constantine.ivshin/.codex/worktrees/20261110-152133-0651/gantt-bb-seyvbag (codex/20261110-152133-0651-seyvbag). Для task-preview используй GANTTBB_LOCAL_AUTH_ENV_FILE='/Users/constantine.ivshin/!AI/Project manager Business Booster/gantt-bb/.git/codex-task-pipeline/preview/20261110-152133-0651/storage-warning-review.env'. Это отдельный приватный профиль только этого preview; credential-файлы читать без вывода и не менять.",
    decisions: [{
      title: "Предупреждение о нехватке места",
      optionTitle: "Закрываемое окно с готовым сообщением разработчикам",
      summary: "Используй существующий Dialog. Заголовок «На сервере заканчивается место». Текст: «Свободно {доступное место} ГБ. Безопасный запас — не менее 10 ГБ. Если диск заполнится, изменения могут не сохраниться. Передайте разработчикам сообщение ниже». Покажи читаемое сообщение с местом, порогом, временем и часовым поясом, безопасным адресом приложения, кодом SERVER_DISK_LOW и просьбой проверить свободное место, автоматическую очистку и резервное копирование. Кнопки «Скопировать для разработчиков» и «Закрыть». При ошибке clipboard выдели весь текст и явно предложи Cmd/Ctrl+C. Escape закрывает окно, фокус восстанавливается. Не перекрывай уже открытое окно.",
      source: "src/app/_components/AuthGate.tsx: текущая авторизованная учётная запись и роли; src/app/_components/ui/Dialog.tsx и SavedStatesDialogController.tsx: существующее оформление модальных окон; .memory-bank/server-storage-policy.md: порог и серверная защита. Review демонстрирует только изолированный пример, без реального низкого места.",
      ownerComment: choice.comment,
    }],
    additionalBoundary: "Нужны безопасные authenticated API в обеих mounts /api/* и /gant/api/* и общий сохраняемый серверный лимит на аккаунт. Не заменяй его счётчиком браузера. Проверяй параллельные запросы, 12/24-часовые границы, смену аккаунта, перезапуск, отказ проверки и заполненный диск. Считай показ только при допустимом сценарии, избегай повторного показа в другом открытом окне; при неизвестном исходе не повторяй запись слепо. Показывай только свежий достоверный замер, без округления значения ниже порога до 10 ГБ. Не раскрывай внутренние пути, другие аккаунты, credentials и данные проектов. Журнал сервера сохраняется. Сообщения никуда автоматически не отправляй, ничего не удаляй и не отключай сохранение. Удали тестовые значения и пометки макета из рабочей реализации. Публикация, production activation и cleanup не входят в эту команду. Оформи технические задачи и проверки сам; нового product approval для уже выбранного scope не требуется.",
  });
}

export const STORAGE_WARNING_EXAMPLE_REPORT = [
  "ТЕСТОВЫЙ ПРИМЕР МАКЕТА — не инцидент рабочего сервера.",
  "GanttBB: на сервере мало места.",
  "Свободно: 8,75 ГБ. Безопасный запас: 10 ГБ.",
  "Проверено: 11.11.2026, 10:00 UTC+3 (пример).",
  "Адрес приложения: локальный task preview GanttBB.",
  "Код: SERVER_DISK_LOW.",
  "Проверьте свободное место, выполнение автоматической очистки и резервного копирования. Нужно освободить место до уровня не ниже 10 ГБ.",
].join("\n");
