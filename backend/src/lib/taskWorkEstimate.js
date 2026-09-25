"use strict";

/**
 * Resolve work meaning before allocating it to dates. Stored allocation and
 * actual time are deliberately not evidence of a manual planning decision.
 * @typedef {{ id?: string, minutesPerUnit?: number | null, unitCount?: number | null }} Norm
 * @typedef {{ source: "manual" | "norm", norm?: Norm | null }} WorkPlan
 * @typedef {{ status?: string, loadHours?: number | null, remainingHours?: number | null }} WorkSegment
 * @typedef {{ work?: number | null, workUnits?: number | null, workPlan?: WorkPlan | null,
 *   status?: string, progress?: number | null, remainingHours?: number | null,
 *   remainingUnits?: number | null, segments?: WorkSegment[] | null }} WorkTask
 */

/** @param {unknown} value @returns {value is number} */
const isHours = value => typeof value === "number" && Number.isFinite(value) && value >= 0;
const sameHours = (left, right) => left === right || (Number.isFinite(left) && Number.isFinite(right)
  && left !== 0 && right !== 0
  && Math.abs(left - right) <= Number.EPSILON * 16 * Math.max(Math.abs(left), Math.abs(right)));

/** Stable summation without a display or allocation quantum. @param {number[]} values */
const sumWorkHours = values => {
  let sum = 0;
  let correction = 0;
  for (const value of values) {
    const adjusted = value - correction;
    const next = sum + adjusted;
    correction = next - sum - adjusted;
    sum = next;
  }
  return sum;
};

/**
 * Preserve the source precision and total when distributing work. Correct the
 * largest share so floating-point residue cannot make a tiny share negative.
 * @param {number} totalHours @param {number[]} weights
 * @returns {number[]}
 */
const distributeWorkHours = (totalHours, weights) => {
  if (!weights.length) return [];
  if (!isHours(totalHours) || totalHours === 0) return weights.map(() => 0);
  const normalized = weights.map(weight => isHours(weight) ? weight : 0);
  let largest = 0;
  normalized.forEach((weight, index) => { if (weight > normalized[largest]) largest = index; });
  const maximum = normalized[largest];
  const scaled = maximum > 0 ? normalized.map(weight => weight / maximum) : normalized.map(() => 1);
  const sum = sumWorkHours(scaled);
  const allocated = scaled.map(weight => totalHours * (weight / sum));
  allocated[largest] = totalHours - sumWorkHours(allocated.filter((_, index) => index !== largest));
  return allocated;
};

/** @param {number | null | undefined} units @param {Norm | null | undefined} norm */
const normativeWorkHours = (units, norm) => {
  if (!isHours(units) || !isHours(norm?.minutesPerUnit)) return null;
  const minutes = units * norm.minutesPerUnit;
  const hours = Number.isFinite(minutes) ? minutes / 60 : units * (norm.minutesPerUnit / 60);
  return isHours(hours) ? hours : null;
};

/**
 * A saved norm snapshot belongs to this plan version. A new planning version
 * explicitly refreshes it from the catalog; merely loading a task never does.
 * @param {WorkTask} task @param {Norm | null | undefined} catalogNorm
 */
const resolveWorkEstimate = (task, catalogNorm) => {
  const norm = task.workPlan?.source === "norm" ? task.workPlan.norm : catalogNorm;
  const normativeHours = normativeWorkHours(task.workUnits, norm);
  const storedHours = isHours(task.work) ? task.work : null;
  const result = (hours, source, issue = null) => ({ hours, source, normativeHours, storedHours, issue,
    minutesPerUnit: isHours(norm?.minutesPerUnit) ? norm.minutesPerUnit : null });
  if (task.work != null && !isHours(task.work)) return result(null, "unresolved", "invalid_estimate");
  if (task.workUnits != null && !isHours(task.workUnits)) return result(null, "unresolved", "invalid_work_units");
  if (task.workPlan?.source === "manual") return storedHours === null
    ? result(null, "unresolved", "missing_manual_estimate") : result(storedHours, "manual");
  if (task.workPlan?.source === "norm") return normativeHours === null
    ? result(null, "unresolved", "missing_work_norm") : result(normativeHours, "norm");
  if (task.workPlan != null) return result(null, "unresolved", "unknown_estimate_source");
  // A legacy saved estimate is the agreed plan, not a claim of manual authorship.
  // Reading a newer catalog must not rewrite its hours or financial history.
  if (storedHours !== null) return result(storedHours, "stored");
  if (normativeHours !== null) return result(normativeHours, "norm");
  return result(null, "unresolved", task.workUnits != null ? "missing_work_norm" : "missing_estimate");
};

