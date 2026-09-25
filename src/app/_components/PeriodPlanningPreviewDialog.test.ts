import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import PeriodPlanningPreviewDialog, {
  countCheckedAutomaticWip,
  resolvePeriodOptimizationSelection,
  resolvePeriodPlanningApprovalStatus,
} from "@/app/_components/PeriodPlanningPreviewDialog";
import type { PeriodPlanApprovalPreview } from "@/lib/api";
import type { PeriodPlanningPreview, PeriodPlanningRequest } from "@/lib/period-planning/types";
import type { ProjectSnapshot, Task } from "@/lib/types";
import type { PlanningOptimizationReceipt } from "@/lib/planning-optimization/types";

const makeTask = (overrides: Partial<Task>): Task => ({
  id: overrides.id ?? "task-1",
  name: overrides.name ?? "Task",
  startDate: overrides.startDate ?? new Date(2026, 4, 18),
  duration: overrides.duration ?? 1,
  dependencies: overrides.dependencies ?? [],
  status: overrides.status ?? "todo",
  groupId: overrides.groupId ?? "group-course",
  parentId: overrides.parentId ?? null,
  isParent: overrides.isParent ?? false,
  isCollapsed: overrides.isCollapsed ?? false,
  level: overrides.level ?? 0,
  order: overrides.order ?? 1,
  progress: overrides.progress ?? 0,
  assignedResources: overrides.assignedResources,
});

const snapshot: ProjectSnapshot = {
  projectName: "MBA",
  projectStartDate: new Date(2026, 4, 18),
  groups: [{ id: "group-course", name: "Курс 3.1", color: "#facc15", isCollapsed: false, order: 1 }],
  roles: [],
  taskTypes: [],
  workNorms: [],
  epicTemplates: [],
  resources: [
    {
      id: "res-1",
      firstName: "Dasha",
      lastName: "PM",
      roleId: null,
      color: "#111111",
      maxUnits: 40,
      hourlyRate: 100,
      isActive: true,
    },
  ],
  resourceRates: [],
  resourceLoads: [],
  resourcePayments: [],
  serviceExpenses: [],
  assignments: [],
  resourceCalendars: [],
  reportingPeriods: [],
  weeklyProfile: null,
  weeklyReportHistory: [],
  weeklyReportLineConfig: [],
  tasksData: [
    makeTask({ id: "task-1", name: "Слайды урока 3.1", assignedResources: ["res-1"] }),
  ],
};

const request: PeriodPlanningRequest = {
  kind: "week",
  range: {
    kind: "week",
    id: "week-1",
    label: "20-26 мая",
    startDate: "2026-05-20",
    endDate: "2026-05-26",
  },
  freezeMode: "boundary",
  freezeBoundary: "2026-05-20",
  budgetRows: [],
  availabilityDrafts: [],
};

