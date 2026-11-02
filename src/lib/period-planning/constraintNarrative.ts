import type { ProjectSnapshot } from "@/lib/types";
import { buildSemanticHash } from "@/lib/planning-optimization/stableHash";
import { normalizeProjectPlanningPolicy } from "@/lib/projectPlanningPolicy";
import { getProjectCalendarDayDiff, isProjectDateKey, parseProjectDateKey } from "@/lib/schedule/projectTimeZone";
import type { PeriodCandidateExplanation, PeriodExplanationCache, PeriodJointEffect } from "./candidateExplanations";
import type { MeasuredPeriodExplanationState, PeriodAbsenceExposure, PeriodExplanationDelta, PeriodExplanationMaterialization, PeriodExplanationProfiles, PeriodExplanationState } from "./explanationEvidence";
import type { PeriodPlanningAvailabilityDraft, PeriodPlanningRequest } from "./types";
import sharedJoint from "../../../backend/src/lib/periodJointEffects";
import sharedAbsence from "../../../backend/src/lib/periodAbsenceEvidence";
import sharedMaterialization from "../../../backend/src/lib/periodExplanationMaterialization";

const { buildPeriodJointEffects } = sharedJoint as unknown as {
  buildPeriodJointEffects: (chain: PeriodCandidateExplanation["chain"], states: PeriodExplanationCache["states"]) => PeriodJointEffect[];
};
const { measurePeriodAbsenceExposure } = sharedAbsence as unknown as {
  measurePeriodAbsenceExposure: (input: { source: ProjectSnapshot; withRequest: PeriodPlanningRequest; withoutRequest: PeriodPlanningRequest;
    draft: PeriodPlanningAvailabilityDraft; withState: MeasuredPeriodExplanationState; withoutState: MeasuredPeriodExplanationState }) => PeriodAbsenceExposure;
};
const { restorePeriodExplanationSnapshot } = sharedMaterialization as unknown as {
  restorePeriodExplanationSnapshot: (input: { source: ProjectSnapshot; materialization: PeriodExplanationMaterialization;
    taskPatchSets: PeriodExplanationCache["taskPatchSets"] }) => ProjectSnapshot;
};

const number = (value: number) => new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 4 }).format(value);
const money = (value: number) => `$${new Intl.NumberFormat("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)}`;
const date = (value: string) => new Intl.DateTimeFormat("ru-RU", {
  day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
}).format(parseProjectDateKey(value)).replace(/\sг\.$/u, "");
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const strings = (value: unknown): value is string[] => Array.isArray(value) && value.every(item => typeof item === "string");
const cents = (value: number) => Math.round(value * 100);
const profileText = (profile: Record<string, number>) => Object.keys(profile).filter(key => profile[key] > 0).sort()
  .map(key => `${date(key)}: ${number(profile[key])} ч`).join("; ") || "плановых часов нет";
type VerifiedState = { state: PeriodExplanationState; profiles: PeriodExplanationProfiles };

