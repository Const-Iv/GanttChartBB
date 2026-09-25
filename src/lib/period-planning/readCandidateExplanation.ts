import type { PeriodPlanningCausalAnalysis } from "./types";
import type { PeriodExplanationCache } from "./candidateExplanations";

// Compatibility projection for the existing view. All controls are already saved in the receipt.
export const readPeriodPlanningCausalAnalysis = (cache: PeriodExplanationCache | undefined,
  candidateId: string | null): PeriodPlanningCausalAnalysis | undefined => {
  const explanation = cache && candidateId ? cache.explanations[cache.candidates[candidateId]] : null;
  if (!cache || !explanation) return undefined;
  const baseline = cache.states[explanation.chain[0].afterKey].outcome;
  const proposal = cache.states[explanation.candidateKey].outcome;
  const marginalEffects = explanation.marginalEffects.map(effect => ({ inputId: effect.inputId,
    deadlineDeltaDays: effect.delta?.calendarDays ?? null, plannedCostDelta: effect.delta?.plannedCost ?? null }));
  const residual = (metric: "calendarDays" | "plannedCost", scale: number) => {
    const sequential = explanation.chain.filter(step => step.kind === "input");
    if (sequential.some(step => step.delta?.[metric] === null || !step.delta) ||
      explanation.marginalEffects.some(effect => !effect.delta || effect.delta[metric] === null)) return null;
    return (sequential.reduce((sum, step) => sum + Math.round(step.delta![metric]! * scale), 0) -
      explanation.marginalEffects.reduce((sum, effect) => sum + Math.round(effect.delta![metric]! * scale), 0)) / scale;
  };
  const effectText = explanation.marginalEffects.map(effect => {
    const label = explanation.changedInputs.find(input => input.id === effect.inputId)!.label;
    const days = effect.delta?.calendarDays;
    return `${label}: ${days === null || days === undefined ? "контроль не подтверждён" : `${days > 0 ? "+" : ""}${days} дн.`}`;
  }).join("; ");
  return { changedInputs: explanation.changedInputs, baseline, proposal, marginalEffects,
    interactionEffect: { deadlineDeltaDays: residual("calendarDays", 1), plannedCostDelta: residual("plannedCost", 100) },
    summary: explanation.changedInputs.length
      ? `${effectText} Сравнения «все условия / без одного» не суммируются; общий итог сверяется отдельной последовательной цепочкой.`
      : "Изменённых period-входов нет. Пересборка расписания и изменение порядка проверены отдельно." };
};
