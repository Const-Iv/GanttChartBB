import type { ProjectSnapshot } from "@/lib/types";
import type { PeriodPlanningPreview, PeriodPlanningRequest, PeriodPlanningTaskChange } from "./types";
import { buildDeadlineExplanation, buildDecisionReview, buildPeriodPlanningPreviewHash, buildPeriodPlanPreview } from "./calculatePeriodPlanPreview";
import { readPeriodExplanationTaskChanges } from "./candidateExplanations";
import { readPeriodPlanningCausalAnalysis } from "./readCandidateExplanation";
import { adaptProjectSliceToScenarioInput } from "./projectSliceAdapter";
import { getProjectCalendarDayDiff, parseProjectDateKey } from "@/lib/schedule/projectTimeZone";
import type { PeriodPlanningGanttComparison } from "./decisionCockpit";

export type PreparedPeriodCandidates = Record<string, PeriodPlanningPreview>;

// Prepare presentation data once, off the click path. The shared receipt keeps
// the measured profiles; no snapshot or full proof is duplicated per candidate.
export const preparePeriodCandidateViews = ({ preview, snapshot, request }: {
  preview: Pick<PeriodPlanningPreview, "optimizationReceipt" | "calculationMode" | "calculationLineCount" | "calculationIterationCount" | "dataIssues">;
  snapshot: ProjectSnapshot; request: PeriodPlanningRequest;
}): PreparedPeriodCandidates => {
  const receipt = preview.optimizationReceipt;
  const cache = receipt?.periodExplanations;
  if (!receipt || !cache || receipt.executionState === "stale") return {};
  const tasks = new Map(snapshot.tasksData.map(task => [task.id, task]));
  const resources = new Map(snapshot.resources.map(resource => [resource.id, `${resource.firstName} ${resource.lastName}`.trim()]));
  const changeSets = new Map<string, ReturnType<typeof readPeriodExplanationTaskChanges>>();
  const projectedChanges = new Map<string, PeriodPlanningTaskChange[]>();
  const deadlineSummaries = new Map<string, ReturnType<typeof buildDeadlineExplanation>>();
  const output: PreparedPeriodCandidates = {};
  for (const evaluation of receipt.checkpoint.evaluations) {
    if (evaluation.candidateId === "baseline" || !evaluation.valid || evaluation.needsContinuation) continue;
    const explanation = cache.explanations[cache.candidates[evaluation.candidateId]];
    const state = cache.states[explanation?.candidateKey];
    const published = cache.states[explanation?.publishedKey];
    if (explanation?.status !== "ready" || !state?.valid || !state.complete || !published) continue;
    const changeKey = explanation.taskChangesKey ?? explanation.key;
    let rows = changeSets.get(changeKey);
    if (!rows) { rows = readPeriodExplanationTaskChanges(cache, explanation); changeSets.set(changeKey, rows); }
    const movableLines = new Set(explanation.policy.lineIds);
    const projectionKey = `${changeKey}:${explanation.policy.lineIds.join(",")}`;
    let taskChanges = projectedChanges.get(projectionKey);
    if (!taskChanges) {
      taskChanges = rows.filter(row => movableLines.has(`period-task-${row.taskId}`)).map(row => {
      const task = tasks.get(row.taskId);
      const before = Object.keys(row.before).filter(day => row.before[day] > 0).sort();
      const after = Object.keys(row.after).filter(day => row.after[day] > 0).sort();
      return { taskId: row.taskId, taskName: row.name, previousStartDate: before[0] ?? null, previousEndDate: before.at(-1) ?? null,
        nextStartDate: after[0] ?? null, nextEndDate: after.at(-1) ?? null,
        scope: row.actualHours > 0 ? "remainder" as const : "full" as const, taskStatus: task?.status ?? "todo", workHours: row.remainingHours,
        dependencyCount: task?.dependencies?.length ?? 0, resourceName: row.resourceIds.map(id => resources.get(id) ?? id).join(", "),
        scheduleChange: row.change,
        reason: row.change === "unchanged" ? "Распределение сохранено" : row.change === "resplit" ? "Изменено распределение по дням" : "Перемещена существующая работа" };
      });
      projectedChanges.set(projectionKey, taskChanges);
    }
    const oldDeadline = published.outcome.deadline;
    const newDeadline = state.outcome.deadline;
    const deadlineKey = `${projectionKey}:${oldDeadline}:${newDeadline}`;
    let deadlineExplanation = deadlineSummaries.get(deadlineKey);
    if (!deadlineExplanation) {
      deadlineExplanation = buildDeadlineExplanation({ oldDeadline, newDeadline, taskChanges });
      deadlineSummaries.set(deadlineKey, deadlineExplanation);
    }
    const beforeCost = published.outcome.plannedCost;
    const afterCost = state.outcome.plannedCost;
    const projectBudgetSummary = beforeCost == null || afterCost == null ? null : {
      previousTotalCost: beforeCost, nextTotalCost: afterCost, deltaTotalCost: Math.round((afterCost - beforeCost) * 100) / 100,
    };
    const budgetDiagnostics = request.budgetRows.map(row => {
      const outcome = state.outcome.periods.find(period => period.id === row.id);
      const totalCost = outcome?.forecastAtCompletion ?? null;
      return { id: row.id, label: row.label, startDate: row.startDate, endDate: row.endDate, budgetLimit: row.budget,
        totalCost, remainingBudget: totalCost == null ? null : Math.round((row.budget - totalCost) * 100) / 100,
        laborCost: null, serviceCost: null, plannedCost: outcome?.plannedCost ?? null, actualCost: outcome?.actualCost ?? null,
        remainingForecastCost: outcome?.remainingForecastCost ?? null, costBasis: "forecastAtCompletion" as const };
    });
    output[evaluation.candidateId] = { ...preview, application: null,
      dataIssues: [...(preview.dataIssues ?? []).filter(issue => issue.code !== "historical_start_dependency_violation"),
        ...(evaluation.result.validation?.warnings ?? []).filter(issue => issue.code === "historical_start_dependency_violation")],
      previewHash: buildPeriodPlanningPreviewHash(request, evaluation.result.schedule), oldDeadline, newDeadline,
      deadlineExplanation, projectCostComparison: projectBudgetSummary, budgetDiagnostics, taskChanges,
      decisionReview: buildDecisionReview({ deadlineExplanation, budgetDiagnostics, projectBudgetSummary, taskChanges, calculationMode: preview.calculationMode }),
      causalAnalysis: readPeriodPlanningCausalAnalysis(cache, evaluation.candidateId),
      warnings: evaluation.result.schedule.planningWarnings ?? [], blockingErrors: [], bottleneck: null, recommendations: [],
      optimizationCandidateId: evaluation.candidateId, applyAllowed: true, applyBlockedReason: null };
  }
  return output;
};

