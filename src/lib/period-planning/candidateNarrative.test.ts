import { beforeAll, describe, expect, it, vi } from "vitest";
import type { ProjectSnapshot } from "@/lib/types";
import type { PlanningOptimizationReceipt } from "@/lib/planning-optimization/types";
import { serializeSnapshot } from "@/lib/api";
import { createCedarProject, createCedarRequest } from "../../../tests/fixtures/period-planning-demo/cedar.mjs";
import { calculatePeriodPlanScenarioSchedule } from "./calculatePeriodPlanScenarioSchedule";
import * as forecast from "./periodForecast";
import { createCandidateNarrativeReader } from "./candidateNarrative";
import type { PeriodPlanningRequest } from "./types";

let source: ProjectSnapshot;
let receipt: PlanningOptimizationReceipt;
let id: string;
beforeAll(() => {
  source = createCedarProject("2026-10-14") as unknown as ProjectSnapshot;
  const request = createCedarRequest(source, "baseline", "2026-10-14") as PeriodPlanningRequest;
  const result = calculatePeriodPlanScenarioSchedule({ snapshot: source, request, projectId: "cedar-demo", projectRevision: 1,
    optimizationScope: "current-only" });
  receipt = result.optimizationReceipt!;
  id = result.selectedCandidateId!;
});

