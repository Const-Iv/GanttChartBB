import { describe, expect, it, vi } from "vitest";
import * as periodPlacement from "./placePeriodQueue";

import { applyPeriodPlanScheduleToSnapshot } from "@/lib/period-planning/applyPeriodPlan";
import {
  buildPeriodPlanningBaselineMetrics,
  calculatePeriodPlanScenarioSchedule,
  getPeriodPlanningCandidateWipValues,
  PERIOD_PLANNING_ITERATIVE_OPTIMIZATION_LINE_LIMIT,
} from "@/lib/period-planning/calculatePeriodPlanScenarioSchedule";
import { PERIOD_PLANNING_AUTOMATIC_WIP_MAX } from "@/lib/planning-optimization/limits";
import {
  calculatePeriodPlanPreview,
  hasPeriodPlanningMoneyDeficit,
  roundPeriodPlanningMoney,
} from "@/lib/period-planning/calculatePeriodPlanPreview";
import { adaptProjectSliceToScenarioInput } from "@/lib/period-planning/projectSliceAdapter";
import {
  getProjectPlanDeadline,
  getProjectPlanDurationDays,
  getProjectPlannedCost,
} from "@/lib/period-planning/projectPlanComparison";
import type { PeriodPlanningRequest } from "@/lib/period-planning/types";
import type { ProjectSnapshot, Task } from "@/lib/types";

const formatDateKey = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

const task = (overrides: Partial<Task>): Task => ({
  id: "task-1",
  name: "Task",
  startDate: new Date("2026-05-18T00:00:00.000Z"),
  duration: 2,
  dependencies: [],
  status: "todo",
  groupId: "group-1",
  parentId: null,
  isParent: false,
  isCollapsed: false,
  level: 0,
  order: 1,
  taskTypeId: null,
  work: 16,
  assignedResources: ["res-1"],
  progress: 0,
  ...overrides,
});

const snapshot = (): ProjectSnapshot => ({
  tasksData: [task({})],
  groups: [{ id: "group-1", name: "Group", color: "#000", isCollapsed: false, order: 1 }],
  roles: [{ id: "role-1", name: "Role", color: "#000" }],
  taskTypes: [],
  workNorms: [],
  epicTemplates: [],
  resources: [
    {
      id: "res-1",
      firstName: "Ivan",
      lastName: "Ivanov",
      roleId: "role-1",
      color: "#000",
      maxUnits: 40,
      hourlyRate: 100,
      isActive: true,
    },
  ],
  resourceRates: [],
  resourceLoads: [],
  resourcePayments: [],
  serviceExpenses: [],
  assignments: [{ taskId: "task-1", resourceId: "res-1", units: 100, actualHours: 0 }],
  resourceCalendars: [],
  reportingPeriods: [],
  weeklyProfile: null,
  weeklyReportHistory: [],
  weeklyReportLineConfig: [],
  projectStartDate: new Date("2026-05-18T00:00:00.000Z"),
  projectName: "Project",
});

const request: PeriodPlanningRequest = {
  kind: "custom",
  range: {
    kind: "custom",
    id: "custom",
    label: "Custom",
    startDate: "2026-05-18",
    endDate: "2026-05-24",
  },
  freezeMode: "status",
  freezeBoundary: "2026-05-18",
  budgetRows: [
    {
      id: "limit-1",
      label: "Limit",
      startDate: "2026-05-18",
      endDate: "2026-05-24",
      budget: 100,
    },
  ],
  availabilityDrafts: [],
};

const fittingBudgetRequest: PeriodPlanningRequest = {
  ...request,
  budgetRows: [
    {
      ...request.budgetRows[0],
      budget: 2000,
    },
  ],
};

