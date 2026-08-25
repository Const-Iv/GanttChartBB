import { describe, expect, it } from "vitest";

import { applyPeriodPlanScheduleToSnapshot } from "@/lib/period-planning/applyPeriodPlan";
import {
  calculatePeriodPlanScenarioSchedule,
  PERIOD_PLANNING_ITERATIVE_OPTIMIZATION_LINE_LIMIT,
} from "@/lib/period-planning/calculatePeriodPlanScenarioSchedule";
import {
  calculatePeriodPlanPreview,
  hasPeriodPlanningMoneyDeficit,
  roundPeriodPlanningMoney,
} from "@/lib/period-planning/calculatePeriodPlanPreview";
import { adaptProjectSliceToScenarioInput } from "@/lib/period-planning/projectSliceAdapter";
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
    expect(preview.taskChanges[0].previousEndDate).toBe("2026-05-27");
    expect(preview.taskChanges[0].nextEndDate).toBe("2026-05-26");
    expect(preview.deadlineExplanation).toMatchObject({
      status: "shortened",
      oldDeadline: "2026-05-27",
      newDeadline: "2026-05-26",
      movedEarlierCount: 1,
      movedLaterCount: 0,
      unchangedCount: 0,
      recalculatedTaskCount: 1,
    });
    expect(preview.deadlineExplanation.topEarlierTasks[0]).toMatchObject({
      taskId: "task-1",
      previousEndDate: "2026-05-27",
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

  it("blocks large zero-budget previews while making large-slice audit explicit", () => {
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

    const calculation = calculatePeriodPlanScenarioSchedule({
      snapshot: largeSnapshot,
      request: zeroBudgetRequest,
    });
    const preview = calculatePeriodPlanPreview({
      snapshot: largeSnapshot,
      request: zeroBudgetRequest,
    });

    expect(calculation.calculationMode).toBe("large_slice");
    expect(calculation.result?.schedule.slots).toHaveLength(taskCount);
    expect(preview.calculationMode).toBe("large_slice");
    expect(preview.calculationLineCount).toBe(taskCount);
    expect(preview.decisionReview.agreementText).toContain("Apply только сохраняет показанный preview");
    expect(preview.decisionReview.items.find((item) => item.id === "scope")?.detail).toContain(
      "рассчитаны по всему срезу"
    );
    expect(preview.applyAllowed).toBe(false);
    expect(preview.applyBlockedReason).toContain("Бюджет Limit превышен");
    expect(preview.warnings.join(" ")).toContain("Большой срез");
    expect(preview.warnings.join(" ")).not.toContain("быстром режиме");
    expect(preview.warnings.join(" ")).not.toContain("без дополнительной итерационной оптимизации");
    expect(preview.warnings.join(" ")).toContain("Бюджет Limit превышен");
    expect(preview.warnings.join(" ")).toContain("блокирует применение");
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

  it("keeps historical assignment facts when a period plan changes the current resource", () => {
    const base = snapshot();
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
        units: 0,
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
        resourceId: "res-2",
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

    const result = applyPeriodPlanScheduleToSnapshot({
      snapshot: base,
      slice,
      schedule,
      freezeBoundary: request.freezeBoundary,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.snapshot.assignments).toEqual([
      expect.objectContaining({
        taskId: "task-1",
        resourceId: "res-1",
        units: 0,
        actualHours: 2,
        actualDaily: { "2026-05-17": 2 },
        actualProvenance: expect.objectContaining({ "2026-05-17": expect.any(Array) }),
      }),
      expect.objectContaining({
        taskId: "task-1",
        resourceId: "res-2",
        units: 100,
        actualHours: 1,
        actualDaily: { "2026-05-16": 1 },
      }),
    ]);
  });

  it("does not apply a period plan when assignment identity is duplicated", () => {
    const base = snapshot();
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

  it("keeps planned time before boundary when applying a remainder schedule", () => {
    const base = snapshot();
    base.tasksData[0] = {
      ...base.tasksData[0],
      startDate: new Date("2026-05-16T00:00:00.000Z"),
      duration: 4,
      work: 32,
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
      "2026-05-16": 8,
      "2026-05-17": 8,
      "2026-05-20": 16,
    });
    expect(
      result.snapshot.tasksData[0].segments?.map((segment) => ({
        startDate: formatDateKey(segment.startDate),
        duration: segment.duration,
        loadHours: segment.loadHours,
      }))
    ).toEqual([
      {
        startDate: "2026-05-16",
        duration: 2,
        loadHours: 16,
      },
      {
        startDate: "2026-05-20",
        duration: 1,
        loadHours: 16,
      },
    ]);
  });
});