const preview: PeriodPlanningPreview = {
  previewHash: "hash",
  oldDeadline: "2026-06-10",
  newDeadline: "2026-06-13",
  calculationMode: "standard",
  calculationLineCount: 616,
  calculationIterationCount: 1,
  deadlineExplanation: {
    status: "extended",
    oldDeadline: "2026-06-10",
    newDeadline: "2026-06-13",
    deltaCalendarDays: 3,
    savedCalendarDays: 0,
    delayedCalendarDays: 3,
    recalculatedTaskCount: 1,
    movedEarlierCount: 0,
    movedLaterCount: 1,
    unchangedCount: 0,
    topEarlierTasks: [],
    topDelayedTasks: [],
    deadlineHolderTasks: [
      {
        taskId: "task-1",
        taskName: "Слайды урока 3.1",
        previousEndDate: "2026-06-10",
        nextEndDate: "2026-06-13",
        savedCalendarDays: 0,
        delayedCalendarDays: 3,
        scope: "full",
        taskStatus: "todo",
        workHours: 8,
        dependencyCount: 1,
        resourceName: "Dasha PM",
        explanation: "Держит дедлайн.",
        reason: "Зависимость",
      },
    ],
  },
  decisionReview: { agreementText: "", items: [] },
  projectCostComparison: {
    previousTotalCost: 20_670.72,
    nextTotalCost: 20_538.76,
    deltaTotalCost: -131.96,
  },
  budgetDiagnostics: [],
  bottleneck: null,
  recommendations: [],
  warnings: [],
  taskChanges: [
    {
      taskId: "task-1",
      taskName: "Слайды урока 3.1",
      previousStartDate: "2026-05-20",
      previousEndDate: "2026-05-21",
      nextStartDate: "2026-05-21",
      nextEndDate: "2026-05-22",
      scope: "full",
      taskStatus: "todo",
      workHours: 8,
      dependencyCount: 1,
      resourceName: "Dasha PM",
      reason: "Пересчитана задача целиком",
    },
  ],
  causalAnalysis: {
    changedInputs: [
      { id: "wip", kind: "wip", label: "WIP 5 → 6" },
      { id: "availability:draft-1", kind: "availability", label: "Отпуск Екатерины · 11–15.08" },
    ],
    baseline: { deadline: "2026-06-10", plannedCost: 1000 },
    proposal: { deadline: "2026-06-13", plannedCost: 1120 },
    marginalEffects: [
      { inputId: "wip", deadlineDeltaDays: 2, plannedCostDelta: 100 },
      { inputId: "availability:draft-1", deadlineDeltaDays: 1, plannedCostDelta: 0 },
    ],
    interactionEffect: { deadlineDeltaDays: 0, plannedCostDelta: 20 },
    summary: "Главный изолированный эффект: WIP 5 → 6 — +2 дн. Взаимодействие входов: 0 дней.",
  },
  application: null,
  applyAllowed: true,
  applyBlockedReason: null,
  blockingErrors: [],
};

const approvalPreview: PeriodPlanApprovalPreview = {
  formulaVersion: "period-plan-comparison/v1",
  previewHash: "hash",
  baseline: {
    source: "correct_version",
    versionId: "pm-plan-1",
    versionName: "P1 · 20-26 мая",
    baselineId: "baseline-1",
    approvedAt: "2026-05-18T10:00:00.000Z",
    effectiveFrom: "2026-05-18T10:00:00.000Z",
  },
  sourceStateHash: "source",
  candidateStateHash: "candidate",
  comparisonHash: "comparison",
  sourceProjectRevision: 1,
  comparison: {
    formulaVersion: "period-plan-comparison/v1",
    range: { id: "week-1", kind: "week", label: "20-26 мая", startDate: "2026-05-20", endDate: "2026-05-26" },
    baselineDeadline: "2026-06-10",
    candidateDeadline: "2026-06-13",
    deadlineDeltaDays: 3,
    baselineTaskCount: 10,
    candidateTaskCount: 11,
    changedTaskCount: 2,
    addedTaskCount: 1,
    removedTaskCount: 0,
    movedEarlierCount: 0,
    movedLaterCount: 1,
    unchangedTaskCount: 9,
    baselinePlannedCost: 1000,
    candidatePlannedCost: 1100,
    plannedCostDelta: 100,
    baselineResourceCount: 3,
    candidateResourceCount: 3,
    affectedResourceCount: 1,
    taskDeltas: [
      {
        taskId: "task-1",
        taskName: "Слайды урока 3.1",
        changeType: "rescheduled",
        baselineStartDate: "2026-05-20",
        baselineEndDate: "2026-05-21",
        candidateStartDate: "2026-05-21",
        candidateEndDate: "2026-05-22",
        startDeltaDays: 1,
        endDeltaDays: 1,
      },
    ],
  },
};

