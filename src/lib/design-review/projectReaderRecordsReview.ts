import { buildDesignReviewImplementationPrompt } from "./implementationPrompt";
import { READER_NAVIGATION_DECISION, READER_REVIEW_BOUNDARY, READER_REVIEW_GOAL, READER_REVIEW_WORKTREE } from "./projectReaderReview";

export const RECORDS_REVIEW_ROUTE = "/gant/design-review/project-reader-records/";
export const RECORDS_REVIEW_STORAGE = "ganttbb:design-review:project-reader-records:v1";
export const RECORDS_REVIEW_OPTION = "separate-read-actions";
export const RECORDS_REVIEW_SOURCE = "src/app/page.tsx: handleEditScenario и список сценариев; src/app/_components/SavedStatesDialogController.tsx: load-state-dialog. Runtime 05.11.2026, изолированный QA-проект qa-reader-records-20261105, временные сценарий и сохранение; это не production Ст.2. Реальные экраны и тестовые данные сняты до очистки fixture.";
export type RecordsReviewSelection = { enabled: boolean; option: string; comment: string };
export const defaultRecordsSelection = (): RecordsReviewSelection => ({ enabled: false, option: RECORDS_REVIEW_OPTION, comment: "" });
export const normalizeRecordsSelection = (value: unknown): RecordsReviewSelection => {
  const result = defaultRecordsSelection();
  if (!value || typeof value !== "object" || Array.isArray(value)) return result;
  const row = value as Partial<RecordsReviewSelection>;
  result.enabled = row.enabled === true && row.option === RECORDS_REVIEW_OPTION;
  if (typeof row.comment === "string") result.comment = row.comment;
  return result;
};
export const buildRecordsReviewPrompt = (value: RecordsReviewSelection): string => {
  const selection = normalizeRecordsSelection(value);
  if (!selection.enabled) return "Отметьте «Взять в работу» для нового способа чтения записей. Решение о шести разделах уже согласовано; новый prompt без выбора не формируется.";
  return buildDesignReviewImplementationPrompt({
    reviewRoute: RECORDS_REVIEW_ROUTE,
    worktreeContext: READER_REVIEW_WORKTREE,
    goal: READER_REVIEW_GOAL,
    decisions: [READER_NAVIGATION_DECISION, {
      title: "Чтение сохранённых сценариев и версий без редактора и восстановления",
      optionTitle: "Отдельные действия просмотра; изменения остаются под замками",
      summary: "В списке существующих сценариев добавить для полного наблюдателя действие «Просмотр», открывающее сведения существующей записи только для чтения, без редактируемых полей, сохранения и запуска расчёта. «Редактировать», клонирование, применение и удаление остаются под замками. В разделе «Сценарии» добавить вход «Сохранения» в список существующих версий назначенного проекта. В этом списке доступны сведения и существующее скачивание своего сохранения; восстановление, закрепление и удаление закрыты замками. Просмотр не подменяет текущий план, не создаёт новые сущности и не сохраняет общие настройки. Сохранить прежний смысл заблокированных «Сохранить» и «Загрузить» в шапке; новых административных экранов и экспортных операций не добавлять. Наталья видит только записи своего проекта; для Киры новые входы закрыты, её права прежние.",
      source: RECORDS_REVIEW_SOURCE,
      ownerComment: selection.comment.trim() ? `Цитата; не расширяет scope: ${JSON.stringify(selection.comment)}` : undefined,
    }],
    additionalBoundary: READER_REVIEW_BOUNDARY + " Часть серверной защиты уже реализована и проверена в этой ветке: сохранить её и довести проверку всех read-only экранов. Не публиковать частичный результат и не создавать production-аккаунт до полного QA. Новое согласование касается только чтения записей; ранее присланное решение о шести вкладках не пересогласуется.",
  });
};
