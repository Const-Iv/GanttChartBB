import { describe, expect, it } from "vitest";

import {
  buildPlanningOptimizationCardSet,
  formatPlanningWipValues,
  getPlanningOptimizationStatusCopy,
  isPlanningOptimizationReceiptStale,
  type PlanningOptimizationCard,
} from "@/lib/planning-optimization/cardPresentation";
import {
  buildPlanningFrontier,
  selectPlanningFrontierByMode,
} from "@/lib/planning-optimization/frontier";
import type {
  PlanningCandidateEvaluation,
  PlanningCandidateSpec,
  PlanningExecutionState,
  PlanningOptimizationReceipt,
} from "@/lib/planning-optimization/types";

const card = (
  id: string,
  finishDate: string,
  projectPlannedCost: number | null,
  wipValues: number[],
): PlanningOptimizationCard => ({
  id,
  sourceCandidateIds: [id],
  roles: [],
  label: id,
  summary: "Прошлое не меняется. Пересчитаны незавершённые задачи.",
  finishDate,
  finishDeltaDays: null,
  money: {
    projectPlannedCost,
    projectPlannedCostDelta: null,
    remainingScopeCost: 100,
    periodBudgetLimit: 500,
  },
  status: id === "baseline" ? "baseline" : "partial",
  details: {
    durationDays: 10,
    hardErrorCount: 0,
    wipValues,
    changeCount: 477,
  },
  risk: [],
  contribution: [],
});

const receipt = (
  executionState: PlanningExecutionState,
  overrides: Partial<PlanningOptimizationReceipt> = {},
): PlanningOptimizationReceipt => ({
  executionState,
  validity: executionState === "complete" ? "complete_valid" : "partial_valid",
  completeness: executionState === "complete" ? "complete" : "partial",
  capWasPauseReason: false,
  selectedByMode: executionState === "complete"
    ? { duration: "candidate", budget: "candidate", balance: "candidate" }
    : { duration: null, budget: null, balance: null },
  runCounters: {
    uniqueCandidates: 8,
    totalRepairAttempts: 8,
    totalCompactionPasses: 8,
    continuationCount: 0,
    cacheHits: 0,
    displayLimit: 8,
  },
  ...overrides,
} as PlanningOptimizationReceipt);

