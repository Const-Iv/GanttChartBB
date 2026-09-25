"use strict";

const { buildPeriodObjectiveSummary, getPeriodComparableCost } = require("./periodObjectives");
const { verifyPeriodPlan } = require("./periodPlanVerification");
const { calculateProjectForecast } = require("./periodForecast");
const { normalizeProjectPlanningPolicy } = require("./projectPlanningPolicy");

const buildPeriodSearchObjectiveEvidence = ({ source, request, publishedSnapshot, evaluations }) => {
  const financials = calculateProjectForecast({ source, snapshot: publishedSnapshot, request });
  const finishDate = financials.deadline ?? "";
  const durationDays = finishDate ? Math.max(1, Math.round((Date.parse(finishDate) - Date.parse(request.range.startDate)) / 86400000) + 1) : 0;
  const baseline = { candidateId: "baseline", valid: verifyPeriodPlan({ source, candidate: publishedSnapshot, request, baseline: true,
    activeBlockLimitPerResource: request.activeBlockLimitPerResource ?? normalizeProjectPlanningPolicy(source.planningPolicy).activeBlockLimitPerResource }).valid,
    metrics: { durationDays, finishDate, forecastAtCompletion: financials.forecastAtCompletion?.totalCost ?? null, movedTaskCount: 0 } };
  const all = [baseline, ...evaluations];
  const dominates = (left, right) => {
    if (!left.valid || !right.valid) return false;
    const a = getPeriodComparableCost(left);
    const b = getPeriodComparableCost(right);
    if (a === null || b === null) return false;
    const pairs = [[left.metrics.durationDays, right.metrics.durationDays], [a, b],
      [Date.parse(left.metrics.finishDate), Date.parse(right.metrics.finishDate)]];
    return pairs.every(([x, y]) => x <= y) && (pairs.some(([x, y]) => x < y) ||
      left.candidateId === "baseline" && right.candidateId !== "baseline" && pairs.every(([x, y]) => x === y));
  };
  const frontier = all.filter(item => item.valid && !all.some(other => other.candidateId !== item.candidateId && dominates(other, item)))
    .sort((a, b) => a.candidateId.localeCompare(b.candidateId));
  return { ...buildPeriodObjectiveSummary(frontier), frontierIds: frontier.map(item => item.candidateId) };
};

module.exports = { buildPeriodSearchObjectiveEvidence };
