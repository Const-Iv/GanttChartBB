import type {
  PlanningCandidateMetrics,
  PlanningContribution,
  PlanningRiskFactor,
} from "@/lib/planning-optimization/types";

export type PlanningRiskFacts = {
  hardBlockerCount: number;
  deadlineSlackDays?: number | null;
  budgetReserve?: number | null;
  constraintLoadPercent?: number | null;
  constraintIdleHours?: number | null;
  resourceConcentrationPercent?: number | null;
  sensitivitySummary?: string | null;
};

const factor = (params: Omit<PlanningRiskFactor, "assessed">): PlanningRiskFactor => ({
  ...params,
  assessed: params.value !== null,
  explanation: params.value === null ? "Не оценено: в расчёте нет подтверждённых данных для этого фактора." : params.explanation,
});

export const buildPlanningRiskProfile = (facts: PlanningRiskFacts): PlanningRiskFactor[] => [
  factor({
    code: "hard_blockers",
    label: "Жёсткие блокеры",
    value: facts.hardBlockerCount,
    unit: "шт.",
    explanation: facts.hardBlockerCount === 0 ? "Обязательные ошибки не найдены." : "Есть ошибки, блокирующие применение.",
  }),
  factor({
    code: "deadline_slack",
    label: "Запас до дедлайна",
    value: facts.deadlineSlackDays ?? null,
    unit: "дн.",
    explanation: "Положительное значение — запас, отрицательное — опоздание.",
  }),
  factor({
    code: "budget_reserve",
    label: "Резерв бюджета",
    value: facts.budgetReserve ?? null,
    unit: "валюта проекта",
    explanation: "Положительное значение — доступный резерв, отрицательное — дефицит.",
  }),
  factor({
    code: "constraint_load",
    label: "Загрузка ограничителя",
    value: facts.constraintLoadPercent ?? null,
    unit: "%",
    explanation: "Доля доступной мощности, занятая рассчитанным узким местом.",
  }),
  factor({
    code: "constraint_idle",
    label: "Простой ограничителя",
    value: facts.constraintIdleHours ?? null,
    unit: "ч",
    explanation: "Подтверждённый простой узкого места внутри расчётного окна.",
  }),
  factor({
    code: "resource_concentration",
    label: "Концентрация на одном ресурсе",
    value: facts.resourceConcentrationPercent ?? null,
    unit: "%",
    explanation: "Доля всей рассчитанной работы на самом загруженном ресурсе.",
  }),
  factor({
    code: "sensitivity",
    label: "Чувствительность",
    value: facts.sensitivitySummary ?? null,
    unit: null,
    explanation: "Наблюдаемое изменение результата при проверенном изменении входа.",
  }),
];

export const buildPlanningContribution = (params: {
  baseline: PlanningCandidateMetrics;
  candidate: PlanningCandidateMetrics;
  source: "optimizer" | "pm" | "combined";
  pmOnly?: PlanningCandidateMetrics | null;
  optimizerOnly?: PlanningCandidateMetrics | null;
}): PlanningContribution[] => {
  const metric = (
    key: "durationDays" | "totalBudget",
    unit: PlanningContribution["unit"]
  ): PlanningContribution => {
    const total = params.candidate[key] - params.baseline[key];
    const pmInputs = params.pmOnly
      ? params.pmOnly[key] - params.baseline[key]
      : params.source === "pm" ? total : 0;
    const optimizerLevers = params.optimizerOnly
      ? params.optimizerOnly[key] - params.baseline[key]
      : params.source === "optimizer" ? total : 0;
    return {
      pmInputs,
      optimizerLevers,
      interactionResidual: total - pmInputs - optimizerLevers,
      unit,
    };
  };
  return [metric("durationDays", "days"), metric("totalBudget", "currency")];
};