// These are display guards on saved evidence; measurement and search belong to calculation time.
function readState(cache: PeriodExplanationCache, key: string, source: ProjectSnapshot): VerifiedState | string {
  const state = cache.states?.[key];
  if (!state || state.key !== key) return "нет сохранённого контрольного расчёта";
  if (!state.complete) return "контрольный расчёт не завершён";
  if (!state.valid || !state.validation?.valid || !Array.isArray(state.validation.violations) || state.validation.violations.length) {
    return "контрольный расчёт не прошёл проверку ограничений";
  }
  const request = state.materialization?.request;
  if (!request || !Array.isArray(request.budgetRows) || !Array.isArray(request.availabilityDrafts)
    || [...request.budgetRows, ...request.availabilityDrafts].some(row => !record(row) || typeof row.id !== "string")
    || buildSemanticHash(request) !== state.requestHash) return "условия контрольного расчёта отсутствуют или не совпали";
  if (request.budgetRows.some(row => typeof row.label !== "string" || !finite(row.budget)
      || !isProjectDateKey(row.startDate) || !isProjectDateKey(row.endDate) || row.startDate > row.endDate)) {
    return "данные бюджетного периода повреждены";
  }
  if (request.availabilityDrafts.some(row => !["vacation", "sick", "dayoff"].includes(row.type))) return "тип отсутствия неизвестен";
  if (request.availabilityDrafts.some(row => !source.resources.some(resource => resource.id === row.resourceId)
      || !isProjectDateKey(row.startDate) || !isProjectDateKey(row.endDate) || row.startDate > row.endDate)) {
    return "сотрудник или даты отсутствия не подтверждены";
  }
  const outcome = state.outcome;
  if (!outcome || !outcome.deadline || !isProjectDateKey(outcome.deadline)
    || !finite(outcome.plannedCost) || !finite(outcome.forecastAtCompletion)) return "нет подтверждённых срока и полной стоимости";
  const profiles = state.profileSetKey ? cache.profileSets?.[state.profileSetKey] : undefined;
  if (!record(profiles) || buildSemanticHash(profiles) !== state.profileSetKey
    || source.tasksData.some(task => !task.isParent && !Object.hasOwn(profiles, task.id))
    || Object.values(profiles).some(profile => !record(profile) || Object.entries(profile)
      .some(([key, value]) => !isProjectDateKey(key) || !finite(value) || value < 0))) {
    return "дневные профили работ отсутствуют или не совпали с сохранёнными данными";
  }
  try {
    const restored = restorePeriodExplanationSnapshot({ source, materialization: state.materialization, taskPatchSets: cache.taskPatchSets });
    const published = state.quality?.method === "published";
    if (published && buildSemanticHash(state.materialization.planningPolicy) !== buildSemanticHash(normalizeProjectPlanningPolicy(source.planningPolicy))
      || buildSemanticHash({ profiles, outcome, calendars: published ? source.resourceCalendars : restored.resourceCalendars,
        policy: published ? source.planningPolicy : restored.planningPolicy }) !== state.stateHash) {
      return "итоги или правила расчёта не совпали с сохранённым состоянием";
    }
  } catch {
    // A malformed saved patch is reported in the constraint text, leaving the existing narrative available.
    return "сохранённое состояние не удалось восстановить для проверки итогов";
  }
  return { state, profiles };
}

function matchesDelta(before: PeriodExplanationState, after: PeriodExplanationState, delta: PeriodExplanationDelta | null) {
  return !!delta && finite(delta.calendarDays) && finite(delta.plannedCost) && finite(delta.fullCost)
    && delta.calendarDays === getProjectCalendarDayDiff(parseProjectDateKey(before.outcome.deadline!), parseProjectDateKey(after.outcome.deadline!))
    && Math.abs(delta.plannedCost - (cents(after.outcome.plannedCost!) - cents(before.outcome.plannedCost!)) / 100) < 1e-8
    && Math.abs(delta.fullCost - (cents(after.outcome.forecastAtCompletion!) - cents(before.outcome.forecastAtCompletion!)) / 100) < 1e-8;
}

function outcomeText(before: PeriodExplanationState, after: PeriodExplanationState) {
  const unchanged = before.outcome.deadline === after.outcome.deadline
    && cents(before.outcome.forecastAtCompletion!) === cents(after.outcome.forecastAtCompletion!);
  return `${unchanged ? "Финиш и полная стоимость не изменились; работы могли перераспределиться. " : ""}Финиш: ${date(before.outcome.deadline!)} → ${date(after.outcome.deadline!)}; полная стоимость проекта: ${money(before.outcome.forecastAtCompletion!)} → ${money(after.outcome.forecastAtCompletion!)}.`;
}

