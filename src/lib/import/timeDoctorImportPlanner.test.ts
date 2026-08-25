import { describe, expect, it } from "vitest";
import type { Group, Resource, ResourceRateEntry, Task, TaskAssignment } from "@/lib/types";
import { buildCanonicalBudgetActualSummary } from "@/lib/budget/actualHours";
import {
  applyTimeDoctorCurrentAssigneePolicy,
  assessTimeDoctorDecision,
  buildTimeDoctorDecisionAssessments,
  buildTimeDoctorImportEffectSummary,
  buildTimeDoctorImportPreview,
  buildTimeDoctorTargetDriftMap,
  buildTimeDoctorMaterializationPlan,
  buildTimeDoctorNewTargetAggregates,
  buildTimeDoctorTaskSearchIndex,
  deriveTimeDoctorCompletedConflicts,
  deriveTimeDoctorDecisionHeuristic,
  findTimeDoctorManualTargetAssigneeConflict,
  getBlockingTimeDoctorReviewDecisionIds,
  getTimeDoctorDecisionReviewBucket,
  getTimeDoctorDecisionReviewReason,
  getNextTimeDoctorImportStep,
  hasBlockingTimeDoctorReviewDecisions,
  recomputeTimeDoctorDecisionForResource,
  refreshTimeDoctorTargetCandidates,
  resolveTimeDoctorTargetSelectionUpdate,
  searchTimeDoctorTargetCandidates,
  shouldApplyTimeDoctorRegularTargetDecision,
} from "@/lib/import/timeDoctorImportPlanner";

const PROJECT_NAME = "Разработка нового ББ";

const baseGroup: Group = {
  id: "g-1",
  name: "Курс 1",
  color: "#111827",
  isCollapsed: false,
  order: 0,
};

const createTask = (overrides?: Partial<Task>): Task => ({
  id: "t-1",
  name: "Task",
  startDate: new Date("2026-03-01T00:00:00.000Z"),
  duration: 1,
  dependencies: [],
  status: "todo",
  groupId: baseGroup.id,
  parentId: null,
  isParent: false,
  isCollapsed: false,
  level: 0,
  order: 0,
  progress: 0,
  assignedResources: ["r-1"],
  ...overrides,
});

const createResource = (overrides?: Partial<Resource>): Resource => ({
  id: "r-1",
  firstName: "Наталья",
  lastName: "Лаврик",
  roleId: null,
  color: "#E5E7EB",
  maxUnits: 40,
  hourlyRate: 1000,
  isActive: true,
  ...overrides,
});

const createAssignment = (overrides?: Partial<TaskAssignment>): TaskAssignment => ({
  taskId: "t-1",
  resourceId: "r-1",
  units: 100,
  actualHours: 0,
  ...overrides,
});

const createRate = (overrides?: Partial<ResourceRateEntry>): ResourceRateEntry => ({
  id: "rate-1",
  resourceId: "r-1",
  effectiveDate: new Date("2026-03-01T00:00:00.000Z"),
  hourlyRate: 100,
  ...overrides,
});

const buildCsv = (rows: Array<[string, string, string, string, string]>) =>
  [
    "Project,Task,User,Date,Time",
    ...rows.map(([project, task, user, date, time]) => `${project},${task},${user},${date},${time}`),
  ].join("\n");

const buildCsvWithHeader = (header: string[], rows: string[][]) =>
  [header.join(","), ...rows.map((row) => row.join(","))].join("\n");

