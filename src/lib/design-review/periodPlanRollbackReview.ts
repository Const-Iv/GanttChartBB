import { buildDesignReviewImplementationPrompt } from "./implementationPrompt";

export const periodPlanRollbackReviewRoute = "/gant/design-review/period-plan-rollback/";
export const periodPlanRollbackReviewStorageKey = "ganttbb:review:period-plan-rollback:20260903:v1";
export const periodPlanRollbackPlanPath = "plans/2026-09-03-1200-trustworthy-period-replanning.md";

export const periodPlanRollbackEvidence = {
  capturedAt: "03.09.2026",
  project: "Учебный проект",
  projectId: "project-demo",
  runId: "planning-demo-explanations",
  operationId: "period-replan-approval-demo",
  periodLabel: "Учебный год · 2.2.3",
  periodRange: "02.09.2026 — 08.09.2026",
  appliedAt: "03.09.2026, 09:16 (Киров)",
  periodBudget: "$850.00",
  appliedFinish: "19.10.2026",
  appliedProjectCost: "$21,051.32",
} as const;

export type PeriodPlanRollbackReviewSelection = {
  enabled: boolean;
  option: "last-application-rollback";
  comment: string;
};

export function normalizePeriodPlanRollbackSelection(value: unknown): PeriodPlanRollbackReviewSelection {
  const input = value && typeof value === "object" ? value as Partial<PeriodPlanRollbackReviewSelection> : {};
  return {
    enabled: input.enabled === true,
    option: "last-application-rollback",
    comment: typeof input.comment === "string" ? input.comment : "",
  };
}

export function buildPeriodPlanRollbackReviewPrompt(value: PeriodPlanRollbackReviewSelection): string {
  const selection = normalizePeriodPlanRollbackSelection(value);
  if (!selection.enabled) return "Пока не выбрано решение. Отметьте «Взять в работу».";

  return buildDesignReviewImplementationPrompt({
    reviewRoute: periodPlanRollbackReviewRoute,
    worktreeContext: "/Users/constantine.ivshin/.codex/worktrees/20260821-111528-63a7/gantt-bb-avtoplan",
    goal: "Руководитель может осознанно отменить последнее применение плана периода и вернуть состояние непосредственно перед этой операцией, сохранив более новые правки и историю обратимого импорта.",
    decisions: [{
      title: "Возврат последнего применённого плана",
      optionTitle: "«Отменить применение плана» в сообщении об успехе и последней строке истории",
      summary: "Добавь вторичную контурную кнопку «Отменить применение плана» в зелёное сообщение «Планирование обновлено» и такое же действие в строку последней активной операции истории. Обе точки входа используют одну операцию и одно окно подтверждения. Окно показывает проект, период, время применения и состав возврата: даты задач, распределение работ и ресурсов, ограничения и предыдущую утверждённую версию, если она существовала; иначе возвращается отсутствие назначенной версии. Это восстановление состояния непосредственно ДО последнего применения, а не выбор старой карточки. Покажи причину недоступности, если проект или назначенная версия изменились после применения; новые правки не затирать. Подтверждение доступно только после проверки снимка и актуальности операции. Закрытие, Escape и Tab работают, фокус возвращается к кнопке. После подтверждённого сервером возврата обнови рабочий план, статус истории и утверждённую версию; проверь результат после reload. Текст истории должен объяснять это действие без рекомендации общего save/load.",
      source: `${periodPlanRollbackPlanPath}; src/app/_components/PeriodPlanningPanel.tsx (сообщение об успехе, история); src/lib/api.ts::rollbackPeriodReplan; backend/src/routes/periodReplans.js; backend/src/db.js::rollbackPeriodReplan. Историческое evidence от ${periodPlanRollbackEvidence.capturedAt}: run ${periodPlanRollbackEvidence.runId}, операция ${periodPlanRollbackEvidence.operationId}, проект ${periodPlanRollbackEvidence.projectId}. Это не текущая проверка доступности возврата.`,
      ownerComment: selection.comment,
    }],
    selectedScopeBoundary: "- Реализуй только возврат последнего применения и его защитные проверки. Единый masterplan задаёт зависимости этого среза; это не разрешение реализовать весь masterplan, менять оптимизатор, объяснения карточек, правила расчёта или исправлять данные реального проекта.",
    additionalBoundary: `Перед реализацией прочитай ${periodPlanRollbackPlanPath} и выполни относящиеся к возврату зависимости и критерии приёмки. Используй dedicated period-replan rollback и проверенный beforeSnapshot; не подменяй его общим save/load или выбором старой сохранённой карточки. Сохрани атомарные проверки projectRevision, последней активной операции и correct assignment; отсутствие или повреждение снимка, drift проекта/назначения и недоступная предыдущая версия блокируют запись. Сохрани import history, её журнал и возможность отмены импорта: общий saveProjectState не считается доказательством безопасности восстановления; защита IMPORT_HISTORY_PROTECTED не обходится. Проверь идемпотентность повторного запроса с тем же operation ID; при неизвестном исходе сначала прочитай статус операции, не повторяй запись вслепую. Сохрани паритет /api/* и /gant/api/*. Подтверждение в UI привязано к проверенной операции и текущей ревизии; конфликт после открытия окна тоже блокирует возврат. Проверки только на изолированной QA DB: успех, отмена/повтор, reload, устаревшая ревизия, смена корректной версии, непоследняя операция, повреждённый снимок, import history и route parity. Для подтверждения результата нужны фактическое read-back и обновление UI; сетевой ответ с неизвестным исходом не показывать как успех. Исторические числа не зашивать в продукт. В снимке before дедлайн 24.09.2026 расходится с исходной карточкой 09.10.2026: не обещай дату возврата, пока источник не проверен; используй подтверждённый снимок одной операции. Выбор и копирование на review-странице ничего не запускают. Отправка этого prompt разрешает только разработку выбранного среза и изолированные QA-проверки; она не разрешает реальное применение/откат планов Учебный проект, запись пользовательских или production-данных, commit, publish, runtime activation или deploy.`,
  });
}
