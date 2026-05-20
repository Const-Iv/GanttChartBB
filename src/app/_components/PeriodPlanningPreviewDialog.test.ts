import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import PeriodPlanningPreviewDialog from "@/app/_components/PeriodPlanningPreviewDialog";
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
  calculationLineCount: 1,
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
  application: null,
  applyAllowed: true,
  applyBlockedReason: null,
  blockingErrors: [],
};

describe("PeriodPlanningPreviewDialog", () => {
  it("renders a readonly gantt-like preview without an apply action", () => {
    const markup = renderToStaticMarkup(
      React.createElement(PeriodPlanningPreviewDialog, {
        open: true,
        snapshot,
        preview,
        request,
        onClose: () => undefined,
        onConfirm: () => undefined,
      })
    );

    expect(markup).toContain('data-testid="period-planning-preview-dialog"');
    expect(markup).toContain("Readonly preview");
    expect(markup).toContain('data-gantt-scroll-container="true"');
    expect(markup).toContain('data-testid="period-planning-gantt-readonly-viewport"');
    expect(markup).toContain("Иерархия проекта");
    expect(markup).toContain("Старый план");
    expect(markup).toContain("Preview");
    expect(markup).toContain("Фильтры видимости");
    expect(markup).toContain("Загрузка сотрудников");
    expect(markup).toContain("в выбранном периоде");
    expect(markup).toContain("Почему новый дедлайн именно такой");
    expect(markup).toContain("Это не задачи недели");
    expect(markup).toContain("Проверено");
    expect(markup).not.toContain(">Применить<");
  });
});
