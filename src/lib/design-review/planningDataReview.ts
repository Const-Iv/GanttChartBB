import { buildDesignReviewImplementationPrompt } from "./implementationPrompt";
import evidence from "./planningDataReviewEvidence.json";

export const planningDataReviewStorageKey = "ganttbb:planning-data-review:20261007:v1";
export const planningDataReviewRoute = "/gant/design-review/planning-data-clarity/";
export const planningDataDecisions = [
  {
    id: "issue-priority",
    title: "Показывать то, что мешает расчёту",
    option: "Блокирующие вопросы первыми, история отдельно",
    summary: "Основной заголовок и счётчик поиска относятся к блокирующим вопросам. Сначала показывать все вопросы, необходимые для расчёта; исторические предупреждения завершённых задач — отдельной свёрнутой группой с количеством и объяснением. При нуле блокеров явно сообщать, что история не мешает расчёту. Остальные неблокирующие замечания не терять и не называть историей без проверки их типа. Поиск и раскрытие истории сохранять при переходе в карточку и возврате.",
    tradeoff: "История доступна после раскрытия; менеджер сначала видит работу, без которой расчёт не запустится.",
    scope: "Список вопросов, основной счётчик, поиск и пустое состояние. Правила расчёта не меняются.",
  },
  {
    id: "issue-destination",
    title: "Переход должен объяснять доступное действие",
    option: "Остаток — в редактируемое поле; история — в объяснение",
    summary: "Для missing_remaining_estimate незавершённой задачи открывать её карточку и фокусировать доступное поле «Осталось, часы». Для historical_work_profile завершённой задачи заменить приглашение исправить поле на «Посмотреть историю»: объяснить, что задача завершена, остаток равен нулю, даты и факт сохранены, менять план ради расчёта не требуется. Не снимать защиту завершённых задач и не переводить их в работу автоматически. Сохранить возвращение к списку с поиском и раскрытиями; после сохранения остатка предложить повторную проверку.",
    tradeoff: "Нужны два разных перехода вместо одного общего; зато историческое замечание не выглядит как недоступная ошибка.",
    scope: "Переход из диагностической записи в карточку и пояснение завершённой задачи; права и данные сохраняются.",
  },
] as const;

export type PlanningDataSelection = { enabled: string[]; options: Record<string, string>; comments: Record<string, string> };
export const defaultPlanningDataSelection = (): PlanningDataSelection => ({ enabled: [], options: {}, comments: {} });
export function normalizePlanningDataSelection(input: unknown): PlanningDataSelection {
  if (!input || typeof input !== "object") return defaultPlanningDataSelection();
  const candidate = input as Partial<PlanningDataSelection>;
  const ids = new Set<string>(planningDataDecisions.map(item => item.id));
  const enabled = Array.isArray(candidate.enabled) ? [...new Set(candidate.enabled.filter(id => typeof id === "string" && ids.has(id)))] : [];
  const options: Record<string, string> = {};
  const comments: Record<string, string> = {};
  for (const item of planningDataDecisions) {
    options[item.id] = "recommended";
    if (typeof candidate.comments?.[item.id] === "string") comments[item.id] = candidate.comments[item.id];
  }
  return { enabled, options, comments };
}

export function buildPlanningDataReviewPrompt(input: PlanningDataSelection) {
  const selection = normalizePlanningDataSelection(input);
  const chosen = planningDataDecisions.filter(item => selection.enabled.includes(item.id));
  if (!chosen.length) return "Выберите решения через «Взять в работу».";
  return buildDesignReviewImplementationPrompt({
    goal: "PM видит необходимые для расчёта вопросы первыми, отличает историю от ошибок и попадает в доступное поле нужной незавершённой задачи.",
    reviewRoute: planningDataReviewRoute,
    worktreeContext: "/Users/constantine.ivshin/.codex/worktrees/20261007-141551-4fc0/gantt-bb-plan",
    decisions: chosen.map(item => ({ title: item.title, optionTitle: item.option, summary: item.summary,
      ownerComment: selection.comments[item.id],
      source: `MBA RUS, project ${evidence.projectId}, revision ${evidence.revision}, ${evidence.capturedAt}; src/app/_components/PlanningDataIssues.tsx, src/lib/period-planning/dataIssueNavigation.ts, src/app/_components/TaskWorkFields.tsx; snapshot SHA-256 ${evidence.snapshotDigest}`,
    })),
    additionalBoundary: "Продуктовый план: plans/2026-10-07-1454-planning-data-clarity.md. Реализация UI и принятие исторических данных — отдельные действия. Не применять prepared-history.json, не принимать историю автоматически, не менять статусы/остатки/факт пользователя. Числа 8 и 1545 — только evidence макета, в приложении рассчитывать их из текущих данных. Перед реализацией проверить актуальность причин и защищённых полей. Browser oracle: порядок, поиск, раскрытие, переход к editable remaining и readonly history, возврат, повторная проверка, desktop/390px, keyboard, console. Тестировать ноль блокеров, только предупреждения, другие коды предупреждений и изменения данных после принятия истории.",
  });
}
