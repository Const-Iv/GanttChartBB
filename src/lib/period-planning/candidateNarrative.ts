import type { ProjectSnapshot } from "@/lib/types";
import type { PlanningOptimizationReceipt } from "@/lib/planning-optimization/types";
import { buildSemanticHash } from "@/lib/planning-optimization/stableHash";
import { normalizeProjectPlanningPolicy } from "@/lib/projectPlanningPolicy";
import { addProjectCalendarDays, formatProjectDateKey, parseProjectDateKey } from "@/lib/schedule/projectTimeZone";
import { calculatePeriodForecast, calculateProjectForecast } from "./periodForecast";
import { readPeriodExplanationTaskChanges, type PeriodCandidateExplanation, type PeriodExplanationCache } from "./candidateExplanations";
import type { PeriodExplanationMaterialization, PeriodExplanationState, PeriodExplanationTaskChange } from "./explanationEvidence";
import { buildTaskChangeNarrative, narrativeWorkingDays } from "./taskChangeNarrative";
import { getPeriodPlanSnapshotHash } from "./certificate";
import { buildConstraintNarrative } from "./constraintNarrative";
import sharedMaterialization from "../../../backend/src/lib/periodExplanationMaterialization";

const restore = (sharedMaterialization as unknown as {
  restorePeriodExplanationSnapshot(input: { source: ProjectSnapshot; materialization: PeriodExplanationMaterialization;
    taskPatchSets: PeriodExplanationCache["taskPatchSets"] }): ProjectSnapshot;
}).restorePeriodExplanationSnapshot;
const cents = (value: number) => Math.round(value * 100);
const amount = (value: number) => new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 3 }).format(value);
export const narrativeMoney = (value: number) => `$${new Intl.NumberFormat("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)}`;
export const narrativeDate = (value: string) => new Intl.DateTimeFormat("ru-RU", {
  day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
}).format(parseProjectDateKey(value)).replace(/\sг\.$/u, "");
type CostParts = { tasks: number; admin: number; services: number; reserve: number; total: number };
type MeasuredCosts = { parts: CostParts; snapshot: ProjectSnapshot; administrativeEnd: string | null };
export type CandidateNarrative = {
  summary: string[];
  explanation: PeriodCandidateExplanation;
  before: PeriodExplanationState;
  after: PeriodExplanationState;
  rows: PeriodExplanationTaskChange[];
  volume: string;
  preserved: boolean;
  costs: { before: CostParts; after: CostParts; paragraphs: string[]; administrativeDays: Array<{ day: string; cost: number }> | null } | null;
  costIssue: string | null;
  wipComparison: string | null;
  constraints: ReturnType<typeof buildConstraintNarrative>;
  sourceAvailable: boolean;
  ready: boolean;
};

