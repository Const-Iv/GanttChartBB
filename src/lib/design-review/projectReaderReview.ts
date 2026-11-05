import { buildDesignReviewImplementationPrompt } from "./implementationPrompt";

export const READER_REVIEW_STORAGE_KEY = "ganttbb:design-review:project-reader:v1";
export const READER_REVIEW_ROUTE = "/gant/design-review/project-reader/";
export const READER_REVIEW_WORKTREE = "/Users/constantine.ivshin/.codex/worktrees/20261104-101255-430d/gantt-bb-dostupy";
export const READER_REVIEW_OPTION = "all-sections-read-only";
export const READER_REVIEW_PLAN = "plans/2026-11-04-2016-natalia-project-reader.md";
export const READER_REVIEW_SOURCE = "src/app/page.tsx: mainTabs и project-header-tabs; src/app/_components/ProjectAccess.tsx: LockedControl; локальный runtime 05.11.2026, 3102/4102, изолированный проект project-1771832570089-doqac «Разработка нового ББ», ограниченный QA-аккаунт только для просмотра двух разделов. Это не production Ст.2.";

export type ReaderReviewSelection = { enabled: boolean; option: string; comment: string };
export const defaultReaderSelection = (): ReaderReviewSelection => ({ enabled: false, option: READER_REVIEW_OPTION, comment: "" });
export const normalizeReaderSelection = (value: unknown): ReaderReviewSelection => {
  const result = defaultReaderSelection();
  if (!value || typeof value !== "object" || Array.isArray(value)) return result;
  const candidate = value as Partial<ReaderReviewSelection>;
  result.enabled = candidate.enabled === true && candidate.option === READER_REVIEW_OPTION;
  if (typeof candidate.comment === "string") result.comment = candidate.comment;
  return result;
};

export const READER_REVIEW_GOAL = `Завершить согласованный ${READER_REVIEW_PLAN}. Наталья Расевич, n.rasevych.bba@bbooster.io: все существующие разделы и данные только проекта project-1792577012499-64wt5 «Разработка нового ББ Ст.2», строго просмотр, включая финансы, существующие сценарии и историю. Права Киры osipova.usa@bbooster.io не менять: только просмотр Ганта и Таймлайна того же проекта.`;
export const READER_REVIEW_BOUNDARY = `Серверная защита обязательна по ${READER_REVIEW_PLAN}: чтение только назначенного проекта и принадлежащих ему объектов, полный запрет записи для Натальи, оба префикса /api/* и /gant/api/*, неизвестные операции закрыты. Нельзя просто разрешить все GET: исключить межпроектные данные и чтение с побочными записями. Секреты интеграций не выдавать. Не менять права Киры, прежних владельцев, существующие пароли и секреты. Не создавать production-аккаунт до проверки защиты. Новый deploy и production-активация требуют отдельного разрешения. Review использует изолированный локальный проект, не production Ст.2.`;
export const READER_NAVIGATION_DECISION = {
  title: "Все разделы одного проекта при строгом просмотре",
  optionTitle: "Активные вкладки и замки на действиях записи",
  summary: "Для Натальи активны Гант, Таймлайн, Каталог, Бюджет, Планирование и Аналитика. Отметка режима: «Только просмотр · весь проект». Существующие действия создания, изменения, удаления, архивирования, восстановления, импорта и применения результатов остаются видимыми под замками с объяснением. Не открывать редакторы и подтверждения записи. Поиск, фильтры, масштаб и раскрытие остаются личными действиями просмотра. Сохранение общего состояния и побочные записи при чтении запрещены. Новый экран настройки прав и переключатель своих прав не добавлять.",
  source: READER_REVIEW_SOURCE,
};

export const buildReaderReviewPrompt = (value: ReaderReviewSelection): string => {
  const selection = normalizeReaderSelection(value);
  if (!selection.enabled) return "Сначала отметьте «Взять в работу». До выбора решения prompt для реализации не формируется.";
  return buildDesignReviewImplementationPrompt({
    reviewRoute: READER_REVIEW_ROUTE,
    worktreeContext: READER_REVIEW_WORKTREE,
    goal: READER_REVIEW_GOAL,
    decisions: [{
      ...READER_NAVIGATION_DECISION,
      ownerComment: selection.comment.trim() ? `Цитата; не расширяет scope: ${JSON.stringify(selection.comment)}` : undefined,
    }],
    additionalBoundary: READER_REVIEW_BOUNDARY,
  });
};