describe("period planning preview and apply adapter", () => {
  it("preserves the budget reserve without changing planned expenses or optimizer limits", () => {
    const original = snapshot();
    const policy = { activeBlockLimitPerResource: 5, source: "project_default" as const,
      sourceScenarioId: null, deadlineBufferMode: "none" as const, deadlineBufferValue: 0 };
    const without = calculatePeriodPlanPreview({ snapshot: { ...original, planningPolicy: policy }, request: fittingBudgetRequest });
    const withReserve = calculatePeriodPlanPreview({ snapshot: { ...original,
      planningPolicy: { ...policy, budgetReservePercent: 15 } }, request: fittingBudgetRequest });
    expect(withReserve.applyAllowed).toBe(true);
    const after = withReserve.application!.afterProjectState;
    expect(after.planningPolicy?.budgetReservePercent).toBe(15);
    const cost = getProjectPlannedCost({ snapshot: after, deadline: withReserve.newDeadline });
    expect(cost).toBeGreaterThan(0);
    expect(cost).toBe(getProjectPlannedCost({ snapshot: without.application!.afterProjectState, deadline: without.newDeadline }));
    expect(after.tasksData).toEqual(without.application!.afterProjectState.tasksData);
    expect(after.assignments).toEqual(without.application!.afterProjectState.assignments);
    expect(after.resourcePayments).toEqual(original.resourcePayments);
    expect(after.serviceExpenses).toEqual(original.serviceExpenses);
  });
  it("shows the task, date and external reason when a partial placement cannot be applied", () => {
    const base = snapshot();
    base.tasksData[0] = task({ constraintType: "MSO", constraintDate: new Date("2026-05-01T12:00:00.000Z"),
      constraintMetadata: { version: 1, kind: "external", origin: "owner", reason: "Согласованное мероприятие" } });
    for (const selectedCandidateId of [undefined, "period-legacy-current-policy"]) {
      const preview = calculatePeriodPlanPreview({ snapshot: base, request: fittingBudgetRequest, selectedCandidateId });
      expect(preview.applyAllowed).toBe(false);
      expect(preview.otherWarnings?.join("\n")).toContain("Согласованное мероприятие");
      expect(preview.otherWarnings?.join("\n")).toContain("2026-05-01");
      expect(preview.otherWarnings?.join("\n")).toContain("task-1");
      expect(preview.otherWarnings?.join("\n")).not.toContain("remaining_hours_changed");
      expect(preview.otherWarnings?.join("\n")).not.toContain("manual_constraint_violation");
    }
  });

  it("checks automatic WIP only through 15 while preserving a larger selected WIP", () => {
    expect(PERIOD_PLANNING_AUTOMATIC_WIP_MAX).toBe(15);
    expect(getPeriodPlanningCandidateWipValues({
      selectedWip: 5,
      scopeSize: 100,
      currentOnly: false,
    })).toEqual([5, 1, 2, 3, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]);
    expect(getPeriodPlanningCandidateWipValues({
      selectedWip: 20,
      scopeSize: 100,
      currentOnly: false,
    })).toEqual([20, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]);
    expect(getPeriodPlanningCandidateWipValues({
      selectedWip: 20,
      scopeSize: 100,
      currentOnly: true,
    })).toEqual([20]);
  });

  it("does not treat a sub-cent floating point remainder as a budget deficit", () => {
    expect(roundPeriodPlanningMoney(-0.004)).toBe(-0);
    expect(hasPeriodPlanningMoneyDeficit(-0.004)).toBe(false);
    expect(hasPeriodPlanningMoneyDeficit(-0.005)).toBe(true);
    expect(roundPeriodPlanningMoney(10.075)).toBe(10.08);
    expect(roundPeriodPlanningMoney(-10.075)).toBe(-10.08);
    expect(hasPeriodPlanningMoneyDeficit(Number.NaN)).toBe(true);
    expect(hasPeriodPlanningMoneyDeficit(Number.NEGATIVE_INFINITY)).toBe(true);
    expect(roundPeriodPlanningMoney(Number.POSITIVE_INFINITY)).toBe(Number.POSITIVE_INFINITY);
  });

  it("builds preview through shared scenario seam while treating the period budget as a scheduling constraint", () => {
    const base = snapshot();
    base.tasksData[0] = {
      ...base.tasksData[0],
      duration: 10,
    };
    const preview = calculatePeriodPlanPreview({ snapshot: base, request });

    expect(preview.newDeadline).toBe("2026-05-26");
    expect(preview.budgetDiagnostics[0]).toMatchObject({
      id: "limit-1",
      budgetLimit: 100,
    });
    expect(preview.budgetDiagnostics[0].totalCost).toBeLessThanOrEqual(100);
    expect(preview.budgetDiagnostics[0].remainingBudget).toBeGreaterThanOrEqual(0);
    expect(preview.taskChanges[0].previousEndDate).toBe("2026-05-29");
    expect(preview.taskChanges[0].nextEndDate).toBe("2026-05-26");
    expect(preview.deadlineExplanation).toMatchObject({
      status: "shortened",
      oldDeadline: "2026-05-29",
      newDeadline: "2026-05-26",
      movedEarlierCount: 1,
      movedLaterCount: 0,
      unchangedCount: 0,
      recalculatedTaskCount: 1,
    });
    expect(preview.deadlineExplanation.topEarlierTasks[0]).toMatchObject({
      taskId: "task-1",
      previousEndDate: "2026-05-29",
      nextEndDate: "2026-05-26",
      scope: "full",
      taskStatus: "todo",
      workHours: 16,
      dependencyCount: 0,
      resourceName: "Ivan Ivanov",
    });
    expect(preview.deadlineExplanation.topEarlierTasks[0].explanation).toContain(
      "Задача была полностью свободна для пересчета"
    );
    expect(preview.deadlineExplanation.topEarlierTasks[0].explanation).toContain(
      "Старые даты используются только как база сравнения"
    );
    expect(preview.deadlineExplanation.deadlineHolderTasks[0]).toMatchObject({
      taskId: "task-1",
    });
    expect(preview.warnings.join(" ")).not.toContain("Бюджет Limit превышен");
    expect(preview.decisionReview.items.map((item) => item.id)).toEqual(["deadline", "budget", "scope"]);
    expect(preview.decisionReview.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "deadline",
          label: "Дедлайн",
          status: "ok",
          detail: expect.stringContaining("стал раньше"),
        }),
        expect.objectContaining({
          id: "budget",
          label: "Бюджет",
          status: "ok",
          detail: expect.stringContaining("Прогноз укладывается в заданные бюджетные лимиты"),
        }),
        expect.objectContaining({
          id: "scope",
          label: "Объем изменений",
          status: "ok",
          detail: expect.stringContaining("Пересчитано 1 задач"),
        }),
      ])
    );
    const budgetReview = preview.decisionReview.items.find((item) => item.id === "budget");
    expect(budgetReview?.detail).toContain("Прогноз укладывается");
    expect(preview.decisionReview.agreementText).toContain("preview ничего не меняет");
    expect(preview.decisionReview.agreementText).toContain("Apply только сохраняет показанный preview");
    expect(preview.applyAllowed).toBe(true);
    expect(preview.applyBlockedReason).toBeNull();
    expect(preview.application?.changedTaskIds).toEqual(["task-1"]);
    const selectedEvaluation = preview.optimizationReceipt?.checkpoint.evaluations.find(
      (evaluation) => evaluation.candidateId === preview.optimizationCandidateId,
    );
    expect(preview.optimizationReceipt?.checkpoint.evaluations.flatMap(
      (evaluation) => evaluation.diagnostics.map((diagnostic) => diagnostic.code),
    )).not.toContain("deadline_unreachable_in_checked_space");
    const expectedBaselineCost = getProjectPlannedCost({
      snapshot: base,
      deadline: getProjectPlanDeadline(base),
    });
    const expectedCandidateCost = preview.application
      ? getProjectPlannedCost({
          snapshot: preview.application.afterProjectState,
          deadline: preview.newDeadline,
        })
      : null;
    expect(expectedBaselineCost).not.toBeNull();
    expect(expectedCandidateCost).not.toBeNull();
    expect(preview.projectCostComparison).toEqual({
      previousTotalCost: expectedBaselineCost,
      nextTotalCost: expectedCandidateCost,
      deltaTotalCost: roundPeriodPlanningMoney(
        (expectedCandidateCost ?? 0) - (expectedBaselineCost ?? 0),
      ),
    });
    expect(selectedEvaluation?.metrics.projectPlannedCost).toBe(expectedCandidateCost);
    expect(
      Number(((expectedCandidateCost ?? 0) - (expectedBaselineCost ?? 0)).toFixed(2)),
    ).toBe(
      Number(((selectedEvaluation?.metrics.projectPlannedCost ?? 0) - (expectedBaselineCost ?? 0)).toFixed(2)),
    );
  });

  it("uses draft WIP without requiring a period budget", () => {
    const base = {
      ...snapshot(),
      planningPolicy: {
        activeBlockLimitPerResource: 3,
        source: "scenario" as const,
        sourceScenarioId: "scenario-3",
        deadlineBufferMode: "none" as const,
        deadlineBufferValue: 0,
      },
    };
    const calculation = calculatePeriodPlanScenarioSchedule({
      snapshot: base,
      request: {
        ...request,
        budgetRows: [],
        activeBlockLimitPerResource: 6,
      } as PeriodPlanningRequest,
    }) as ReturnType<typeof calculatePeriodPlanScenarioSchedule> & {
      activeBlockLimitPerResource?: number;
    };

    expect(calculation.result?.schedule.slots).toHaveLength(1);
    expect(calculation.activeBlockLimitPerResource).toBe(6);
    expect(calculation.optimizationReceipt?.selectedByMode).toEqual({
      duration: "baseline",
      budget: "baseline",
      balance: "baseline",
    });
    calculation.optimizationReceipt?.checkpoint.evaluations.forEach((evaluation) => {
      expect(evaluation.metrics).toHaveProperty("projectPlannedCost");
      expect(
        evaluation.metrics.projectPlannedCost === null ||
          Number.isFinite(evaluation.metrics.projectPlannedCost),
      ).toBe(true);
      expect(
        evaluation.metrics.balanceScore === null ||
          Number.isFinite(evaluation.metrics.balanceScore),
      ).toBe(true);
    });
  });

  it("keeps a feasible published placement applicable and inspects another policy without solving", () => {
    const base = snapshot();
    const planningRequest = { ...request, budgetRows: [], availabilityDrafts: [], activeBlockLimitPerResource: 3 };
    const result = calculatePeriodPlanScenarioSchedule({ snapshot: base, request: planningRequest });
    expect(result.selectedCandidateId).toBe("period-published-incumbent");
    expect(result.result?.validation?.valid).toBe(true);
    expect(result.result?.schedule.slots[0].hoursPerDay).toEqual({ "2026-05-18": 8, "2026-05-19": 8 });
    const solve = vi.spyOn(periodPlacement, "placePeriodQueue");
    const viewed = calculatePeriodPlanScenarioSchedule({ snapshot: base, request: planningRequest,
      checkpoint: result.optimizationReceipt!.checkpoint, selectedCandidateId: "period-wip-1", inspectCheckpointOnly: true });
    expect(viewed.selectedCandidateId).toBe("period-wip-1");
    expect(solve).not.toHaveBeenCalled();
    expect(viewed.optimizationReceipt?.semanticResultHash).toBe(result.optimizationReceipt?.semanticResultHash);
    expect(viewed.optimizationReceipt?.comparisonBaselines).toEqual(result.optimizationReceipt?.comparisonBaselines);
    solve.mockRestore();
  });

  it("uses a later unchanged task for the full-project finish and balance duration", () => {
    const base = snapshot();
    base.tasksData.push(task({
      id: "fixed-late",
      name: "Fixed late task",
      startDate: new Date("2026-06-15T00:00:00.000Z"),
      duration: 3,
      status: "done",
      order: 2,
    }));
    base.assignments.push({ taskId: "fixed-late", resourceId: "res-1", units: 100, actualHours: 16,
      actualDaily: { "2026-06-15": 8, "2026-06-17": 8 } });
    const calculation = calculatePeriodPlanScenarioSchedule({
      snapshot: base,
      request: fittingBudgetRequest,
      optimizationScope: "current-only",
    });
    const candidates = calculation.optimizationReceipt?.checkpoint.evaluations.filter(
      (evaluation) => evaluation.candidateId !== "baseline",
    ) ?? [];
    const expectedDuration = getProjectPlanDurationDays({
      startDate: fittingBudgetRequest.range.startDate,
      deadline: "2026-06-17",
    });

    expect(candidates.length).toBeGreaterThan(0);
    candidates.forEach((evaluation) => {
      expect(evaluation.metrics.finishDate).toBe("2026-06-17");
      expect(evaluation.metrics.durationDays).toBe(expectedDuration);
    });

    const preview = calculatePeriodPlanPreview({
      snapshot: base,
      request: fittingBudgetRequest,
    });
    expect(preview.oldDeadline).toBe("2026-06-17");
    expect(preview.newDeadline).toBe("2026-06-17");
    expect(preview.causalAnalysis?.proposal.deadline).toBe("2026-06-17");
  });

  it("keeps project comparison unknown when the source has no valid deadline", () => {
    const base = snapshot();
    base.tasksData = base.tasksData.map((item) => ({
      ...item,
      startDate: new Date(Number.NaN),
    }));
    expect(getProjectPlanDeadline(base)).toBeNull();

    const baseline = buildPeriodPlanningBaselineMetrics({
      snapshot: base,
      rangeStartDate: fittingBudgetRequest.range.startDate,
    });

    expect(baseline).toEqual({
      projectFinishDate: null,
      projectDurationDays: null,
      projectPlannedCost: null,
    });
    expect(baseline.projectFinishDate).not.toBe(fittingBudgetRequest.range.startDate);
  });

  it("upgrades legacy checkpoint finish and duration to the full-project scope", () => {
    const base = snapshot();
    base.tasksData.push(task({
      id: "fixed-late",
      name: "Fixed late task",
      startDate: new Date("2026-06-15T00:00:00.000Z"),
      duration: 3,
      status: "done",
      order: 2,
    }));
    base.assignments.push({ taskId: "fixed-late", resourceId: "res-1", units: 100, actualHours: 16,
      actualDaily: { "2026-06-15": 8, "2026-06-17": 8 } });
    const initial = calculatePeriodPlanScenarioSchedule({
      snapshot: base,
      request: fittingBudgetRequest,
      optimizationScope: "current-only",
    });
    const checkpoint = initial.optimizationReceipt?.checkpoint;
    expect(checkpoint).toBeDefined();
    if (!checkpoint) return;
    const legacyCheckpoint = {
      ...checkpoint,
      evaluations: checkpoint.evaluations.map((evaluation) => {
        const legacyMetrics = { ...evaluation.metrics };
        delete legacyMetrics.projectPlannedCost;
        return {
          ...evaluation,
          metrics: {
            ...legacyMetrics,
            durationDays: 2,
            finishDate: "2026-05-19",
            balanceScore: 1,
          },
        };
      }),
    };

    const restored = calculatePeriodPlanScenarioSchedule({
      snapshot: base,
      request: fittingBudgetRequest,
      optimizationScope: "current-only",
      checkpoint: legacyCheckpoint,
      inspectCheckpointOnly: true,
    });
    const expectedDuration = getProjectPlanDurationDays({
      startDate: fittingBudgetRequest.range.startDate,
      deadline: "2026-06-17",
    });
    restored.optimizationReceipt?.checkpoint.evaluations.forEach((evaluation) => {
      expect(evaluation.metrics.finishDate).toBe("2026-06-17");
      expect(evaluation.metrics.durationDays).toBe(expectedDuration);
      expect(evaluation.metrics).toHaveProperty("projectPlannedCost");
    });
  });

  it("keeps draft WIP isolated until the preview snapshot is applied", () => {
    const base = {
      ...snapshot(),
      planningPolicy: {
        activeBlockLimitPerResource: 3,
        source: "scenario" as const,
        sourceScenarioId: "scenario-3",
        deadlineBufferMode: "none" as const,
        deadlineBufferValue: 0,
      },
    };

    const preview = calculatePeriodPlanPreview({
      snapshot: base,
      request: {
        ...fittingBudgetRequest,
        activeBlockLimitPerResource: 6,
      },
    });

    expect(base.planningPolicy).toEqual({
      activeBlockLimitPerResource: 3,
      source: "scenario",
      sourceScenarioId: "scenario-3",
      deadlineBufferMode: "none",
      deadlineBufferValue: 0,
    });
    expect(preview.applyAllowed).toBe(true);
    expect(preview.application?.afterProjectState.planningPolicy).toEqual({
      activeBlockLimitPerResource: 6,
      source: "period_replan",
      sourceScenarioId: null,
      deadlineBufferMode: "none",
      deadlineBufferValue: 0,
    });
  });

  it("isolates the marginal deadline effect of one availability draft", () => {
    const preview = calculatePeriodPlanPreview({
      snapshot: snapshot(),
      request: {
        ...request,
        budgetRows: [],
        availabilityDrafts: [{
          id: "vacation-1",
          resourceId: "res-1",
          startDate: "2026-05-18",
          endDate: "2026-05-18",
          type: "vacation",
          description: "Отпуск Ivan Ivanov",
        }],
      },
    }) as ReturnType<typeof calculatePeriodPlanPreview> & {
      causalAnalysis?: {
        changedInputs: Array<{ id: string; kind: string; label: string }>;
        baseline: { deadline: string | null; plannedCost: number | null };
        proposal: { deadline: string | null; plannedCost: number | null };
        marginalEffects: Array<{ inputId: string; deadlineDeltaDays: number | null; plannedCostDelta: number | null }>;
        interactionEffect: { deadlineDeltaDays: number | null; plannedCostDelta: number | null };
        summary: string;
      };
    };

    expect(preview.causalAnalysis?.changedInputs).toEqual([
      expect.objectContaining({
        id: "availability:vacation-1",
        kind: "availability",
        label: expect.stringContaining("Отпуск Ivan Ivanov"),
      }),
    ]);
    expect(preview.causalAnalysis?.baseline.deadline).toBe("2026-05-19");
    expect(preview.causalAnalysis?.proposal.deadline).toBe("2026-05-20");
    expect(preview.causalAnalysis?.marginalEffects).toEqual([
      expect.objectContaining({
        inputId: "availability:vacation-1",
        deadlineDeltaDays: 1,
        plannedCostDelta: 0,
      }),
    ]);
    expect(preview.causalAnalysis?.interactionEffect).toEqual({
      deadlineDeltaDays: 0,
      plannedCostDelta: 0,
    });
    expect(preview.causalAnalysis?.summary).toContain("Отпуск Ivan Ivanov");
    expect(preview.causalAnalysis?.summary).toContain("+1");
    expect(preview.causalAnalysis?.summary).not.toContain("дн..");
  });

  it("reports zero causal effect for a no-op period preview", () => {
    const preview = calculatePeriodPlanPreview({
      snapshot: snapshot(),
      request: {
        ...request,
        budgetRows: [],
        availabilityDrafts: [],
      },
    }) as ReturnType<typeof calculatePeriodPlanPreview> & {
      causalAnalysis?: {
        changedInputs: unknown[];
        marginalEffects: unknown[];
        interactionEffect: { deadlineDeltaDays: number | null; plannedCostDelta: number | null };
        summary: string;
      };
    };

    expect(preview.causalAnalysis?.changedInputs).toEqual([]);
    expect(preview.causalAnalysis?.marginalEffects).toEqual([]);
    expect(preview.causalAnalysis?.interactionEffect).toEqual({
      deadlineDeltaDays: 0,
      plannedCostDelta: 0,
    });
    expect(preview.causalAnalysis?.summary).toContain("Изменённых period-входов нет");
  });

  it("rejects impossible fixed expenses before starting a large search", () => {
    const taskCount = PERIOD_PLANNING_ITERATIVE_OPTIMIZATION_LINE_LIMIT + 1;
    const base = snapshot();
    const largeSnapshot: ProjectSnapshot = {
      ...base,
      tasksData: Array.from({ length: taskCount }, (_, index) =>
        task({
          id: `task-${index + 1}`,
          name: `Task ${index + 1}`,
          order: index + 1,
          work: 8,
        })
      ),
      assignments: Array.from({ length: taskCount }, (_, index) => ({
        taskId: `task-${index + 1}`,
        resourceId: "res-1",
        units: 100,
        actualHours: 0,
      })),
    };
    const zeroBudgetRequest: PeriodPlanningRequest = {
      ...request,
      budgetRows: [{ ...request.budgetRows[0], budget: 0 }],
    };
    largeSnapshot.serviceExpenses = [{ id: "fixed-service", name: "Fixed service", kind: "plan", amount: 1,
      date: new Date(`${request.range.startDate}T00:00:00.000Z`) }];

    const preview = calculatePeriodPlanPreview({
      snapshot: largeSnapshot,
      request: zeroBudgetRequest,
    });

    expect(preview.optimizationReceipt).toBeNull();
    expect(preview.calculationMode).toBe("large_slice");
    expect(preview.calculationLineCount).toBe(taskCount);
    expect(preview.calculationIterationCount).toBeNull();
    expect(preview.taskChanges).toEqual([]);
    expect(preview.applyAllowed).toBe(false);
    expect(preview.applyBlockedReason).toContain("Бюджет Limit превышен");
    expect(preview.warnings.join(" ")).not.toContain("быстром режиме");
    expect(preview.warnings.join(" ")).not.toContain("без дополнительной итерационной оптимизации");
    expect(preview.warnings.join(" ")).toContain("Бюджет Limit превышен");
    expect(preview.applyBlockedReason).toContain("зафиксированными расходами: 1.00 при лимите 0.00");
  });

  it("returns an exact application snapshot for applicable previews", () => {
    const base = snapshot();
    const preview = calculatePeriodPlanPreview({ snapshot: base, request: fittingBudgetRequest });

    expect(preview.applyAllowed).toBe(true);
    expect(preview.application?.changedTaskIds).toEqual(["task-1"]);
    expect(preview.application?.afterProjectState.tasksData[0].plannedDailyHours).toEqual({
      "2026-05-18": 8,
      "2026-05-19": 8,
    });
    expect(preview.application?.manifest.previewHash).toBe(preview.previewHash);
    expect(preview.application?.manifest.budgetConstraints[0]).toMatchObject({
      id: "limit-1",
      budgetLimit: 2000,
      totalCost: 1600,
    });
  });

  it("applies schedule to a new snapshot without mutating the original", () => {
    const base = snapshot();
    const slice = adaptProjectSliceToScenarioInput({ snapshot: base, request });
    const preview = calculatePeriodPlanPreview({ snapshot: base, request: fittingBudgetRequest });
    expect(preview.applyAllowed).toBe(true);
    const schedule = {
      calculatedAt: new Date().toISOString(),
      inputHash: "manual",
      slots: [
        {
          lineId: slice.taskMap[0].lineId,
          unitIndex: 0,
          resourceId: "res-1",
          startDate: "2026-05-20",
          endDate: "2026-05-20",
          hoursPerDay: { "2026-05-20": 16 },
          totalHours: 16,
        },
      ],
      totalDurationDays: 1,
      totalCalendarDays: 1,
      forecastStart: "2026-05-20",
      forecastFinish: "2026-05-20",
    };

    const result = applyPeriodPlanScheduleToSnapshot({
      snapshot: base,
      slice,
      schedule,
      freezeBoundary: request.freezeBoundary,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(base.tasksData[0].startDate.toISOString().slice(0, 10)).toBe("2026-05-18");
    expect(formatDateKey(result.snapshot.tasksData[0].startDate)).toBe("2026-05-20");
    expect(result.snapshot.tasksData[0].plannedDailyHours).toEqual({ "2026-05-20": 16 });
  });

  it.each([0, 50])("preserves all assignment metadata and rejects reassignment (secondary units: %s)", (secondaryUnits) => {
    const base = snapshot();
    base.tasksData[0].remainingHours = 13;
    base.resources.push({
      ...base.resources[0],
      id: "res-2",
      firstName: "Petr",
    });
    base.assignments = [
      {
        taskId: "task-1",
        resourceId: "res-1",
        units: 100,
        actualHours: 2,
        actualDaily: { "2026-05-17": 2 },
        actualProvenance: {
          "2026-05-17": [{
            source: "time-doctor",
            sourceFileName: "history.csv",
            sourceHash: "history-hash",
            batchId: "time-doctor:history-hash",
            sourceRowId: "history-row",
            importedAt: "2026-05-17T12:00:00.000Z",
            operation: "append",
            seconds: 7200,
          }],
        },
      },
      {
        taskId: "task-1",
        resourceId: "res-2",
        units: secondaryUnits,
        actualHours: undefined as unknown as number,
        actualDaily: { "2026-05-16": 1 },
      },
    ];
    const slice = adaptProjectSliceToScenarioInput({ snapshot: base, request });
    const schedule = {
      calculatedAt: new Date().toISOString(),
      inputHash: "manual",
      slots: [{
        lineId: slice.taskMap[0].lineId,
        unitIndex: 0,
        resourceId: "res-1",
        startDate: "2026-05-20",
        endDate: "2026-05-20",
        hoursPerDay: { "2026-05-20": 13 },
        totalHours: 13,
      }],
      totalDurationDays: 1,
      totalCalendarDays: 1,
      forecastStart: "2026-05-20",
      forecastFinish: "2026-05-20",
    };

    const result = applyPeriodPlanScheduleToSnapshot({
      snapshot: base,
      slice,
      schedule,
      freezeBoundary: request.freezeBoundary,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.snapshot.assignments).toEqual(base.assignments);
    expect(result.snapshot.tasksData[0].assignedResources).toEqual(base.tasksData[0].assignedResources);
    const changedResource = applyPeriodPlanScheduleToSnapshot({ snapshot: base, slice,
      schedule: { ...schedule, slots: schedule.slots.map((slot) => ({ ...slot, resourceId: "res-2" })) },
      freezeBoundary: request.freezeBoundary });
    expect(changedResource).toEqual({ ok: false, reason: "Перепланирование не может менять назначения задачи task-1." });
  });

  it("does not apply a period plan when assignment identity is duplicated", () => {
    const base = snapshot();
    base.tasksData[0].remainingHours = 16;
    base.assignments.push({ ...base.assignments[0], actualHours: 1 });
    const slice = adaptProjectSliceToScenarioInput({ snapshot: base, request });
    const schedule = {
      calculatedAt: new Date().toISOString(),
      inputHash: "manual",
      slots: [{
        lineId: slice.taskMap[0].lineId,
        unitIndex: 0,
        resourceId: "res-1",
        startDate: "2026-05-20",
        endDate: "2026-05-20",
        hoursPerDay: { "2026-05-20": 16 },
        totalHours: 16,
      }],
      totalDurationDays: 1,
      totalCalendarDays: 1,
      forecastStart: "2026-05-20",
      forecastFinish: "2026-05-20",
    };

    expect(
      applyPeriodPlanScheduleToSnapshot({
        snapshot: base,
        slice,
        schedule,
        freezeBoundary: request.freezeBoundary,
      })
    ).toEqual({
      ok: false,
      reason: "Найдены дубли назначений для задачи task-1. План периода не применён.",
    });
  });

  it("does not apply a period plan when the slice repeats a task", () => {
    const base = snapshot();
    const slice = adaptProjectSliceToScenarioInput({ snapshot: base, request });
    slice.taskMap.push({ ...slice.taskMap[0], lineId: `${slice.taskMap[0].lineId}-duplicate` });

    expect(
      applyPeriodPlanScheduleToSnapshot({
        snapshot: base,
        slice,
        schedule: {
          calculatedAt: new Date().toISOString(),
          inputHash: "manual",
          slots: [],
          totalDurationDays: 0,
          totalCalendarDays: 0,
          forecastStart: "2026-05-20",
          forecastFinish: "2026-05-20",
        },
        freezeBoundary: request.freezeBoundary,
      })
    ).toEqual({
      ok: false,
      reason: "План периода содержит одну задачу несколько раз и не применён.",
    });
  });

  it("archives planned time before the boundary and allocates only the remainder", () => {
    const base = snapshot();
    base.tasksData[0] = {
      ...base.tasksData[0],
      startDate: new Date("2026-05-16T00:00:00.000Z"),
      duration: 4,
      work: 32,
      remainingHours: 16,
      manualWorkingDates: ["2026-05-16", "2026-05-17"],
    };
    const boundaryRequest: PeriodPlanningRequest = {
      ...request,
      freezeMode: "boundary",
      freezeBoundary: "2026-05-18",
    };
    const slice = adaptProjectSliceToScenarioInput({ snapshot: base, request: boundaryRequest });
    expect(slice.taskMap[0]).toMatchObject({
      scope: "remainder",
      remainingHours: 16,
    });
    const schedule = {
      calculatedAt: new Date().toISOString(),
      inputHash: "manual",
      slots: [
        {
          lineId: slice.taskMap[0].lineId,
          unitIndex: 0,
          resourceId: "res-1",
          startDate: "2026-05-20",
          endDate: "2026-05-20",
          hoursPerDay: { "2026-05-20": 16 },
          totalHours: 16,
        },
      ],
      totalDurationDays: 1,
      totalCalendarDays: 1,
      forecastStart: "2026-05-20",
      forecastFinish: "2026-05-20",
    };

    const result = applyPeriodPlanScheduleToSnapshot({
      snapshot: base,
      slice,
      schedule,
      freezeBoundary: boundaryRequest.freezeBoundary,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.snapshot.tasksData[0].plannedDailyHours).toEqual({
      "2026-05-20": 16,
    });
    expect(result.snapshot.tasksData[0].planningHistory?.beforeReplan?.plannedDailyHours).toEqual(base.tasksData[0].plannedDailyHours);
    expect(
      result.snapshot.tasksData[0].segments?.map((segment) => ({
        startDate: formatDateKey(segment.startDate),
        duration: segment.duration,
        loadHours: segment.loadHours,
      }))
    ).toEqual([
      {
        startDate: "2026-05-20",
        duration: 1,
        loadHours: 16,
      },
    ]);
  });
});
