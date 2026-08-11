import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import PeriodPlanningPreviewDialog, {
  resolvePeriodPlanningApprovalStatus,
} from "@/app/_components/PeriodPlanningPreviewDialog";
import type { PeriodPlanApprovalPreview } from "@/lib/api";
import type { PeriodPlanningPreview, PeriodPlanningRequest } from "@/lib/period-planning/types";
import type { ProjectSnapshot, Task } from "@/lib/types";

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
    expect(markup).toContain('value="План после проверки на Gantt"');
    expect(markup).toContain('value="Согласовано с командой"');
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
    expect(markup).toContain('data-testid="period-planning-preview-body"');
    expect(markup).toContain("flex min-h-0 flex-1 flex-col overflow-auto xl:overflow-hidden");
    expect(markup).toContain("Readonly до утверждения");
    expect(markup).toContain("Назад к планированию");
    expect(markup).toContain('aria-label="Назад к планированию без применения плана"');
    expect(markup).toContain('data-testid="period-planning-preview-summary"');
    expect(markup).toContain('data-testid="period-planning-causal-summary"');
    expect(markup).toContain("Пересчитан весь незавершённый хвост: 616 задач.");
    expect(markup).toContain("Главный изолированный эффект: WIP 5 → 6 — +2 дн.");
    expect(markup).toContain('data-testid="period-planning-causal-details"');
    expect(markup).toContain("Показать вклад входов и блоки дедлайна");
    expect(markup).toContain("Отпуск Екатерины · 11–15.08");
    expect(markup).toContain("Взаимодействие входов");
    expect(markup).toContain("Дедлайн удерживают");
    expect(markup).toContain('data-testid="period-planning-approval-status-warning"');
    expect(markup).toContain("P1 · 20-26 мая");
    expect(markup).toContain("10 → 11");
    expect(markup).toContain("$1,000 → $1,100");
    expect(markup).toContain('data-testid="period-planning-decision-notices"');
    expect(markup).toContain('data-testid="period-planning-change-registry"');
    expect(markup).toContain('data-testid="period-planning-change-registry-scroll"');
    expect(markup).toContain('data-testid="period-planning-selected-task-detail"');
    expect(markup).toContain('data-testid="period-planning-mini-gantt"');
    expect(markup).toContain("Внутри выбранного периода · 1");
    expect(markup).toContain("Каскад после периода · 0");
    expect(markup).toContain("Открыть сравнение на Gantt");
    expect(markup).toContain("Утвердить план периода");
    expect(markup).not.toContain("Gantt деталей");
    expect(markup).toContain("xl:flex xl:h-full xl:flex-col");
    expect(markup).toContain("xl:max-h-none xl:min-h-0 xl:flex-1");
  });

  it("renders a large grouped registry in deterministic pages of 20 rows", () => {
    const taskDeltas = Array.from({ length: 45 }, (_, index) => ({
      ...approvalPreview.comparison.taskDeltas[0],
      taskId: `task-${index + 1}`,
      taskName: `Задача ${index + 1}`,
    }));
    const markup = renderToStaticMarkup(
      React.createElement(PeriodPlanningPreviewDialog, {
        open: true,
        snapshot,
        preview,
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

    expect(markup.match(/data-testid="period-planning-change-row-/g)).toHaveLength(20);
    expect(markup).toContain('data-testid="period-planning-show-more-inside_period"');
    expect(markup).toContain("показано 20 из 45");
  });

  it("states that missing baseline comparison is unavailable instead of claiming no changes", () => {
    const markup = renderToStaticMarkup(
      React.createElement(PeriodPlanningPreviewDialog, {
        open: true,
        snapshot,
        preview,
        approvalPreview: null,
        request,
        onClose: () => undefined,
        onApprove: async () => null,
      })
    );

    expect(markup).toContain("Сравнение с baseline недоступно");
    expect(markup).toContain("Это не означает, что изменений нет");
    expect(markup).not.toContain("изменений относительно baseline нет");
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