describe("planning optimization card presentation", () => {
  it("deduplicates identical period schedules and policies, preserving the selected representative and full-cost ranking", () => {
    const ready = (id: string, semanticKey: string, fullCost: number): PlanningOptimizationCard => ({
      ...card(id, "2026-10-01", 1000 - fullCost, [3]), semanticKey, status: "ready",
      money: { ...card(id, "2026-10-01", 1000 - fullCost, [3]).money, forecastAtCompletion: fullCost },
    });
    const result = buildPlanningOptimizationCardSet({ cards: [card("baseline", "2026-10-02", 500, []),
      ready("a", "same-policy", 300), ready("b", "same-policy", 300), ready("c", "different-policy", 100)],
      mode: "budget", selectedCardId: "b", selectedByMode: { budget: "c" } });
    expect(result.candidateCount).toBe(2);
    expect(result.allCards.find(item => item.sourceCandidateIds.includes("a"))?.id).toBe("b");
    expect(result.firstScreenCards.find(item => item.roles.includes("cheapest"))?.id).toBe("c");
  });
  it("formats continuous and separated WIP ranges", () => {
    expect(formatPlanningWipValues([15, 13, 14, 1, 3, 3])).toBe("1, 3, 13–15");
  });

  it("builds the approved three-card fixture and keeps all source ids", () => {
    const baseline = card("baseline", "2026-10-09", 20_668.96, []);
    const currentPolicy = card("period-current-policy", "2026-10-01", 20_537, [5]);
    const wip1 = card("period-wip-1", "2026-10-02", 20_527, [1]);
    const wip13 = card("period-wip-13", "2026-09-25", 20_537, [13]);
    const wip14 = card("period-wip-14", "2026-09-25", 20_537, [14]);
    const wip15 = card("period-wip-15", "2026-09-25", 20_537, [15]);

    const balanceScores = new Map([
      ["baseline", 2],
      ["period-current-policy", 1.7],
      ["period-wip-1", 1.6],
      ["period-wip-13", 1.4],
      ["period-wip-14", 1.4],
      ["period-wip-15", 1.4],
    ]);
    const asEvaluation = (
      item: PlanningOptimizationCard,
    ): PlanningCandidateEvaluation => ({
      candidateId: item.id,
      semanticStateHash: item.id,
      metrics: {
        durationDays: item.details.durationDays ?? 0,
        totalBudget: item.money.remainingScopeCost ?? 0,
        projectPlannedCost: item.money.projectPlannedCost,
        finishDate: item.finishDate ?? "",
        balanceScore: balanceScores.get(item.id) ?? null,
      },
      valid: true,
      result: null,
      continuation: null,
      needsContinuation: false,
      stopCode: null,
      counters: {
        repairAttemptsUsed: 0,
        repairAttemptsLimit: 1,
        compactionPassesUsed: 0,
        compactionPassesLimit: 1,
      },
      progress: {
        version: 1,
        errorsBefore: 0,
        errorsAfter: 0,
        movedSlots: 0,
        finishDeltaDays: 0,
        costDelta: 0,
        frontierDelta: 0,
      },
      risk: [],
      contribution: [],
      diagnostics: [],
    });
    const candidateCards = [currentPolicy, wip1, wip13, wip14, wip15];
    const specs: PlanningCandidateSpec[] = candidateCards.map((item) => ({
      id: item.id,
      label: item.label,
      layer: 0,
      leverCodes: ["wip"],
      scopeFingerprint: "fixture",
      payload: null,
    }));
    const frontier = buildPlanningFrontier({
      baseline: asEvaluation(baseline),
      candidates: candidateCards.map(asEvaluation),
      specs,
    });
    const selectedByMode = selectPlanningFrontierByMode(frontier.frontier);
    expect(selectedByMode.balance).toBe("period-wip-13");

    const result = buildPlanningOptimizationCardSet({
      cards: [baseline, currentPolicy, wip1, wip13, wip14, wip15],
      mode: "balance",
      selectedByMode,
    });

    expect(result.firstScreenCards.map((item) => item.label)).toEqual([
      "baseline",
      "План с WIP 13–15",
      "План с WIP 1",
    ]);
    expect(result.firstScreenCards[1]).toMatchObject({
      roles: ["recommended", "fastest"],
      sourceCandidateIds: ["period-wip-13", "period-wip-14", "period-wip-15"],
    });
    expect(result.allCards).toHaveLength(6);
    expect(result.allCards.map((item) => item.id)).toContain("period-current-policy");
  });

  it("does not assign recommendation or cheapest roles to unknown cost data", () => {
    const result = buildPlanningOptimizationCardSet({
      cards: [
        card("baseline", "2026-10-09", 100, []),
        card("candidate", "2026-09-25", null, [2]),
      ],
      mode: "balance",
      selectedByMode: { balance: null },
    });

    expect(result.hasRecommendation).toBe(false);
    expect(result.firstScreenCards[1]?.roles).toEqual(["fastest"]);
  });

  it("does not call an incomplete candidate cheapest when the protocol cannot compare it", () => {
    const incomplete = card("incomplete", "2026-09-20", 1, [2]);
    incomplete.finishDate = null;
    incomplete.details.durationDays = null;
    const comparable = card("comparable", "2026-09-25", 10, [3]);
    const result = buildPlanningOptimizationCardSet({
      cards: [card("baseline", "2026-10-09", 100, []), incomplete, comparable],
      mode: "budget",
      selectedByMode: { budget: "comparable" },
    });

    expect(result.firstScreenCards.find(item => item.id === "comparable")?.roles)
      .toContain("cheapest");
    expect(result.allCards.find(item => item.id === "incomplete")?.roles)
      .not.toContain("cheapest");
  });

  it("uses the shared half-cent rule when deduplicating visually equal money", () => {
    const result = buildPlanningOptimizationCardSet({
      cards: [
        card("baseline", "2026-10-09", 20, []),
        card("recommended", "2026-09-25", 10.075, [13]),
        card("fastest", "2026-09-25", 10.08, [14]),
      ],
      mode: "balance",
      selectedByMode: { balance: "recommended" },
    });

    expect(result.firstScreenCards).toHaveLength(2);
    expect(result.firstScreenCards[1]).toMatchObject({
      sourceCandidateIds: ["fastest", "recommended"],
      roles: ["recommended", "fastest", "cheapest"],
    });
  });

  it("maps a proven block cap to the exact pause copy", () => {
    expect(getPlanningOptimizationStatusCopy(
      receipt("paused_progress", { capWasPauseReason: true }),
      false,
    )).toEqual({
      title: "Пауза: достигнут лимит текущего блока",
      detail: "Проверено 8 вариантов. Результат сохранён; следующий блок можно запустить с этой точки.",
      tone: "warning",
    });
  });

  it("keeps unproven pauses, completion, stale and interrupted states distinct", () => {
    expect(getPlanningOptimizationStatusCopy(receipt("paused_progress"), false).title)
      .toBe("Расчёт можно продолжить");
    expect(getPlanningOptimizationStatusCopy(receipt("complete"), false).title)
      .toBe("Расчёт завершён");
    expect(getPlanningOptimizationStatusCopy(
      receipt("stale", { validity: "stale" }),
      false,
    ).title).toBe("Расчёт устарел");
    expect(getPlanningOptimizationStatusCopy(
      receipt("complete", { validity: "stale" }),
      false,
    ).title).toBe("Расчёт устарел");
    expect(getPlanningOptimizationStatusCopy(
      receipt("paused_progress", { validity: "stale" }),
      false,
    ).title).toBe("Расчёт устарел");
    expect(getPlanningOptimizationStatusCopy(receipt("stalled_no_progress"), false).title)
      .toBe("В проверенном пространстве улучшений больше нет");
    expect(getPlanningOptimizationStatusCopy(receipt("repeated_state"), false).title)
      .toBe("В проверенном пространстве улучшений больше нет");
    expect(getPlanningOptimizationStatusCopy(receipt("interrupted"), false).title)
      .toBe("Расчёт остановлен");
    expect(getPlanningOptimizationStatusCopy(
      receipt("complete", { completeness: "partial" }),
      false,
    ).title).toBe("Расчёт остановлен");
    expect(getPlanningOptimizationStatusCopy(
      receipt("complete", {
        selectedByMode: { duration: null, budget: null, balance: null },
      }),
      false,
    ).title).toBe("Расчёт завершён без проверенного варианта");
    expect(getPlanningOptimizationStatusCopy(
      receipt("complete", {
        selectedByMode: { duration: null, budget: "candidate", balance: null },
      }),
      false,
      false,
      "duration",
    ).title).toBe("Расчёт завершён без проверенного варианта");
    expect(getPlanningOptimizationStatusCopy(
      receipt("stalled_no_progress", { stopCode: "budget_deficit" }),
      false,
    ).detail).toContain("выходит за подтверждённый бюджет");
    expect(getPlanningOptimizationStatusCopy(receipt("complete"), false, true).title)
      .toBe("Расчёт устарел");
    expect(isPlanningOptimizationReceiptStale(receipt("complete"), true)).toBe(true);
  });
});