describe("timeDoctorImportPlanner", () => {
  it("ведет импорт через все шаги, где пользователь должен подтвердить выбор", () => {
    expect(
      getNextTimeDoctorImportStep({ currentStep: "tasks", newResourceCount: 0, completedConflictCount: 0 })
    ).toBeNull();
    expect(
      getNextTimeDoctorImportStep({ currentStep: "tasks", newResourceCount: 1, completedConflictCount: 0 })
    ).toBe("staff");
    expect(
      getNextTimeDoctorImportStep({ currentStep: "tasks", newResourceCount: 0, completedConflictCount: 1 })
    ).toBe("resolve");
    expect(
      getNextTimeDoctorImportStep({ currentStep: "tasks", newResourceCount: 1, completedConflictCount: 1 })
    ).toBe("staff");
    expect(
      getNextTimeDoctorImportStep({ currentStep: "staff", newResourceCount: 1, completedConflictCount: 1 })
    ).toBe("resolve");
    expect(
      getNextTimeDoctorImportStep({ currentStep: "staff", newResourceCount: 1, completedConflictCount: 0 })
    ).toBeNull();
    expect(
      getNextTimeDoctorImportStep({ currentStep: "resolve", newResourceCount: 0, completedConflictCount: 1 })
    ).toBeNull();
  });

  it("автовыбирает одну high-confidence похожую задачу", () => {
    const tasks = [
      createTask({ id: "t-1", name: "Nataliya Lavryk", assignedResources: ["r-1"] }),
      createTask({ id: "t-2", name: "Nataliya Lavryk", assignedResources: ["r-2"] }),
    ];
    const resources = [
      createResource({ id: "r-1", firstName: "Наталья", lastName: "Лаврик" }),
      createResource({ id: "r-2", firstName: "Ирина", lastName: "Иванова" }),
    ];
    const assignments = [
      createAssignment({ taskId: "t-1", resourceId: "r-1" }),
      createAssignment({ taskId: "t-2", resourceId: "r-2" }),
    ];

    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "Наталья Лаврик", "Наталья Лаврик", "2026-03-02", "1:00"]]),
      fileName: "td.csv",
      tasks,
      assignments,
      groups: [baseGroup],
      resources,
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 02.03.2026",
      getMappedGroupName: () => null,
    });

    expect(preview.decisions).toHaveLength(1);
    expect(preview.decisions[0].selectedTargetTaskId).toBe("t-1");
    expect(preview.decisions[0].include).toBe(true);
  });

  it("ищет кандидатов склейки только в рамках выбранного сотрудника", () => {
    const tasks = [
      createTask({ id: "t-r1", name: "Проверка ТЗ", assignedResources: ["r-1"] }),
      createTask({ id: "t-r2", name: "Проверка ТЗ", assignedResources: ["r-2"] }),
    ];
    const resources = [createResource({ id: "r-1" }), createResource({ id: "r-2", firstName: "Ирина", lastName: "Иванова" })];
    const assignments = [
      createAssignment({ taskId: "t-r1", resourceId: "r-1" }),
      createAssignment({ taskId: "t-r2", resourceId: "r-2" }),
    ];

    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "Проверка ТЗ", "Наталья Лаврик", "2026-03-02", "1:00"]]),
      fileName: "td.csv",
      tasks,
      assignments,
      groups: [baseGroup],
      resources,
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 02.03.2026",
      getMappedGroupName: () => null,
    });

    const ids = preview.decisions[0].targetCandidates.map(candidate => candidate.id);
    expect(ids).toContain("t-r1");
    expect(ids).not.toContain("t-r2");
  });

  it("не помечает строку как other-project, если отличается только регистр и лишние пробелы", () => {
    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([["  разработка   нового   бб  ", "Проверка ТЗ", "Наталья Лаврик", "2026-03-02", "1:00"]]),
      fileName: "td.csv",
      tasks: [],
      assignments: [],
      groups: [baseGroup],
      resources: [createResource({ id: "r-1" })],
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 02.03.2026",
      getMappedGroupName: () => null,
    });

    expect(preview.blocked).toHaveLength(0);
    expect(preview.decisions).toHaveLength(1);
    expect(preview.decisions[0].isForeignProject).toBe(false);
    expect(preview.decisions[0].autoSkipKind).not.toBe("other-project");
  });

  it("переводит валидную foreign-project строку в decision-flow вместо blocked", () => {
    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([["Другой проект", "Проверка ТЗ", "Наталья Лаврик", "2026-03-02", "1:00"]]),
      fileName: "td.csv",
      tasks: [],
      assignments: [],
      groups: [baseGroup],
      resources: [createResource({ id: "r-1" })],
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 02.03.2026",
      getMappedGroupName: () => null,
    });

    expect(preview.blocked).toHaveLength(0);
    expect(preview.decisions).toHaveLength(1);
    expect(preview.decisions[0].include).toBe(false);
    expect(preview.decisions[0].canOverride).toBe(true);
    expect(preview.decisions[0].autoSkipKind).toBe("other-project");
    expect(preview.decisions[0].sourceProjectName).toBe("Другой проект");
  });

  it("не склеивает одинаковые task+resource из разных TD-проектов в одну decision-card", () => {
    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([
        ["Проект A", "Проверка ТЗ", "Наталья Лаврик", "2026-03-02", "1:00"],
        ["Проект B", "Проверка ТЗ", "Наталья Лаврик", "2026-03-02", "2:00"],
      ]),
      fileName: "td.csv",
      tasks: [],
      assignments: [],
      groups: [baseGroup],
      resources: [createResource({ id: "r-1" })],
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 02.03.2026",
      getMappedGroupName: () => null,
    });

    expect(preview.decisions).toHaveLength(2);
    expect(preview.decisions.map(item => item.sourceProjectName).sort()).toEqual(["Проект A", "Проект B"]);
  });

  it("нормализует двусмысленную slash-дату Time Doctor как month/day/year", () => {
    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "Проверка ТЗ", "Наталья Лаврик", "4/6/26", "1:00"]]),
      fileName: "td.csv",
      tasks: [],
      assignments: [],
      groups: [baseGroup],
      resources: [createResource({ id: "r-1" })],
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 06.04.2026",
      getMappedGroupName: () => null,
    });

    expect(preview.decisions).toHaveLength(1);
    expect(preview.decisions[0].incomingDaily["2026-04-06"]).toBe(1);
    expect(preview.decisions[0].dateKeys).toEqual(["2026-04-06"]);
  });

  it("сохраняет секунды Time Doctor в фактических часах", () => {
    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "Daily", "Наталья Лаврик", "4/27/26", "0:06:47"]]),
      fileName: "td.csv",
      tasks: [],
      assignments: [],
      groups: [baseGroup],
      resources: [createResource({ id: "r-1" })],
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 27.04.2026",
      getMappedGroupName: () => null,
    });

    expect(preview.decisions).toHaveLength(1);
    expect(preview.decisions[0].incomingDaily["2026-04-27"]).toBeCloseTo(0.1131, 4);
    expect(preview.decisions[0].totalHours).toBeCloseTo(0.1131, 4);
  });

  it("сохраняет каждую Time Doctor строку отдельным решением без потери секунд", () => {
    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([
        [PROJECT_NAME, "Daily", "Наталья Лаврик", "4/27/26", "0:02:22"],
        [PROJECT_NAME, "Daily", "Наталья Лаврик", "4/27/26", "0:05:31"],
      ]),
      fileName: "td.csv",
      tasks: [],
      assignments: [],
      groups: [baseGroup],
      resources: [createResource({ id: "r-1" })],
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 27.04.2026",
      getMappedGroupName: () => null,
    });

    expect(preview.decisions).toHaveLength(2);
    expect(preview.decisions.map(decision => decision.sourceRows?.[0]?.rowNumber)).toEqual([2, 3]);
    expect(preview.decisions.map(decision => decision.totalHours)).toEqual([
      142 / 3600,
      331 / 3600,
    ]);

    const summary = buildTimeDoctorImportEffectSummary({
      preview,
      resources: [createResource({ id: "r-1", hourlyRate: 100 })],
      resourceRates: [],
    });
    expect(summary.incomingHours).toBeCloseTo(473 / 3600, 4);
    expect(summary.totalHours).toBeCloseTo(473 / 3600, 4);
  });

  it.each([
    { policy: "sum" as const, expectedHours: 4 },
    { policy: "replace" as const, expectedHours: 2 },
  ])("агрегирует строки одной цели и дня без потери часов при $policy", ({ policy, expectedHours }) => {
    const tasks = [createTask({
      id: "t-daily",
      name: "Проверка ТЗ",
      startDate: new Date("2026-04-27T00:00:00.000Z"),
      assignedResources: ["r-1"],
    })];
    const resources = [createResource({ id: "r-1", hourlyRate: 100 })];
    const assignments = [createAssignment({
      taskId: "t-daily",
      resourceId: "r-1",
      actualHours: 2,
      actualDaily: { "2026-04-27": 2 },
    })];
    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([
        [PROJECT_NAME, "Проверка ТЗ", "Наталья Лаврик", "4/27/26", "1:00"],
        [PROJECT_NAME, "Проверка ТЗ", "Наталья Лаврик", "4/27/26", "1:00"],
      ]),
      fileName: "td-same-day.csv",
      tasks,
      assignments,
      groups: [baseGroup],
      resources,
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 27.04.2026",
      getMappedGroupName: () => null,
    });
    const resolvedPreview = {
      ...preview,
      decisions: preview.decisions.map(decision => ({ ...decision, include: true, collisionPolicy: policy })),
    };

    const plan = buildTimeDoctorMaterializationPlan(resolvedPreview);
    const assessments = buildTimeDoctorDecisionAssessments({ preview: resolvedPreview });
    const summary = buildTimeDoctorImportEffectSummary({
      preview: resolvedPreview,
      resources,
      resourceRates: [],
    });

    expect(plan.decisions).toHaveLength(2);
    expect(assessments.get(preview.decisions[1].id)?.hasBlockingCollisionPolicy).toBe(false);
    expect(summary.resultingHours).toBe(expectedHours);
    expect(summary.totalHours).toBe(expectedHours - 2);
    expect(summary.decisionEffects.map(effect => effect.applied)).toEqual([true, true]);
  });

  it("разделяет материализацию строк, которым выбрали разные новые цели", () => {
    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([
        [PROJECT_NAME, "Проверка ТЗ", "Наталья Лаврик", "4/27/26", "1:00"],
        [PROJECT_NAME, "Проверка ТЗ", "Наталья Лаврик", "4/28/26", "1:30"],
      ]),
      fileName: "td-targets.csv",
      tasks: [],
      assignments: [],
      groups: [baseGroup],
      resources: [createResource({ id: "r-1" })],
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 27.04.2026",
      getMappedGroupName: () => null,
    });
    const distinctPreview = {
      ...preview,
      decisions: preview.decisions.map((decision, index) => ({
        ...decision,
        createNewTaskConfirmed: true,
        newTaskName: index === 0 ? "Daily A" : "Daily B",
      })),
    };

    expect(buildTimeDoctorNewTargetAggregates(distinctPreview).size).toBe(2);
  });

  it("сохраняет 28 исходных строк как 28 наблюдаемых действий в source order", () => {
    const rows = Array.from({ length: 28 }, (_, index) => [
      PROJECT_NAME,
      "Повторяющаяся задача",
      "Наталья Лаврик",
      `2026-04-${String(index + 1).padStart(2, "0")}`,
      "0:15",
    ] as [string, string, string, string, string]);
    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv(rows),
      fileName: "td-28-rows.csv",
      sourceHash: "fixture-28",
      tasks: [],
      assignments: [],
      groups: [baseGroup],
      resources: [createResource({ id: "r-1" })],
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 04.2026",
      getMappedGroupName: () => null,
    });

    expect(preview.decisions).toHaveLength(28);
    expect(preview.decisions.map(decision => decision.sourceRows?.[0]?.rowNumber)).toEqual(
      Array.from({ length: 28 }, (_, index) => index + 2)
    );
    expect(new Set(preview.decisions.map(decision => decision.sourceRows?.[0]?.sourceRowId)).size).toBe(28);
  });

  it("нормализует TD-title и автосклеивает legacy target по canonical rule key", () => {
    const tasks = [
      createTask({
        id: "t-legacy-theses",
        name: "Ст. 1 К17.6 ТЕЗИСЫ",
        assignedResources: ["r-1"],
      }),
    ];
    const resources = [createResource({ id: "r-1" })];
    const assignments = [createAssignment({ taskId: "t-legacy-theses", resourceId: "r-1" })];

    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "ст 1 К 17.6 Написание тезисов", "Наталья Лаврик", "2026-03-02", "1:00"]]),
      fileName: "td.csv",
      tasks,
      assignments,
      groups: [baseGroup],
      resources,
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 02.03.2026",
      getMappedGroupName: () => null,
    });

    expect(preview.decisions).toHaveLength(1);
    expect(preview.decisions[0].sourceTaskName).toBe("ст 1 К 17.6 Написание тезисов");
    expect(preview.decisions[0].effectiveTaskName).toBe("17.6 тезисы");
    expect(preview.decisions[0].taskRuleMatch?.canonicalGroupName).toBe("Курс 17");
    expect(preview.decisions[0].selectedTargetTaskId).toBe("t-legacy-theses");
  });

  it("использует canonical rule key для project-wide auto-pick и поиска legacy target", () => {
    const otherGroup: Group = {
      id: "g-2",
      name: "Курс 17",
      color: "#111827",
      isCollapsed: false,
      order: 1,
    };
    const tasks = [
      createTask({
        id: "t-legacy-brief",
        name: "Ст. 1 К17.6 ТЗ на слайды",
        groupId: otherGroup.id,
        assignedResources: ["r-2"],
      }),
    ];
    const resources = [createResource({ id: "r-1" }), createResource({ id: "r-2", firstName: "Ирина", lastName: "Иванова" })];
    const assignments = [createAssignment({ taskId: "t-legacy-brief", resourceId: "r-2" })];

    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "ст 1 К17.6 готовые сл", "Наталья Лаврик", "2026-03-02", "1:00"]]),
      fileName: "td.csv",
      tasks,
      assignments,
      groups: [baseGroup, otherGroup],
      resources,
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 02.03.2026",
      getMappedGroupName: () => null,
    });

    expect(preview.decisions[0].effectiveTaskName).toBe("17.6 ТЗ слайды");
    expect(preview.decisions[0].selectedTargetTaskId).toBe("t-legacy-brief");

    const searchResults = searchTimeDoctorTargetCandidates({
      decision: preview.decisions[0],
      query: "17.6 ТЗ слайды",
      preview,
    });
    expect(searchResults.map(candidate => candidate.id)).toContain("t-legacy-brief");
  });

  it("не автосклеивает закрытую project-wide задачу другого сотрудника", () => {
    const otherGroup: Group = {
      id: "g-2",
      name: "Админка",
      color: "#111827",
      isCollapsed: false,
      order: 1,
    };
    const tasks = [
      createTask({
        id: "t-done-admin",
        name: "Админ",
        groupId: otherGroup.id,
        assignedResources: ["r-polina"],
        status: "done",
      }),
    ];
    const resources = [
      createResource({ id: "r-nataliya", firstName: "Наталья", lastName: "Лаврик" }),
      createResource({ id: "r-polina", firstName: "Полина", lastName: "Ефремова" }),
    ];
    const assignments = [createAssignment({ taskId: "t-done-admin", resourceId: "r-polina" })];

    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "Админ", "Наталья Лаврик", "2026-03-02", "0:16:06"]]),
      fileName: "td.csv",
      tasks,
      assignments,
      groups: [baseGroup, otherGroup],
      resources,
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 02.03.2026",
      getMappedGroupName: () => null,
    });

    expect(preview.decisions).toHaveLength(1);
    expect(preview.decisions[0].selectedTargetTaskId).toBeNull();

    const searchResults = searchTimeDoctorTargetCandidates({
      decision: preview.decisions[0],
      query: "Админ",
      preview,
    });
    expect(searchResults.map(candidate => candidate.id)).toContain("t-done-admin");
  });

  it("автосклеивает структурный TD-title с короткой задачей внутри matching course.lesson группы", () => {
    const courseGroup: Group = {
      id: "g-course-2-1",
      name: "Курс №2.1",
      color: "#111827",
      isCollapsed: false,
      order: 1,
    };
    const resources = [createResource({ id: "r-dasha", firstName: "Дарья", lastName: "Иванова" })];
    const tasks = [
      createTask({
        id: "t-theses-refresh",
        name: "Актуализация тезисов 1.1",
        groupId: courseGroup.id,
        assignedResources: ["r-dasha"],
      }),
    ];
    const assignments = [createAssignment({ taskId: "t-theses-refresh", resourceId: "r-dasha" })];

    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([
        [PROJECT_NAME, "ст 1 К2.1 Актуализация тезисов 1.1", "Дарья Иванова", "2026-04-24", "0:40"],
      ]),
      fileName: "td.csv",
      tasks,
      assignments,
      groups: [baseGroup, courseGroup],
      resources,
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 24.04.2026",
      getMappedGroupName: () => null,
    });

    expect(preview.decisions).toHaveLength(1);
    expect(preview.decisions[0].selectedTargetTaskId).toBe("t-theses-refresh");
    expect(preview.decisions[0].targetCandidates[0]).toMatchObject({
      id: "t-theses-refresh",
      kind: "exact",
      scope: "resource",
    });
    expect(preview.decisions[0].incomingDaily["2026-04-24"]).toBeCloseTo(0.6667, 4);
  });

  it("автосклеивает трехчастный TD-title с локальным номером задачи внутри matching course.lesson группы", () => {
    const courseGroup: Group = {
      id: "g-course-2-1",
      name: "Курс №2.1",
      color: "#111827",
      isCollapsed: false,
      order: 1,
    };
    const resources = [createResource({ id: "r-dasha", firstName: "Дарья", lastName: "Иванова" })];
    const tasks = [
      createTask({
        id: "t-script-refresh-1-1",
        name: "1.1 Актуализация скриптов",
        groupId: courseGroup.id,
        assignedResources: ["r-dasha"],
      }),
    ];
    const assignments = [createAssignment({ taskId: "t-script-refresh-1-1", resourceId: "r-dasha" })];

    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "2.1.1 Актуализация скрипт", "Дарья Иванова", "2026-04-24", "0:41:59"]]),
      fileName: "td.csv",
      tasks,
      assignments,
      groups: [baseGroup, courseGroup],
      resources,
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 24.04.2026",
      getMappedGroupName: () => null,
    });

    expect(preview.decisions).toHaveLength(1);
    expect(preview.decisions[0].selectedTargetTaskId).toBe("t-script-refresh-1-1");
    expect(preview.decisions[0].targetCandidates[0]).toMatchObject({
      id: "t-script-refresh-1-1",
      kind: "exact",
      scope: "resource",
    });
    expect(preview.decisions[0].incomingDaily["2026-04-24"]).toBeCloseTo(0.6997, 4);
  });

  it("выбирает структурный номер ТЗ на слайды сильнее ближайшей даты", () => {
    const courseGroup: Group = {
      id: "g-course-2-1-slides",
      name: "Курс №2.1",
      color: "#111827",
      isCollapsed: false,
      order: 1,
    };
    const resources = [createResource({ id: "r-dasha", firstName: "Даша", lastName: "Булатова" })];
    const tasks = [
      createTask({
        id: "t-brief-2-1-10",
        name: "2.1.10 ТЗ слайды",
        groupId: courseGroup.id,
        assignedResources: ["r-dasha"],
        startDate: new Date("2026-06-02T00:00:00.000Z"),
      }),
      createTask({
        id: "t-brief-2-1-12",
        name: "2.1.12 ТЗ слайды",
        groupId: courseGroup.id,
        assignedResources: ["r-dasha"],
        startDate: new Date("2026-06-09T00:00:00.000Z"),
      }),
    ];
    const assignments = tasks.map(task => createAssignment({ taskId: task.id, resourceId: "r-dasha" }));

    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "2.1.12 ТЗ на слайды", "Даша Булатова", "2026-06-02", "1:00"]]),
      fileName: "td.csv",
      tasks,
      assignments,
      groups: [baseGroup, courseGroup],
      resources,
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 02.06.2026",
      getMappedGroupName: () => null,
    });

    expect(preview.decisions).toHaveLength(1);
    expect(preview.decisions[0].effectiveTaskName).toBe("2.1.12 ТЗ слайды");
    expect(preview.decisions[0].selectedTargetTaskId).toBe("t-brief-2-1-12");
    expect(preview.decisions[0].targetCandidates.map(candidate => candidate.id)).not.toContain("t-brief-2-1-10");
    const assessment = assessTimeDoctorDecision(preview.decisions[0], preview);
    expect(getTimeDoctorDecisionReviewBucket(preview.decisions[0], assessment)).toBe("matched-except-date");
  });

  it("сопоставляет Актуализация слайды со слайдов по тому же структурному номеру", () => {
    const courseGroup: Group = {
      id: "g-course-2-1-actualization",
      name: "Курс №2.1",
      color: "#111827",
      isCollapsed: false,
      order: 1,
    };
    const resources = [createResource({ id: "r-elina", firstName: "Элина", lastName: "Самадинова" })];
    const tasks = [
      createTask({
        id: "t-actualization-2-1-7",
        name: "2.1.7 Актуализация слайдов",
        groupId: courseGroup.id,
        assignedResources: ["r-elina"],
      }),
    ];
    const assignments = [createAssignment({ taskId: "t-actualization-2-1-7", resourceId: "r-elina" })];

    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "2.1.7 Актуализация слайды", "Элина Самадинова", "2026-06-02", "0:30"]]),
      fileName: "td.csv",
      tasks,
      assignments,
      groups: [baseGroup, courseGroup],
      resources,
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 02.06.2026",
      getMappedGroupName: () => null,
    });

    expect(preview.decisions).toHaveLength(1);
    expect(preview.decisions[0].selectedTargetTaskId).toBe("t-actualization-2-1-7");
    expect(preview.decisions[0].targetCandidates[0]).toMatchObject({
      id: "t-actualization-2-1-7",
      kind: "exact",
      scope: "resource",
    });
    const assessment = assessTimeDoctorDecision(preview.decisions[0], preview);
    expect(getTimeDoctorDecisionReviewBucket(preview.decisions[0], assessment)).toBe("needs-review");
  });

  it("выбирает project-wide структурный кандидат при расхождении исполнителя и оставляет на проверке", () => {
    const courseGroup: Group = {
      id: "g-course-1-3-actualization",
      name: "Курс №1.3",
      color: "#111827",
      isCollapsed: false,
      order: 1,
    };
    const resources = [
      createResource({ id: "r-elina", firstName: "Элина", lastName: "Самадинова" }),
      createResource({ id: "r-polina", firstName: "Полина", lastName: "Ефремова" }),
    ];
    const tasks = [
      createTask({
        id: "t-actualization-1-3-6",
        name: "1.3.6 Актуализация слайдов",
        groupId: courseGroup.id,
        assignedResources: ["r-polina"],
      }),
    ];
    const assignments = [createAssignment({ taskId: "t-actualization-1-3-6", resourceId: "r-polina" })];

    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "1.3.6 Актуализация слайды", "Элина Самадинова", "2026-06-02", "0:30"]]),
      fileName: "td.csv",
      tasks,
      assignments,
      groups: [baseGroup, courseGroup],
      resources,
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 02.06.2026",
      getMappedGroupName: () => null,
    });

    expect(preview.decisions).toHaveLength(1);
    expect(preview.decisions[0].effectiveTaskName).toBe("1.3.6 Актуализация слайды");
    expect(preview.decisions[0].selectedTargetTaskId).toBe("t-actualization-1-3-6");
    const assessment = assessTimeDoctorDecision(preview.decisions[0], preview);
    expect(getTimeDoctorDecisionReviewBucket(preview.decisions[0], assessment)).toBe("needs-review");

    const searchResults = searchTimeDoctorTargetCandidates({
      decision: preview.decisions[0],
      query: "Актуализация слайды",
      preview,
    });
    expect(searchResults[0]).toMatchObject({
      id: "t-actualization-1-3-6",
      scope: "project",
    });
  });

  it("автосклеивает близкий трехчастный TD-title с опечаткой внутри matching course.lesson группы", () => {
    const courseGroup: Group = {
      id: "g-course-2-1",
      name: "Курс №2.1",
      color: "#111827",
      isCollapsed: false,
      order: 1,
    };
    const resources = [createResource({ id: "r-dasha", firstName: "Даша", lastName: "Булатова" })];
    const targetTask = createTask({
      id: "t-script-refresh-1-4",
      name: "1.4 Актуализация скриптов",
      groupId: courseGroup.id,
      assignedResources: ["r-dasha"],
      startDate: new Date("2026-04-27T00:00:00.000Z"),
    });
    const heavyNoiseTasks = Array.from({ length: 170 }, (_, index) =>
      createTask({
        id: `t-noise-${index}`,
        name: `Шумовая задача ${index}`,
        groupId: courseGroup.id,
        assignedResources: ["r-dasha"],
        order: index + 1,
      })
    );
    const tasks = [targetTask, ...heavyNoiseTasks];
    const assignments = tasks.map(task => createAssignment({ taskId: task.id, resourceId: "r-dasha" }));

    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "2.1.4 Актулизация скрипт", "Dasha Bulatova", "2026-04-27", "0:55:20"]]),
      fileName: "td.csv",
      tasks,
      assignments,
      groups: [baseGroup, courseGroup],
      resources,
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 27.04.2026",
      getMappedGroupName: () => null,
    });

    expect(preview.decisions).toHaveLength(1);
    expect(preview.decisions[0].selectedTargetTaskId).toBe("t-script-refresh-1-4");
    expect(preview.decisions[0].targetCandidates[0]).toMatchObject({
      id: "t-script-refresh-1-4",
      kind: "exact",
      scope: "resource",
    });
  });

  it("не автосклеивает близкий трехчастный TD-title с задачей другого типа", () => {
    const courseGroup: Group = {
      id: "g-course-2-1",
      name: "Курс №2.1",
      color: "#111827",
      isCollapsed: false,
      order: 1,
    };
    const resources = [createResource({ id: "r-dasha", firstName: "Даша", lastName: "Булатова" })];
    const wrongTask = createTask({
      id: "t-script-correction-1-4",
      name: "1.4 Коррекция скриптов",
      groupId: courseGroup.id,
      assignedResources: ["r-dasha"],
      startDate: new Date("2026-04-27T00:00:00.000Z"),
    });
    const heavyNoiseTasks = Array.from({ length: 170 }, (_, index) =>
      createTask({
        id: `t-noise-${index}`,
        name: `Шумовая задача ${index}`,
        groupId: courseGroup.id,
        assignedResources: ["r-dasha"],
        order: index + 1,
      })
    );
    const tasks = [wrongTask, ...heavyNoiseTasks];
    const assignments = tasks.map(task => createAssignment({ taskId: task.id, resourceId: "r-dasha" }));

    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "2.1.4 Актулизация скрипт", "Dasha Bulatova", "2026-04-27", "0:55:20"]]),
      fileName: "td.csv",
      tasks,
      assignments,
      groups: [baseGroup, courseGroup],
      resources,
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 27.04.2026",
      getMappedGroupName: () => null,
    });

    expect(preview.decisions).toHaveLength(1);
    expect(preview.decisions[0].selectedTargetTaskId).toBeNull();
    expect(preview.decisions[0].targetCandidates).toHaveLength(0);
  });

  it("по умолчанию создает отдельную задачу для анализа тезисов, но оставляет ручную склейку", () => {
    const courseGroup: Group = {
      id: "g-course-1-2",
      name: "Курс №1.2",
      color: "#111827",
      isCollapsed: false,
      order: 1,
    };
    const resources = [createResource({ id: "r-polina", firstName: "Полина", lastName: "Ефремова" })];
    const tasks = [
      createTask({
        id: "t-script-refresh",
        name: "2.1 Актуализация скриптов",
        groupId: courseGroup.id,
        assignedResources: ["r-polina"],
      }),
    ];
    const assignments = [createAssignment({ taskId: "t-script-refresh", resourceId: "r-polina" })];

    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "1.2.1 Анализ тезисов", "Полина Ефремова", "2026-04-27", "0:00:45"]]),
      fileName: "td.csv",
      tasks,
      assignments,
      groups: [baseGroup, courseGroup],
      resources,
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 27.04.2026",
      getMappedGroupName: () => null,
    });

    expect(preview.decisions).toHaveLength(1);
    expect(preview.decisions[0].selectedTargetTaskId).toBeNull();
    expect(preview.decisions[0].include).toBe(true);

    const manualCandidates = searchTimeDoctorTargetCandidates({
      decision: preview.decisions[0],
      query: "Актуализация скриптов",
      preview,
    });
    expect(manualCandidates.map(candidate => candidate.id)).toContain("t-script-refresh");
  });

  it("выбирает ближайший по дате exact target, если в группе есть несколько одинаковых задач", () => {
    const courseGroup: Group = {
      id: "g-course-2-1",
      name: "Курс №2.1",
      color: "#111827",
      isCollapsed: false,
      order: 1,
    };
    const resources = [createResource({ id: "r-dasha", firstName: "Дарья", lastName: "Иванова" })];
    const tasks = [
      createTask({
        id: "t-script-refresh-near",
        name: "1.1 Актуализация скриптов",
        groupId: courseGroup.id,
        assignedResources: ["r-dasha"],
        startDate: new Date("2026-04-24T00:00:00.000Z"),
      }),
      createTask({
        id: "t-script-refresh-later",
        name: "1.1 Актуализация скриптов",
        groupId: courseGroup.id,
        assignedResources: ["r-dasha"],
        startDate: new Date("2026-05-12T00:00:00.000Z"),
      }),
    ];
    const assignments = [
      createAssignment({ taskId: "t-script-refresh-near", resourceId: "r-dasha" }),
      createAssignment({ taskId: "t-script-refresh-later", resourceId: "r-dasha" }),
    ];

    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "2.1.1 Актуализация скрипт", "Дарья Иванова", "2026-04-24", "0:41:59"]]),
      fileName: "td.csv",
      tasks,
      assignments,
      groups: [baseGroup, courseGroup],
      resources,
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 24.04.2026",
      getMappedGroupName: () => null,
    });

    expect(preview.decisions).toHaveLength(1);
    expect(preview.decisions[0].selectedTargetTaskId).toBe("t-script-refresh-near");
    expect(preview.decisions[0].include).toBe(true);
  });

  it("выбирает буквальную задачу того же сотрудника поверх canonical/date-nearest совпадений", () => {
    const courseGroup: Group = {
      id: "g-course-3-3",
      name: "Курс №3.3",
      color: "#111827",
      isCollapsed: false,
      order: 1,
    };
    const otherCourseGroup: Group = {
      id: "g-course-4-3",
      name: "Курс №4.3",
      color: "#111827",
      isCollapsed: false,
      order: 2,
    };
    const resources = [
      createResource({ id: "r-evgeniya", firstName: "Evgeniya", lastName: "Bavarova", hourlyRate: 7 }),
      createResource({ id: "r-polina", firstName: "Polina", lastName: "Efremova" }),
    ];
    const literalTask = createTask({
      id: "task-scenario-1778243843150-239-2",
      name: "3.3.2 Проверка слайдов",
      groupId: courseGroup.id,
      assignedResources: ["r-evgeniya"],
      startDate: new Date("2026-06-09T19:00:00.000Z"),
    });
    const nearerCanonicalTask = createTask({
      id: "t-evgeniya-broad-slides-review",
      name: "3.3 Проверка слайдов",
      groupId: courseGroup.id,
      assignedResources: ["r-evgeniya"],
      startDate: new Date("2026-06-01T00:00:00.000Z"),
    });
    const projectWideTask = createTask({
      id: "task-scenario-1778243843150-359-3",
      name: "3.3 Проверка слайдов",
      groupId: otherCourseGroup.id,
      assignedResources: ["r-polina"],
      startDate: new Date("2026-06-01T00:00:00.000Z"),
    });
    const tasks = [literalTask, nearerCanonicalTask, projectWideTask];
    const assignments = [
      createAssignment({ taskId: literalTask.id, resourceId: "r-evgeniya" }),
      createAssignment({ taskId: nearerCanonicalTask.id, resourceId: "r-evgeniya" }),
      createAssignment({ taskId: projectWideTask.id, resourceId: "r-polina" }),
    ];

    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "3.3.2 Проверка слайдов", "Evgeniya Bavarova", "6/1/26", "0:12:57"]]),
      fileName: "td-slides-review.csv",
      tasks,
      assignments,
      groups: [baseGroup, courseGroup, otherCourseGroup],
      resources,
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 01.06.2026",
      getMappedGroupName: () => null,
    });

    expect(preview.decisions).toHaveLength(1);
    expect(preview.decisions[0].selectedTargetTaskId).toBe(literalTask.id);
    expect(preview.decisions[0].incomingDaily["2026-06-01"]).toBeCloseTo(777 / 3600, 8);
    expect(preview.decisions[0].include).toBe(true);
  });

  it("автовыбирает canonical задачу для структурного TD-title того же ресурса", () => {
    const courseGroup: Group = {
      id: "g-course-17-6",
      name: "Курс 17.6 Проверка ТЗ",
      color: "#111827",
      isCollapsed: false,
      order: 1,
    };
    const resource = createResource({ id: "r-natalia", firstName: "Наталья", lastName: "Лаврик", nickname: "" });
    const targetTask = createTask({
      id: "t-course-17-6-check",
      name: "Курс 17.6 Проверка ТЗ",
      groupId: courseGroup.id,
      assignedResources: ["r-natalia"],
      startDate: new Date("2026-05-18T00:00:00.000Z"),
      duration: 4,
      manualWorkingDates: ["2026-05-18", "2026-05-19", "2026-05-20", "2026-05-21"],
    });

    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([
        [PROJECT_NAME, "ст 1 К 17.6 Проверка ТЗ", "Nataliya Lavryk", "2026-05-18", "1:00"],
      ]),
      fileName: "td-structured-unknown.csv",
      tasks: [targetTask],
      assignments: [createAssignment({ taskId: targetTask.id, resourceId: resource.id })],
      groups: [baseGroup, courseGroup],
      resources: [resource],
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 18.05.2026",
      getMappedGroupName: () => null,
    });

    expect(preview.newResources).toHaveLength(0);
    expect(preview.decisions).toHaveLength(1);
    expect(preview.decisions[0].selectedTargetTaskId).toBe(targetTask.id);
    expect(preview.decisions[0].createNewTaskConfirmed).toBe(false);
    expect(preview.decisions[0].include).toBe(true);

    const assessments = buildTimeDoctorDecisionAssessments({
      preview,
      resolveResourceId: resourceId =>
        preview.newResources.find(item => item.id === resourceId)?.matchedResourceId || resourceId,
    });
    expect(hasBlockingTimeDoctorReviewDecisions(preview.decisions, assessments)).toBe(false);
  });

  it("не блокирует подтверждение строки без кандидатов, потому что она создаст новую задачу", () => {
    const resource = createResource({ id: "r-natalia", firstName: "Наталья", lastName: "Лаврик", nickname: "" });

    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "External catalog work", "Наталья Лаврик", "2026-03-10", "1:30"]]),
      fileName: "td-catalog-task.csv",
      tasks: [],
      assignments: [],
      groups: [baseGroup],
      resources: [resource],
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 10.03.2026",
      getMappedGroupName: () => null,
    });

    expect(preview.decisions).toHaveLength(1);
    expect(preview.decisions[0].targetCandidates).toHaveLength(0);
    expect(preview.decisions[0].selectedTargetTaskId).toBeNull();
    expect(preview.decisions[0].selectedCatalogTaskTypeId).toBeNull();
    expect(preview.decisions[0].createNewTaskConfirmed).toBe(true);
    expect(preview.decisions[0].include).toBe(true);

    const assessments = buildTimeDoctorDecisionAssessments({ preview });
    expect(hasBlockingTimeDoctorReviewDecisions(preview.decisions, assessments)).toBe(false);
  });

  it("блокирует создание структурной задачи только при пустом имени", () => {
    const resource = createResource({ id: "r-natalia", firstName: "Наталья", lastName: "Лаврик", nickname: "" });
    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "3.3 Проверка видео", "Наталья Лаврик", "2026-03-10", "1:30"]]),
      fileName: "td-two-part-task-name.csv",
      tasks: [],
      assignments: [],
      groups: [baseGroup],
      resources: [resource],
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 10.03.2026",
      getMappedGroupName: () => null,
    });

    expect(preview.decisions).toHaveLength(1);
    expect(preview.decisions[0].effectiveTaskName).toBe("3.3 Проверка видео");
    expect(preview.decisions[0].newTaskName).toBe("3.3 Проверка видео");
    expect(preview.decisions[0].createNewTaskConfirmed).toBe(true);

    const nonEmptyDecision = {
      ...preview.decisions[0],
      newTaskName: "Моя новая задача",
    };
    const assessments = buildTimeDoctorDecisionAssessments({ preview });
    expect(hasBlockingTimeDoctorReviewDecisions([{ ...preview.decisions[0], newTaskName: "   " }], assessments)).toBe(true);
    expect(hasBlockingTimeDoctorReviewDecisions([nonEmptyDecision], assessments)).toBe(false);
  });

  it("разрешает подтверждение после ручного непустого имени новой задачи", () => {
    const resource = createResource({ id: "r-natalia", firstName: "Наталья", lastName: "Лаврик", nickname: "" });
    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "3.3 Проверка видео", "Наталья Лаврик", "2026-03-10", "1:30"]]),
      fileName: "td-custom-task-name.csv",
      tasks: [],
      assignments: [],
      groups: [baseGroup],
      resources: [resource],
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 10.03.2026",
      getMappedGroupName: () => null,
    });
    const decision = {
      ...preview.decisions[0],
      newTaskName: "  Моя новая задача  ",
    };
    const assessments = buildTimeDoctorDecisionAssessments({
      preview: { ...preview, decisions: [decision] },
    });

    expect(hasBlockingTimeDoctorReviewDecisions([decision], assessments)).toBe(false);
    expect(
      hasBlockingTimeDoctorReviewDecisions([{ ...decision, newTaskName: "   " }], assessments)
    ).toBe(true);
  });

  it("не требует трехчастный номер у неструктурного имени новой задачи", () => {
    const resource = createResource({ id: "r-natalia", firstName: "Наталья", lastName: "Лаврик", nickname: "" });
    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "External catalog work", "Наталья Лаврик", "2026-03-10", "1:30"]]),
      fileName: "td-unstructured-task-name.csv",
      tasks: [],
      assignments: [],
      groups: [baseGroup],
      resources: [resource],
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 10.03.2026",
      getMappedGroupName: () => null,
    });

    expect(preview.decisions[0].newTaskName).toBe("External catalog work");
    const assessments = buildTimeDoctorDecisionAssessments({ preview });
    expect(hasBlockingTimeDoctorReviewDecisions(preview.decisions, assessments)).toBe(false);
  });

  it("направляет Daily в административный контур без выбора или создания задачи", () => {
    const adminGroup: Group = {
      id: "g-admin",
      name: "Админка",
      color: "#111827",
      isCollapsed: false,
      order: 1,
    };
    const task = createTask({
      id: "t-daily",
      name: "Daily",
      groupId: adminGroup.id,
      assignedResources: ["r-natalia"],
      startDate: new Date("2026-04-28T00:00:00.000Z"),
      manualWorkingDates: ["2026-04-28"],
    });
    const resource = createResource({ id: "r-natalia", firstName: "Наталья", lastName: "Лаврик", nickname: "Nataliya Lavryk" });

    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "Daily", "Nataliya Lavryk", "2026-04-29", "0:15"]]),
      fileName: "td-daily-defaults.csv",
      tasks: [task],
      assignments: [
        createAssignment({
          taskId: task.id,
          resourceId: resource.id,
          actualHours: 0.25,
          actualDaily: { "2026-04-28": 0.25 },
        }),
      ],
      groups: [baseGroup, adminGroup],
      resources: [resource],
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 29.04.2026",
      getMappedGroupName: () => null,
    });

    expect(preview.decisions).toHaveLength(1);
    expect(preview.decisions[0].targetCandidates).toEqual([]);
    expect(preview.decisions[0].administrativeCategory).toBe("daily");
    expect(preview.decisions[0].selectedTargetTaskId).toBeNull();
    expect(preview.decisions[0].createNewTaskConfirmed).toBe(false);
    expect(preview.decisions[0].completionAction).toBe("none");
    expect(buildTimeDoctorMaterializationPlan(preview).decisions).toHaveLength(1);
  });

  it("направляет Weekly в отдельную административную категорию без Gantt-задачи", () => {
    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "Weekly", "Наталья Лаврик", "2026-04-29", "1:00"]]),
      fileName: "td-weekly.csv",
      sourceHash: "weekly-source",
      tasks: [],
      assignments: [],
      groups: [baseGroup],
      resources: [createResource({ id: "r-1" })],
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 29.04.2026",
      getMappedGroupName: () => null,
    });

    expect(preview.decisions[0]).toMatchObject({
      administrativeCategory: "weekly",
      selectedTargetTaskId: null,
      createNewTaskConfirmed: false,
      groupNameHint: "Админка",
      include: true,
    });
    expect(preview.decisions[0].targetCandidates).toEqual([]);
    expect(buildTimeDoctorMaterializationPlan(preview).decisions).toHaveLength(1);
  });

  it("не выбирает project-wide задачу другого сотрудника при неоднозначных буквальных совпадениях", () => {
    const courseGroup: Group = {
      id: "g-course-3-3",
      name: "Курс №3.3",
      color: "#111827",
      isCollapsed: false,
      order: 1,
    };
    const otherCourseGroup: Group = {
      id: "g-course-4-3",
      name: "Курс №4.3",
      color: "#111827",
      isCollapsed: false,
      order: 2,
    };
    const resources = [
      createResource({ id: "r-evgeniya", firstName: "Evgeniya", lastName: "Bavarova" }),
      createResource({ id: "r-polina", firstName: "Polina", lastName: "Efremova" }),
    ];
    const firstLiteralTask = createTask({
      id: "t-evgeniya-literal-a",
      name: "3.3.2 Проверка слайдов",
      groupId: courseGroup.id,
      assignedResources: ["r-evgeniya"],
      startDate: new Date("2026-06-09T00:00:00.000Z"),
    });
    const secondLiteralTask = createTask({
      id: "t-evgeniya-literal-b",
      name: "3.3.2 Проверка слайдов",
      groupId: courseGroup.id,
      assignedResources: ["r-evgeniya"],
      startDate: new Date("2026-06-09T00:00:00.000Z"),
    });
    const projectWideTask = createTask({
      id: "task-scenario-1778243843150-359-3",
      name: "3.3 Проверка слайдов",
      groupId: otherCourseGroup.id,
      assignedResources: ["r-polina"],
      startDate: new Date("2026-06-01T00:00:00.000Z"),
    });
    const tasks = [firstLiteralTask, secondLiteralTask, projectWideTask];
    const assignments = [
      createAssignment({ taskId: firstLiteralTask.id, resourceId: "r-evgeniya" }),
      createAssignment({ taskId: secondLiteralTask.id, resourceId: "r-evgeniya" }),
      createAssignment({ taskId: projectWideTask.id, resourceId: "r-polina" }),
    ];

    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "3.3.2 Проверка слайдов", "Evgeniya Bavarova", "6/1/26", "0:12:57"]]),
      fileName: "td-slides-review-ambiguous.csv",
      tasks,
      assignments,
      groups: [baseGroup, courseGroup, otherCourseGroup],
      resources,
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 01.06.2026",
      getMappedGroupName: () => null,
    });

    expect(preview.decisions).toHaveLength(1);
    expect(preview.decisions[0].selectedTargetTaskId).toBeNull();
    expect(preview.decisions[0].targetCandidates.map(candidate => candidate.id)).toEqual([
      firstLiteralTask.id,
      secondLiteralTask.id,
    ]);
  });

  it("выбирает leaf Админ того же сотрудника по рабочему окну вместо parent/top-level дубля", () => {
    const adminParent = createTask({
      id: "task-admin-parent",
      name: "Админ",
      startDate: new Date("2026-04-28T19:00:00.000Z"),
      duration: 4,
      parentId: null,
      isParent: true,
      assignedResources: ["r-ilya"],
    });
    const directChild = createTask({
      id: "task-admin-ilya-child",
      name: "Админ",
      startDate: new Date("2026-04-28T19:00:00.000Z"),
      duration: 4,
      parentId: adminParent.id,
      level: 1,
      assignedResources: ["r-ilya"],
    });
    const laterTopLevel = createTask({
      id: "task-admin-ilya-later",
      name: "Админ",
      startDate: new Date("2026-05-06T19:00:00.000Z"),
      duration: 1,
      parentId: null,
      assignedResources: ["r-ilya"],
    });

    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "Админ", "Ilya Chernyshov", "4/28/26", "0:07:08"]]),
      fileName: "td-admin-ilya.csv",
      tasks: [adminParent, directChild, laterTopLevel],
      assignments: [
        createAssignment({ taskId: "task-admin-parent", resourceId: "r-ilya" }),
        createAssignment({ taskId: "task-admin-ilya-child", resourceId: "r-ilya" }),
        createAssignment({ taskId: "task-admin-ilya-later", resourceId: "r-ilya" }),
      ],
      groups: [baseGroup],
      resources: [createResource({ id: "r-ilya", firstName: "Ilya", lastName: "Chernyshov" })],
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 28.04.2026",
      getMappedGroupName: () => null,
    });

    expect(preview.decisions).toHaveLength(1);
    expect(preview.decisions[0].targetCandidates.map(candidate => candidate.id)).toEqual([
      directChild.id,
      laterTopLevel.id,
    ]);
    expect(preview.decisions[0].selectedTargetTaskId).toBe(directChild.id);
    expect(preview.decisions[0].targetCandidates.map(candidate => candidate.id)).not.toContain(adminParent.id);
  });

  it("блокирует подтверждение включенной review-строки без выбранной задачи или явного создания новой", () => {
    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "Похожая задача", "Наталья Лаврик", "2026-03-02", "1:00"]]),
      fileName: "td-review-block.csv",
      tasks: [createTask({ id: "t-similar", name: "Похожие задачи", assignedResources: ["r-1"] })],
      assignments: [createAssignment({ taskId: "t-similar", resourceId: "r-1" })],
      groups: [baseGroup],
      resources: [createResource({ id: "r-1" })],
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 02.03.2026",
      getMappedGroupName: () => null,
    });
    const decision = {
      ...preview.decisions[0],
      include: true,
      selectedTargetTaskId: null,
      selectedCatalogTaskTypeId: null,
      createNewTaskConfirmed: false,
    };
    const assessments = buildTimeDoctorDecisionAssessments({
      preview: {
        ...preview,
        decisions: [decision],
      },
    });

    expect(hasBlockingTimeDoctorReviewDecisions([decision], assessments)).toBe(true);
    expect(
      hasBlockingTimeDoctorReviewDecisions([{ ...decision, createNewTaskConfirmed: true }], assessments)
    ).toBe(false);
  });

  it("нормализует структурный unknown TD-title в generic canonical и склеивает legacy target", () => {
    const otherGroup: Group = {
      id: "g-2",
      name: "Курс 17",
      color: "#111827",
      isCollapsed: false,
      order: 1,
    };
    const tasks = [
      createTask({
        id: "t-legacy-generic",
        name: "Ст. 1 К17.6 Проверка ТЗ",
        groupId: otherGroup.id,
        assignedResources: ["r-1"],
      }),
    ];
    const resources = [createResource({ id: "r-1" })];
    const assignments = [createAssignment({ taskId: "t-legacy-generic", resourceId: "r-1" })];

    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "ст 1 К 17.6 Проверка ТЗ", "Наталья Лаврик", "2026-03-02", "1:00"]]),
      fileName: "td.csv",
      tasks,
      assignments,
      groups: [baseGroup, otherGroup],
      resources,
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 02.03.2026",
      getMappedGroupName: () => null,
    });

    expect(preview.decisions).toHaveLength(1);
    expect(preview.decisions[0].taskRuleMatch?.taskFamily).toBe("generic");
    expect(preview.decisions[0].taskRuleMatch?.matchConfidence).toBe("medium");
    expect(preview.decisions[0].effectiveTaskName).toBe("17.6 Проверка ТЗ");
    expect(preview.decisions[0].groupNameHint).toBe("Курс 17");
    expect(preview.decisions[0].selectedTargetTaskId).toBe("t-legacy-generic");

    const searchResults = searchTimeDoctorTargetCandidates({
      decision: preview.decisions[0],
      query: "Курс 17.6 Проверка ТЗ",
      preview,
    });

    expect(searchResults.map(candidate => candidate.id)).toContain("t-legacy-generic");
  });

  it("оставляет битую foreign-project строку hard-blocked", () => {
    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([["Другой проект", "Проверка ТЗ", "Наталья Лаврик", "not-a-date", "1:00"]]),
      fileName: "td.csv",
      tasks: [],
      assignments: [],
      groups: [baseGroup],
      resources: [createResource({ id: "r-1" })],
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 02.03.2026",
      getMappedGroupName: () => null,
    });

    expect(preview.decisions).toHaveLength(0);
    expect(preview.blocked).toHaveLength(1);
    expect(preview.blocked[0].skipKind).toBe("invalid-date");
  });

  it("оставляет неструктурный unknown TD-title на raw fallback path", () => {
    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "Кастомная активность", "Наталья Лаврик", "2026-03-02", "1:00"]]),
      fileName: "td.csv",
      tasks: [],
      assignments: [],
      groups: [baseGroup],
      resources: [createResource({ id: "r-1" })],
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 02.03.2026",
      getMappedGroupName: () => null,
    });

    expect(preview.decisions).toHaveLength(1);
    expect(preview.decisions[0].taskRuleMatch).toBeNull();
    expect(preview.decisions[0].sourceTaskName).toBe("Кастомная активность");
    expect(preview.decisions[0].effectiveTaskName).toBe("Кастомная активность");
  });

  it("ставит duplicate как auto-skip, но сохраняет возможность override", () => {
    const tasks = [createTask({ id: "t-dup", name: "Проверка ТЗ", assignedResources: ["r-1"] })];
    const resources = [createResource({ id: "r-1" })];
    const assignments = [
      createAssignment({
        taskId: "t-dup",
        resourceId: "r-1",
        actualHours: 2,
        actualDaily: { "2026-03-02": 2 },
      }),
    ];

    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "Проверка ТЗ", "Наталья Лаврик", "2026-03-02", "2:00"]]),
      fileName: "td.csv",
      tasks,
      assignments,
      groups: [baseGroup],
      resources,
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 02.03.2026",
      getMappedGroupName: () => null,
    });

    expect(preview.decisions[0].include).toBe(false);
    expect(preview.decisions[0].autoSkipKind).toBe("duplicate");
    expect(preview.decisions[0].canOverride).toBe(true);
  });

  it("не автосклеивает recurring Daily за новый день с задачей прошлого дня", () => {
    const tasks = [
      createTask({
        id: "t-daily-previous",
        name: "Daily",
        assignedResources: ["r-1"],
      }),
    ];
    const resources = [createResource({ id: "r-1" })];
    const assignments = [
      createAssignment({
        taskId: "t-daily-previous",
        resourceId: "r-1",
        actualHours: 0.25,
        actualDaily: { "2026-04-23": 0.25 },
      }),
    ];

    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "Daily", "Наталья Лаврик", "2026-04-24", "0:15"]]),
      fileName: "td.csv",
      tasks,
      assignments,
      groups: [baseGroup],
      resources,
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 24.04.2026",
      getMappedGroupName: (taskName) => (taskName.toLowerCase() === "daily" ? "Админка" : null),
    });

    expect(preview.decisions).toHaveLength(1);
    expect(preview.decisions[0].selectedTargetTaskId).toBeNull();
    expect(preview.decisions[0].include).toBe(true);
    expect(preview.decisions[0].groupNameHint).toBe("Админка");
    expect(preview.decisions[0].completionAction).toBe("none");
  });

  it("создает русскоязычный recurring дейли в Админке без зависимости от карты названий", () => {
    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "дейли", "Наталья Лаврик", "2026-04-24", "0:15"]]),
      fileName: "td.csv",
      tasks: [],
      assignments: [],
      groups: [baseGroup],
      resources: [createResource({ id: "r-1" })],
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 24.04.2026",
      getMappedGroupName: () => null,
    });

    expect(preview.decisions).toHaveLength(1);
    expect(preview.decisions[0].selectedTargetTaskId).toBeNull();
    expect(preview.decisions[0].include).toBe(true);
    expect(preview.decisions[0].groupNameHint).toBe("Админка");
  });

  it("считает Daily дубликатом по provenance административного факта, а не по закрытой задаче", () => {
    const tasks = [
      createTask({
        id: "t-daily-same-day",
        name: "Daily",
        status: "done",
        assignedResources: ["r-1"],
        progress: 100,
      }),
    ];
    const resources = [createResource({ id: "r-1" })];
    const assignments = [
      createAssignment({
        taskId: "t-daily-same-day",
        resourceId: "r-1",
        actualHours: 0.25,
        actualDaily: { "2026-04-24": 0.25 },
      }),
    ];

    const duplicateInput = {
      csvText: buildCsv([[PROJECT_NAME, "Daily", "Наталья Лаврик", "2026-04-24", "0:15"]]),
      fileName: "td.csv",
      tasks,
      assignments,
      sourceHash: "daily-duplicate",
      groups: [baseGroup],
      resources,
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 24.04.2026",
      getMappedGroupName: () => null,
    };
    const firstPreview = buildTimeDoctorImportPreview(duplicateInput);
    const sourceRowId = firstPreview.decisions[0].sourceRows?.[0]?.sourceRowId;
    expect(sourceRowId).toBeTruthy();
    const preview = buildTimeDoctorImportPreview({
      ...duplicateInput,
      administrativeWorkloadFacts: [{
        id: "admin-daily-duplicate",
        resourceId: "r-1",
        date: new Date("2026-04-24T00:00:00.000Z"),
        category: "daily",
        hours: 0.25,
        provenance: [{
          source: "time-doctor",
          sourceFileName: "td.csv",
          sourceHash: "daily-duplicate",
          batchId: "time-doctor:daily-duplicate",
          sourceRowId: sourceRowId!,
          importedAt: "2026-04-24T12:00:00.000Z",
          operation: "append",
          seconds: 900,
        }],
      }],
    });

    expect(preview.decisions[0].selectedTargetTaskId).toBeNull();
    expect(preview.decisions[0].include).toBe(false);
    expect(preview.decisions[0].autoSkipKind).toBe("duplicate");
    expect(buildTimeDoctorMaterializationPlan(preview).decisions).toEqual([]);
  });

  it("для включенного конфликта требует явную политику и применяет sum", () => {
    const tasks = [createTask({ id: "t-conflict", name: "Проверка ТЗ", assignedResources: ["r-1"] })];
    const resources = [createResource({ id: "r-1" })];
    const assignments = [
      createAssignment({
        taskId: "t-conflict",
        resourceId: "r-1",
        actualHours: 2,
        actualDaily: { "2026-03-02": 2 },
      }),
    ];

    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "Проверка ТЗ", "Наталья Лаврик", "2026-03-02", "1:00"]]),
      fileName: "td.csv",
      tasks,
      assignments,
      groups: [baseGroup],
      resources,
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 02.03.2026",
      getMappedGroupName: () => null,
    });

    const decision = preview.decisions[0];
    const withoutPolicy = assessTimeDoctorDecision(
      {
        ...decision,
        include: true,
        collisionPolicy: null,
      },
      preview
    );
    expect(withoutPolicy.requiresCollisionPolicy).toBe(true);
    expect(withoutPolicy.hasBlockingCollisionPolicy).toBe(true);

    const withSum = assessTimeDoctorDecision(
      {
        ...decision,
        include: true,
        collisionPolicy: "sum",
      },
      preview
    );
    expect(withSum.hasBlockingCollisionPolicy).toBe(false);
    expect(withSum.mergedDaily["2026-03-02"]).toBe(3);
  });

  it("разносит Time Doctor строки по колонкам проверки, точных совпадений и пропуска", () => {
    const exactPreview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "Проверка ТЗ", "Наталья Лаврик", "2026-03-02", "1:00"]]),
      fileName: "td-exact.csv",
      tasks: [
        createTask({
          id: "t-exact",
          name: "Проверка ТЗ",
          startDate: new Date("2026-03-02T00:00:00.000Z"),
          assignedResources: ["r-1"],
        }),
      ],
      assignments: [createAssignment({ taskId: "t-exact", resourceId: "r-1" })],
      groups: [baseGroup],
      resources: [createResource({ id: "r-1" })],
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 02.03.2026",
      getMappedGroupName: () => null,
    });
    const exactAssessment = assessTimeDoctorDecision(exactPreview.decisions[0], exactPreview);
    expect(getTimeDoctorDecisionReviewBucket(exactPreview.decisions[0], exactAssessment)).toBe("exact-match");

    const punctuationOnlyPreview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "Проверка:   ТЗ", "Наталья Лаврик", "2026-03-02", "1:00"]]),
      fileName: "td-punctuation-exact.csv",
      tasks: [
        createTask({
          id: "t-punctuation-exact",
          name: "Проверка ТЗ",
          startDate: new Date("2026-03-02T00:00:00.000Z"),
          assignedResources: ["r-1"],
        }),
      ],
      assignments: [createAssignment({ taskId: "t-punctuation-exact", resourceId: "r-1" })],
      groups: [baseGroup],
      resources: [createResource({ id: "r-1" })],
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 02.03.2026",
      getMappedGroupName: () => null,
    });
    const punctuationOnlyAssessment = assessTimeDoctorDecision(
      punctuationOnlyPreview.decisions[0],
      punctuationOnlyPreview
    );
    expect(getTimeDoctorDecisionReviewBucket(punctuationOnlyPreview.decisions[0], punctuationOnlyAssessment)).toBe(
      "exact-match"
    );

    const dateMismatchPreview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "Проверка ТЗ", "Наталья Лаврик", "2026-03-03", "1:00"]]),
      fileName: "td-date-mismatch.csv",
      tasks: [
        createTask({
          id: "t-date-mismatch",
          name: "Проверка ТЗ",
          startDate: new Date("2026-03-02T00:00:00.000Z"),
          assignedResources: ["r-1"],
        }),
      ],
      assignments: [createAssignment({ taskId: "t-date-mismatch", resourceId: "r-1" })],
      groups: [baseGroup],
      resources: [createResource({ id: "r-1" })],
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 03.03.2026",
      getMappedGroupName: () => null,
    });
    const dateMismatchAssessment = assessTimeDoctorDecision(dateMismatchPreview.decisions[0], dateMismatchPreview);
    expect(getTimeDoctorDecisionReviewBucket(dateMismatchPreview.decisions[0], dateMismatchAssessment)).toBe(
      "matched-except-date"
    );
    expect(getTimeDoctorDecisionReviewReason(dateMismatchPreview.decisions[0], dateMismatchAssessment)).toBe(
      "Дата не совпадает: Time Doctor 03.03.26, задача в проекте 02.03.26."
    );

    const resourceMismatchPreview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "Проверка ТЗ", "Наталья Лаврик", "2026-03-02", "1:00"]]),
      fileName: "td-resource-mismatch.csv",
      tasks: [
        createTask({
          id: "t-resource-mismatch",
          name: "Проверка ТЗ",
          startDate: new Date("2026-03-02T00:00:00.000Z"),
          assignedResources: ["r-2"],
        }),
      ],
      assignments: [createAssignment({ taskId: "t-resource-mismatch", resourceId: "r-2" })],
      groups: [baseGroup],
      resources: [
        createResource({ id: "r-1" }),
        createResource({ id: "r-2", firstName: "Ирина", lastName: "Иванова" }),
      ],
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 02.03.2026",
      getMappedGroupName: () => null,
    });
    const resourceMismatchAssessment = assessTimeDoctorDecision(
      resourceMismatchPreview.decisions[0],
      resourceMismatchPreview
    );
    expect(getTimeDoctorDecisionReviewBucket(resourceMismatchPreview.decisions[0], resourceMismatchAssessment)).toBe(
      "needs-review"
    );

    const reviewDuplicateInput = {
      csvText: buildCsv([[PROJECT_NAME, "Daily", "Наталья Лаврик", "2026-04-24", "0:15"]]),
      fileName: "td-duplicate.csv",
      tasks: [
        createTask({
          id: "t-daily-same-day",
          name: "Daily",
          startDate: new Date("2026-04-24T00:00:00.000Z"),
          status: "done",
          assignedResources: ["r-1"],
          progress: 100,
        }),
      ],
      assignments: [
        createAssignment({
          taskId: "t-daily-same-day",
          resourceId: "r-1",
          actualHours: 0.25,
          actualDaily: { "2026-04-24": 0.25 },
        }),
      ],
      sourceHash: "review-duplicate",
      groups: [baseGroup],
      resources: [createResource({ id: "r-1" })],
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 24.04.2026",
      getMappedGroupName: () => null,
    };
    const firstDuplicatePreview = buildTimeDoctorImportPreview(reviewDuplicateInput);
    const duplicateSourceRowId = firstDuplicatePreview.decisions[0].sourceRows?.[0]?.sourceRowId;
    expect(duplicateSourceRowId).toBeTruthy();
    const duplicatePreview = buildTimeDoctorImportPreview({
      ...reviewDuplicateInput,
      administrativeWorkloadFacts: [{
        id: "admin-review-duplicate",
        resourceId: "r-1",
        date: new Date("2026-04-24T00:00:00.000Z"),
        category: "daily",
        hours: 0.25,
        provenance: [{
          source: "time-doctor",
          sourceFileName: "td-duplicate.csv",
          sourceHash: "review-duplicate",
          batchId: "time-doctor:review-duplicate",
          sourceRowId: duplicateSourceRowId!,
          importedAt: "2026-04-24T12:00:00.000Z",
          operation: "append",
          seconds: 900,
        }],
      }],
    });
    const duplicateAssessment = assessTimeDoctorDecision(duplicatePreview.decisions[0], duplicatePreview);
    expect(getTimeDoctorDecisionReviewBucket(duplicatePreview.decisions[0], duplicateAssessment)).toBe("skipped");
  });

  it("автовыбирает только полное трехчастное совпадение, а не соседние course numbers", () => {
    const courseGroup1: Group = {
      id: "g-1-1",
      name: "Курс 1.1",
      color: "#111827",
      isCollapsed: false,
      order: 0,
    };
    const courseGroup4: Group = {
      id: "g-4-1",
      name: "Курс 4.1",
      color: "#111827",
      isCollapsed: false,
      order: 1,
    };
    const courseGroup5: Group = {
      id: "g-5-1",
      name: "Курс 5.1",
      color: "#111827",
      isCollapsed: false,
      order: 2,
    };
    const tasks = [
      createTask({
        id: "t-1-1-6",
        name: "1.1.6 ТЗ слайды",
        groupId: courseGroup1.id,
        startDate: new Date("2026-03-02T00:00:00.000Z"),
        assignedResources: ["r-1"],
      }),
      createTask({
        id: "t-4-1-6",
        name: "4.1.6 ТЗ слайды",
        groupId: courseGroup4.id,
        startDate: new Date("2026-03-02T00:00:00.000Z"),
        assignedResources: ["r-1"],
      }),
      createTask({
        id: "t-5-1-6",
        name: "5.1.6 ТЗ слайды",
        groupId: courseGroup5.id,
        startDate: new Date("2026-03-02T00:00:00.000Z"),
        assignedResources: ["r-1"],
      }),
    ];
    const assignments = tasks.map(task =>
      createAssignment({
        taskId: task.id,
        resourceId: "r-1",
      })
    );

    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "4.1.6 ТЗ на слайды", "Наталья Лаврик", "2026-03-02", "1:00"]]),
      fileName: "td-three-part-exact.csv",
      tasks,
      assignments,
      groups: [courseGroup1, courseGroup4, courseGroup5],
      resources: [createResource({ id: "r-1" })],
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 02.03.2026",
      getMappedGroupName: () => null,
    });

    expect(preview.decisions).toHaveLength(1);
    expect(preview.decisions[0].selectedTargetTaskId).toBe("t-4-1-6");
    expect(
      preview.decisions[0].targetCandidates
        .filter(candidate => candidate.kind === "exact")
        .map(candidate => candidate.id)
    ).toEqual(["t-4-1-6"]);
  });

  it("снимает ложный title mismatch после ручного выбора canonical задачи", () => {
    const courseGroup1: Group = {
      id: "g-1-1",
      name: "Курс 1.1",
      color: "#111827",
      isCollapsed: false,
      order: 0,
    };
    const courseGroup4: Group = {
      id: "g-4-1",
      name: "Курс 4.1",
      color: "#111827",
      isCollapsed: false,
      order: 1,
    };
    const courseGroup5: Group = {
      id: "g-5-1",
      name: "Курс 5.1",
      color: "#111827",
      isCollapsed: false,
      order: 2,
    };
    const tasks = [
      createTask({
        id: "t-1-1-6",
        name: "1.1.6 ТЗ слайды",
        groupId: courseGroup1.id,
        startDate: new Date("2026-03-02T00:00:00.000Z"),
        assignedResources: ["r-1"],
      }),
      createTask({
        id: "t-4-1-6",
        name: "4.1.6 ТЗ слайды",
        groupId: courseGroup4.id,
        startDate: new Date("2026-03-02T00:00:00.000Z"),
        assignedResources: ["r-1"],
      }),
      createTask({
        id: "t-5-1-6",
        name: "5.1.6 ТЗ слайды",
        groupId: courseGroup5.id,
        startDate: new Date("2026-03-02T00:00:00.000Z"),
        assignedResources: ["r-1"],
      }),
    ];
    const assignments = tasks.map(task =>
      createAssignment({
        taskId: task.id,
        resourceId: "r-1",
      })
    );

    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "4.1.6 ТЗ на слайды", "Наталья Лаврик", "2026-03-02", "1:00"]]),
      fileName: "td-manual-canonical.csv",
      tasks,
      assignments,
      groups: [courseGroup1, courseGroup4, courseGroup5],
      resources: [createResource({ id: "r-1" })],
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 02.03.2026",
      getMappedGroupName: () => null,
    });

    const manualDecision = {
      ...preview.decisions[0],
      selectedTargetTaskId: "t-4-1-6",
    };
    const assessment = assessTimeDoctorDecision(manualDecision, preview);

    expect(getTimeDoctorDecisionReviewBucket(manualDecision, assessment)).toBe("exact-match");
    expect(getTimeDoctorDecisionReviewReason(manualDecision, assessment)).toBeNull();
  });

  it("снимает ложный title mismatch для legacy-варианта canonical задачи", () => {
    const courseGroup: Group = {
      id: "g-4-1",
      name: "Курс 4.1",
      color: "#111827",
      isCollapsed: false,
      order: 0,
    };
    const targetTask = createTask({
      id: "t-4-1-6-legacy",
      name: "4.1.6 ТЗ на слайды",
      groupId: courseGroup.id,
      startDate: new Date("2026-03-02T00:00:00.000Z"),
      assignedResources: ["r-1"],
    });
    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "4.1.6 ТЗ слайды", "Наталья Лаврик", "2026-03-02", "1:00"]]),
      fileName: "td-legacy-canonical.csv",
      tasks: [targetTask],
      assignments: [createAssignment({ taskId: targetTask.id, resourceId: "r-1" })],
      groups: [courseGroup],
      resources: [createResource({ id: "r-1" })],
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 02.03.2026",
      getMappedGroupName: () => null,
    });
    const assessment = assessTimeDoctorDecision(preview.decisions[0], preview);

    expect(preview.decisions[0].selectedTargetTaskId).toBe(targetTask.id);
    expect(getTimeDoctorDecisionReviewBucket(preview.decisions[0], assessment)).toBe("exact-match");
    expect(getTimeDoctorDecisionReviewReason(preview.decisions[0], assessment)).toBeNull();
  });

  it("сохраняет resource mismatch даже если вручную выбрана project-wide canonical задача", () => {
    const courseGroup4: Group = {
      id: "g-4-1",
      name: "Курс 4.1",
      color: "#111827",
      isCollapsed: false,
      order: 0,
    };
    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "4.1.6 ТЗ на слайды", "Наталья Лаврик", "2026-03-02", "1:00"]]),
      fileName: "td-project-wide-manual.csv",
      tasks: [
        createTask({
          id: "t-4-1-6-r2",
          name: "4.1.6 ТЗ слайды",
          groupId: courseGroup4.id,
          startDate: new Date("2026-03-02T00:00:00.000Z"),
          assignedResources: ["r-2"],
        }),
      ],
      assignments: [createAssignment({ taskId: "t-4-1-6-r2", resourceId: "r-2" })],
      groups: [courseGroup4],
      resources: [
        createResource({ id: "r-1" }),
        createResource({ id: "r-2", firstName: "Ирина", lastName: "Иванова" }),
      ],
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 02.03.2026",
      getMappedGroupName: () => null,
    });

    const manualDecision = {
      ...preview.decisions[0],
      selectedTargetTaskId: "t-4-1-6-r2",
    };
    const assessment = assessTimeDoctorDecision(manualDecision, preview);

    expect(getTimeDoctorDecisionReviewBucket(manualDecision, assessment)).toBe("needs-review");
    expect(getTimeDoctorDecisionReviewReason(manualDecision, assessment)).toBe(
      "Исполнитель не совпадает с выбранной задачей."
    );
  });

  it("не считает historical assignment текущим даже при stale assignedResources", () => {
    const resource = createResource({ id: "r-history" });
    const target = createTask({
      id: "t-history",
      name: "Историческая задача",
      assignedResources: [resource.id],
    });
    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, target.name, "Наталья Лаврик", "2026-03-02", "1:00"]]),
      fileName: "td-history.csv",
      tasks: [target],
      assignments: [
        createAssignment({
          taskId: target.id,
          resourceId: resource.id,
          units: 0,
          actualHours: 1,
          actualDaily: { "2026-03-01": 1 },
        }),
      ],
      groups: [baseGroup],
      resources: [resource],
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 02.03.2026",
      getMappedGroupName: () => null,
    });
    const decision = { ...preview.decisions[0], selectedTargetTaskId: target.id };
    const assessment = assessTimeDoctorDecision(decision, preview);

    expect(getTimeDoctorDecisionReviewReason(decision, assessment)).toBe(
      "Исполнитель не совпадает с выбранной задачей."
    );
  });

  it("формирует completedConflict для done-задачи при включенном конфликте", () => {
    const tasks = [
      createTask({
        id: "t-done",
        name: "Проверка ТЗ",
        status: "done",
        assignedResources: ["r-1"],
        progress: 100,
      }),
    ];
    const resources = [createResource({ id: "r-1" })];
    const assignments = [
      createAssignment({
        taskId: "t-done",
        resourceId: "r-1",
        actualHours: 2,
        actualDaily: { "2026-03-02": 2 },
      }),
    ];

    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "Проверка ТЗ", "Наталья Лаврик", "2026-03-02", "1:00"]]),
      fileName: "td.csv",
      tasks,
      assignments,
      groups: [baseGroup],
      resources,
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 02.03.2026",
      getMappedGroupName: () => null,
    });

    const decisions = preview.decisions.map(item => ({
      ...item,
      include: true,
      collisionPolicy: "sum" as const,
    }));

    const completed = deriveTimeDoctorCompletedConflicts({
      ...preview,
      decisions,
    });

    expect(completed).toHaveLength(1);
    expect(completed[0].taskId).toBe("t-done");
    expect(completed[0].resolution).toBe("reopen");
    expect(completed[0].mergedDaily["2026-03-02"]).toBe(3);
    expect(completed[0].planHours).toBe(0);
    expect(completed[0].actualHoursBefore).toBe(2);
  });

  it("не считает строки текущего файла внутренним конфликтом одной цели и дня", () => {
    const task = createTask({
      id: "t-seq",
      name: "Проверка ТЗ",
      assignedResources: ["r-1"],
    });
    const preview = {
      fileName: "td.csv",
      rawCsvText: "",
      columnOverrides: {},
      availableColumns: [],
      columnResolutions: [],
      columnIssues: [],
      hasBlockingColumnIssues: false,
      decisions: [
        {
          id: "d-1",
          sourceTaskName: "Проверка ТЗ",
          effectiveTaskName: "Проверка ТЗ",
          taskRuleMatch: null,
          resourceId: "r-1",
          resourceName: "Наталья Лаврик",
          sourceProjectName: PROJECT_NAME,
          isForeignProject: false,
          incomingDaily: { "2026-03-02": 1 },
          dateKeys: ["2026-03-02"],
          totalHours: 1,
          selectedTargetTaskId: "t-seq",
          selectedCatalogTaskTypeId: null,
          targetCandidates: [],
          include: true,
          canOverride: true,
          autoSkipKind: null,
          autoSkipReason: null,
          collisionPolicy: null,
          groupNameHint: baseGroup.name,
          completionAction: "none" as const,
        },
        {
          id: "d-2",
          sourceTaskName: "Проверка ТЗ follow-up",
          effectiveTaskName: "Проверка ТЗ follow-up",
          taskRuleMatch: null,
          resourceId: "r-1",
          resourceName: "Наталья Лаврик",
          sourceProjectName: PROJECT_NAME,
          isForeignProject: false,
          incomingDaily: { "2026-03-02": 2 },
          dateKeys: ["2026-03-02"],
          totalHours: 2,
          selectedTargetTaskId: "t-seq",
          selectedCatalogTaskTypeId: null,
          targetCandidates: [],
          include: true,
          canOverride: true,
          autoSkipKind: null,
          autoSkipReason: null,
          collisionPolicy: null,
          groupNameHint: baseGroup.name,
          completionAction: "none" as const,
        },
      ],
      blocked: [],
      newResources: [],
      tasksSnapshot: [task],
      assignmentsSnapshot: [createAssignment({ taskId: "t-seq", resourceId: "r-1", actualHours: 0, actualDaily: {} })],
      groupsSnapshot: [baseGroup],
      resourcesSnapshot: [createResource({ id: "r-1" })],
      taskPassportsSnapshot: {},
    };

    const assessments = buildTimeDoctorDecisionAssessments({ preview });
    expect(assessments.get("d-1")?.hasBlockingCollisionPolicy).toBe(false);
    expect(assessments.get("d-2")?.hasBlockingCollisionPolicy).toBe(false);
    expect(assessments.get("d-2")?.mergedDaily["2026-03-02"]).toBe(3);
  });

  it("не отбрасывает следующие строки, если задача стала done внутри этого же импорта", () => {
    expect(
      shouldApplyTimeDoctorRegularTargetDecision({
        initialTargetStatus: "in-progress",
        currentTargetStatus: "done",
      })
    ).toBe(true);
    expect(
      shouldApplyTimeDoctorRegularTargetDecision({
        initialTargetStatus: "done",
        currentTargetStatus: "done",
      })
    ).toBe(false);
  });

  it("возвращает только реально блокирующие review-решения через общий helper", () => {
    const task = createTask({
      id: "t-review-helper",
      name: "Проверка ТЗ",
      startDate: new Date("2026-03-02T00:00:00.000Z"),
      assignedResources: ["r-1"],
    });
    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([
        [PROJECT_NAME, "Проверка ТЗ", "Наталья Лаврик", "2026-03-03", "1:00"],
        [PROJECT_NAME, "Проверка ТЗ", "Наталья Лаврик", "2026-03-04", "1:00"],
      ]),
      fileName: "td-review-helper.csv",
      tasks: [task],
      assignments: [createAssignment({ taskId: task.id, resourceId: "r-1" })],
      groups: [baseGroup],
      resources: [createResource({ id: "r-1" })],
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 03.03.2026",
      getMappedGroupName: () => null,
    });

    const blockingDecision = {
      ...preview.decisions[0],
      id: "d-blocking-review-helper",
      selectedTargetTaskId: null,
    };
    const matchedExceptDateDecision = {
      ...preview.decisions[0],
      id: "d-matched-except-date-review-helper",
    };
    const assessments = buildTimeDoctorDecisionAssessments({
      preview: {
        ...preview,
        decisions: [blockingDecision, matchedExceptDateDecision],
      },
    });

    expect(getBlockingTimeDoctorReviewDecisionIds([blockingDecision, matchedExceptDateDecision], assessments)).toEqual([
      blockingDecision.id,
    ]);
  });

  it("пересчитывает кандидатов склейки после remap нового сотрудника", () => {
    const tasks = [
      createTask({ id: "t-r1", name: "Проверка ТЗ", assignedResources: ["r-1"] }),
      createTask({ id: "t-r2", name: "Проверка ТЗ", assignedResources: ["r-2"] }),
    ];
    const resources = [
      createResource({ id: "r-1", firstName: "Наталья", lastName: "Лаврик" }),
      createResource({ id: "r-2", firstName: "Ирина", lastName: "Иванова" }),
    ];
    const assignments = [
      createAssignment({ taskId: "t-r1", resourceId: "r-1" }),
      createAssignment({ taskId: "t-r2", resourceId: "r-2" }),
    ];
    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "Проверка ТЗ", "Новый Сотрудник", "2026-03-02", "1:00"]]),
      fileName: "td.csv",
      tasks,
      assignments,
      groups: [baseGroup],
      resources,
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 02.03.2026",
      getMappedGroupName: () => null,
    });

    const originalDecision = preview.decisions[0];
    expect(originalDecision.targetCandidates).toHaveLength(0);

    const remapped = recomputeTimeDoctorDecisionForResource({
      decision: originalDecision,
      effectiveResourceId: "r-1",
      preview,
      preserveInclude: true,
    });

    expect(remapped.targetCandidates.map(candidate => candidate.id)).toContain("t-r1");
    expect(remapped.targetCandidates.map(candidate => candidate.id)).not.toContain("t-r2");
    expect(remapped.selectedTargetTaskId).toBe("t-r1");
  });

  it("создает нового TD-сотрудника с безопасной ставкой до ручного подтверждения", () => {
    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "Проверка ТЗ", "Новый Сотрудник", "2026-03-02", "1:00"]]),
      fileName: "td.csv",
      tasks: [],
      assignments: [],
      groups: [baseGroup],
      resources: [],
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 02.03.2026",
      getMappedGroupName: () => null,
    });

    expect(preview.newResources).toHaveLength(1);
    expect(preview.newResources[0].hourlyRate).toBe(0);
  });

  it("учитывает remap ресурса при расчёте конфликтов completed-задачи", () => {
    const doneTask = createTask({
      id: "t-done-map",
      name: "Проверка ТЗ",
      status: "done",
      progress: 100,
      assignedResources: ["r-1"],
    });
    const preview = {
      fileName: "td.csv",
      rawCsvText: "",
      columnOverrides: {},
      availableColumns: [],
      columnResolutions: [],
      columnIssues: [],
      hasBlockingColumnIssues: false,
      decisions: [
        {
          id: "d-map",
          sourceTaskName: "Проверка ТЗ",
          effectiveTaskName: "Проверка ТЗ",
          taskRuleMatch: null,
          resourceId: "res-td-new",
          resourceName: "Новый Сотрудник",
          sourceProjectName: PROJECT_NAME,
          isForeignProject: false,
          incomingDaily: { "2026-03-02": 1 },
          dateKeys: ["2026-03-02"],
          totalHours: 1,
          selectedTargetTaskId: "t-done-map",
          selectedCatalogTaskTypeId: null,
          targetCandidates: [],
          include: true,
          canOverride: true,
          autoSkipKind: null,
          autoSkipReason: null,
          collisionPolicy: "sum" as const,
          groupNameHint: baseGroup.name,
          completionAction: "none" as const,
        },
      ],
      blocked: [],
      newResources: [],
      tasksSnapshot: [doneTask],
      assignmentsSnapshot: [
        createAssignment({
          taskId: "t-done-map",
          resourceId: "r-1",
          actualHours: 2,
          actualDaily: { "2026-03-02": 2 },
        }),
      ],
      groupsSnapshot: [baseGroup],
      resourcesSnapshot: [createResource({ id: "r-1" })],
      taskPassportsSnapshot: {},
    };

    const completed = deriveTimeDoctorCompletedConflicts(
      preview,
      undefined,
      resourceId => (resourceId === "res-td-new" ? "r-1" : resourceId)
    );
    expect(completed).toHaveLength(1);
    expect(completed[0].resourceId).toBe("r-1");
    expect(completed[0].mergedDaily["2026-03-02"]).toBe(3);
  });

  it("автоматически маппит переставленные time-doctor колонки по заголовкам", () => {
    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsvWithHeader(
        ["Пользователь", "Дата", "Проект", "Время", "Задача"],
        [["Наталья Лаврик", "2026-03-02", PROJECT_NAME, "1:30", "Проверка ТЗ"]],
      ),
      fileName: "td-shuffled.csv",
      tasks: [],
      assignments: [],
      groups: [baseGroup],
      resources: [createResource({ id: "r-1" })],
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 02.03.2026",
      getMappedGroupName: () => null,
    });

    expect(preview.hasBlockingColumnIssues).toBe(false);
    expect(preview.decisions).toHaveLength(1);
    expect(preview.decisions[0].sourceTaskName).toBe("Проверка ТЗ");
    expect(preview.decisions[0].effectiveTaskName).toBe("Проверка ТЗ");
    expect(preview.decisions[0].resourceName).toBe("Наталья Лаврик");
    expect(preview.decisions[0].incomingDaily["2026-03-02"]).toBe(1.5);
    expect(preview.columnResolutions.find((item) => item.role === "project")?.index).toBe(2);
    expect(preview.columnResolutions.find((item) => item.role === "task")?.index).toBe(4);
    expect(preview.columnResolutions.find((item) => item.role === "user")?.index).toBe(0);
    expect(preview.columnResolutions.find((item) => item.role === "date")?.index).toBe(1);
    expect(preview.columnResolutions.find((item) => item.role === "time")?.index).toBe(3);
  });

  it("ищет target-задачу project-wide по query и сохраняет выбранный target при смене фильтра", () => {
    const otherGroup: Group = {
      id: "g-2",
      name: "BB6",
      color: "#111827",
      isCollapsed: false,
      order: 1,
    };
    const tasks = [
      createTask({ id: "t-r1", name: "Проверка ТЗ", assignedResources: ["r-1"] }),
      createTask({ id: "t-bb6", name: "BB6 - отчет", groupId: otherGroup.id, assignedResources: ["r-2"] }),
    ];
    const resources = [createResource({ id: "r-1" }), createResource({ id: "r-2", firstName: "Ирина", lastName: "Иванова" })];
    const assignments = [
      createAssignment({ taskId: "t-r1", resourceId: "r-1" }),
      createAssignment({ taskId: "t-bb6", resourceId: "r-2" }),
    ];

    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([["Другой проект", "Проверка ТЗ", "Наталья Лаврик", "2026-03-02", "1:00"]]),
      fileName: "td.csv",
      tasks,
      assignments,
      groups: [baseGroup, otherGroup],
      resources,
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 02.03.2026",
      getMappedGroupName: () => null,
    });

    const searchResults = searchTimeDoctorTargetCandidates({
      decision: preview.decisions[0],
      query: "bb6",
      preview,
    });
    expect(searchResults.map(candidate => candidate.id)).toContain("t-bb6");

    const persistedSelectionResults = searchTimeDoctorTargetCandidates({
      decision: {
        ...preview.decisions[0],
        selectedTargetTaskId: "t-bb6",
      },
      query: "zzz",
      preview,
    });
    expect(persistedSelectionResults.map(candidate => candidate.id)).toContain("t-bb6");
  });

  it("добавляет к одинаковым кандидатам паспорт с group, epic, assignee, dates, status и причиной совпадения", () => {
    const epicA = createTask({
      id: "epic-a",
      name: "Epic A",
      isParent: true,
      assignedResources: [],
    });
    const epicB = createTask({
      id: "epic-b",
      name: "Epic B",
      isParent: true,
      order: 1,
      assignedResources: [],
    });
    const first = createTask({
      id: "same-a",
      name: "Админ",
      parentId: epicA.id,
      assignedResources: ["r-1"],
      startDate: new Date("2026-03-02T00:00:00.000Z"),
      duration: 2,
    });
    const second = createTask({
      id: "same-b",
      name: "Админ",
      parentId: epicB.id,
      assignedResources: ["r-2"],
      startDate: new Date("2026-03-09T00:00:00.000Z"),
      duration: 1,
      status: "in-progress",
    });
    const resources = [
      createResource({ id: "r-1", firstName: "Наталья", lastName: "Лаврик" }),
      createResource({ id: "r-2", firstName: "Ирина", lastName: "Иванова" }),
    ];
    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "Админ", "Наталья Лаврик", "2026-03-02", "1:00"]]),
      fileName: "td-passport.csv",
      tasks: [epicA, epicB, first, second],
      assignments: [
        createAssignment({ taskId: first.id, resourceId: "r-1" }),
        createAssignment({ taskId: second.id, resourceId: "r-2" }),
      ],
      groups: [baseGroup],
      resources,
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 02.03.2026",
      getMappedGroupName: () => null,
    });

    const candidates = searchTimeDoctorTargetCandidates({
      decision: preview.decisions[0],
      query: "Админ",
      preview,
    });

    expect(candidates.find(candidate => candidate.id === first.id)).toMatchObject({
      scope: "resource",
      matchEvidence: "literal",
      passport: {
        taskId: first.id,
        taskName: "Админ",
        groupName: "Курс 1",
        epicId: epicA.id,
        epicName: "Epic A",
        assigneeIds: ["r-1"],
        assigneeNames: ["Наталья Лаврик"],
        startDateKey: "2026-03-02",
        endDateKey: "2026-03-03",
        status: "todo",
      },
    });
    expect(candidates.find(candidate => candidate.id === second.id)).toMatchObject({
      scope: "project",
      matchEvidence: "literal",
      passport: {
        epicId: epicB.id,
        epicName: "Epic B",
        assigneeIds: ["r-2"],
        assigneeNames: ["Ирина Иванова"],
        startDateKey: "2026-03-09",
        endDateKey: "2026-03-09",
        status: "in-progress",
      },
    });
  });

  it("определяет changed и missing live target по snapshot-паспорту", () => {
    const epic = createTask({ id: "epic-live", name: "Epic Live", isParent: true, assignedResources: [] });
    const target = createTask({
      id: "target-live",
      name: "Админ",
      parentId: epic.id,
      startDate: new Date("2026-03-06T00:00:00.000Z"),
      duration: 3,
    });
    const resource = createResource({ id: "r-1" });
    const assignments = [createAssignment({ taskId: target.id, resourceId: resource.id })];
    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "Админ", "Наталья Лаврик", "2026-03-02", "1:00"]]),
      fileName: "td-live-drift.csv",
      tasks: [epic, target],
      assignments,
      groups: [baseGroup],
      resources: [resource],
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 02.03.2026",
      getMappedGroupName: () => null,
    });

    expect(
      buildTimeDoctorTargetDriftMap({
        preview,
        tasks: [epic, target],
        assignments,
        groups: [baseGroup],
        resources: [resource],
      }).size
    ).toBe(0);

    const changed = buildTimeDoctorTargetDriftMap({
      preview,
      tasks: [epic, { ...target, status: "done" }],
      assignments,
      groups: [baseGroup],
      resources: [resource],
    }).get(preview.decisions[0].id);
    expect(changed).toMatchObject({ kind: "changed", targetTaskId: target.id });
    expect(changed?.changedFields).toContain("status");

    const changedWorkingDates = buildTimeDoctorTargetDriftMap({
      preview,
      tasks: [
        epic,
        {
          ...target,
          breakDates: ["2026-03-09"],
          manualWorkingDates: ["2026-03-07"],
        },
      ],
      assignments,
      groups: [baseGroup],
      resources: [resource],
    }).get(preview.decisions[0].id);
    expect(changedWorkingDates?.changedFields).toContain("workingDateKeys");

    const changedActual = buildTimeDoctorTargetDriftMap({
      preview,
      tasks: [epic, target],
      assignments: [{ ...assignments[0], actualHours: 2, actualDaily: { "2026-03-02": 2 } }],
      groups: [baseGroup],
      resources: [resource],
    }).get(preview.decisions[0].id);
    expect(changedActual?.changedFields).toContain("assignmentActualFingerprints");

    expect(
      buildTimeDoctorTargetDriftMap({
        preview,
        tasks: [epic],
        assignments: [],
        groups: [baseGroup],
        resources: [resource],
      }).get(preview.decisions[0].id)
    ).toMatchObject({ kind: "missing", targetTaskId: target.id });

    const invalidSnapshot = {
      ...preview,
      taskPassportsSnapshot: {},
    };
    expect(
      buildTimeDoctorTargetDriftMap({
        preview: invalidSnapshot,
        tasks: [epic, target],
        assignments,
        groups: [baseGroup],
        resources: [resource],
      }).get(preview.decisions[0].id)
    ).toMatchObject({ kind: "invalid-snapshot", expectedPassport: null });
  });

  it("атомарно добавляет паспорт при ручном выборе задачи другого исполнителя", () => {
    const target = createTask({
      id: "target-slides",
      name: "7.3.1 Актуализация слайдов",
      assignedResources: ["r-elina"],
    });
    const elina = createResource({
      id: "r-elina",
      firstName: "Элина",
      lastName: "Самадинова",
    });
    const asya = createResource({
      id: "r-asya",
      firstName: "Анастасия",
      lastName: "Борсук",
    });
    const assignments = [
      createAssignment({ taskId: target.id, resourceId: elina.id }),
    ];
    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([
        [PROJECT_NAME, "7.3.1 Актуализация слайдов", "Анастасия Борсук", "2026-08-21", "1:56"],
      ]),
      fileName: "td-manual-other-assignee.csv",
      tasks: [target],
      assignments,
      groups: [baseGroup],
      resources: [elina, asya],
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 21.08.2026",
      getMappedGroupName: () => null,
    });
    const manualPreview = {
      ...preview,
      taskPassportsSnapshot: {} as typeof preview.taskPassportsSnapshot,
      decisions: preview.decisions.map(item => ({
        ...item,
        selectedTargetTaskId: null,
      })),
    };
    const decision = manualPreview.decisions[0];
    const candidate = searchTimeDoctorTargetCandidates({
      decision,
      query: "Актуализация слайдов",
      preview: manualPreview,
    }).find(item => item.id === target.id);

    expect(decision.selectedTargetTaskId).toBeNull();
    expect(candidate).toMatchObject({ id: target.id, scope: "project" });
    expect(manualPreview.taskPassportsSnapshot[target.id]).toBeUndefined();
    const brokenPreview = {
      ...manualPreview,
      decisions: manualPreview.decisions.map(item =>
        item.id === decision.id ? { ...item, selectedTargetTaskId: target.id } : item
      ),
    };
    expect(
      buildTimeDoctorTargetDriftMap({
        preview: brokenPreview,
        tasks: [target],
        assignments,
        groups: [baseGroup],
        resources: [elina, asya],
      }).get(decision.id)
    ).toMatchObject({ kind: "invalid-snapshot", targetTaskId: target.id });

    const selectionUpdate = resolveTimeDoctorTargetSelectionUpdate({
      preview: manualPreview,
      selectedTargetTaskId: target.id,
    });
    expect(selectionUpdate).not.toBeNull();
    if (!selectionUpdate) return;

    const selectedPreview = {
      ...manualPreview,
      taskPassportsSnapshot: selectionUpdate.taskPassportsSnapshot,
      decisions: manualPreview.decisions.map(item =>
        item.id === decision.id
          ? { ...item, selectedTargetTaskId: selectionUpdate.selectedTargetTaskId }
          : item
      ),
    };

    expect(selectedPreview.taskPassportsSnapshot[target.id]).toMatchObject({
      taskId: target.id,
      assigneeIds: [elina.id],
    });
    expect(
      buildTimeDoctorTargetDriftMap({
        preview: selectedPreview,
        tasks: [target],
        assignments,
        groups: [baseGroup],
        resources: [elina, asya],
      }).size
    ).toBe(0);
    expect(
      buildTimeDoctorTargetDriftMap({
        preview: selectedPreview,
        tasks: [{ ...target, status: "done" }],
        assignments,
        groups: [baseGroup],
        resources: [elina, asya],
      }).get(decision.id)
    ).toMatchObject({ kind: "changed", targetTaskId: target.id });
  });

  it("заменяет текущий плановый ресурс и сохраняет исторический факт", () => {
    const target = createTask({
      id: "target-slides",
      name: "7.3.1 Актуализация слайдов",
      assignedResources: ["r-elina", "r-empty"],
    });
    const historicalProvenance = {
      "2026-08-20": [
        {
          source: "time-doctor" as const,
          sourceFileName: "historical.csv",
          sourceHash: "historical-hash",
          batchId: "time-doctor:historical-hash",
          sourceRowId: "historical-row",
          importedAt: "2026-08-20T12:00:00.000Z",
          operation: "append" as const,
          seconds: 7200,
        },
      ],
    };
    const assignments = [
      createAssignment({
        taskId: target.id,
        resourceId: "r-elina",
        actualHours: 2,
        actualDaily: { "2026-08-20": 2 },
        actualProvenance: historicalProvenance,
      }),
      createAssignment({ taskId: target.id, resourceId: "r-empty", actualHours: 0 }),
      createAssignment({
        taskId: target.id,
        resourceId: "r-asya",
        actualHours: 1.5,
        actualDaily: { "2026-08-21": 1.5 },
      }),
      createAssignment({ taskId: "unrelated", resourceId: "r-empty", actualHours: 0 }),
    ];

    const result = applyTimeDoctorCurrentAssigneePolicy({
      tasks: [target],
      assignments,
      currentResourceIdByTaskId: new Map([[target.id, "r-asya"]]),
    });

    expect(result.tasks[0].assignedResources).toEqual(["r-asya"]);
    expect(
      result.assignments
        .filter(assignment => assignment.taskId === target.id)
        .map(assignment => assignment.resourceId)
    ).toEqual(["r-elina", "r-asya"]);
    expect(result.assignments.find(assignment => assignment.resourceId === "r-elina")).toMatchObject({
      units: 0,
      actualHours: 2,
      actualDaily: { "2026-08-20": 2 },
      actualProvenance: historicalProvenance,
    });
    expect(result.assignments.find(assignment => assignment.resourceId === "r-asya")?.units).toBe(100);
    expect(result.assignments.find(assignment => assignment.taskId === "unrelated")).toEqual(assignments[3]);
    expect(result.assignments.reduce((sum, assignment) => sum + assignment.actualHours, 0)).toBe(3.5);
    const budgetInput = {
      tasks: [target],
      resources: [
        createResource({ id: "r-elina" }),
        createResource({ id: "r-asya" }),
      ],
      getHourlyRateForDate: (resourceId: string) => resourceId === "r-elina" ? 10 : 20,
    };
    const budgetBefore = buildCanonicalBudgetActualSummary({
      ...budgetInput,
      assignments,
    });
    const budgetAfter = buildCanonicalBudgetActualSummary({
      ...budgetInput,
      tasks: result.tasks,
      assignments: result.assignments,
    });
    expect(budgetAfter.totalHours).toBe(budgetBefore.totalHours);
    expect(budgetAfter.totalCost).toBe(budgetBefore.totalCost);

    expect(
      applyTimeDoctorCurrentAssigneePolicy({
        tasks: result.tasks,
        assignments: result.assignments,
        currentResourceIdByTaskId: new Map([[target.id, "r-asya"]]),
      })
    ).toEqual(result);
  });

  it("fails closed before two manually selected employees can target the same task", () => {
    const target = createTask({
      id: "target-shared",
      assignedResources: ["r-former"],
    });
    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([
        [PROJECT_NAME, target.name, "Ася Петрова", "2026-03-02", "1:00"],
        [PROJECT_NAME, target.name, "Влад Иванов", "2026-03-03", "1:00"],
      ]),
      fileName: "td-manual-conflict.csv",
      tasks: [target],
      assignments: [],
      groups: [baseGroup],
      resources: [
        createResource({ id: "r-asya", firstName: "Ася", lastName: "Петрова" }),
        createResource({ id: "r-vlad", firstName: "Влад", lastName: "Иванов" }),
      ],
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "Импорт",
      getMappedGroupName: () => null,
    });
    const decisions = preview.decisions.map(decision => ({
      ...decision,
      selectedTargetTaskId: target.id,
      include: true,
    }));

    expect(
      findTimeDoctorManualTargetAssigneeConflict({
        decisions,
        manuallySelectedDecisionIds: new Set(decisions.map(decision => decision.id)),
      })
    ).toEqual({ taskId: target.id, resourceIds: ["r-asya", "r-vlad"] });
    expect(
      findTimeDoctorManualTargetAssigneeConflict({
        decisions,
        manuallySelectedDecisionIds: new Set([decisions[0].id]),
      })
    ).toBeNull();
  });

  it("creates the current assignment when only the task carried the selected resource", () => {
    const target = createTask({ id: "target-without-assignment", assignedResources: ["r-former"] });
    const result = applyTimeDoctorCurrentAssigneePolicy({
      tasks: [target],
      assignments: [],
      currentResourceIdByTaskId: new Map([[target.id, "r-asya"]]),
    });

    expect(result.tasks[0].assignedResources).toEqual(["r-asya"]);
    expect(result.assignments).toEqual([
      { taskId: target.id, resourceId: "r-asya", units: 100, actualHours: 0 },
    ]);
    expect(
      applyTimeDoctorCurrentAssigneePolicy({
        tasks: [],
        assignments: [
          createAssignment({ taskId: "missing-task", resourceId: "r-former", actualHours: 1 }),
        ],
        currentResourceIdByTaskId: new Map([["missing-task", "r-asya"]]),
      }).assignments
    ).toEqual([
      createAssignment({ taskId: "missing-task", resourceId: "r-former", actualHours: 1 }),
    ]);
  });

  it("refresh сбрасывает только stale target и сохраняет CSV и остальные ручные решения", () => {
    const firstTarget = createTask({ id: "target-first", name: "Первая", assignedResources: ["r-1"] });
    const secondTarget = createTask({ id: "target-second", name: "Вторая", assignedResources: ["r-1"], order: 1 });
    const resource = createResource({ id: "r-1" });
    const assignments = [
      createAssignment({ taskId: firstTarget.id, resourceId: resource.id }),
      createAssignment({ taskId: secondTarget.id, resourceId: resource.id }),
    ];
    const built = buildTimeDoctorImportPreview({
      csvText: buildCsv([
        [PROJECT_NAME, "Первая", "Наталья Лаврик", "2026-03-02", "1:00"],
        [PROJECT_NAME, "Вторая", "Наталья Лаврик", "2026-03-03", "2:00"],
      ]),
      fileName: "td-refresh.csv",
      tasks: [firstTarget, secondTarget],
      assignments,
      groups: [baseGroup],
      resources: [resource],
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 02.03.2026",
      getMappedGroupName: () => null,
    });
    const firstDecision = built.decisions.find(decision => decision.selectedTargetTaskId === firstTarget.id)!;
    const secondDecision = built.decisions.find(decision => decision.selectedTargetTaskId === secondTarget.id)!;
    const preview = {
      ...built,
      decisions: built.decisions.map(decision =>
        decision.id === firstDecision.id
          ? { ...decision, include: false, newTaskName: "Сохранённое имя", completionAction: "mark-done" as const }
          : decision.id === secondDecision.id
            ? { ...decision, collisionPolicy: "sum" as const }
            : decision
      ),
    };
    const liveTasks = [{ ...firstTarget, status: "done" as const }, secondTarget];
    const staleDecisionIds = new Set(
      buildTimeDoctorTargetDriftMap({
        preview,
        tasks: liveTasks,
        assignments,
        groups: [baseGroup],
        resources: [resource],
      }).keys()
    );

    const refreshed = refreshTimeDoctorTargetCandidates({
      preview,
      tasks: liveTasks,
      assignments,
      groups: [baseGroup],
      resources: [resource],
      staleDecisionIds,
    });
    const refreshedFirst = refreshed.decisions.find(decision => decision.id === firstDecision.id)!;
    const refreshedSecond = refreshed.decisions.find(decision => decision.id === secondDecision.id)!;

    expect(refreshed.rawCsvText).toBe(preview.rawCsvText);
    expect(refreshed.fileName).toBe(preview.fileName);
    expect(refreshed.administrativeWorkloadFactsSnapshot).toBe(preview.administrativeWorkloadFactsSnapshot);
    expect(refreshedFirst).toMatchObject({
      include: false,
      newTaskName: "Сохранённое имя",
      completionAction: "mark-done",
      selectedTargetTaskId: null,
      createNewTaskConfirmed: false,
      collisionPolicy: null,
    });
    expect(refreshedFirst.targetCandidates.map(candidate => candidate.id)).toContain(firstTarget.id);
    expect(refreshedSecond).toMatchObject({
      selectedTargetTaskId: secondTarget.id,
      collisionPolicy: "sum",
    });
  });

  it("показывает project-wide точный target после временного выбора создания новой задачи", () => {
    const courseGroup: Group = {
      id: "g-course-2-1",
      name: "Курс 2.1",
      color: "#111827",
      isCollapsed: false,
      order: 1,
    };
    const tasks = [
      createTask({
        id: "t-brief-2-1-12",
        name: "2.1.12 ТЗ слайды",
        groupId: courseGroup.id,
        assignedResources: ["r-target"],
      }),
    ];
    const resources = [
      createResource({ id: "r-td", firstName: "Наталья", lastName: "Лаврик" }),
      createResource({ id: "r-target", firstName: "Ирина", lastName: "Иванова" }),
    ];
    const assignments = [createAssignment({ taskId: "t-brief-2-1-12", resourceId: "r-target" })];
    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "2.1.12 ТЗ на слайды", "Наталья Лаврик", "2026-03-02", "1:00"]]),
      fileName: "td.csv",
      tasks,
      assignments,
      groups: [courseGroup],
      resources,
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 02.03.2026",
      getMappedGroupName: () => null,
    });

    expect(preview.decisions[0].selectedTargetTaskId).toBe("t-brief-2-1-12");

    const createNewSelectionResults = searchTimeDoctorTargetCandidates({
      decision: {
        ...preview.decisions[0],
        selectedTargetTaskId: null,
        createNewTaskConfirmed: true,
      },
      query: "",
      preview,
    });

    expect(createNewSelectionResults.map(candidate => candidate.id)).toContain("t-brief-2-1-12");
  });

  it("автовыбирает project-wide target и находит его поиском, если TD-task заканчивается именем сотрудника", () => {
    const otherGroup: Group = {
      id: "g-2",
      name: "Контент",
      color: "#111827",
      isCollapsed: false,
      order: 1,
    };
    const resources = [
      createResource({ id: "r-konstantin", firstName: "Константин", lastName: "Ившин" }),
      createResource({ id: "r-reviewer", firstName: "Редактор", lastName: "Контента" }),
    ];
    const tasks = [
      createTask({
        id: "t-content-review",
        name: "BB6 - просмотр готового контента",
        groupId: otherGroup.id,
        assignedResources: ["r-reviewer"],
      }),
    ];
    const assignments = [createAssignment({ taskId: "t-content-review", resourceId: "r-reviewer" })];

    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([
        [
          PROJECT_NAME,
          "BB6 - просмотр готового контента — Константин Ившин",
          "Константин Ившин",
          "2026-03-02",
          "1:00",
        ],
      ]),
      fileName: "td.csv",
      tasks,
      assignments,
      groups: [baseGroup, otherGroup],
      resources,
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 02.03.2026",
      getMappedGroupName: () => null,
    });

    expect(preview.decisions).toHaveLength(1);
    expect(preview.decisions[0].selectedTargetTaskId).toBe("t-content-review");

    const searchResults = searchTimeDoctorTargetCandidates({
      decision: preview.decisions[0],
      query: "BB6 - просмотр готового контента — Константин Ившин",
      preview,
    });
    expect(searchResults.map(candidate => candidate.id)).toContain("t-content-review");
  });

  it("ищет short target по префиксу импортного названия, если query совпадает с source task", () => {
    const otherGroup: Group = {
      id: "g-2",
      name: "Операционка",
      color: "#111827",
      isCollapsed: false,
      order: 1,
    };
    const resources = [createResource({ id: "r-konstantin", firstName: "Константин", lastName: "Ившин" })];
    const tasks = [
      createTask({
        id: "t-admin",
        name: "Админ",
        groupId: otherGroup.id,
        assignedResources: ["r-konstantin"],
      }),
      createTask({
        id: "t-coord",
        name: "Коорд",
        groupId: otherGroup.id,
        assignedResources: ["r-konstantin"],
      }),
    ];
    const assignments = [
      createAssignment({ taskId: "t-admin", resourceId: "r-konstantin" }),
      createAssignment({ taskId: "t-coord", resourceId: "r-konstantin" }),
    ];

    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([["Деп. Развития Продуктов", "ДРП - админ", "Константин Ившин", "2026-03-02", "1:00"]]),
      fileName: "td.csv",
      tasks,
      assignments,
      groups: [baseGroup, otherGroup],
      resources,
      timeDoctorProjectName: "Разработка нового ББ",
      importGroupLabel: "TD 02.03.2026",
      getMappedGroupName: () => null,
    });

    const searchResults = searchTimeDoctorTargetCandidates({
      decision: preview.decisions[0],
      query: "ДРП",
      preview,
    });

    expect(searchResults.map(candidate => candidate.id)).toContain("t-admin");
    expect(searchResults.map(candidate => candidate.id)).not.toContain("t-coord");
  });

  it("строит preview большого TD-файла без квадратичного project-wide обхода", () => {
    const resources = Array.from({ length: 9 }, (_, index) =>
      createResource({
        id: `r-${index}`,
        firstName: "User",
        lastName: `${index}`,
      })
    );
    const tasks = Array.from({ length: 3000 }, (_, index) =>
      createTask({
        id: `t-${index}`,
        name: `Import Task ${index}`,
        assignedResources: [`r-${index % resources.length}`],
        order: index,
      })
    );
    const assignments = tasks.map((task, index) =>
      createAssignment({
        taskId: task.id,
        resourceId: `r-${index % resources.length}`,
      })
    );
    const rows = Array.from({ length: 180 }, (_, index): [string, string, string, string, string] => {
      const taskIndex = index * 7;
      const resourceIndex = taskIndex % resources.length;
      return [
        PROJECT_NAME,
        `Import Task ${taskIndex}`,
        `User ${resourceIndex}`,
        `2026-04-${String((index % 20) + 1).padStart(2, "0")}`,
        "0:30",
      ];
    });

    const startedAt = performance.now();
    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv(rows),
      fileName: "td-large.csv",
      tasks,
      assignments,
      groups: [baseGroup],
      resources,
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 04.2026",
      getMappedGroupName: () => null,
    });
    const elapsedMs = performance.now() - startedAt;

    expect(preview.decisions).toHaveLength(rows.length);
    expect(preview.decisions.every(decision => decision.selectedTargetTaskId)).toBe(true);
    expect(elapsedMs).toBeLessThan(1200);
  });

  it("не сканирует весь проект fuzzy-поиском для новых сотрудников без exact target", () => {
    const resources = Array.from({ length: 9 }, (_, index) =>
      createResource({
        id: `r-${index}`,
        firstName: "User",
        lastName: `${index}`,
      })
    );
    const tasks = Array.from({ length: 3000 }, (_, index) =>
      createTask({
        id: `t-${index}`,
        name: `Project Task ${index}`,
        assignedResources: [`r-${index % resources.length}`],
        order: index,
      })
    );
    let taskNameReadCount = 0;
    tasks.forEach(task => {
      const taskName = task.name;
      Object.defineProperty(task, "name", {
        configurable: true,
        get: () => {
          taskNameReadCount += 1;
          return taskName;
        },
      });
    });
    const assignments = tasks.map((task, index) =>
      createAssignment({
        taskId: task.id,
        resourceId: `r-${index % resources.length}`,
      })
    );
    const rows = Array.from({ length: 540 }, (_, index): [string, string, string, string, string] => [
      PROJECT_NAME,
      `External Work ${index}`,
      `External User ${index}`,
      `2026-04-${String((index % 20) + 1).padStart(2, "0")}`,
      "0:30",
    ]);

    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv(rows),
      fileName: "td-large-unmatched.csv",
      tasks,
      assignments,
      groups: [baseGroup],
      resources,
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 04.2026",
      getMappedGroupName: () => null,
    });
    expect(preview.decisions).toHaveLength(rows.length);
    expect(preview.decisions.every(decision => decision.selectedTargetTaskId === null)).toBe(true);
    expect(taskNameReadCount).toBeLessThan(tasks.length * 10);
  });

  it("не запускает initial fuzzy-поиск для ресурса с сотнями задач", () => {
    const resources = [createResource({ id: "r-heavy", firstName: "Heavy", lastName: "User" })];
    const tasks = Array.from({ length: 3000 }, (_, index) =>
      createTask({
        id: `t-heavy-${index}`,
        name: `Project Task ${index}`,
        assignedResources: ["r-heavy"],
        order: index,
      })
    );
    const assignments = tasks.map(task =>
      createAssignment({
        taskId: task.id,
        resourceId: "r-heavy",
      })
    );
    const rows = Array.from({ length: 180 }, (_, index): [string, string, string, string, string] => [
      PROJECT_NAME,
      `External Work ${index}`,
      "Heavy User",
      `2026-04-${String((index % 20) + 1).padStart(2, "0")}`,
      "0:30",
    ]);

    const startedAt = performance.now();
    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv(rows),
      fileName: "td-heavy-resource.csv",
      tasks,
      assignments,
      groups: [baseGroup],
      resources,
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 04.2026",
      getMappedGroupName: () => null,
    });
    const elapsedMs = performance.now() - startedAt;

    expect(preview.decisions).toHaveLength(rows.length);
    expect(preview.decisions.every(decision => decision.selectedTargetTaskId === null)).toBe(true);
    expect(elapsedMs).toBeLessThan(1200);
  });

  it("переиспользует индекс задач при массовом рендере поиска TD", () => {
    const resources = Array.from({ length: 6 }, (_, index) =>
      createResource({
        id: `r-${index}`,
        firstName: "User",
        lastName: `${index}`,
      })
    );
    const groups = [baseGroup, { ...baseGroup, id: "g-2", name: "Курс 1.4", order: 1 }];
    const tasks = Array.from({ length: 5000 }, (_, index) =>
      createTask({
        id: `t-search-${index}`,
        name: `Курс 1.4 задача ${index}`,
        groupId: groups[index % groups.length].id,
        assignedResources: [`r-${index % resources.length}`],
        order: index,
      })
    );
    const assignments = tasks.map((task, index) =>
      createAssignment({
        taskId: task.id,
        resourceId: `r-${index % resources.length}`,
      })
    );
    const rows = Array.from({ length: 40 }, (_, index): [string, string, string, string, string] => [
      PROJECT_NAME,
      `External Work ${index}`,
      `User ${index % resources.length}`,
      `2026-04-${String((index % 20) + 1).padStart(2, "0")}`,
      "0:30",
    ]);
    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv(rows),
      fileName: "td-search-large.csv",
      tasks,
      assignments,
      groups,
      resources,
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 04.2026",
      getMappedGroupName: () => null,
    });
    const searchIndex = buildTimeDoctorTaskSearchIndex(preview);

    const startedAt = performance.now();
    const candidateCounts = preview.decisions.map((decision, index) =>
      searchTimeDoctorTargetCandidates({
        decision,
        query: index === 0 ? "1.4" : "",
        preview,
        searchIndex,
      }).length
    );
    const elapsedMs = performance.now() - startedAt;

    expect(candidateCounts[0]).toBeGreaterThan(0);
    expect(candidateCounts.slice(1).every(count => count === 0)).toBe(true);
    expect(elapsedMs).toBeLessThan(120);
  });

  it("показывает задачи каталога только в ручном поиске Time Doctor", () => {
    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "Монтаж видео", "Наталья Лаврик", "2026-03-02", "1:00"]]),
      fileName: "td-catalog-search.csv",
      tasks: [],
      assignments: [],
      groups: [baseGroup],
      resources: [createResource({ id: "r-1" })],
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 02.03.2026",
      getMappedGroupName: () => null,
    });

    expect(preview.decisions[0].selectedTargetTaskId).toBeNull();
    expect(preview.decisions[0].selectedCatalogTaskTypeId).toBeNull();

    const emptySearchCandidates = searchTimeDoctorTargetCandidates({
      decision: preview.decisions[0],
      query: "",
      preview,
      catalogTaskTypes: [{ id: "tt-video-edit", name: "Монтаж видео", preferredRoleIds: [] }],
    });
    expect(emptySearchCandidates).toHaveLength(0);

    const manualSearchCandidates = searchTimeDoctorTargetCandidates({
      decision: preview.decisions[0],
      query: "монтаж",
      preview,
      catalogTaskTypes: [{ id: "tt-video-edit", name: "Монтаж видео", preferredRoleIds: [] }],
    });

    expect(manualSearchCandidates).toEqual([
      expect.objectContaining({
        id: "catalog-task-type:tt-video-edit",
        taskName: "Монтаж видео",
        kind: "manual",
        scope: "catalog",
        catalogTaskTypeId: "tt-video-edit",
      }),
    ]);
  });

  it("оставляет строку включенной после ручного выбора задачи из каталога", () => {
    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "Проверка слайдов", "Наталья Лаврик", "2026-03-02", "1:00"]]),
      fileName: "td-catalog-include.csv",
      tasks: [createTask({ id: "t-similar", name: "Проверка слайды", assignedResources: ["r-1"] })],
      assignments: [createAssignment({ taskId: "t-similar", resourceId: "r-1" })],
      groups: [baseGroup],
      resources: [createResource({ id: "r-1" })],
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 02.03.2026",
      getMappedGroupName: () => null,
    });
    const decision = {
      ...preview.decisions[0],
      selectedTargetTaskId: null,
      selectedCatalogTaskTypeId: "tt-slides-review",
    };
    const assessment = assessTimeDoctorDecision(decision, preview);

    expect(deriveTimeDoctorDecisionHeuristic(decision, assessment)).toMatchObject({
      suggestedInclude: true,
      skipKind: null,
    });
  });

  it("блокирует headerless time-doctor CSV до явного override и разблокирует после подтверждения", () => {
    const csvText = `${PROJECT_NAME},Проверка ТЗ,Наталья Лаврик,2026-03-02,1:00`;

    const fallbackPreview = buildTimeDoctorImportPreview({
      csvText,
      fileName: "td-no-header.csv",
      tasks: [],
      assignments: [],
      groups: [baseGroup],
      resources: [createResource({ id: "r-1" })],
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 02.03.2026",
      getMappedGroupName: () => null,
    });

    expect(fallbackPreview.hasBlockingColumnIssues).toBe(true);
    const confirmedPreview = buildTimeDoctorImportPreview({
      csvText,
      fileName: "td-no-header.csv",
      columnOverrides: {
        project: 0,
        task: 1,
        user: 2,
        date: 3,
        time: 4,
      },
      tasks: [],
      assignments: [],
      groups: [baseGroup],
      resources: [createResource({ id: "r-1" })],
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 02.03.2026",
      getMappedGroupName: () => null,
    });

    expect(confirmedPreview.hasBlockingColumnIssues).toBe(false);
    expect(confirmedPreview.decisions).toHaveLength(1);
    expect(confirmedPreview.decisions[0].incomingDaily["2026-03-02"]).toBe(1);
  });

  it("считает эффект Time Doctor import только по реально применяемым часам", () => {
    const tasks = [createTask({ id: "t-1", name: "Проверка ТЗ", assignedResources: ["r-1"] })];
    const resources = [createResource({ id: "r-1", hourlyRate: 100 })];
    const assignments = [
      createAssignment({
        taskId: "t-1",
        resourceId: "r-1",
        actualHours: 1,
        actualDaily: {
          "2026-03-02": 1,
        },
      }),
    ];
    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([
        [PROJECT_NAME, "Проверка ТЗ", "Наталья Лаврик", "2026-03-02", "1:00"],
        [PROJECT_NAME, "Проверка ТЗ", "Наталья Лаврик", "2026-03-03", "2:00"],
      ]),
      fileName: "td.csv",
      tasks,
      assignments,
      groups: [baseGroup],
      resources,
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 03.2026",
      getMappedGroupName: () => null,
    });

    const summary = buildTimeDoctorImportEffectSummary({
      preview,
      resources,
      resourceRates: [createRate({ effectiveDate: new Date("2026-03-03T00:00:00.000Z"), hourlyRate: 150 })],
    });

    expect(summary.totalHours).toBe(2);
    expect(summary.totalAmount).toBe(300);
    expect(summary.employeeCount).toBe(1);
    expect(summary.rows).toMatchObject([
      {
        resourceId: "r-1",
        resourceName: "Наталья Лаврик",
        hours: 2,
        amount: 300,
      },
    ]);
  });

  it.each([
    {
      policy: "sum" as const,
      resultingHours: 2.5,
      deltaHours: 0.5,
      resultingAmount: 250,
      deltaAmount: 50,
    },
    {
      policy: "replace" as const,
      resultingHours: 0.5,
      deltaHours: -1.5,
      resultingAmount: 50,
      deltaAmount: -150,
    },
  ])("разделяет входящее, текущее, итог и чистую дельту для $policy", ({
    policy,
    resultingHours,
    deltaHours,
    resultingAmount,
    deltaAmount,
  }) => {
    const tasks = [createTask({ id: "t-1", name: "Проверка ТЗ", assignedResources: ["r-1"] })];
    const resources = [createResource({ id: "r-1", hourlyRate: 100 })];
    const assignments = [createAssignment({
      taskId: "t-1",
      resourceId: "r-1",
      actualHours: 2,
      actualDaily: { "2026-03-02": 2 },
    })];
    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "Проверка ТЗ", "Наталья Лаврик", "2026-03-02", "0:30"]]),
      fileName: "td-conflict.csv",
      tasks,
      assignments,
      groups: [baseGroup],
      resources,
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 03.2026",
      getMappedGroupName: () => null,
    });
    const resolvedPreview = {
      ...preview,
      decisions: preview.decisions.map(decision => ({ ...decision, include: true, collisionPolicy: policy })),
    };

    const summary = buildTimeDoctorImportEffectSummary({
      preview: resolvedPreview,
      resources,
      resourceRates: [],
    });

    expect(summary).toMatchObject({
      incomingHours: 0.5,
      incomingAmount: 50,
      existingHours: 2,
      existingAmount: 200,
      resultingHours,
      resultingAmount,
      totalHours: deltaHours,
      totalAmount: deltaAmount,
    });
    expect(summary.decisionEffects).toHaveLength(1);
    expect(summary.decisionEffects[0]).toMatchObject({
      rowNumber: 2,
      incomingHours: 0.5,
      existingHours: 2,
      resultingHours,
      deltaHours,
      incomingAmount: 50,
      existingAmount: 200,
      resultingAmount,
      deltaAmount,
    });
  });

  it("не подменяет показатель «В файле» только применяемыми строками", () => {
    const resources = [createResource({ id: "r-1", hourlyRate: 100 })];
    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([
        [PROJECT_NAME, "Задача 1", "Наталья Лаврик", "2026-03-02", "1:00"],
        [PROJECT_NAME, "Задача 2", "Наталья Лаврик", "2026-03-03", "2:00"],
      ]),
      fileName: "td.csv",
      tasks: [],
      assignments: [],
      groups: [baseGroup],
      resources,
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 03.03.2026",
      getMappedGroupName: () => null,
    });
    preview.decisions[1] = { ...preview.decisions[1], include: false };

    const summary = buildTimeDoctorImportEffectSummary({ preview, resources, resourceRates: [] });

    expect(summary.incomingHours).toBe(3);
    expect(summary.incomingAmount).toBe(300);
    expect(summary.totalHours).toBe(1);
    expect(summary.totalAmount).toBe(100);
  });

  it("сохраняет legacy actualHours без дат при добавлении Time Doctor actualDaily", () => {
    const tasks = [createTask({ id: "t-1", name: "Проверка ТЗ", assignedResources: ["r-1"] })];
    const assignments = [
      createAssignment({
        taskId: "t-1",
        resourceId: "r-1",
        actualHours: 2.4,
        actualDaily: undefined,
      }),
    ];
    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "Проверка ТЗ", "Наталья Лаврик", "2026-03-03", "1:30"]]),
      fileName: "td.csv",
      tasks,
      assignments,
      groups: [baseGroup],
      resources: [createResource({ id: "r-1", hourlyRate: 100 })],
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 03.2026",
      getMappedGroupName: () => null,
    });

    const assessment = assessTimeDoctorDecision(preview.decisions[0], preview);

    expect(assessment.appliedDaily).toEqual({ "2026-03-03": 1.5 });
    expect(assessment.legacyUndatedHours).toBe(2.4);
    expect(assessment.mergedActualHours).toBe(3.9);
  });

  it("берет позднюю ставку того же дня в превью эффекта Time Doctor", () => {
    const resources = [
      createResource({
        id: "r-evgeniya",
        firstName: "Евгения",
        lastName: "Баварова",
        nickname: "Evgeniya Bavarova",
        hourlyRate: 7,
      }),
    ];
    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "Daily", "Evgeniya Bavarova", "4/27/26", "0:06:47"]]),
      fileName: "td-bavarova.csv",
      tasks: [],
      assignments: [],
      groups: [baseGroup],
      resources,
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 27.04.2026",
      getMappedGroupName: () => null,
    });

    const summary = buildTimeDoctorImportEffectSummary({
      preview,
      resources,
      resourceRates: [
        createRate({
          id: "rate-stale",
          resourceId: "r-evgeniya",
          effectiveDate: new Date("2026-04-23T11:29:18.341Z"),
          hourlyRate: 1000,
        }),
        createRate({
          id: "rate-correct",
          resourceId: "r-evgeniya",
          effectiveDate: new Date("2026-04-23T19:00:00.000Z"),
          hourlyRate: 7,
        }),
      ],
    });

    expect(summary.totalHours).toBeCloseTo(407 / 3600, 4);
    expect(summary.totalAmount).toBe(0.79);
    expect(summary.rows[0]).toMatchObject({
      resourceId: "r-evgeniya",
      resourceName: "Евгения Баварова",
      amount: 0.79,
    });
  });

  it("пересчитывает эффект Time Doctor import при исключении задачи", () => {
    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "Проверка ТЗ", "Наталья Лаврик", "2026-03-03", "2:00"]]),
      fileName: "td.csv",
      tasks: [],
      assignments: [],
      groups: [baseGroup],
      resources: [createResource({ id: "r-1", hourlyRate: 100 })],
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 03.2026",
      getMappedGroupName: () => null,
    });
    const excludedPreview = {
      ...preview,
      decisions: preview.decisions.map((decision) => ({ ...decision, include: false })),
    };

    const summary = buildTimeDoctorImportEffectSummary({
      preview: excludedPreview,
      resources: [createResource({ id: "r-1", hourlyRate: 100 })],
      resourceRates: [],
    });

    expect(summary.totalHours).toBe(0);
    expect(summary.totalAmount).toBe(0);
    expect(summary.incomingHours).toBe(2);
    expect(summary.incomingAmount).toBe(200);
    expect(summary.employeeCount).toBe(1);
    expect(summary.rows).toMatchObject([{ hours: 0, amount: 0, incomingHours: 2, incomingAmount: 200 }]);
  });

  it("не материализует сотрудника из выключенной строки другого проекта", () => {
    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([["Чужой проект", "Внешняя задача", "Andrey Salkov", "2026-03-03", "2:00"]]),
      fileName: "td-foreign.csv",
      tasks: [],
      assignments: [],
      groups: [baseGroup],
      resources: [],
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 03.2026",
      getMappedGroupName: () => null,
    });

    expect(preview.newResources).toHaveLength(1);
    expect(preview.decisions[0].include).toBe(false);
    expect(buildTimeDoctorMaterializationPlan(preview)).toMatchObject({
      decisions: [],
      newResources: [],
    });
  });

  it("не материализует сотрудника без применимого target или подтвержденной новой задачи", () => {
    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "Новая задача", "Andrey Salkov", "2026-03-03", "2:00"]]),
      fileName: "td-unconfirmed.csv",
      tasks: [],
      assignments: [],
      groups: [baseGroup],
      resources: [],
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 03.2026",
      getMappedGroupName: () => null,
    });
    const unconfirmed = {
      ...preview,
      decisions: preview.decisions.map(decision => ({
        ...decision,
        createNewTaskConfirmed: false,
        selectedCatalogTaskTypeId: null,
      })),
    };

    expect(buildTimeDoctorMaterializationPlan(unconfirmed).newResources).toHaveLength(0);
  });

  it("использует ставку сопоставленного сотрудника для нового пользователя Time Doctor", () => {
    const resources = [
      createResource({
        id: "matched-resource",
        firstName: "Елена",
        lastName: "Смирнова",
        hourlyRate: 200,
      }),
    ];
    const preview = buildTimeDoctorImportPreview({
      csvText: buildCsv([[PROJECT_NAME, "Новая задача", "External User", "2026-03-03", "1:30"]]),
      fileName: "td.csv",
      tasks: [],
      assignments: [],
      groups: [baseGroup],
      resources,
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 03.2026",
      getMappedGroupName: () => null,
    });
    const matchedPreview = {
      ...preview,
      newResources: preview.newResources.map((resource) => ({
        ...resource,
        matchedResourceId: "matched-resource",
      })),
    };

    const summary = buildTimeDoctorImportEffectSummary({
      preview: matchedPreview,
      resources,
      resourceRates: [],
    });

    expect(summary.totalHours).toBe(1.5);
    expect(summary.totalAmount).toBe(300);
    expect(summary.rows).toMatchObject([
      {
        resourceId: "matched-resource",
        resourceName: "Елена Смирнова",
        hours: 1.5,
        amount: 300,
      },
    ]);
  });

  it("не применяет повторно строку уже сохраненного Time Doctor batch", () => {
    const task = createTask({ id: "t-1", name: "Проверка ТЗ", assignedResources: ["r-1"] });
    const csvText = buildCsv([[PROJECT_NAME, "Проверка ТЗ", "Наталья Лаврик", "2026-03-03", "1:30"]]);
    const sourceHash = "sha256-fixture";
    const firstPreview = buildTimeDoctorImportPreview({
      csvText,
      fileName: "td.csv",
      sourceHash,
      tasks: [task],
      assignments: [createAssignment({ taskId: task.id, resourceId: "r-1", actualHours: 0 })],
      groups: [baseGroup],
      resources: [createResource({ id: "r-1" })],
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 03.2026",
      getMappedGroupName: () => null,
    });
    const firstAssessment = assessTimeDoctorDecision(firstPreview.decisions[0], firstPreview);
    const sourceRow = firstAssessment.appliedSourceRows[0];

    const repeatedPreview = buildTimeDoctorImportPreview({
      csvText,
      fileName: "td.csv",
      sourceHash,
      tasks: [task],
      assignments: [
        createAssignment({
          taskId: task.id,
          resourceId: "r-1",
          actualHours: 1.5,
          actualDaily: { "2026-03-03": 1.5 },
          actualProvenance: {
            "2026-03-03": [
              {
                source: "time-doctor",
                sourceFileName: "td.csv",
                sourceHash,
                batchId: `time-doctor:${sourceHash}`,
                sourceRowId: sourceRow.sourceRowId,
                importedAt: "2026-03-03T12:00:00.000Z",
                operation: "append",
                seconds: 5400,
              },
            ],
          },
        }),
      ],
      groups: [baseGroup],
      resources: [createResource({ id: "r-1" })],
      timeDoctorProjectName: PROJECT_NAME,
      importGroupLabel: "TD 03.2026",
      getMappedGroupName: () => null,
    });
    const repeatedAssessment = assessTimeDoctorDecision(repeatedPreview.decisions[0], repeatedPreview);

    expect(firstAssessment.appliedSourceRows).toHaveLength(1);
    expect(repeatedAssessment.appliedSourceRows).toEqual([]);
    expect(repeatedAssessment.appliedDaily).toEqual({});
    expect(repeatedAssessment.mergedActualHours).toBe(1.5);
  });
});