// A reader belongs to one immutable receipt/source pair. Equivalent financial
// states share measurements; rendering never invokes search or changes evidence.
export function createCandidateNarrativeReader(receipt: PlanningOptimizationReceipt, providedSource?: ProjectSnapshot) {
  const baseline = receipt.comparisonBaselines?.publishedBaseline;
  const sourceHash = providedSource ? getPeriodPlanSnapshotHash(providedSource) : null;
  const source = providedSource && sourceHash && (sourceHash === baseline?.sourceHash || sourceHash === baseline?.canonicalHash)
    ? providedSource : undefined;
  const cache = receipt.periodExplanations;
  const entries = new Map<string, CandidateNarrative>();
  const rowSets = new Map<string, PeriodExplanationTaskChange[]>();
  const snapshots = new Map<string, ProjectSnapshot>();
  const measured = new Map<string, MeasuredCosts | null>();
  const resourceNames = new Map(source?.resources.map(resource => [resource.id, `${resource.firstName} ${resource.lastName}`.trim()]) ?? []);

  const snapshotFor = (state: PeriodExplanationState) => {
    if (!cache || !source) return null;
    let snapshot = snapshots.get(state.key);
    if (!snapshot) {
      snapshot = restore({ source, materialization: state.materialization, taskPatchSets: cache.taskPatchSets });
      snapshots.set(state.key, snapshot);
    }
    return snapshot;
  };
  const measure = (state: PeriodExplanationState): MeasuredCosts | null => {
    if (!source || !cache || state.outcome.forecastAtCompletion == null) return null;
    const materialization = state.materialization;
    const request = materialization.request;
    const key = buildSemanticHash({ patches: materialization.taskPatchSetKey ?? materialization.taskPatches,
      range: request.range, freezeMode: request.freezeMode, freezeBoundary: request.freezeBoundary,
      availability: request.availabilityDrafts });
    if (!measured.has(key)) {
      const snapshot = snapshotFor(state)!;
      const full = calculateProjectForecast({ source, snapshot, request });
      const total = full.forecastAtCompletion;
      if (!total || !full.ranges.actualAndRemaining.startDate || !full.ranges.actualAndRemaining.endDate) {
        measured.set(key, null);
      } else {
        const taskOnly = calculatePeriodForecast({ source,
          snapshot: { ...snapshot, administrativeWorkloadNorms: [], administrativeWorkloadFacts: [], serviceExpenses: [] }, request,
          ...full.ranges.actualAndRemaining, administrativeForecastEndDate: full.ranges.administrativeForecastEndDate });
        const labor = taskOnly.forecastAtCompletion?.laborCost;
        measured.set(key, labor == null ? null : { snapshot, administrativeEnd: full.ranges.administrativeForecastEndDate,
          parts: { tasks: labor, admin: (cents(total.laborCost) - cents(labor)) / 100,
            services: total.serviceCost, reserve: total.reserveCost ?? 0, total: total.totalCost } });
      }
    }
    const result = measured.get(key) ?? null;
    return result && cents(result.parts.total) === cents(state.outcome.forecastAtCompletion) ? result : null;
  };
  const administrativeDays = (before: MeasuredCosts, after: MeasuredCosts, left: PeriodExplanationState, right: PeriodExplanationState) => {
    const start = after.administrativeEnd, end = before.administrativeEnd;
    if (!source || !start || !end || end <= start) return null;
    const span = (parseProjectDateKey(end).getTime() - parseProjectDateKey(start).getTime()) / 86400000;
    if (span > 90) return null;
    const adminSource = { ...source, tasksData: [], assignments: [], serviceExpenses: [] };
    const adminSnapshots = [before.snapshot, after.snapshot].map(snapshot => ({ ...snapshot, tasksData: [], assignments: [], serviceExpenses: [] }));
    const removed: Array<{ day: string; cost: number }> = [];
    for (let day = formatProjectDateKey(addProjectCalendarDays(parseProjectDateKey(start), 1)!); day <= end;
      day = formatProjectDateKey(addProjectCalendarDays(parseProjectDateKey(day), 1)!)) {
      const costs = [left, right].map((state, index) => calculatePeriodForecast({ source: adminSource, snapshot: adminSnapshots[index],
        request: state.materialization.request, startDate: day, endDate: day,
        administrativeForecastEndDate: index === 0 ? end : start }).forecastAtCompletion?.laborCost);
      if (costs.some(value => value == null)) return null;
      if (cents(costs[1]!) !== 0) return null;
      if (cents(costs[0]!) > 0) removed.push({ day, cost: costs[0]! });
    }
    return removed.length && removed.reduce((sum, row) => sum + cents(row.cost), 0) === cents(before.parts.admin) - cents(after.parts.admin)
      ? removed : null;
  };

  const read = (candidateId: string): CandidateNarrative | null => {
    if (!cache?.candidates || !cache.explanations || !cache.states || candidateId === "baseline") return null;
    const key = cache.candidates[candidateId];
    if (entries.has(key)) return entries.get(key)!;
    const explanation = cache.explanations[key];
    const before = cache.states?.[explanation?.publishedKey], after = cache.states?.[explanation?.candidateKey];
    if (!explanation || !before || !after || !after.materialization?.request?.range) return null;
    let rows: PeriodExplanationTaskChange[];
    try {
      const rowKey = explanation.taskChangesKey ?? explanation.key;
      rows = rowSets.get(rowKey) ?? readPeriodExplanationTaskChanges(cache, explanation);
      rowSets.set(rowKey, rows);
    } catch { return null; }
    const preserved = explanation.addedTaskIds.length === 0 && explanation.removedTaskIds.length === 0 &&
      explanation.accountingCorrection.corrections.length === 0 && rows.every(row => {
        const beforeHours = Object.values(row.before).reduce((sum, hours) => sum + hours, 0);
        const afterHours = Object.values(row.after).reduce((sum, hours) => sum + hours, 0);
        const beforePreserved = Math.abs(beforeHours - row.estimateHours) < 1e-6 ||
          row.actualHours > 0 && Math.abs(beforeHours - row.remainingHours) < 1e-6;
        const expectedAfter = row.change === "unchanged" ? beforeHours : row.actualHours > 0 ? row.remainingHours : row.estimateHours;
        const protectedPrefix = Object.entries(row.before).filter(([date]) => date < after.materialization.request.freezeBoundary);
        const fullProtectedPlan = after.materialization.request.freezeMode === "boundary"
          && protectedPrefix.length > 0 && protectedPrefix.every(([date, hours]) => row.after[date] === hours)
          && Math.abs(afterHours - row.estimateHours) < 1e-6;
        return beforePreserved && (Math.abs(afterHours - expectedAfter) < 1e-6 || fullProtectedPlan) &&
          Math.abs(row.actualHours + row.remainingHours - row.estimateHours) < 1e-6;
      });
    const volume = preserved
      ? `Объём задач сохранился. Работ: ${rows.length}; всего ${amount(explanation.work.estimateHours)} ч. Выполненные ${amount(explanation.work.actualHours)} ч сохранены; осталось ${amount(explanation.work.remainingHours)} ч.`
      : `Сохранность прежнего объёма не подтверждена. В новом учёте ${amount(explanation.work.estimateHours)} ч; добавлено работ: ${explanation.addedTaskIds.length}, удалено: ${explanation.removedTaskIds.length}. ${explanation.accountingCorrection.corrections.length ? "Есть исправление прежнего учёта часов; оно показано в технических доказательствах." : "Проверьте часы в подробностях каждой работы."}`;
    let costs: CandidateNarrative["costs"] = null;
    let costIssue: string | null = !source ? providedSource
      ? "Исходный снимок не совпал с сохранённым источником расчёта или его подпись отсутствует. Новые данные не используются как прежнее доказательство."
      : "Исходный снимок этого расчёта недоступен. Статьи полной стоимости проверить нельзя." : null;
    try {
      const left = measure(before), right = measure(after);
      if (left && right && explanation.reconciliation.total.fullCost != null &&
        cents(right.parts.total) - cents(left.parts.total) === cents(explanation.reconciliation.total.fullCost)) {
        const paragraphs = [cents(left.parts.tasks) === cents(right.parts.tasks) && cents(left.parts.services) === cents(right.parts.services)
          ? `Стоимость задач осталась ${narrativeMoney(left.parts.tasks)}, услуг — ${narrativeMoney(left.parts.services)}.`
          : `Стоимость задач: ${narrativeMoney(left.parts.tasks)} → ${narrativeMoney(right.parts.tasks)}; услуг: ${narrativeMoney(left.parts.services)} → ${narrativeMoney(right.parts.services)}.`,
          cents(left.parts.admin) === cents(right.parts.admin) ? `Административные расходы остались ${narrativeMoney(left.parts.admin)}.`
            : `Административные расходы ${right.parts.admin < left.parts.admin ? "уменьшились" : "увеличились"} с ${narrativeMoney(left.parts.admin)} до ${narrativeMoney(right.parts.admin)}.`];
        const days = administrativeDays(left, right, before, after);
        if (left.parts.reserve !== 0 || right.parts.reserve !== 0) paragraphs.push(`Резерв без администрирования: ${narrativeMoney(left.parts.reserve)} → ${narrativeMoney(right.parts.reserve)}.`);
        if (days) {
          paragraphs.push(`После нового финиша не начисляются административные расходы за ${days.map(row => narrativeDate(row.day)).join(", ")}.`);
          const daily = days.every(row => cents(row.cost) === cents(days[0].cost));
          paragraphs.push(daily ? `${narrativeWorkingDays(days.length)} × ${narrativeMoney(days[0].cost)} = ${narrativeMoney(left.parts.admin - right.parts.admin)}.`
            : `Сумма расходов за эти ${days.length} дней: ${narrativeMoney(left.parts.admin - right.parts.admin)}; стоимость дня различается.`);
        }
        paragraphs.push(`Итого: ${narrativeMoney(left.parts.total)} → ${narrativeMoney(right.parts.total)}. Сумма статей совпадает с сохранённым результатом.`);
        costs = { before: left.parts, after: right.parts, paragraphs, administrativeDays: days };
      } else if (source) costIssue = "Расшифровка статей не совпала с сохранённым итогом или исходные финансовые данные неполны. Известный общий итог сохранён; причина разницы не выдумывается.";
    } catch { costIssue = "Не удалось восстановить статьи затрат из сохранённых доказательств. Общий итог не заменён новым расчётом."; }
    const changed = rows.filter(row => row.change !== "unchanged");
    const compacted = changed.some(row => {
      const beforeDates = Object.keys(row.before).filter(day => row.before[day] > 0).sort();
      const afterDates = Object.keys(row.after).filter(day => row.after[day] > 0).sort();
      return beforeDates.length && afterDates.length &&
        parseProjectDateKey(afterDates.at(-1)!).getTime() - parseProjectDateKey(afterDates[0]).getTime() <
        parseProjectDateKey(beforeDates.at(-1)!).getTime() - parseProjectDateKey(beforeDates[0]).getTime();
    });
    const finish = before.outcome.deadline && after.outcome.deadline ? after.outcome.deadline.localeCompare(before.outcome.deadline) : null;
    const mechanism = preserved && changed.length ? finish != null && finish < 0 && compacted
      ? "В текущем расчёте те же работы размещены плотнее"
      : "В текущем расчёте те же работы перераспределены по датам" : "Результат изменился; сохранность прежнего объёма требует проверки";
    const summary = [before.outcome.deadline && after.outcome.deadline
      ? finish === 0 ? `Срок проекта не изменился: ${narrativeDate(after.outcome.deadline)}. ${changed.length ? "Часть работ перераспределена внутри этого срока." : preserved ? "Даты и часы работ сохранены." : "Сохранность часов требует проверки."}`
        : `${mechanism}, ${finish! < 0 ? "проект заканчивается" : "новый финиш —"} ${narrativeDate(after.outcome.deadline)} вместо ${narrativeDate(before.outcome.deadline)}.`
      : "Финиш или база сравнения не сохранены. Причину изменения срока подтвердить нельзя."];
    const delta = explanation.reconciliation.total.fullCost;
    if (costs && delta != null) {
      const differences = [costs.after.tasks - costs.before.tasks, costs.after.admin - costs.before.admin, costs.after.services - costs.before.services, costs.after.reserve - costs.before.reserve].map(cents);
      const labels = ["стоимости задач", "административных расходов", "стоимости услуг", "денежного резерва"];
      const nonzero = differences.map((value, index) => value ? index : -1).filter(index => index >= 0);
      summary.push(delta < 0 && nonzero.length === 1 && nonzero[0] === 1 && costs.administrativeDays
        ? `Экономия ${narrativeMoney(Math.abs(delta))} полностью приходится на ${narrativeWorkingDays(costs.administrativeDays.length)} административных расходов.`
        : delta === 0 ? `Полная стоимость не изменилась.${nonzero.length ? " Изменения отдельных статей компенсировали друг друга." : " Статьи расходов сохранены."}`
        : `${delta < 0 ? "Экономия" : "Удорожание"} ${narrativeMoney(Math.abs(delta))} ${nonzero.length === 1 ? `полностью приходится на изменение ${labels[nonzero[0]]}` : "складывается из изменений статей затрат, показанных ниже"}.`);
    } else summary.push(delta == null ? "Полная стоимость неизвестна: финансовые данные неполны." : `Полная стоимость ${delta === 0 ? "не изменилась" : `${delta < 0 ? "уменьшилась" : "выросла"} на ${narrativeMoney(Math.abs(delta))}`}. Статьи изменения пока не подтверждены.`);
    summary[summary.length - 1] += preserved ? " Объём задач сохранился." : " Изменение объёма требует проверки.";
    const ready = explanation.status === "ready" && after.valid && after.complete && after.validation.valid && !after.validation.violations.length;
    if (!ready) summary.push("Проверка варианта не завершена; это не готовый к применению план.");
    if (!source) summary.push("Нет исходного снимка: допустимость переносов и причины по статьям не подтверждены.");
    let wipComparison: string | null = null;
    if (source) {
      const originalWip = normalizeProjectPlanningPolicy(source.planningPolicy).activeBlockLimitPerResource;
      const control = cache.explanations[cache.candidates["period-current-policy"]];
      const controlState = cache.states[control?.candidateKey];
      if (originalWip !== explanation.policy.activeBlockLimitPerResource && control?.status === "ready" && controlState?.valid && controlState.complete && controlState.validation?.valid && !controlState.validation.violations.length) {
        const current = `${after.outcome.deadline ? narrativeDate(after.outcome.deadline) : "срок неизвестен"} и ${after.outcome.forecastAtCompletion == null ? "неизвестную стоимость" : narrativeMoney(after.outcome.forecastAtCompletion)}`;
        wipComparison = controlState.outcome.deadline === after.outcome.deadline && controlState.outcome.forecastAtCompletion === after.outcome.forecastAtCompletion
          ? `Изменение WIP здесь не дало выигрыша. Выбран WIP ${explanation.policy.activeBlockLimitPerResource}, но «План по выбранным ограничениям» с WIP ${control.policy.activeBlockLimitPerResource} даёт те же срок и стоимость: ${current}. Это сравнение двух рассчитанных вариантов; экономия выше — относительно текущего проекта.`
          : `При выбранном WIP ${explanation.policy.activeBlockLimitPerResource}: ${current}. «План по выбранным ограничениям» с WIP ${control.policy.activeBlockLimitPerResource}: ${controlState.outcome.deadline ? narrativeDate(controlState.outcome.deadline) : "срок неизвестен"}, ${controlState.outcome.forecastAtCompletion == null ? "стоимость неизвестна" : narrativeMoney(controlState.outcome.forecastAtCompletion)}. Это сравнение вариантов; отдельный эффект WIP без доказательств не приписывается.`;
      }
    }
    const constraints = buildConstraintNarrative({ explanation, cache, source });
    summary.push(...constraints.summary);
    const result = { summary, explanation, before, after, rows, volume, preserved, costs, costIssue, wipComparison, constraints, sourceAvailable: Boolean(source), ready };
    entries.set(key, result);
    return result;
  };

  const get = (candidateId: string) => {
    try { return read(candidateId); } catch { return null; }
  };

  const tasksFor = (narrative: CandidateNarrative) => {
    let snapshot: ProjectSnapshot | null = null;
    try { snapshot = snapshotFor(narrative.after); } catch { /* Missing proof remains visible in each row. */ }
    const tasks = new Map(snapshot?.tasksData.map(task => [task.id, task]) ?? []);
    const context = { tasks, resources: resourceNames, request: narrative.after.materialization.request,
      validation: narrative.after.validation, sourceAvailable: Boolean(snapshot) };
    return narrative.rows.filter(row => row.change !== "unchanged").map(row => buildTaskChangeNarrative(row, context));
  };
  return { get, tasksFor };
}

export type CandidateNarrativeReader = ReturnType<typeof createCandidateNarrativeReader>;
