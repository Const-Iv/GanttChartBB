import { describe, expect, it, vi } from "vitest";
import type { ProjectSnapshot, Task } from "@/lib/types";
import { parseProjectDateKey } from "@/lib/schedule/projectTimeZone";
import { buildSemanticHash } from "@/lib/planning-optimization/stableHash";
import { calculatePeriodPlanPreview } from "./calculatePeriodPlanPreview";
import { buildConstraintNarrative } from "./constraintNarrative";
import * as placement from "./placePeriodQueue";
import * as forecast from "./periodForecast";
import type { PeriodPlanningRequest } from "./types";

const request: PeriodPlanningRequest = { kind: "custom", range: { kind: "custom", id: "qa", label: "QA",
  startDate: "2026-09-07", endDate: "2026-09-30" }, freezeMode: "status", freezeBoundary: "2026-09-07",
  activeBlockLimitPerResource: 3, budgetRows: [], availabilityDrafts: [] };
const source = (): ProjectSnapshot => {
  const task: Task = { id: "task", name: "Подготовить отчёт", startDate: parseProjectDateKey("2026-09-07"), duration: 1,
    work: 8, dependencies: [], status: "todo", progress: 0, groupId: "group", parentId: null, isParent: false,
    isCollapsed: false, level: 0, order: 1, assignedResources: ["r1"] };
  return { tasksData: [task], groups: [], roles: [], taskTypes: [], workNorms: [], epicTemplates: [],
    resources: ["r1", "r2"].map(id => ({ id, firstName: "Анна", lastName: id, roleId: null,
      color: "#000", maxUnits: 40, hourlyRate: 10, isActive: true })),
    assignments: [{ taskId: task.id, resourceId: "r1", units: 100, actualHours: 0 }],
    resourceRates: [], resourceLoads: [], resourcePayments: [], resourceCalendars: [], serviceExpenses: [], reportingPeriods: [],
    weeklyProfile: null, weeklyReportHistory: [], weeklyReportLineConfig: [],
    planningPolicy: { activeBlockLimitPerResource: 3, source: "project_default", sourceScenarioId: null,
      deadlineBufferMode: "none", deadlineBufferValue: 0 },
    projectStartDate: parseProjectDateKey("2026-09-07"), projectName: "Проверка пояснений" };
};
const leave = (id = "leave", resourceId = "r1"): PeriodPlanningRequest["availabilityDrafts"][number] => ({
  id, resourceId, startDate: "2026-09-07", endDate: "2026-09-07", type: "vacation",
});
const zeroBudget = { id: "zero", label: "Первый день", startDate: "2026-09-07", endDate: "2026-09-07", budget: 0 };
const calculate = (planningRequest = request, snapshot = source()) => {
  const preview = calculatePeriodPlanPreview({ snapshot, request: planningRequest });
  const cache = preview.optimizationReceipt!.periodExplanations!;
  const explanation = cache.explanations[cache.candidates[preview.optimizationCandidateId!]];
  return { source: snapshot, cache, explanation };
};
const text = (input: ReturnType<typeof calculate>) => buildConstraintNarrative(input).paragraphs.join(" ");
const rehashBudgetState = (input: ReturnType<typeof calculate>, key: string) => {
  const state = input.cache.states[key];
  state.stateHash = buildSemanticHash({ profiles: input.cache.profileSets[state.profileSetKey!], outcome: state.outcome,
    calendars: input.source.resourceCalendars, policy: state.materialization.planningPolicy });
};
const calculateJoint = () => {
  const snapshot = source();
  snapshot.tasksData[0].constraintType = "FNLT";
  snapshot.tasksData[0].constraintDate = parseProjectDateKey("2026-09-08");
  snapshot.resourceCalendars = [{ resourceId: "r1", workingDays: [1, 2, 3, 4, 5], workingHoursPerDay: 8,
    exceptions: ["a", "b"].map((id, index) => ({ id, type: "vacation" as const,
      startDate: parseProjectDateKey(index === 0 ? "2026-09-09" : "2026-09-08"),
      endDate: parseProjectDateKey(index === 0 ? "2026-09-09" : "2026-09-08") })) }];
  return calculate({ ...request, availabilityDrafts: [leave("a"),
    { ...leave("b"), startDate: "2026-09-09", endDate: "2026-09-09" }] }, snapshot);
};