describe("candidate narrative from measured outcomes", () => {
  it("reconciles administrative-only savings without changing the source or receipt", () => {
    const oldSource = serializeSnapshot(source), oldReceipt = JSON.stringify(receipt);
    const reader = createCandidateNarrativeReader(receipt, source);
    const narrative = reader.get(id)!;
    expect(narrative.costs).toMatchObject({ before: { tasks: 26142, admin: 7370.4, services: 476, total: 33988.4 },
      after: { tasks: 26142, admin: 6852, services: 476, total: 33470 } });
    expect(narrative.summary.join(" ")).toContain("размещены плотнее");
    expect(narrative.summary.join(" ")).toContain("Объём задач сохранился");
    expect(narrative.summary[0]).toContain("размещены плотнее");
    expect(narrative.summary[1]).toContain("Экономия $518,40 полностью приходится на 6 рабочих дней административных расходов. Объём задач сохранился.");
    expect(narrative.summary.slice(2).join(" ")).toContain("Влияние бюджета");
    expect(narrative.summary.slice(2).join(" ")).toContain("Доступность сотрудников");
    expect(narrative.constraints.paragraphs.join(" ")).toContain("Влияние бюджета");
    expect(narrative.costs!.paragraphs.join(" ")).toContain("6 рабочих дней × $86,40 = $518,40");
    const changes = reader.tasksFor(narrative);
    expect(changes).toHaveLength(48);
    expect(new Set(changes.map(row => row.taskId)).size).toBe(48);
    expect(changes.filter(row => row.issues.length)).toEqual([]);
    expect(narrative.rows.filter(row => row.change === "unchanged")).toHaveLength(4);
    expect(serializeSnapshot(source)).toEqual(oldSource);
    expect(JSON.stringify(receipt)).toBe(oldReceipt);
  });

  it("memoizes measurements and leaves display/click paths free of search", () => {
    const spy = vi.spyOn(forecast, "calculateProjectForecast");
    const reader = createCandidateNarrativeReader(receipt, source);
    const first = reader.get(id)!;
    const calls = spy.mock.calls.length;
    expect(calls).toBe(2);
    for (let repeat = 0; repeat < 10; repeat++) {
      expect(reader.get(id)).toBe(first);
      reader.tasksFor(first);
    }
    expect(spy.mock.calls).toHaveLength(calls);
    spy.mockRestore();
  });

  it("keeps dated work but does not claim permission or cost reasons without its original source", () => {
    const reader = createCandidateNarrativeReader(JSON.parse(JSON.stringify(receipt)), undefined);
    const narrative = reader.get(id)!;
    expect(narrative.costs).toBeNull();
    expect(narrative.summary.join(" ")).toContain("Нет исходного снимка");
    const changes = reader.tasksFor(narrative);
    expect(changes).toHaveLength(48);
    expect(changes.every(row => row.issues.length > 0)).toBe(true);
    expect(changes.every(row => row.permission.includes("не подтверждена"))).toBe(true);
  });

  it("does not silently replace stored costs with financial data from a changed source", () => {
    const changed = { ...source, resources: source.resources.map(resource => ({ ...resource, hourlyRate: resource.hourlyRate + 1 })),
      resourceRates: source.resourceRates.map(rate => ({ ...rate, hourlyRate: rate.hourlyRate + 1 })) };
    const narrative = createCandidateNarrativeReader(receipt, changed).get(id)!;
    expect(narrative.costs).toBeNull();
    expect(narrative.costIssue).toContain("не совпал");
    expect(narrative.summary.join(" ")).toContain("Статьи изменения пока не подтверждены");
  });

  it("treats a missing proof and original baseline as unavailable instead of fabricating changes", () => {
    const reader = createCandidateNarrativeReader(receipt, source);
    expect(reader.get("baseline")).toBeNull();
    expect(reader.get("missing")).toBeNull();
    const broken = JSON.parse(JSON.stringify(receipt)) as PlanningOptimizationReceipt;
    const explanation = broken.periodExplanations!.explanations[broken.periodExplanations!.candidates[id]];
    broken.periodExplanations!.taskChangeSets[explanation.taskChangesKey!] = [];
    expect(createCandidateNarrativeReader(broken, source).get(id)).toBeNull();
  });

  it("does not call a corrected work ledger unchanged scope", () => {
    const corrected = JSON.parse(JSON.stringify(receipt)) as PlanningOptimizationReceipt;
    const explanation = corrected.periodExplanations!.explanations[corrected.periodExplanations!.candidates[id]];
    explanation.addedTaskIds = ["new-work"];
    const narrative = createCandidateNarrativeReader(corrected, source).get(id)!;
    expect(narrative.preserved).toBe(false);
    expect(narrative.volume).toContain("добавлено работ: 1");
    expect(narrative.summary.join(" ")).not.toContain("те же работы");
  });
  it("does not claim preserved volume when a candidate omits planned hours", () => {
    const changed = JSON.parse(JSON.stringify(receipt)) as PlanningOptimizationReceipt;
    const explanation = changed.periodExplanations!.explanations[changed.periodExplanations!.candidates[id]];
    explanation.taskChanges = structuredClone(createCandidateNarrativeReader(receipt, source).get(id)!.rows);
    delete explanation.taskChangesKey;
    const row = explanation.taskChanges.find(row => row.change !== "unchanged" && row.actualHours === 0)!;
    row.after = { [Object.keys(row.after)[0]]: 1 };
    const narrative = createCandidateNarrativeReader(changed, source).get(id)!;
    expect(narrative.preserved).toBe(false);
    expect(narrative.summary.join(" ")).not.toContain("Объём задач сохранился");
    expect(createCandidateNarrativeReader(changed, source).tasksFor(narrative).find(item => item.taskId === row.taskId)!.verified).toBe(false);
  });

  it("accepts a prior replan's remainder-only profile while preserving actual work", () => {
    const changed = JSON.parse(JSON.stringify(receipt)) as PlanningOptimizationReceipt;
    const explanation = changed.periodExplanations!.explanations[changed.periodExplanations!.candidates[id]];
    explanation.taskChanges = structuredClone(createCandidateNarrativeReader(receipt, source).get(id)!.rows);
    delete explanation.taskChangesKey;
    const row = explanation.taskChanges.find(row => row.change !== "unchanged" && row.actualHours > 0)!;
    row.before = { ...row.after };
    expect(createCandidateNarrativeReader(changed, source).get(id)!.preserved).toBe(true);
  });

  it("does not crash for incomplete saved proof maps or outcome dates", () => {
    const changed = JSON.parse(JSON.stringify(receipt)) as PlanningOptimizationReceipt;
    const explanation = changed.periodExplanations!.explanations[changed.periodExplanations!.candidates[id]];
    changed.periodExplanations!.states[explanation.candidateKey].outcome.deadline = "bad-date";
    expect(createCandidateNarrativeReader(changed, source).get(id)).toBeNull();
    const withoutRequest = JSON.parse(JSON.stringify(receipt)) as PlanningOptimizationReceipt;
    Reflect.deleteProperty(withoutRequest.periodExplanations!.states[explanation.candidateKey], "materialization");
    expect(createCandidateNarrativeReader(withoutRequest).get(id)).toBeNull();
    Reflect.deleteProperty(changed.periodExplanations!, "candidates");
    expect(createCandidateNarrativeReader(changed, source).get(id)).toBeNull();
  });

  it("does not compare WIP against a control with conflicting saved validation", () => {
    const changed = JSON.parse(JSON.stringify(receipt)) as PlanningOptimizationReceipt;
    const cache = changed.periodExplanations!;
    const selected = cache.explanations[cache.candidates[id]];
    selected.policy.activeBlockLimitPerResource = 99;
    const control = structuredClone(selected);
    control.key = "invalid-control";
    control.policy.activeBlockLimitPerResource = selected.policy.activeBlockLimitPerResource + 1;
    control.candidateKey = "invalid-control-state";
    cache.candidates["period-current-policy"] = control.key;
    cache.explanations[control.key] = control;
    const state = structuredClone(cache.states[selected.candidateKey]);
    state.key = control.candidateKey;
    cache.states[state.key] = state;
    expect(createCandidateNarrativeReader(changed, source).get(id)!.wipComparison).not.toBeNull();
    state.validation.valid = false;
    expect(createCandidateNarrativeReader(changed, source).get(id)!.wipComparison).toBeNull();
  });

});