describe("PeriodPlanningPreviewDialog", () => {
  it.each([
    { label: "two queues with a pending control for the same WIP", checked: ["wip1-a", "wip1-b"], expected: 0 },
    { label: "one queue of each unfinished WIP", checked: ["wip1-a", "wip2-a"], expected: 0 },
  ])("does not confuse candidates with fully checked WIP: $label", ({ checked, expected }) => {
    const plannedCandidates = [
      { candidateId: "wip1-a", activeBlockLimitPerResource: 1, strategy: "whole-project" },
      { candidateId: "wip1-b", activeBlockLimitPerResource: 1, strategy: "whole-project" },
      { candidateId: "wip2-a", activeBlockLimitPerResource: 2, strategy: "whole-project" },
      { candidateId: "wip2-b", activeBlockLimitPerResource: 2, strategy: "whole-project" },
      { candidateId: "control", activeBlockLimitPerResource: 1, strategy: "legacy" },
    ];
    const receipt = {
      activeCandidateId: null,
      searchQuality: { plannedCandidates, plannedCandidateCount: plannedCandidates.length, complete: false },
      checkpoint: { evaluations: checked.map(candidateId => ({ candidateId, needsContinuation: false,
        result: { activeBlockLimitPerResource: plannedCandidates.find(item => item.candidateId === candidateId)!.activeBlockLimitPerResource } })) },
    } as unknown as NonNullable<PeriodPlanningPreview["optimizationReceipt"]>;
    expect(countCheckedAutomaticWip(receipt, 2)).toBe(expected);
  });

  it("does not infer completed WIP from legacy evaluations without a manifest", () => {
    const receipt = {
      activeCandidateId: "period-wip-3",
      checkpoint: {
        evaluations: [
          { candidateId: "period-current-policy", result: { activeBlockLimitPerResource: 10 } },
          { candidateId: "period-wip-1", result: { activeBlockLimitPerResource: 1 } },
          { candidateId: "period-wip-2", result: { activeBlockLimitPerResource: 2 } },
          { candidateId: "period-wip-3", result: { activeBlockLimitPerResource: 3 } },
        ],
      },
    } as unknown as NonNullable<PeriodPlanningPreview["optimizationReceipt"]>;

    expect(countCheckedAutomaticWip(receipt, 3)).toBe(0);
    expect(countCheckedAutomaticWip({ ...receipt, activeCandidateId: null }, 3)).toBe(0);
  });

  it("keeps baseline selected without a recommendation and carries an explicit choice across its preview revision", () => {
    const receipt = {
      runId: "run-1",
      checkpoint: { checkpointRevision: 2 },
      selectedByMode: { duration: null, budget: null, balance: null },
    } as unknown as PlanningOptimizationReceipt;
    expect(resolvePeriodOptimizationSelection({
      manualSelection: null,
      receipt,
      mode: "balance",
      materializedCandidateId: "period-current-policy",
    })).toBe("baseline");
    expect(resolvePeriodOptimizationSelection({
      manualSelection: {
        runId: "run-1",
        checkpointRevision: 1,
        mode: "balance",
        candidateId: "period-wip-3",
      },
      receipt,
      mode: "balance",
      materializedCandidateId: "period-wip-3",
    })).toBe("period-wip-3");
  });

  it("renders a restored controlled decision context and keeps it mounted while Gantt comparison is active", () => {
    const markup = renderToStaticMarkup(
      React.createElement(PeriodPlanningPreviewDialog, {
        open: true,
        suspended: true,
        snapshot,
        preview,
        approvalPreview,
        request,
        uiState: {
          previewDialogOpen: true,
          comparisonMode: true,
          versionName: "План после проверки на Gantt",
          approvalReason: "Согласовано с командой",
          selectedGroupId: "after_period",
          selectedTaskId: "task-after",
          visibleRowLimits: { inside_period: 20, after_period: 40 },
          previewBodyScrollTop: 35,
          registryScrollTop: 120,
          detailScrollTop: 15,
        },
        onUiStateChange: () => undefined,
        onClose: () => undefined,
        onApprove: async () => null,
      })
    );

    expect(markup).toContain('data-testid="period-planning-preview-dialog"');
    expect(markup).toContain('hidden=""');
    expect(markup).toContain('aria-hidden="true"');
    expect(markup).toContain('data-testid="planning-optimization-workspace"');
    expect(markup).toContain('data-active="false"');
    expect(markup).toContain("Расчёт плана — 20-26 мая");
  });

  it("renders the summary, grouped registry and selected task detail on one decision surface", () => {
    const markup = renderToStaticMarkup(
      React.createElement(PeriodPlanningPreviewDialog, {
        open: true,
        snapshot,
        preview,
        approvalPreview,
        request,
        onClose: () => undefined,
        onApprove: async () => null,
      })
    );

    expect(markup).toContain('data-testid="period-planning-preview-dialog"');
    expect(markup).toContain('data-testid="planning-optimization-scroll-body"');
    expect(markup).toContain("Проект не меняется до явного применения");
    expect(markup).toContain("Текущий план и лучшие уникальные варианты");
    expect(markup).toContain("Полностью проверено WIP: 0 из 15");
    expect(markup).not.toContain("Попытки перестроения");
    expect(markup).not.toContain("Проходы уплотнения");
    expect(markup).not.toContain("Продолжения расчёта");
    expect(markup).toContain("1. Строит план");
    expect(markup).toContain("2. Устраняет конфликты");
    expect(markup).toContain("3. Уплотняет корректный план");
    expect(markup).toContain("4. Сохраняет результат");
    expect(markup).toContain('data-testid="planning-optimization-progress-line"');
    expect(markup).toContain("Подтверждённые ограничения — 0");
    expect(markup).not.toContain("Слайды урока 3.1");
    expect(markup).toContain("Открыть сравнение на Gantt");
    expect(markup).toContain("Применить вариант");
    expect(markup).toContain("Проект не изменён");
    expect(markup).toContain("Полная стоимость проекта");
    expect(markup).toContain("Нет данных сравнения");
    expect(markup).not.toContain("Запустить расчёт");
    expect(markup).not.toContain("$1,000.00");
  });

  it("does not present unconfirmed task changes as plan constraints", () => {
    const taskDeltas = Array.from({ length: 45 }, (_, index) => ({
      ...approvalPreview.comparison.taskDeltas[0],
      taskId: `task-${index + 1}`,
      taskName: `Задача ${index + 1}`,
    }));
    const markup = renderToStaticMarkup(
      React.createElement(PeriodPlanningPreviewDialog, {
        open: true,
        snapshot,
        preview: {
          ...preview,
          taskChanges: Array.from({ length: 45 }, (_, index) => ({
            ...preview.taskChanges[0],
            taskId: `task-${index + 1}`,
            taskName: `Задача ${index + 1}`,
          })),
        },
        approvalPreview: {
          ...approvalPreview,
          comparison: {
            ...approvalPreview.comparison,
            changedTaskCount: taskDeltas.length,
            taskDeltas,
          },
        },
        request,
        onClose: () => undefined,
        onApprove: async () => null,
      })
    );

    expect(markup).toContain("Подтверждённые ограничения — 0");
    expect(markup).not.toContain('data-testid="planning-optimization-issue-');
    expect(markup).not.toContain("Задача 45");
  });

  it("states that missing baseline comparison is unavailable instead of claiming no changes", () => {
    const markup = renderToStaticMarkup(
      React.createElement(PeriodPlanningPreviewDialog, {
        open: true,
        snapshot,
        preview: { ...preview, projectCostComparison: null },
        approvalPreview: null,
        request,
        onClose: () => undefined,
        onApprove: async () => null,
      })
    );

    expect(markup).toContain("Сравнение с baseline недоступно");
    expect(markup).toContain("Это не означает, что изменений нет");
    expect(markup).toContain("Нет данных сравнения");
    expect(markup).not.toContain("$0.00");
    expect(markup).not.toContain("изменений относительно baseline нет");
  });

  it("prioritizes stale status over a completed receipt", () => {
    const stalePreview = {
      ...preview,
      optimizationCandidateId: "candidate",
      optimizationReceipt: {
        runId: "run-1",
        executionState: "complete",
        validity: "complete_valid",
        completeness: "complete",
        selectedByMode: { duration: "candidate", budget: "candidate", balance: "candidate" },
        checkpoint: {
          checkpointRevision: 1,
          evaluations: [{
            candidateId: "candidate",
            valid: true,
            metrics: {
              projectPlannedCost: 20_537,
              totalBudget: 100,
              finishDate: "2026-06-09",
              durationDays: 21,
              balanceScore: 1,
            },
            result: {
              activeBlockLimitPerResource: 5,
              unfixableErrors: [],
            },
            diagnostics: [],
            risk: [],
            contribution: [],
          }],
        },
        runCounters: {
          uniqueCandidates: 1,
          totalRepairAttempts: 1,
          totalCompactionPasses: 1,
          continuationCount: 0,
        },
      } as unknown as PeriodPlanningPreview["optimizationReceipt"],
    };
    const markup = renderToStaticMarkup(
      React.createElement(PeriodPlanningPreviewDialog, {
        open: true,
        snapshot,
        preview: stalePreview,
        approvalPreview,
        request,
        previewIsStale: true,
        onClose: () => undefined,
        onApprove: async () => null,
      }),
    );

    expect(markup).toContain("Расчёт устарел");
    expect(markup).not.toContain("Показан лучший среди проверенных вариантов");
  });

  it("prioritizes stale receipt validity even when the preview fingerprint is current", () => {
    const staleReceiptPreview: PeriodPlanningPreview = {
      ...preview,
      optimizationCandidateId: "candidate",
      optimizationReceipt: {
        runId: "run-1",
        executionState: "complete",
        validity: "stale",
        completeness: "complete",
        selectedByMode: { duration: "candidate", budget: "candidate", balance: "candidate" },
        checkpoint: { checkpointRevision: 1, evaluations: [] },
        runCounters: {
          uniqueCandidates: 1,
          totalRepairAttempts: 1,
          totalCompactionPasses: 1,
          continuationCount: 0,
        },
      } as unknown as NonNullable<PeriodPlanningPreview["optimizationReceipt"]>,
    };
    const markup = renderToStaticMarkup(
      React.createElement(PeriodPlanningPreviewDialog, {
        open: true,
        snapshot,
        preview: staleReceiptPreview,
        approvalPreview,
        request,
        onClose: () => undefined,
        onApprove: async () => null,
      }),
    );

    expect(markup).toContain("Расчёт устарел");
    expect(markup).not.toContain("Предварительный результат");
    expect(markup).toContain("Входные данные изменились. Перестройте расчёт.");
  });

  it("keeps the chosen candidate when changing recommendation mode without a duplicate metric sort", () => {
    const source = readFileSync(
      path.resolve(process.cwd(), "src/app/_components/PeriodPlanningPreviewDialog.tsx"),
      "utf8",
    );

    expect(source).toContain("candidateId: effectiveSelectedCardId");
    expect(source).not.toContain("optimizationReceipt?.selectedByMode?.[nextMode]");
    expect(source).toContain('return receipt?.selectedByMode?.[mode] ?? "baseline"');
    expect(source).not.toContain('useState("period-current-policy")');
    expect(source).not.toContain("left.metrics.balanceScore - right.metrics.balanceScore");
    expect(source).toContain("automaticWipMax={automaticWipTotal}");
    expect(source).toContain("completedBlocks={checkedAutomaticWipCount}");
    expect(source).toContain('continuationMode="automatic"');
  });

  it("does not allow an outdated Preview to reopen comparison on the main Gantt", () => {
    const markup = renderToStaticMarkup(
      React.createElement(PeriodPlanningPreviewDialog, {
        open: true,
        snapshot,
        preview,
        approvalPreview,
        request,
        previewIsStale: true,
        onClose: () => undefined,
        onApprove: async () => null,
        onOpenGanttComparison: () => undefined,
      })
    );

    expect(markup).toContain('data-testid="period-planning-open-gantt-comparison"');
    expect(markup).toMatch(/<button[^>]*disabled=""[^>]*data-testid="period-planning-open-gantt-comparison"/);
    expect(markup).toContain("Preview устарел — перестройте его перед сравнением");
  });

  it("keeps the selected group, task, pagination and scroll on the controlled cockpit seam", () => {
    const source = readFileSync(
      path.resolve(process.cwd(), "src/app/_components/PeriodPlanningDecisionCockpit.tsx"),
      "utf8",
    );

    expect(source).toContain("uiState.selectedGroupId");
    expect(source).toContain("uiState.selectedTaskId");
    expect(source).toContain("uiState.visibleRowLimits");
    expect(source).toContain("uiState.registryScrollTop");
    expect(source).toContain("onUiStateChange");
    expect(source).toContain("useLayoutEffect");
  });

  it("distinguishes ready, warning and blocked approval states", () => {
    expect(resolvePeriodPlanningApprovalStatus({
      preview: { ...preview, deadlineExplanation: { ...preview.deadlineExplanation, status: "unchanged" } },
      approvalPreview: {
        ...approvalPreview,
        comparison: { ...approvalPreview.comparison, plannedCostDelta: 0, deadlineDeltaDays: 0 },
      },
      previewIsStale: false,
    })).toBe("ready");
    expect(resolvePeriodPlanningApprovalStatus({ preview, approvalPreview, previewIsStale: false })).toBe("warning");
    expect(resolvePeriodPlanningApprovalStatus({ preview, approvalPreview, previewIsStale: true })).toBe("blocked");
  });
});