describe("constraint narrative from saved controls", () => {
  it("explains a zero budget as a real limit and separates its limit from measured spending", () => {
    const input = calculate({ ...request, budgetRows: [zeroBudget] });
    const result = buildConstraintNarrative(input);
    expect(result.summary.join(" ")).toContain("лимит $0,00");
    expect(text(input)).toContain("лимит ранее не был задан");
    expect(text(input)).toContain("расход без этого лимита — $80,00, с лимитом — $0,00");
    expect(text(input)).toContain("7 сентября 2026 → 8 сентября 2026");
    expect(text(input)).toContain("$80,00 → $80,00");
    expect(text(input)).toContain("Подготовить отчёт");
    expect(text(input)).toContain("7 сентября 2026: 8 ч");
    expect(text(input)).not.toContain("рабочих дней");
  });

  it("reports an independently measured budget with no effect", () => {
    const input = calculate({ ...request, budgetRows: [{ ...zeroBudget, budget: 100 }] });
    expect(text(input)).toContain("Финиш и полная стоимость не изменились");
    expect(text(input)).toContain("$80,00 → $80,00");
    expect(text(input)).toContain("расход без этого лимита — $80,00, с лимитом — $80,00");
  });

  it("names the employee, dates, capacity loss and each changed task from the matching controls", () => {
    const input = calculate({ ...request, availabilityDrafts: [leave()] });
    expect(text(input)).toContain("Анна r1: отпуск");
    expect(text(input)).toContain("Доступность уменьшилась на 8 ч");
    expect(text(input)).toContain("Изменилось размещение работ: 1");
    expect(text(input)).toContain("«Подготовить отчёт»: без этого условия — 7 сентября 2026: 8 ч; с условием — 8 сентября 2026: 8 ч");
    expect(buildConstraintNarrative(input).summary.join(" ")).toContain("7 сентября 2026 → 8 сентября 2026");
  });

  it("separates lost capacity from a confirmed zero project effect", () => {
    const input = calculate({ ...request, availabilityDrafts: [leave("unused", "r2")] });
    expect(text(input)).toContain("Доступность уменьшилась на 8 ч");
    expect(text(input)).toContain("Финиш и полная стоимость не изменились");
    expect(text(input)).toContain("Изменилось размещение работ: 0");
  });

  it("mentions existing calendars only with a matching source and complete candidate proof", () => {
    const input = calculate();
    expect(buildConstraintNarrative(input).summary).toContain("Доступность сотрудников: новых ограничений не добавлено. Расчёт учитывает действующие календари и ранее заданные отсутствия.");
    expect(buildConstraintNarrative({ ...input, source: undefined }).summary.join(" ")).toContain("Нет исходного снимка");
    input.cache.states[input.explanation.candidateKey].complete = false;
    expect(buildConstraintNarrative(input).summary.join(" ")).not.toContain("учитывает действующие календари");
  });

  it("keeps every affected task in the detailed explanation", () => {
    const snapshot = source();
    const task = snapshot.tasksData[0];
    snapshot.tasksData = Array.from({ length: 6 }, (_, index) => ({ ...task, id: `work-${index}`,
      name: `Работа ${index + 1}`, order: index,
      dependencies: index ? [{ predecessorId: `work-${index - 1}`, type: "FS", lag: 0 }] : [] }));
    snapshot.assignments = snapshot.tasksData.map(item => ({ taskId: item.id, resourceId: "r1", units: 100, actualHours: 0 }));
    const input = calculate({ ...request, availabilityDrafts: [leave()] }, snapshot);
    const changed = input.explanation.marginalEffects.find(item => item.inputId === "availability:leave")!.affectedTaskIds;
    expect(changed.length).toBeGreaterThan(3);
    for (const id of changed) expect(text(input)).toContain(`«${snapshot.tasksData.find(item => item.id === id)!.name}»`);
  });

  it("does not invent lost capacity when absence exposure is missing or inconsistent", () => {
    const input = calculate({ ...request, availabilityDrafts: [leave()] });
    const effect = input.explanation.marginalEffects.find(item => item.inputId === "availability:leave")!;
    effect.absence!.capacityByDate = [];
    expect(text(input)).toContain("Потеря доступных часов не подтверждена");
    expect(text(input)).not.toContain("Доступность уменьшилась");
    delete effect.absence;
    expect(text(input)).toContain("Потеря доступных часов не подтверждена");
  });

  it("rejects a self-consistent absence exposure that disagrees with calendars and assignments", () => {
    const input = calculate({ ...request, availabilityDrafts: [leave()] });
    const absence = input.explanation.marginalEffects.find(item => item.inputId === "availability:leave")!.absence!;
    absence.lostCapacityHours = 4;
    absence.capacityByDate[0].beforeHours = 4;
    expect(text(input)).toContain("Потеря доступных часов не подтверждена");
    expect(text(input)).not.toContain("Доступность уменьшилась на 4 ч");
    expect(text(input)).not.toContain("Доступные часы не изменились");
  });

  it("uses a human explanation for an unknown saved absence type", () => {
    const input = calculate({ ...request, availabilityDrafts: [leave()] });
    const state = input.cache.states[input.explanation.candidateKey];
    Object.assign(state.materialization.request.availabilityDrafts[0], { type: "unknown" });
    input.explanation.changedInputs.find(item => item.kind === "availability")!.after = structuredClone(state.materialization.request.availabilityDrafts[0]);
    state.requestHash = buildSemanticHash(state.materialization.request);
    expect(text(input)).toContain("тип отсутствия неизвестен");
    expect(text(input)).not.toContain("undefined");
  });

  it.each(["changedInputs", "marginalEffects", "jointEffects"] as const)("keeps missing or malformed %s isolated to constraint text", field => {
    for (const invalid of [undefined, {}, [null]]) {
      const input = calculate({ ...request, availabilityDrafts: [leave()] });
      Reflect.set(input.explanation, field, invalid);
      expect(() => buildConstraintNarrative(input)).not.toThrow();
      expect(text(input)).toContain("списки условий или сравнений отсутствуют либо повреждены");
    }
  });

  it.each(["changedInputs", "marginalEffects"] as const)("does not omit a requested restriction missing from %s", field => {
    const input = calculate({ ...request, budgetRows: [zeroBudget], availabilityDrafts: [leave()] });
    input.explanation[field].pop();
    expect(text(input)).toContain("не совпал с сохранённым запросом");
    expect(text(input)).not.toContain("Финиш и полная стоимость не изменились");
  });

  it("does not infer a zero effect when a task is omitted from both correctly hashed profile maps", () => {
    const input = calculate({ ...request, budgetRows: [{ ...zeroBudget, budget: 100 }] });
    const effect = input.explanation.marginalEffects.find(item => item.inputId === "budget:zero")!;
    for (const key of [effect.withoutKey, effect.withKey]) {
      const state = input.cache.states[key];
      const profiles = { ...input.cache.profileSets[state.profileSetKey!] };
      delete profiles.task;
      state.profileSetKey = buildSemanticHash(profiles);
      input.cache.profileSets[state.profileSetKey] = profiles;
    }
    expect(text(input)).toContain("не подтверждено");
    expect(text(input)).not.toContain("Финиш и полная стоимость не изменились");
  });

  it("accepts harmless floating-point noise in a saved monetary delta", () => {
    const input = calculate({ ...request, budgetRows: [zeroBudget] });
    const effect = input.explanation.marginalEffects.find(item => item.inputId === "budget:zero")!;
    const before = input.cache.states[effect.withoutKey], after = input.cache.states[effect.withKey];
    before.outcome.plannedCost = before.outcome.forecastAtCompletion = 0.1;
    after.outcome.plannedCost = after.outcome.forecastAtCompletion = 0.3;
    effect.delta!.plannedCost = effect.delta!.fullCost = 0.3 - 0.1;
    rehashBudgetState(input, before.key);
    rehashBudgetState(input, after.key);
    expect(text(input)).toContain("$0,10 → $0,30");
    expect(text(input)).not.toContain("не подтверждено");
  });

  it.each(["outcome", "policy"])("rejects a stale state hash after a saved %s change", field => {
    const input = calculate({ ...request, budgetRows: [zeroBudget] });
    const state = input.cache.states[input.explanation.candidateKey];
    if (field === "outcome") state.outcome.forecastAtCompletion = 70;
    else state.materialization.planningPolicy.activeBlockLimitPerResource = 4;
    expect(text(input)).toContain("итоги или правила расчёта не совпали");
    expect(text(input)).not.toContain("расход без этого лимита");
  });

  it.each(["endpoint", "adjacent", "foreignRequest", "inputCoverage"])("rejects chain %s drift", damage => {
    const input = calculate({ ...request, budgetRows: [zeroBudget], availabilityDrafts: [leave()] });
    const chain = input.explanation.chain;
    if (damage === "endpoint") chain[0].beforeKey = input.explanation.candidateKey;
    if (damage === "adjacent") chain[1].beforeKey = input.explanation.publishedKey;
    if (damage === "foreignRequest") { chain[1].afterKey = input.explanation.publishedKey; chain[2].beforeKey = input.explanation.publishedKey; }
    if (damage === "inputCoverage") chain[1].inputIds = [];
    expect(text(input)).toContain("цепочка изменений не соответствует");
  });

  it("does not hide a joint comparison omitted from the saved explanation", () => {
    const input = calculateJoint();
    input.explanation.jointEffects = [];
    expect(text(input)).toContain("пропущено совместное сравнение");
    expect(buildConstraintNarrative(input).summary.join(" ")).toContain("Совместное влияние ограничений не подтверждено");
  });

  it("does not confirm or repeat a duplicated joint comparison", () => {
    const input = calculateJoint();
    input.explanation.jointEffects.push(structuredClone(input.explanation.jointEffects[0]));
    const narrative = buildConstraintNarrative(input);
    expect(narrative.paragraphs.filter(paragraph => paragraph.startsWith("Совместное влияние"))).toHaveLength(1);
    expect(narrative.paragraphs.join(" ")).toContain("обнаружен повтор");
    expect(narrative.summary.join(" ")).not.toContain("Совместное влияние ограничений показано отдельно");
  });

  it("ignores a joint entry outside budget and availability scope", () => {
    const input = calculate({ ...request, activeBlockLimitPerResource: 10 });
    input.explanation.jointEffects.push({ firstStep: 0, lastStep: 1, inputIds: ["wip"],
      beforeKey: input.explanation.publishedKey, afterKey: input.explanation.candidateKey, conflictKeys: [],
      delta: { calendarDays: 0, plannedCost: 0, fullCost: 0 } });
    expect(text(input)).not.toContain("Совместное влияние");
  });

  it("rejects duplicate saved period outcomes even when their state hash matches", () => {
    const input = calculate({ ...request, budgetRows: [zeroBudget] });
    const state = input.cache.states[input.explanation.candidateKey];
    state.outcome.periods.push({ ...state.outcome.periods[0] });
    rehashBudgetState(input, state.key);
    expect(text(input)).toContain("нет подтверждённого расхода периода");
  });

  it("keeps constraint text available when the pure exposure verifier cannot read its inputs", () => {
    const input = calculate({ ...request, availabilityDrafts: [leave()] });
    Reflect.set(input.source, "assignments", null);
    expect(() => buildConstraintNarrative(input)).not.toThrow();
    expect(text(input)).toContain("Потеря доступных часов не подтверждена");
    expect(text(input)).toContain("Подготовить отчёт");
  });

  it.each(["budgetLabel", "budgetDate", "budgetMoney", "draftResource", "draftDate"])("handles malformed runtime %s data without throwing", damage => {
    const input = calculate({ ...request, budgetRows: [zeroBudget], availabilityDrafts: [leave()] });
    const state = input.cache.states[input.explanation.candidateKey], savedRequest = state.materialization.request;
    if (damage === "budgetLabel") Reflect.set(savedRequest.budgetRows[0], "label", null);
    if (damage === "budgetDate") savedRequest.budgetRows[0].endDate = "invalid";
    if (damage === "budgetMoney") savedRequest.budgetRows[0].budget = Number.NaN;
    if (damage === "draftResource") savedRequest.availabilityDrafts[0].resourceId = "missing";
    if (damage === "draftDate") savedRequest.availabilityDrafts[0].startDate = "invalid";
    state.requestHash = buildSemanticHash(savedRequest);
    expect(() => buildConstraintNarrative(input)).not.toThrow();
    expect(text(input)).toContain("не подтверждено");
    expect(text(input)).not.toContain("undefined");
  });

  it.each(["control", "profile", "profileHash", "profileKey", "outcome", "periodOutcome", "delta", "fractionalDelta", "incomplete", "validation", "request"])(
    "does not call missing or inconsistent %s proof a zero effect", damage => {
      const input = calculate({ ...request, budgetRows: [zeroBudget] });
      const effect = input.explanation.marginalEffects.find(item => item.inputId === "budget:zero")!;
      const state = input.cache.states[effect.withoutKey];
      if (damage === "control") delete input.cache.states[effect.withoutKey];
      if (damage === "profile") delete input.cache.profileSets[state.profileSetKey!];
      if (damage === "profileHash") input.cache.profileSets[state.profileSetKey!].task = {};
      if (damage === "profileKey") { state.profiles = input.cache.profileSets[state.profileSetKey!]; delete state.profileSetKey; }
      if (damage === "outcome") state.outcome.forecastAtCompletion = null;
      if (damage === "periodOutcome") state.outcome.periods = [];
      if (damage === "delta") effect.delta!.calendarDays = 99;
      if (damage === "fractionalDelta") effect.delta!.fullCost = 0.001;
      if (damage === "incomplete") state.complete = false;
      if (damage === "validation") state.validation.violations.push({ code: "bad", taskId: null });
      if (damage === "request") { state.materialization.request.budgetRows = [zeroBudget]; state.requestHash = buildSemanticHash(state.materialization.request); }
      expect(text(input)).toContain("не подтверждено");
      expect(text(input)).not.toContain("расход без этого лимита");
      expect(text(input)).not.toContain("Финиш и полная стоимость не изменились");
    });

  it("never infers individual effects or sums overlapping restrictions", () => {
    const input = calculateJoint();
    expect(input.explanation.jointEffects).toHaveLength(1);
    expect(buildConstraintNarrative(input).summary.join(" ")).toContain("Совместное влияние ограничений показано отдельно");
    expect(text(input)).toContain("Совместное влияние");
    expect(text(input)).toContain("не складываются");
    expect(text(input)).toContain("отдельному условию");
    expect(text(input)).not.toContain("Финиш и полная стоимость не изменились");
  });

  it.each(["keys", "input", "duplicateInput", "conflict", "step"])("rejects altered joint %s evidence", damage => {
    const input = calculateJoint();
    const joint = input.explanation.jointEffects[0];
    if (damage === "keys") { joint.beforeKey = input.explanation.publishedKey; joint.afterKey = input.explanation.candidateKey; }
    if (damage === "input") joint.inputIds[0] = "availability:invented";
    if (damage === "duplicateInput") joint.inputIds[1] = joint.inputIds[0];
    if (damage === "conflict") joint.conflictKeys = [];
    if (damage === "step") joint.firstStep = 0;
    expect(text(input)).toContain("Совместное влияние на срок и полную стоимость не подтверждено");
    expect(buildConstraintNarrative(input).summary.join(" ")).not.toContain("Совместное влияние ограничений показано отдельно");
  });

  it("only reads proof and never runs placement, forecasts or writes to its input", () => {
    const input = calculate({ ...request, budgetRows: [zeroBudget], availabilityDrafts: [leave()] });
    const before = JSON.stringify(input);
    const solver = vi.spyOn(placement, "placePeriodQueue"), forecastSpy = vi.spyOn(forecast, "calculateProjectForecast");
    try {
      for (let i = 0; i < 3; i++) buildConstraintNarrative(input);
      expect(solver).not.toHaveBeenCalled();
      expect(forecastSpy).not.toHaveBeenCalled();
      expect(JSON.stringify(input)).toBe(before);
    } finally { solver.mockRestore(); forecastSpy.mockRestore(); }
  });
});
