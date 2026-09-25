import { buildDesignReviewImplementationPrompt } from "./implementationPrompt";

export const explanationReviewRoute = "/gant/design-review/planning-explanations/";
export const explanationReviewStorageKey = "ganttbb:review:planning-explanations:20260903:v1";
export const explanationPlanPath = "plans/2026-09-03-0920-planning-explanations.md";

export const explanationEvidence = {
  runId: "planning-demo-explanations",
  capturedAt: "2026-09-03",
  currentFinish: "09.10.2026",
  currentCost: 20546.39,
  nextCost: 21051.32,
  extraHours: 51.14,
  changedCostTasks: 39,
  budgetLimit: 850,
  budgetDelayedTasks: 9,
};

export const explanationCandidates = [
  { id: "baseline", title: "Текущий план на момент расчёта", finish: "09.10.2026", days: 0, wip: null },
  { id: "period-current-policy", title: "План по выбранным ограничениям", finish: "20.10.2026", days: 11, wip: 10 },
  { id: "period-wip-1", title: "План с WIP 1", finish: "19.10.2026", days: 10, wip: 1 },
  { id: "period-wip-2", title: "План с WIP 2", finish: "20.10.2026", days: 11, wip: 2 },
  { id: "period-wip-3", title: "План с WIP 3", finish: "20.10.2026", days: 11, wip: 3 },
  { id: "period-wip-4", title: "План с WIP 4", finish: "19.10.2026", days: 10, wip: 4 },
  { id: "period-wip-5", title: "План с WIP 5", finish: "16.10.2026", days: 7, wip: 5 },
  { id: "period-wip-6", title: "План с WIP 6", finish: "20.10.2026", days: 11, wip: 6 },
  { id: "period-wip-7", title: "План с WIP 7", finish: "21.10.2026", days: 12, wip: 7 },
  { id: "period-wip-8", title: "План с WIP 8", finish: "22.10.2026", days: 13, wip: 8 },
  { id: "period-wip-9", title: "План с WIP 9", finish: "21.10.2026", days: 12, wip: 9 },
  { id: "period-wip-11", title: "План с WIP 11", finish: "21.10.2026", days: 12, wip: 11 },
  { id: "period-wip-12", title: "План с WIP 12", finish: "20.10.2026", days: 11, wip: 12 },
  { id: "period-wip-13", title: "План с WIP 13", finish: "20.10.2026", days: 11, wip: 13 },
  { id: "period-wip-14", title: "План с WIP 14", finish: "19.10.2026", days: 10, wip: 14 },
  { id: "period-wip-15", title: "План с WIP 15", finish: "19.10.2026", days: 10, wip: 15 },
] as const;

export type ExplanationReviewSelection = {
  enabled: boolean;
  option: "per-plan-explanations";
  comment: string;
};

export function normalizeExplanationSelection(value: unknown): ExplanationReviewSelection {
  const input = value && typeof value === "object" ? value as Partial<ExplanationReviewSelection> : {};
  return {
    enabled: input.enabled === true,
    option: "per-plan-explanations",
    comment: typeof input.comment === "string" ? input.comment : "",
  };
}

export function buildExplanationReviewPrompt(value: ExplanationReviewSelection): string {
  const selection = normalizeExplanationSelection(value);
  if (!selection.enabled) return "Пока не выбрано решение. Отметьте «Взять в работу».";
  return buildDesignReviewImplementationPrompt({
    goal: "В каждом варианте плана объяснять отдельно изменение срока и полной стоимости относительно исходного плана: улучшение, ухудшение, отсутствие изменений и неизвестный эффект. Руководитель понимает причины до утверждения варианта.",
    reviewRoute: explanationReviewRoute,
    worktreeContext: "/Users/constantine.ivshin/.codex/worktrees/20260821-111528-63a7/gantt-bb-avtoplan",
    decisions: [{
      title: "Причины для каждого плана",
      optionTitle: "Объяснение результата в «Подробностях»",
      summary: "Для всех вариантов в экране расчёта, включая нерекомендованные и любой WIP, показать отдельные блоки «Срок» и «Стоимость»: было → стало, изменение входа, подтверждённый механизм, измеренный вклад и затронутые работы. Для исходного плана пояснить роль базы сравнения. Показывать пользу и потери, нулевое изменение и честное «не измерено». Отделять изменение бюджета периода от полной стоимости проекта. Не называть всю разницу эффектом входов PM. Контрольные сравнения проводят на одинаковом исходном снимке и методе расчёта; совместное действие факторов и необъяснённый остаток не распределять произвольно. Экономию от WIP сравнивать с явно названным вариантом, сохраняя общий итог относительно исходного плана. При расхождении источников дат или часов обозначить проблему данных, а не выдумывать деловую причину. Уже сохранённые расчёты без причин открываются с честным указанием отсутствующих данных.",
      source: `${explanationPlanPath}; снимок экрана владельца и сохранённый run ${explanationEvidence.runId}; calculatePeriodPlanScenarioSchedule.ts присваивает source=pm всей разнице; причина роста стоимости локализована в +51,14 ч по 39 задачам; влияние ограничений на общий дедлайн в checkpoint не разложено.`,
      ownerComment: selection.comment,
    }],
    selectedScopeBoundary: "- Реализуй пояснения всех карточек, общий достоверный расчёт причин и его сохранение/восстановление. Не ограничивайся самым быстрым или самым дешёвым вариантом. Применение, ранжирование и метод построения плана сохраняют свои правила.",
    additionalBoundary: `Согласованный продуктовый план: ${explanationPlanPath}, AC-1–AC-7. В review показаны исторические данные, не текущее состояние проекта: владелец уже применил один вариант. Числа примера не зашивать в продукт. Источник срока карточки 09.10 и срок сохранённого before-снимка 24.09 расходятся; перед количественной атрибуцией обеспечить одну базу сравнения. Увеличение плановых часов не маскировать под действие бюджета/отпуска. Исправление объёма работ, правил оптимизации и данных Учебный проект требует отдельного разбора; не применять и не откатывать планы, не менять пользовательские данные, не выполнять commit/publish/deploy. Проверить положительный, отрицательный, нулевой, смешанный результат, совместные факторы, отсутствующие сведения, перезагрузку и каждый тип карточки. Контрольные расчёты не должны умножать полную стоимость перебора: переиспользовать результаты и ограничивать работу.`,
  });
}