// Only application preparation materializes a selected saved schedule and
// issues its certificate. It never invokes search or counterfactual controls.
export const materializePreparedPeriodCandidate = ({ snapshot, request, receipt, candidateId }: {
  snapshot: ProjectSnapshot; request: PeriodPlanningRequest;
  receipt: NonNullable<PeriodPlanningPreview["optimizationReceipt"]>; candidateId: string;
}): PeriodPlanningPreview => {
  const evaluation = receipt.checkpoint.evaluations.find(item => item.candidateId === candidateId);
  const explanation = receipt.periodExplanations?.explanations[receipt.periodExplanations.candidates[candidateId]];
  if (!evaluation?.valid || evaluation.candidateId === "baseline" || evaluation.needsContinuation || explanation?.status !== "ready") {
    throw new Error("Выбранный вариант не прошёл проверку. Пересчитайте план.");
  }
  const slice = adaptProjectSliceToScenarioInput({ snapshot, request });
  return buildPeriodPlanPreview({ snapshot, request, projectRevision: receipt.projectRevision, calculation: {
    slice, result: evaluation.result, calculationMode: slice.lines.length > 500 ? "large_slice" : "standard",
    activeBlockLimitPerResource: evaluation.result.activeBlockLimitPerResource!, optimizationReceipt: receipt, selectedCandidateId: candidateId,
  } });
};

export const buildPreparedPeriodGanttComparison = (preview: PeriodPlanningPreview, request: PeriodPlanningRequest): PeriodPlanningGanttComparison | null => {
  if (!preview.optimizationReceipt || !preview.applyAllowed) return null;
  const delta = (before: string | null, after: string | null) => before && after
    ? getProjectCalendarDayDiff(parseProjectDateKey(before), parseProjectDateKey(after)) : null;
  return { previewHash: preview.previewHash, sourceProjectRevision: preview.optimizationReceipt.projectRevision,
    rangeLabel: request.range.label, baselineLabel: "Исходный сохранённый план", candidateLabel: `Preview · ${request.range.label}`,
    formulaVersion: "period-plan-comparison/v1", taskDeltas: preview.taskChanges.filter(row => row.scheduleChange !== "unchanged").map(row => ({
      taskId: row.taskId, taskName: row.taskName,
      changeType: row.previousStartDate === row.nextStartDate && row.previousEndDate === row.nextEndDate ? "workload" : "rescheduled",
      baselineStartDate: row.previousStartDate,
      baselineEndDate: row.previousEndDate, candidateStartDate: row.nextStartDate, candidateEndDate: row.nextEndDate,
      startDeltaDays: delta(row.previousStartDate, row.nextStartDate), endDeltaDays: delta(row.previousEndDate, row.nextEndDate),
    })) };
};
