import { buildDesignReviewImplementationPrompt } from "./implementationPrompt";

export const PROJECT_ACCESS_REVIEW_STORAGE_KEY = "ganttbb:design-review:project-access:v1";
export const PROJECT_ACCESS_REVIEW_ROUTE = "/gant/design-review/project-access/";
export const PROJECT_ACCESS_WORKTREE = "/Users/constantine.ivshin/.codex/worktrees/20261104-101255-430d/gantt-bb-dostupy";
export const PROJECT_ACCESS_PLAN = "plans/2026-11-04-1128-kira-project-viewer.md";

export const projectAccessReviewItems = [
  {
    id: "navigation",
    title: "Недоступные разделы остаются видимыми",
    current: "После входа активны все шесть разделов; ограничений по сотруднику нет.",
    source: "src/app/page.tsx: mainTabs; runtime 04.11.2026, локальный проект «Разработка нового ББ».",
    scope: "Навигация внутри проекта и объяснение неактивного состояния. Список чужих проектов не раскрывается.",
    optionId: "dimmed-with-explanation",
    optionTitle: "Затемнённые вкладки с объяснением",
    summary: "Оставить все названия разделов. Разрешённые разделы активны; остальные затемнены, помечены замком и недоступны для перехода. При фокусе или попытке активации объяснять отсутствие доступа без загрузки содержимого.",
    tradeoff: "Навигация остаётся знакомой, но занимает прежнее место. На узком экране использовать доступную прокрутку внутри панели без горизонтального переполнения страницы.",
  },
  {
    id: "mode",
    title: "Просмотр и редактирование в назначенных границах",
    current: "Одинаковые элементы редактирования, сохранения и загрузки показаны каждому вошедшему пользователю.",
    source: "src/app/page.tsx: mainTabs, autosave, task editor; backend/src/auth.js: requireSession.",
    scope: "Действия проекта, редактирование задач, параметры просмотра и режим, назначаемый владельцем через агента.",
    optionId: "read-only-controls",
    optionTitle: "Отметка режима и только разрешённые действия",
    summary: "Показывать текущий режим. В «Просмотре» оставить фильтры, масштаб, раскрытие и чтение задач, скрыть действия записи и отключить автосохранение общего плана. В «Редактировании» разрешить только действия назначенных разделов. Сотрудник не переключает свои права; владелец назначает режим через агента без нового экрана.",
    tradeoff: "Панель действий зависит от прав. Просмотр остаётся интерактивным, но без редактирования задач и записи общего проекта; личные параметры просмотра сохраняются локально под аккаунтом.",
  },
  {
    id: "denial",
    title: "Понятное сообщение при отсутствии доступа",
    current: "Отдельной проверки проектных прав и соответствующего экрана отказа в текущей схеме нет.",
    source: "backend/src/index.js: mountProtectedApi; backend/src/routes/projects.js; src/lib/api.ts: AuthSession.",
    scope: "Прямая ссылка на запрещённый проект или раздел, отказ в записи и возврат в доступную область.",
    optionId: "contextual-denial",
    optionTitle: "Причина ограничения и возврат",
    summary: "Для чужого проекта показывать «У вас нет доступа к этому проекту. Обратитесь к администратору» без его названия. Для раздела — «У вас нет доступа к этому разделу. Обратитесь к администратору». При запрете записи — «У вас доступ только для просмотра. Для внесения изменений обратитесь к администратору». Дать возврат к доступному проекту/разделу, сохраняя ограничения на сервере.",
    tradeoff: "Вместо пустого экрана появляется явный отказ. Кнопка возврата не отправляет запрос администратору и не повышает права.",
  },
] as const;

export type ProjectAccessReviewItemId = typeof projectAccessReviewItems[number]["id"];
export type ProjectAccessReviewSelection = {
  enabledItemIds: ProjectAccessReviewItemId[];
  optionByItemId: Record<string, string>;
  commentByItemId: Record<string, string>;
};

export const createDefaultProjectAccessReviewSelection = (): ProjectAccessReviewSelection => ({
  enabledItemIds: [],
  optionByItemId: Object.fromEntries(projectAccessReviewItems.map(item => [item.id, item.optionId])),
  commentByItemId: {},
});

export const normalizeProjectAccessReviewSelection = (value: unknown): ProjectAccessReviewSelection => {
  const result = createDefaultProjectAccessReviewSelection();
  if (!value || typeof value !== "object" || Array.isArray(value)) return result;
  const candidate = value as Partial<ProjectAccessReviewSelection>;
  for (const item of projectAccessReviewItems) {
    const validOption = candidate.optionByItemId?.[item.id] === item.optionId;
    if (validOption && Array.isArray(candidate.enabledItemIds) && candidate.enabledItemIds.includes(item.id)) {
      result.enabledItemIds.push(item.id);
    }
    const comment = candidate.commentByItemId?.[item.id];
    if (typeof comment === "string") result.commentByItemId[item.id] = comment;
  }
  return result;
};

export const buildProjectAccessReviewPrompt = (value: ProjectAccessReviewSelection): string => {
  const selection = normalizeProjectAccessReviewSelection(value);
  const selected = projectAccessReviewItems.filter(item => selection.enabledItemIds.includes(item.id));
  if (selected.length === 0) return "Отметьте «Взять в работу» хотя бы у одного решения. Разрешение на реализацию пока не сформировано.";
  return buildDesignReviewImplementationPrompt({
    reviewRoute: PROJECT_ACCESS_REVIEW_ROUTE,
    worktreeContext: PROJECT_ACCESS_WORKTREE,
    goal: `Реализовать выбранные решения в рамках согласованного ${PROJECT_ACCESS_PLAN}. Кира Осипова, osipova.usa@bbooster.io: только просмотр проекта project-1792577012499-64wt5 «Разработка нового ББ Ст.2», разделов «Гант» и «Таймлайн», включая отображаемые там финансы. Владелец назначает «Просмотр» / «Редактирование» через агента без нового экрана; режим не расширяет список проектов и разделов.`,
    decisions: selected.map(item => ({
      title: item.title,
      optionTitle: item.optionTitle,
      summary: item.summary,
      source: item.source,
      ownerComment: selection.commentByItemId[item.id]?.trim()
        ? `Цитата; не расширяет scope: ${JSON.stringify(selection.commentByItemId[item.id])}`
        : undefined,
    })),
    additionalBoundary: `Серверная защита обязательна по согласованному ${PROJECT_ACCESS_PLAN}: разрешённый проект, разделы, поля и операции; оба префикса /api/* и /gant/api/*; неизвестные права не дают доступ. Не выдавай Кире редактирование, не создавай production-аккаунт до проверки защиты, не меняй существующие пароли и секреты. Production activation требует отдельного разрешения. Текущий runtime review использует изолированную локальную копию «Разработка нового ББ», а не production Ст.2; перед реализацией сверить этот source/runtime и целевой ID.`,
  });
};