export function buildConstraintNarrative({ explanation, cache, source }: {
  explanation: PeriodCandidateExplanation; cache: PeriodExplanationCache; source?: ProjectSnapshot;
}): { summary: string[]; paragraphs: string[] } {
  const summary: string[] = [], paragraphs: string[] = [];
  const unavailable = (reason: string) => {
    const text = `Влияние бюджета и доступности сотрудников не подтверждено: ${reason}.`;
    return { summary: [text], paragraphs: [text] };
  };
  if (!Array.isArray(explanation.changedInputs) || explanation.changedInputs.some(input => !record(input)
      || typeof input.id !== "string" || typeof input.label !== "string" || !["budget", "availability", "wip"].includes(input.kind))
    || !Array.isArray(explanation.marginalEffects) || explanation.marginalEffects.some(effect => !record(effect)
      || typeof effect.inputId !== "string" || typeof effect.withoutKey !== "string" || typeof effect.withKey !== "string" || !strings(effect.affectedTaskIds))
    || !Array.isArray(explanation.jointEffects) || explanation.jointEffects.some(joint => !record(joint)
      || !strings(joint.inputIds) || !strings(joint.conflictKeys) || typeof joint.beforeKey !== "string" || typeof joint.afterKey !== "string")
    || !Array.isArray(explanation.chain) || explanation.chain.some(step => !record(step) || !strings(step.inputIds)
      || typeof step.beforeKey !== "string" || typeof step.afterKey !== "string")) {
    return unavailable("сохранённые списки условий или сравнений отсутствуют либо повреждены");
  }
  const inputs = explanation.changedInputs.filter(input => input.kind === "budget" || input.kind === "availability");
  if (!source) {
    const reason = "Нет исходного снимка расчёта: влияние бюджета и доступности сотрудников не подтверждено.";
    return { summary: [reason], paragraphs: [reason] };
  }
  const states = new Map<string, VerifiedState | string>();
  const read = (key: string) => {
    if (!states.has(key)) states.set(key, readState(cache, key, source));
    return states.get(key)!;
  };
  const candidate = read(explanation.candidateKey);
  const identityMatches = cache.inputFingerprint === explanation.inputFingerprint;
  if (typeof candidate !== "string") {
    const request = candidate.state.materialization.request;
    const requestedIds = [...request.budgetRows.map(row => `budget:${row.id}`), ...request.availabilityDrafts.map(row => `availability:${row.id}`)].sort();
    if (new Set(requestedIds).size !== requestedIds.length
      || buildSemanticHash(requestedIds) !== buildSemanticHash(inputs.map(input => input.id).sort())
      || buildSemanticHash(requestedIds) !== buildSemanticHash(explanation.marginalEffects.filter(effect => effect.inputId !== "wip").map(effect => effect.inputId).sort())) {
      return unavailable("список бюджетных ограничений или изменений доступности не совпал с сохранённым запросом");
    }
    const wip = explanation.changedInputs.find(input => input.kind === "wip");
    const enabled = new Set<string>();
    const expectedRequest = () => ({ ...request,
      activeBlockLimitPerResource: enabled.has("wip") ? wip?.after : normalizeProjectPlanningPolicy(source.planningPolicy).activeBlockLimitPerResource,
      budgetRows: request.budgetRows.filter(row => enabled.has(`budget:${row.id}`)),
      availabilityDrafts: request.availabilityDrafts.filter(row => enabled.has(`availability:${row.id}`)) });
    const chain = explanation.chain;
    let chainValid = chain.length === explanation.changedInputs.length + 2 && chain[0]?.kind === "rebuild"
      && chain[0].beforeKey === explanation.publishedKey && chain.at(-1)?.kind === "optimization"
      && chain.at(-1)?.afterKey === explanation.candidateKey && chain[0].inputIds.length === 0 && chain.at(-1)?.inputIds.length === 0;
    for (const [index, step] of chain.entries()) {
      const before = cache.states?.[step.beforeKey], after = cache.states?.[step.afterKey];
      const beforeRequest = before?.materialization?.request, afterRequest = after?.materialization?.request;
      if (!beforeRequest || !afterRequest || buildSemanticHash(beforeRequest) !== before?.requestHash
        || buildSemanticHash(beforeRequest) !== buildSemanticHash(expectedRequest())
        || index > 0 && chain[index - 1].afterKey !== step.beforeKey) chainValid = false;
      if (index > 0 && index < chain.length - 1) {
        const input = explanation.changedInputs[index - 1];
        if (step.kind !== "input" || step.inputIds.length !== 1 || step.inputIds[0] !== input?.id) chainValid = false;
        if (input) enabled.add(input.id);
      }
      if (!afterRequest || buildSemanticHash(afterRequest) !== after?.requestHash
        || buildSemanticHash(afterRequest) !== buildSemanticHash(expectedRequest())) chainValid = false;
    }
    if (!chainValid) return unavailable("цепочка изменений не соответствует исходному плану, условиям и выбранному варианту");
  }
  const missing = (kind: "budget" | "availability", label: string, reason: string) => {
    const prefix = kind === "budget" ? "Влияние бюджета" : "Доступность сотрудников";
    const detail = `${prefix}. ${label}: влияние на срок и полную стоимость не подтверждено — ${reason}.`;
    summary.push(`${prefix}: ${label} — влияние не подтверждено.`);
    paragraphs.push(detail);
  };
  const tasks = new Map(source.tasksData.filter(task => !task.isParent).map(task => [task.id, task.name]));
  const changedTasks = (before: VerifiedState, after: VerifiedState) => [...new Set([
    ...Object.keys(before.profiles), ...Object.keys(after.profiles),
  ])].filter(id => buildSemanticHash(before.profiles[id] ?? {}) !== buildSemanticHash(after.profiles[id] ?? {}));
  const taskParagraphs = (ids: string[], before: VerifiedState, after: VerifiedState) => ids.map(id =>
    `Работа «${tasks.get(id)}»: без этого условия — ${profileText(before.profiles[id] ?? {})}; с условием — ${profileText(after.profiles[id] ?? {})}.`);
  let unchangedBudgets = 0;

  for (const input of inputs) {
    if (input.kind === "wip") continue;
    if (!identityMatches || typeof candidate === "string") {
      missing(input.kind, input.label, !identityMatches ? "доказательства относятся к другому расчёту" : candidate as string);
      continue;
    }
    const request = candidate.state.materialization.request;
    const budget = input.kind === "budget" ? request.budgetRows.find(row => `budget:${row.id}` === input.id) : undefined;
    const draft = input.kind === "availability" ? request.availabilityDrafts.find(row => `availability:${row.id}` === input.id) : undefined;
    const factor = budget ?? draft;
    if (!factor || buildSemanticHash(factor) !== buildSemanticHash(input.after)
      || !isProjectDateKey(factor.startDate) || !isProjectDateKey(factor.endDate) || factor.startDate > factor.endDate
      || budget && (!finite(budget.budget) || budget.budget < 0)) {
      missing(input.kind, input.label, "само условие отсутствует или не совпало с запросом");
      continue;
    }
    const effect = explanation.marginalEffects.find(item => item.inputId === input.id);
    const before = effect ? read(effect.withoutKey) : "нет сравнения без этого условия";
    if (!effect || effect.withKey !== explanation.candidateKey || typeof before === "string") {
      missing(input.kind, input.label, typeof before === "string" ? before : "сравнение относится к другому варианту");
      continue;
    }
    const expectedWithout = { ...request,
      budgetRows: request.budgetRows.filter(row => `budget:${row.id}` !== input.id),
      availabilityDrafts: request.availabilityDrafts.filter(row => `availability:${row.id}` !== input.id) };
    const changed = changedTasks(before, candidate);
    if (buildSemanticHash(before.state.materialization.request) !== buildSemanticHash(expectedWithout)
      || buildSemanticHash(before.state.materialization.planningPolicy) !== buildSemanticHash(candidate.state.materialization.planningPolicy)
      || !matchesDelta(before.state, candidate.state, effect.delta)
      || [...tasks.keys()].some(id => !Object.hasOwn(before.profiles, id) || !Object.hasOwn(candidate.profiles, id))
      || changed.some(id => !tasks.has(id))
      || buildSemanticHash([...changed].sort()) !== buildSemanticHash([...effect.affectedTaskIds].sort())) {
      missing(input.kind, input.label, "контрольные условия, изменения работ или итоговая разница не совпали");
      continue;
    }
    const periodLabel = `${date(factor.startDate)} — ${date(factor.endDate)}`;
    const outcomes = outcomeText(before.state, candidate.state);
    const noProjectEffect = before.state.outcome.deadline === candidate.state.outcome.deadline
      && cents(before.state.outcome.forecastAtCompletion!) === cents(candidate.state.outcome.forecastAtCompletion!);
    if (budget) {
      const withoutPeriods = Array.isArray(before.state.outcome.periods) ? before.state.outcome.periods.filter(row => row?.id === budget.id) : [];
      const withPeriods = Array.isArray(candidate.state.outcome.periods) ? candidate.state.outcome.periods.filter(row => row?.id === budget.id) : [];
      const withoutPeriod = withoutPeriods.length === 1 ? withoutPeriods[0] : undefined;
      const withPeriod = withPeriods.length === 1 ? withPeriods[0] : undefined;
      if (!finite(withoutPeriod?.forecastAtCompletion) || !finite(withPeriod?.forecastAtCompletion)) {
        missing(input.kind, budget.label, "нет подтверждённого расхода периода без лимита и с лимитом");
        continue;
      }
      const description = `«${budget.label}», ${periodLabel}, лимит ${money(budget.budget)}`;
      paragraphs.push(`Влияние бюджета. ${description}${input.before === null ? "; лимит ранее не был задан" : ""}. При остальных тех же условиях расход без этого лимита — ${money(withoutPeriod.forecastAtCompletion)}, с лимитом — ${money(withPeriod.forecastAtCompletion)}. ${outcomes} Изменилось размещение работ: ${changed.length}.`);
      paragraphs.push(...taskParagraphs(changed, before, candidate));
      if (noProjectEffect && !changed.length && cents(withoutPeriod.forecastAtCompletion) === cents(withPeriod.forecastAtCompletion)) {
        unchangedBudgets++;
      } else {
        summary.push(`Влияние бюджета: ${description}. При остальных тех же условиях, без этого лимита → с лимитом: расход ${money(withoutPeriod.forecastAtCompletion)} → ${money(withPeriod.forecastAtCompletion)}; ${noProjectEffect ? "финиш и полная стоимость не изменились" : `финиш ${date(before.state.outcome.deadline!)} → ${date(candidate.state.outcome.deadline!)}, полная стоимость ${money(before.state.outcome.forecastAtCompletion!)} → ${money(candidate.state.outcome.forecastAtCompletion!)}`}.`);
      }
    } else if (draft) {
      const resource = source.resources.find(item => item.id === draft.resourceId);
      if (!resource) { missing(input.kind, input.label, "сотрудник отсутствует в исходном снимке"); continue; }
      const types = { vacation: "отпуск", sick: "больничный", dayoff: "отгул" };
      if (!Object.hasOwn(types, draft.type)) { missing(input.kind, input.label, "тип отсутствия неизвестен"); continue; }
      const description = `${`${resource.firstName} ${resource.lastName}`.trim()}: ${types[draft.type]}, ${periodLabel}`;
      const absence = effect.absence;
      let measuredAbsence: PeriodAbsenceExposure | undefined;
      if (absence) {
        try {
          measuredAbsence = measurePeriodAbsenceExposure({ source, withRequest: request,
            withoutRequest: before.state.materialization.request, draft, withState: { ...candidate.state, profiles: candidate.profiles },
            withoutState: { ...before.state, profiles: before.profiles } });
        } catch {
          // The visible missing-capacity message preserves the rest of the candidate's explanation.
          measuredAbsence = undefined;
        }
      }
      let capacity = "Потеря доступных часов не подтверждена: нет сохранённой оценки доступности.";
      if (absence && buildSemanticHash(absence) === buildSemanticHash(measuredAbsence)
        && absence.resourceId === draft.resourceId && absence.startDate === draft.startDate && absence.endDate === draft.endDate
        && finite(absence.lostCapacityHours) && Array.isArray(absence.capacityByDate)
        && new Set(absence.capacityByDate.map(day => day.date)).size === absence.capacityByDate.length
        && absence.capacityByDate.length === getProjectCalendarDayDiff(parseProjectDateKey(draft.startDate), parseProjectDateKey(draft.endDate)) + 1
        && absence.capacityByDate.every(day => isProjectDateKey(day.date) && day.date >= draft.startDate && day.date <= draft.endDate
          && finite(day.beforeHours) && finite(day.afterHours) && day.beforeHours >= 0 && day.afterHours >= 0)
        && Math.abs(absence.capacityByDate.reduce((sum, day) => sum + day.beforeHours - day.afterHours, 0) - absence.lostCapacityHours) < 0.0001) {
        capacity = absence.lostCapacityHours > 0 ? `Доступность уменьшилась на ${number(absence.lostCapacityHours)} ч.`
          : absence.lostCapacityHours < 0 ? `Доступность увеличилась на ${number(-absence.lostCapacityHours)} ч.` : "Доступные часы не изменились.";
      }
      paragraphs.push(`Доступность сотрудников. ${description}. ${capacity} При остальных тех же условиях: ${outcomes} Изменилось размещение работ: ${changed.length}.`);
      paragraphs.push(...taskParagraphs(changed, before, candidate));
      summary.push(`Доступность сотрудников: ${description}; ${capacity.charAt(0).toLowerCase()}${capacity.slice(1)} При остальных тех же условиях, без этого изменения → с изменением: ${noProjectEffect ? "финиш и полная стоимость не изменились; работы могли перераспределиться." : `финиш ${date(before.state.outcome.deadline!)} → ${date(candidate.state.outcome.deadline!)}; полная стоимость ${money(before.state.outcome.forecastAtCompletion!)} → ${money(candidate.state.outcome.forecastAtCompletion!)}.`} Изменилось размещение работ: ${changed.length}.`);
    }
  }
  if (unchangedBudgets) summary.push(`Влияние бюджета: ${unchangedBudgets === 1 ? "для одного лимита" : `для ${unchangedBudgets} лимитов`} расход периода, финиш и полная стоимость проекта не изменились.`);
  const request = typeof candidate === "string" ? undefined : candidate.state.materialization.request;
  if (!inputs.some(input => input.kind === "availability")) {
    if (identityMatches && request?.availabilityDrafts.length === 0) {
      const detail = "Доступность сотрудников: новых ограничений не добавлено. Расчёт учитывает действующие календари и ранее заданные отсутствия.";
      summary.push(detail); paragraphs.push(detail);
    } else {
      missing("availability", "учёт доступности", typeof candidate === "string" ? candidate : "сведения о новых ограничениях отсутствуют или не совпали");
    }
  }
  const safeJointStates = explanation.chain.every(step => [step.beforeKey, step.afterKey].every(key => {
    const state = cache.states?.[key];
    return !state || !state.complete || (state.valid ? record(state.outcome) : record(state.quality));
  }));
  const expectedJoints = safeJointStates ? buildPeriodJointEffects(explanation.chain, cache.states ?? {}) : [];
  const relevantJoint = (joint: PeriodJointEffect) => joint.inputIds.some(id => inputs.some(input => input.id === id));
  const jointIdentities = (joints: PeriodJointEffect[]) => joints.filter(relevantJoint)
    .map(joint => buildSemanticHash({ ...joint, delta: null })).sort();
  if (buildSemanticHash(jointIdentities(expectedJoints)) !== buildSemanticHash(jointIdentities(explanation.jointEffects))) {
    paragraphs.push("Совместное влияние на срок и полную стоимость не подтверждено: в сохранённом объяснении пропущено совместное сравнение условий или обнаружен повтор.");
    summary.push("Совместное влияние ограничений не подтверждено: совместное сравнение отсутствует, повторено или не совпало.");
    return { summary, paragraphs };
  }
  for (const joint of explanation.jointEffects) {
    if (!relevantJoint(joint)) continue;
    const before = read(joint.beforeKey), after = read(joint.afterKey);
    const knownIds = new Set(explanation.changedInputs.map(input => input.id));
    const expected = expectedJoints.find(item => buildSemanticHash({ ...joint, delta: item.delta }) === buildSemanticHash(item));
    const verified = identityMatches && typeof before !== "string" && typeof after !== "string"
      && joint.inputIds.length >= 2 && new Set(joint.inputIds).size === joint.inputIds.length
      && joint.inputIds.every(id => knownIds.has(id)) && !!expected
      && matchesDelta(before.state, after.state, joint.delta);
    const labels = joint.inputIds.map(id => explanation.changedInputs.find(input => input.id === id)?.label ?? id).join("; ");
    const detail = `Совместное влияние условий «${labels}». ${verified && typeof before !== "string" && typeof after !== "string" ? outcomeText(before.state, after.state) : "Совместное влияние на срок и полную стоимость не подтверждено: нет полного проверенного сравнения."} Этот вклад нельзя приписывать отдельному условию; эффекты перекрывающихся ограничений не складываются.`;
    paragraphs.push(detail);
    summary.push(`${verified ? "Совместное влияние ограничений показано отдельно" : "Совместное влияние ограничений не подтверждено"}: эффекты не складываются и не приписываются одному условию.`);
  }
  return { summary, paragraphs };
}