/**
 * Actual time contributes to the completion forecast, never to a guess of how
 * many units were completed. A manual task plan also governs unit-based remainder.
 * @param {WorkTask} task @param {ReturnType<typeof resolveWorkEstimate>} estimate
 * @param {number | null | undefined} actualHours
 */
const resolveRemainingWork = (task, estimate, actualHours) => {
  const result = (hours, source, issue = null) => ({ hours, source, issue,
    forecastHours: hours !== null && isHours(actualHours) ? sumWorkHours([actualHours, hours]) : null });
  if (task.status === "done") return result(0, "done");
  if (task.remainingHours != null) return isHours(task.remainingHours)
    ? result(task.remainingHours, "manual") : result(null, "unresolved", "invalid_remaining_estimate");
  if (task.remainingUnits != null) {
    if (!isHours(task.remainingUnits)) return result(null, "unresolved", "invalid_remaining_units");
    if (task.remainingUnits === 0) return result(0, "units");
    if (!isHours(estimate.hours) || !isHours(task.workUnits) || task.workUnits === 0) {
      return result(null, "unresolved", "missing_remaining_unit_estimate");
    }
    const hours = estimate.source === "norm"
      ? task.remainingUnits * estimate.minutesPerUnit / 60
      : estimate.hours * (task.remainingUnits / task.workUnits);
    return isHours(hours) ? result(hours, "units") : result(null, "unresolved", "invalid_remaining_estimate");
  }
  if (task.segments?.length && task.segments.some(segment => segment.status === "done" || segment.remainingHours != null)) {
    const pending = task.segments.filter(segment => segment.status !== "done");
    if (pending.some(segment => segment.remainingHours != null && !isHours(segment.remainingHours))) {
      return result(null, "unresolved", "invalid_remaining_estimate");
    }
    const remaining = pending.map(segment => segment.remainingHours);
    if (remaining.every(isHours)) return result(sumWorkHours(remaining), "segments");
    if (pending.some(segment => segment.remainingHours != null)) return result(null, "unresolved", "missing_remaining_estimate");
  }
  if (!isHours(estimate.hours)) return result(null, "unresolved", estimate.issue ?? "missing_estimate");
  if (!isHours(actualHours)) return result(null, "unresolved", "missing_actual_hours");
  if (actualHours > 0 && (actualHours >= estimate.hours || sameHours(actualHours, estimate.hours))) {
    return result(null, "unresolved", "missing_remaining_estimate");
  }
  if (isHours(task.progress) && task.progress > 0 && task.progress <= 100) {
    return result(estimate.hours * (1 - task.progress / 100), "progress");
  }
  if (actualHours > 0) return result(estimate.hours - actualHours, "plan_minus_actual");
  if (task.status === "todo" && actualHours === 0) return result(estimate.hours, "not_started");
  return result(null, "unresolved", "missing_remaining_estimate");
};

/** Refresh only an explicitly normative plan for a new planning version.
 * @param {WorkTask} task @param {Norm | null | undefined} catalogNorm
 */
const refreshTaskNormForPlanning = (task, catalogNorm) => {
  if (task.status === "done" || task.workPlan?.source !== "norm") return task;
  if (resolveWorkEstimate(task, catalogNorm).issue) return task;
  const hours = normativeWorkHours(task.workUnits, catalogNorm);
  if (hours === null) return { ...task, workPlan: { source: "norm", norm: null } };
  const norm = { id: catalogNorm.id, unitCount: catalogNorm.unitCount, minutesPerUnit: catalogNorm.minutesPerUnit };
  const before = task.workPlan.norm;
  if (before.id === norm.id && before.unitCount === norm.unitCount && before.minutesPerUnit === norm.minutesPerUnit) return task;
  return { ...task, work: hours, workPlan: { source: "norm", norm }, segments: task.segments?.map(segment => {
    if (segment.status === "done") return segment;
    const amount = isHours(segment.loadHours) && before.minutesPerUnit > 0
      ? segment.loadHours * (norm.minutesPerUnit / before.minutesPerUnit) : undefined;
    return { ...segment, loadHours: amount };
  }) };
};

module.exports = { isHours, sameHours, sumWorkHours, distributeWorkHours, normativeWorkHours, resolveWorkEstimate, resolveRemainingWork, refreshTaskNormForPlanning };
