"use strict";

const PERIOD_OBJECTIVE_VERSION = "period-minimax-v1";
const getPeriodComparableCost = (decision) => {
  const metrics = decision.metrics;
  const cost = Object.hasOwn(metrics, "forecastAtCompletion") ? metrics.forecastAtCompletion
    : Object.hasOwn(metrics, "projectPlannedCost") ? metrics.projectPlannedCost : metrics.totalBudget;
  return typeof cost === "number" && Number.isFinite(cost) ? cost : null;
};
const selectPeriodPlanningFrontier = (frontier) => {
  const feasible = frontier.filter(item => item.valid && /^\d{4}-\d{2}-\d{2}$/.test(item.metrics.finishDate)
    && Number.isFinite(new Date(item.metrics.finishDate).getTime()));
  const comparable = feasible.filter(item => getPeriodComparableCost(item) !== null);
  const finish = item => new Date(item.metrics.finishDate).getTime();
  const cost = item => getPeriodComparableCost(item) ?? Infinity;
  const tie = (a, b) => (a.metrics.movedTaskCount ?? Infinity) - (b.metrics.movedTaskCount ?? Infinity) || a.candidateId.localeCompare(b.candidateId);
  const minFinish = Math.min(...comparable.map(finish));
  const finishRange = Math.max(...comparable.map(finish)) - minFinish;
  const minCost = Math.min(...comparable.map(cost));
  const costRange = Math.max(...comparable.map(cost)) - minCost;
  const balance = item => Math.max(finishRange === 0 ? 0 : (finish(item) - minFinish) / finishRange,
    costRange === 0 ? 0 : (cost(item) - minCost) / costRange);
  return {
    duration: [...feasible].sort((a, b) => finish(a) - finish(b) || cost(a) - cost(b) || tie(a, b))[0]?.candidateId ?? null,
    budget: [...comparable].sort((a, b) => cost(a) - cost(b) || finish(a) - finish(b) || tie(a, b))[0]?.candidateId ?? null,
    balance: [...comparable].sort((a, b) => balance(a) - balance(b) || tie(a, b))[0]?.candidateId ?? null,
  };
};
const buildPeriodObjectiveSummary = (frontier) => {
  const objectiveSet = frontier.map(item => ({ candidateId: item.candidateId, finishDate: item.metrics.finishDate,
    cost: getPeriodComparableCost(item), movedTaskCount: item.metrics.movedTaskCount ?? null }));
  const comparable = objectiveSet.filter(item => item.cost !== null && item.finishDate);
  const dates = comparable.map(item => item.finishDate).sort();
  const costs = comparable.map(item => item.cost);
  return { objectiveSet, balanceScale: { minimumFinish: dates[0] ?? null, maximumFinish: dates.at(-1) ?? null,
    minimumCost: costs.length ? Math.min(...costs) : null, maximumCost: costs.length ? Math.max(...costs) : null },
    selectedByMode: selectPeriodPlanningFrontier(frontier) };
};

module.exports = { PERIOD_OBJECTIVE_VERSION, getPeriodComparableCost, selectPeriodPlanningFrontier, buildPeriodObjectiveSummary };
