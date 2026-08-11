import { describe, expect, it, vi } from "vitest";

import {
  createDefaultWeeklyProfile,
} from "@/lib/initialState";
import {
  buildDefaultCourseWeeklyLineConfig,
  buildGeneratedWeeklyReportEntry,
  buildWeeklyComputedSnapshot,
  buildWeeklyCleanText,
  buildWeeklyArchiveMarkdown,
  buildWeeklyMarkdown,
  buildWeeklyProfileFromEntry,
  parseLegacyWeeklyArchive,
  resolveDefaultWeeklyProjectManager,
  upsertWeeklyReportHistoryEntry,
  validateWeeklyReportSetup,
} from "@/lib/reports/weeklyReports";
import type {
  Group,
  ProjectSnapshot,
  ReportingPeriod,
  Resource,
  Task,
  TaskAssignment,
  WeeklyReportLineConfig,
  WeeklyReportProfile,
} from "@/lib/types";

const groups: Group[] = [
  { id: "group-a", name: "Курс 16", color: "#111111", isCollapsed: false, order: 1 },
  { id: "group-b", name: "Курс 17", color: "#222222", isCollapsed: false, order: 2 },
];

const resources: Resource[] = [
  {
    id: "res-1",
    firstName: "Иван",
    lastName: "Иванов",
    nickname: "ivan",
    roleId: null,
    color: "#111111",
    maxUnits: 40,
    hourlyRate: 100,
    isActive: true,
  },
];

const reportingPeriods: ReportingPeriod[] = [
  {
    id: "week-1",
    kind: "week",
    label: "Неделя 1",
    startDate: new Date(2026, 2, 2),
    endDate: new Date(2026, 2, 8),
    order: 1,
    parentId: "cycle-1",
  },
  {
    id: "week-2",
    kind: "week",
    label: "Неделя 2",
    startDate: new Date(2026, 2, 9),
    endDate: new Date(2026, 2, 15),
    order: 2,
    parentId: "cycle-1",
  },
];

const tasks: Task[] = [
  {
    id: "task-1",
    name: "Слайды курса 16",
    startDate: new Date(2026, 2, 9),
    duration: 2,
    dependencies: [],
    status: "in-progress",
    groupId: "group-a",
    parentId: null,
    isParent: false,
    isMilestone: false,
    isCollapsed: false,
    level: 0,
    order: 1,
    taskTypeId: null,
    workUnits: 10,
    work: 10,
    assignedResources: ["res-1"],
    progress: 100,
    actualStart: null,
    actualFinish: null,
    breakDates: [],
    manualWorkingDates: [],
    plannedDailyHours: {
      "2026-03-09": 5,
      "2026-03-10": 5,
    },
  },
  {
    id: "task-2",
    name: "Монтаж курса 17",
    startDate: new Date(2026, 2, 11),
    duration: 2,
    dependencies: [],
    status: "in-progress",
    groupId: "group-b",
    parentId: null,
    isParent: false,
    isMilestone: true,
    isCollapsed: false,
    level: 0,
    order: 2,
    taskTypeId: null,
    workUnits: 20,
    work: 20,
    assignedResources: ["res-1"],
    progress: 50,
    actualStart: null,
    actualFinish: null,
    breakDates: [],
    manualWorkingDates: [],
    plannedDailyHours: {
      "2026-03-11": 10,
      "2026-03-12": 10,
    },
  },
];

const assignments: TaskAssignment[] = [
  {
    taskId: "task-1",
    resourceId: "res-1",
    units: 100,
    actualHours: 10,
    actualDaily: {
      "2026-03-09": 6,
      "2026-03-10": 4,
    },
  },
  {
    taskId: "task-2",
    resourceId: "res-1",
    units: 100,
    actualHours: 8,
    actualDaily: {
      "2026-03-11": 4,
      "2026-03-12": 4,
    },
  },
];

const createSnapshot = (): ProjectSnapshot => ({
  tasksData: tasks,
  groups,
  roles: [],
  taskTypes: [],
  workNorms: [],
  epicTemplates: [],
  resources,
  resourceRates: [],
  resourceLoads: [],
  resourcePayments: [],
  serviceExpenses: [],
  assignments,
  resourceCalendars: [],
  reportingPeriods,
  weeklyProfile: null,
  weeklyReportHistory: [],
  weeklyReportLineConfig: [],
  projectStartDate: new Date(2026, 2, 9),
  projectName: "Business Booster 6.0",
});

const formatLocalDateKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

const weeklyProfile: WeeklyReportProfile = {
  id: "default",
  kickoffDate: new Date(2025, 2, 28),
  finishLabel: "готовность первой ступени",
  deadlineDate: new Date(2026, 3, 23),
  overallProgressLabel: "Реализовано по всей 1-й ступени",
  projectManagerName: "Никита Киселёв",
  idealConceptLabel: "ИК",
  idealConceptUrl: "https://example.com/ik",
  projectLinkLabel: "Проект",
  projectLinkUrl: "https://example.com/project",
};

const lineConfig: WeeklyReportLineConfig[] = [
  { id: "line-1", title: "Курс 16", sourceType: "group", sourceId: "group-a", order: 0 },
  { id: "line-2", title: "Курс 17", sourceType: "milestone", sourceId: "task-2", order: 1 },
];

describe("weeklyReports", () => {
  it("includes Tuesday facts at the canonical UTC+3 week boundary", () => {
    const period: ReportingPeriod = {
      id: "reporting-week-2026-04-01",
      kind: "week",
      label: "ОГ 26/27 · 1.1.1",
      startDate: new Date("2026-03-31T21:00:00.000Z"),
      endDate: new Date("2026-04-06T21:00:00.000Z"),
      order: 1,
      parentId: "reporting-cycle-2026-04-01",
    };
    const boundaryTask: Task = {
      ...tasks[0],
      startDate: new Date("2026-04-06T21:00:00.000Z"),
      duration: 1,
      work: 5,
      plannedDailyHours: { "2026-04-07": 5 },
    };
    const snapshot: ProjectSnapshot = {
      ...createSnapshot(),
      tasksData: [boundaryTask],
      assignments: [{
        ...assignments[0],
        actualHours: 6,
        actualDaily: { "2026-04-07": 6 },
      }],
      reportingPeriods: [period],
    };

    const computed = buildWeeklyComputedSnapshot({
      snapshot,
      period,
      profile: weeklyProfile,
      lineConfig: [lineConfig[0]],
    });

    expect(computed.weeklyPlannedHours).toBe(5);
    expect(computed.weeklyActualHours).toBe(6);
  });

  it("builds generated weekly report entry with group and milestone rollups", () => {
    const snapshot = createSnapshot();
    const errors = validateWeeklyReportSetup(snapshot, weeklyProfile, lineConfig);
    expect(errors).toEqual([]);

    const entry = buildGeneratedWeeklyReportEntry({
      snapshot,
      period: reportingPeriods[1],
      profile: weeklyProfile,
      lineConfig,
      history: [],
      generatedAt: new Date(2026, 2, 15, 10, 0, 0),
    });

    expect(entry.snapshot?.overallProgressPercent).toBeCloseTo(66.67, 2);
    expect(entry.snapshot?.weeklyPlannedHours).toBe(30);
    expect(entry.snapshot?.weeklyActualHours).toBe(18);
    expect(entry.snapshot?.lineSnapshots).toHaveLength(2);
    expect(entry.snapshot?.lineSnapshots[0].status).toBe("done");
    expect(entry.snapshot?.lineSnapshots[1].status).toBe("in-progress");
    expect(entry.recommendations.goodNews).toContain("Курс 16");
    expect(entry.recommendations.challenges).toContain("🥲");
    expect(entry.recommendations.challenges).toContain("Проблема:");
    expect(entry.recommendations.challenges).toContain("Данные:");
    expect(entry.recommendations.challenges).toContain("Решение:");
    expect(entry.markdown).toContain("09.03.2026 - 15.03.2026");
    expect(entry.markdown).not.toContain("##### 09.03.2026 - 15.03.2026");
    expect(entry.markdown).toContain("**Business Booster 6.0**");
    expect(entry.markdown).toContain("Прогресс по курсам:");
    expect(entry.markdown).not.toContain("Вехи:");
    expect(entry.markdown).toContain("Ключевые цели на будущую неделю:");
  });

  it("keeps public course progress clean while preserving internal comments", () => {
    const entry = buildGeneratedWeeklyReportEntry({
      snapshot: createSnapshot(),
      period: reportingPeriods[1],
      profile: weeklyProfile,
      lineConfig,
      history: [],
      generatedAt: new Date(2026, 2, 15, 10, 0, 0),
    });

    expect(entry.snapshot?.lineSnapshots[0].comment).toBe("завершено");
    expect(entry.markdown).toContain("✅Курс 16 (100,0%)");
    expect(entry.markdown).not.toContain("✅Курс 16 (завершено)");
    expect(entry.markdown).not.toContain("Слайды курса 16");

    const cleanText = buildWeeklyCleanText(entry.markdown);
    expect(cleanText).toContain("Курс 16 (100,0%)");
    expect(cleanText).not.toContain("Слайды курса 16");
    expect(cleanText).not.toContain("завершено");
  });

  it("uses a manual marker instead of unsupported weekly conclusions", () => {
    const quietTask: Task = {
      ...tasks[0],
      id: "task-quiet",
      name: "Неопределенная задача курса",
      status: "in-progress",
      progress: 10,
      plannedDailyHours: {},
    };
    const snapshot: ProjectSnapshot = {
      ...createSnapshot(),
      tasksData: [quietTask],
      assignments: [],
    };

    const entry = buildGeneratedWeeklyReportEntry({
      snapshot,
      period: reportingPeriods[1],
      profile: weeklyProfile,
      lineConfig: [{ id: "line-quiet", title: "Курс 16", sourceType: "group", sourceId: "group-a", order: 0 }],
      history: [],
      generatedAt: new Date(2026, 2, 15, 10, 0, 0),
    });

    expect(entry.recommendations.goodNews).toBe("🔥");
    expect(entry.recommendations.goodNews).not.toContain("сбор данных");
    expect(entry.recommendations.goodNews).not.toContain("актуален");
    expect(entry.recommendations.challenges).not.toContain("без заметного движения");
  });

  it("builds next goals from the active course stage", () => {
    const courseGroup: Group = {
      id: "course-1-2",
      name: "Курс 1.2. Полное название",
      color: "#111111",
      isCollapsed: false,
      order: 1,
    };
    const taskTypeId = "type-slides";
    const currentTask: Task = {
      ...tasks[0],
      id: "task-course-1-2-slides",
      name: "Техническая актуализация",
      groupId: courseGroup.id,
      taskTypeId,
      status: "in-progress",
      progress: 25,
      plannedDailyHours: {
        "2026-03-09": 6,
      },
    };
    const previousTask: Task = {
      ...currentTask,
      progress: 10,
      plannedDailyHours: {},
    };
    const baseSnapshot: ProjectSnapshot = {
      ...createSnapshot(),
      groups: [courseGroup],
      taskTypes: [{ id: taskTypeId, name: "Актуализация слайдов", preferredRoleIds: [] }],
      assignments: [
        {
          taskId: currentTask.id,
          resourceId: "res-1",
          units: 100,
          actualHours: 3,
          actualDaily: {
            "2026-03-09": 3,
          },
        },
      ],
    };
    const stageLineConfig: WeeklyReportLineConfig[] = [
      {
        id: "line-course-1-2",
        title: "Курс 1.2. Полное название",
        sourceType: "group",
        sourceId: courseGroup.id,
        order: 0,
      },
    ];
    const previousEntry = buildGeneratedWeeklyReportEntry({
      snapshot: {
        ...baseSnapshot,
        tasksData: [previousTask],
        assignments: [],
      },
      period: reportingPeriods[0],
      profile: weeklyProfile,
      lineConfig: stageLineConfig,
      history: [],
      generatedAt: new Date(2026, 2, 8, 10, 0, 0),
    });

    const entry = buildGeneratedWeeklyReportEntry({
      snapshot: {
        ...baseSnapshot,
        tasksData: [currentTask],
      },
      period: reportingPeriods[1],
      profile: weeklyProfile,
      lineConfig: stageLineConfig,
      history: [previousEntry],
      generatedAt: new Date(2026, 2, 15, 10, 0, 0),
    });

    expect(entry.recommendations.goodNews).toContain("Курс 1.2 - презентации: +15,0 п.п.");
    expect(entry.recommendations.goodNews).not.toContain("Полное название");
    expect(entry.recommendations.nextGoals).toContain("🎯Курс 1.2 - презентации");
    expect(entry.recommendations.nextGoals).not.toContain("Полное название");
    expect(entry.recommendations.nextGoals).not.toMatch(/довести|завершить|сделать/iu);
    expect(entry.recommendations.conclusions).toContain("Фокус следующей недели: Курс 1.2 - презентации.");
  });

  it("parses legacy weekly archive and derives profile", () => {
    const archive = `##### 02.03.2026 - 08.03.2026

**Business Booster 6.0**  
🛫**Старт:** **28.03.2025**  
🏁**Финиш:** готовность первой ступени **- 23.04.26**  
**Реализовано по всей 1-й ступени: 92.00%**  
**🟩🟩🟩🟩🟩🟩🟩🟩🟩⬜️**  
**Прошло времени до дедлайна: 87%**  
🟦🟦🟦🟦🟦🟦🟦🟦⬜️⬜️  
⌛️**Время за неделю: 237 ч (план)**  
**⌛️Время за неделю: 200 ч (факт)**  
🗓️Время всего: 9247 ч (факт)  
🏄‍♂️Проджект: Никита Киселёв  
🔅[ИК](https://example.com/ik)  
📋[Проект](https://example.com/project)

Вехи:
✅Курс 15
▶️Курс 16 (слайды, монтаж) (90,4%)

Хорошие новости:
🔥Отправили курс на запись

С чем справляемся:
🔥Факт ниже плана

Ключевые цели на будущую неделю:
🎯Завершить Курс 16

Выводы:

1. Прогресс недели +2.0 п.п.`;

    const parsed = parseLegacyWeeklyArchive(archive, reportingPeriods);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].snapshot?.projectName).toBe("Business Booster 6.0");
    expect(parsed[0].snapshot?.lineSnapshots).toHaveLength(2);
    expect(parsed[0].snapshot?.lineSnapshots[1].progressPercent).toBeCloseTo(90.4, 1);
    expect(parsed[0].narrative.nextGoals).toContain("Завершить Курс 16");

    const derivedProfile = buildWeeklyProfileFromEntry(parsed[0], new Date(2026, 2, 9));
    expect(derivedProfile.finishLabel).toContain("готовность первой ступени");
    expect(derivedProfile.projectManagerName).toBe("Никита Киселёв");
    expect(derivedProfile.projectLinkUrl).toBe("https://example.com/project");
  });

  it("builds archive markdown from history entries in descending order", () => {
    const entryA = buildGeneratedWeeklyReportEntry({
      snapshot: createSnapshot(),
      period: reportingPeriods[0],
      profile: weeklyProfile,
      lineConfig,
      history: [],
      generatedAt: new Date(2026, 2, 8, 9, 0, 0),
    });
    const entryB = buildGeneratedWeeklyReportEntry({
      snapshot: createSnapshot(),
      period: reportingPeriods[1],
      profile: weeklyProfile,
      lineConfig,
      history: [entryA],
      generatedAt: new Date(2026, 2, 15, 9, 0, 0),
    });

    const archive = buildWeeklyArchiveMarkdown([entryA, entryB]);
    expect(archive.indexOf("09.03.2026 - 15.03.2026")).toBeLessThan(
      archive.indexOf("02.03.2026 - 08.03.2026")
    );
  });

  it("updates generated weekly history without removing legacy entry for the same period", () => {
    const firstEntry = buildGeneratedWeeklyReportEntry({
      snapshot: createSnapshot(),
      period: reportingPeriods[1],
      profile: weeklyProfile,
      lineConfig,
      history: [],
      generatedAt: new Date(2026, 2, 15, 9, 0, 0),
    });
    const updatedEntry = {
      ...firstEntry,
      updatedAt: new Date(2026, 2, 15, 12, 0, 0),
      narrative: {
        ...firstEntry.narrative,
        goodNews: "🔥Обновили отчет",
      },
      markdown: `${firstEntry.markdown}\n\nОбновлено`,
    };
    const legacyEntry = {
      ...firstEntry,
      id: "legacy-week-2",
      source: "legacy" as const,
      markdown: "legacy markdown",
    };

    const history = upsertWeeklyReportHistoryEntry(
      upsertWeeklyReportHistoryEntry([legacyEntry], firstEntry),
      updatedEntry
    );

    expect(history).toHaveLength(2);
    expect(history.find((entry) => entry.source === "legacy")?.markdown).toBe("legacy markdown");
    const generated = history.find((entry) => entry.source === "generated");
    expect(generated?.id).toBe(firstEntry.id);
    expect(generated?.updatedAt).toEqual(updatedEntry.updatedAt);
    expect(generated?.markdown).toContain("Обновлено");
  });

  it("remaps stale plannedDailyHours to the selected reporting week", () => {
    const shiftedTask: Task = {
      id: "task-shifted-week",
      name: "Сдвинутые тезисы",
      startDate: new Date(2026, 2, 11),
      duration: 1,
      dependencies: [],
      status: "todo",
      groupId: "group-a",
      parentId: null,
      isParent: false,
      isMilestone: false,
      isCollapsed: false,
      level: 0,
      order: 1,
      taskTypeId: null,
      workUnits: 5,
      work: 5,
      assignedResources: ["res-1"],
      progress: 0,
      actualStart: null,
      actualFinish: null,
      breakDates: [],
      manualWorkingDates: [],
      plannedDailyHours: {
        "2026-03-04": 5,
      },
    };
    const shiftedAssignments: TaskAssignment[] = [
      {
        taskId: shiftedTask.id,
        resourceId: "res-1",
        units: 100,
        actualHours: 0,
      },
    ];
    const snapshot: ProjectSnapshot = {
      ...createSnapshot(),
      tasksData: [shiftedTask],
      assignments: shiftedAssignments,
    };

    const entry = buildGeneratedWeeklyReportEntry({
      snapshot,
      period: reportingPeriods[1],
      profile: weeklyProfile,
      lineConfig: [{ id: "line-shifted", title: "Курс 16", sourceType: "group", sourceId: "group-a", order: 0 }],
      history: [],
      generatedAt: new Date(2026, 2, 15, 10, 0, 0),
    });

    expect(entry.snapshot?.weeklyPlannedHours).toBe(5);
    expect(entry.snapshot?.weeklyActualHours).toBe(0);
    expect(entry.markdown).toContain("Время за неделю: 5:00 ч (план)");
  });

  it("shows sub-hour actual work in minutes instead of decimal hours", () => {
    const shortDailyTask: Task = {
      ...tasks[0],
      id: "task-short-daily",
      work: 0,
      workUnits: 0,
      plannedDailyHours: {},
    };
    const shortDailyAssignment: TaskAssignment = {
      taskId: shortDailyTask.id,
      resourceId: "res-1",
      units: 100,
      actualHours: 7 / 60,
      actualDaily: {
        "2026-03-09": 7 / 60,
      },
    };
    const snapshot: ProjectSnapshot = {
      ...createSnapshot(),
      tasksData: [shortDailyTask],
      assignments: [shortDailyAssignment],
    };

    const entry = buildGeneratedWeeklyReportEntry({
      snapshot,
      period: reportingPeriods[1],
      profile: weeklyProfile,
      lineConfig: [{ id: "line-short", title: "Daily", sourceType: "group", sourceId: "group-a", order: 0 }],
      history: [],
      generatedAt: new Date(2026, 2, 15, 10, 0, 0),
    });

    expect(entry.markdown).toContain("Время за неделю: 0:07 ч (факт)");
  });

  it("builds default MBA course lines from progressed first 22 groups with short titles", () => {
    const courseGroups: Group[] = Array.from({ length: 22 }, (_, index) => ({
      id: `course-${index + 1}`,
      name: index === 10 ? "Курс № 4.1" : `Курс ${index + 1}.1. Полное название курса`,
      color: "#111111",
      isCollapsed: false,
      order: index,
    }));
    const serviceGroups: Group[] = [
      { id: "admin", name: "Админка", color: "#333333", isCollapsed: false, order: 22 },
      { id: "td", name: "TD 18.05.26 16:48", color: "#444444", isCollapsed: false, order: 23 },
    ];
    const snapshot: ProjectSnapshot = {
      ...createSnapshot(),
      groups: [...courseGroups, ...serviceGroups],
      tasksData: courseGroups.map((group, index) => ({
        ...tasks[0],
        id: `task-${group.id}`,
        groupId: group.id,
        progress: index === 21 ? 0 : 1,
      })),
    };

    const defaultConfig = buildDefaultCourseWeeklyLineConfig(snapshot);

    expect(defaultConfig).toHaveLength(21);
    expect(defaultConfig.map((line) => line.sourceId)).not.toContain("course-22");
    expect(defaultConfig.map((line) => line.sourceId)).not.toContain("admin");
    expect(defaultConfig.map((line) => line.sourceId)).not.toContain("td");
    expect(defaultConfig[0]).toMatchObject({ title: "Курс 1.1", sourceType: "group", sourceId: "course-1" });
    expect(defaultConfig[10]).toMatchObject({ title: "Курс 4.1", sourceType: "group", sourceId: "course-11" });
  });

  it("keeps project manager empty until an active project role resource exists", () => {
    expect(createDefaultWeeklyProfile(new Date(2026, 2, 9)).projectManagerName).toBe("");
    expect(resolveDefaultWeeklyProjectManager(createSnapshot())).toBe("");
  });

  it("resolves default project manager from the project role", () => {
    const snapshot: ProjectSnapshot = {
      ...createSnapshot(),
      roles: [{ id: "role-pm", name: "Проджект", color: "#111111" }],
      resources: [
        ...resources,
        {
          id: "res-pm",
          firstName: "Никита",
          lastName: "Киселёв",
          nickname: "nikita",
          roleId: "role-pm",
          color: "#222222",
          maxUnits: 40,
          hourlyRate: 100,
          isActive: true,
        },
      ],
    };

    expect(resolveDefaultWeeklyProjectManager(snapshot)).toBe("Никита Киселёв");
  });

  it("generates a course-only report when weekly line config is empty", () => {
    const courseGroups: Group[] = Array.from({ length: 22 }, (_, index) => ({
      id: `course-${index + 1}`,
      name: `Курс ${index + 1}.1. Полное название курса`,
      color: "#111111",
      isCollapsed: false,
      order: index,
    }));
    const adminGroup: Group = {
      id: "admin",
      name: "Админка",
      color: "#333333",
      isCollapsed: false,
      order: 22,
    };
    const courseTask: Task = {
      ...tasks[0],
      id: "course-task",
      groupId: "course-1",
      progress: 50,
      plannedDailyHours: {
        "2026-03-09": 5,
      },
    };
    const futureZeroCourseTask: Task = {
      ...tasks[0],
      id: "future-zero-course-task",
      name: "Будущая задача курса",
      startDate: new Date(2026, 4, 1),
      duration: 5,
      groupId: "course-22",
      progress: 0,
      plannedDailyHours: {},
    };
    const adminTask: Task = {
      ...tasks[0],
      id: "admin-task",
      name: "Админ-задача",
      startDate: new Date(2026, 4, 1),
      duration: 5,
      groupId: "admin",
      progress: 100,
      plannedDailyHours: {
        "2026-03-09": 99,
      },
    };
    const snapshot: ProjectSnapshot = {
      ...createSnapshot(),
      groups: [...courseGroups, adminGroup],
      tasksData: [courseTask, futureZeroCourseTask, adminTask],
      assignments: [
        {
          taskId: courseTask.id,
          resourceId: "res-1",
          units: 100,
          actualHours: 1,
          actualDaily: {
            "2026-03-09": 1,
          },
        },
        {
          taskId: adminTask.id,
          resourceId: "res-1",
          units: 100,
          actualHours: 99,
          actualDaily: {
            "2026-03-09": 99,
          },
        },
      ],
    };
    const profileWithoutDeadline: WeeklyReportProfile = {
      ...weeklyProfile,
      deadlineDate: null,
      projectLinkUrl: "https://example.com/project",
    };

    expect(validateWeeklyReportSetup(snapshot, profileWithoutDeadline, [])).toEqual([]);

    const entry = buildGeneratedWeeklyReportEntry({
      snapshot,
      period: reportingPeriods[1],
      profile: profileWithoutDeadline,
      lineConfig: [],
      history: [],
      generatedAt: new Date(2026, 2, 15, 10, 0, 0),
    });

    expect(entry.snapshot?.lineSnapshots).toHaveLength(1);
    expect(entry.snapshot?.lineSnapshots.map((line) => line.title)).toContain("Курс 1.1");
    expect(entry.snapshot?.lineSnapshots.map((line) => line.sourceLabel)).not.toContain("Админка");
    expect(formatLocalDateKey(entry.snapshot!.deadlineDate!)).toBe("2026-05-07");
    expect(entry.snapshot?.weeklyPlannedHours).toBe(5);
    expect(entry.snapshot?.weeklyActualHours).toBe(1);
    expect(entry.snapshot?.totalActualHours).toBe(100);
    expect(entry.markdown).toContain("📋[Проект](https://example.com/project)");
  });

  it("uses project-wide KPIs while keeping weekly hours scoped to configured report lines", () => {
    const snapshot = createSnapshot();
    const projectWideProfile: WeeklyReportProfile = {
      ...weeklyProfile,
      kickoffDate: new Date(2026, 2, 9),
      deadlineDate: null,
    };

    const entry = buildGeneratedWeeklyReportEntry({
      snapshot,
      period: reportingPeriods[1],
      profile: projectWideProfile,
      lineConfig: [{ id: "line-only-a", title: "Курс 16", sourceType: "group", sourceId: "group-a", order: 0 }],
      history: [],
      generatedAt: new Date(2026, 2, 10, 12, 0, 0),
    });

    expect(entry.snapshot?.lineSnapshots).toHaveLength(1);
    expect(entry.snapshot?.weeklyPlannedHours).toBe(10);
    expect(entry.snapshot?.weeklyActualHours).toBe(10);
    expect(entry.snapshot?.overallProgressPercent).toBeCloseTo(66.67, 2);
    expect(entry.snapshot?.totalActualHours).toBe(18);
    expect(formatLocalDateKey(entry.snapshot!.deadlineDate!)).toBe("2026-03-12");
    expect(entry.snapshot?.elapsedToDeadlinePercent).toBe(100);
  });

  it("uses ActualWorkLedger for Weekly calculations without changing the legacy report format", () => {
    const snapshot: ProjectSnapshot = {
      ...createSnapshot(),
      assignments: [
        {
          ...assignments[0],
          actualHours: 1 / 3600,
          actualDaily: { "2026-03-09": 1 / 3600 },
        },
        {
          ...assignments[1],
          actualHours: 1 / 3600,
          actualDaily: { "2026-03-11": 1 / 3600 },
        },
      ],
    };

    const entry = buildGeneratedWeeklyReportEntry({
      snapshot,
      period: reportingPeriods[1],
      profile: weeklyProfile,
      lineConfig: [{ id: "line-only-a", title: "Курс 16", sourceType: "group", sourceId: "group-a", order: 0 }],
      history: [],
      generatedAt: new Date(2026, 2, 15, 10, 0, 0),
    });

    expect(entry.snapshot?.weeklyActualHours).toBe(1 / 3600);
    expect(entry.snapshot?.totalActualHours).toBe(2 / 3600);
    expect(entry.snapshot?.actualLedger).toEqual({
      formulaVersion: "actual-work-ledger-v1",
      cutoverDate: "2026-07-22",
      completeness: "complete",
      asReportedTotalHours: 0,
      reportLines: {
        includedTaskCount: 1,
        excludedTaskCount: 1,
        includedFactCount: 1,
        excludedFactCount: 1,
        actualSeconds: 1,
      },
      projectTotal: {
        includedTaskCount: 2,
        excludedTaskCount: 0,
        includedFactCount: 2,
        excludedFactCount: 0,
        actualSeconds: 2,
      },
    });
    expect(entry.markdown).toContain("🗓️Время всего: 0:00 ч (факт)  \n🏄‍♂️Проджект:");
    expect(entry.markdown).not.toContain("ActualWorkLedger");
    expect(entry.markdown).not.toContain("Restated");
    expect(entry.markdown).not.toContain("As reported");
    expect(entry.markdown).not.toContain("Scope «");
  });

  it("uses the report period end date for default elapsed-to-deadline progress", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 5, 3));

    const snapshot = createSnapshot();
    const profile: WeeklyReportProfile = {
      ...weeklyProfile,
      kickoffDate: new Date(2026, 2, 9),
      deadlineDate: new Date(2026, 11, 31),
    };

    try {
      const computed = buildWeeklyComputedSnapshot({
        snapshot,
        period: reportingPeriods[1],
        profile,
        lineConfig: [],
      });

      expect(computed.elapsedToDeadlinePercent).toBe(2.02);
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not fall back to project tasks when configured report lines have no tasks", () => {
    const snapshot: ProjectSnapshot = {
      ...createSnapshot(),
      groups: [
        ...groups,
        { id: "empty-course", name: "Курс 99. Пустой курс", color: "#555555", isCollapsed: false, order: 99 },
      ],
    };

    const entry = buildGeneratedWeeklyReportEntry({
      snapshot,
      period: reportingPeriods[1],
      profile: weeklyProfile,
      lineConfig: [
        {
          id: "line-empty-course",
          title: "Курс 99",
          sourceType: "group",
          sourceId: "empty-course",
          order: 0,
        },
      ],
      history: [],
      generatedAt: new Date(2026, 2, 15, 10, 0, 0),
    });

    expect(entry.snapshot?.lineSnapshots).toHaveLength(1);
    expect(entry.snapshot?.lineSnapshots[0]).toMatchObject({
      title: "Курс 99",
      sourceLabel: "Курс 99. Пустой курс",
      progressPercent: 0,
      totalTaskCount: 0,
    });
    expect(entry.snapshot?.weeklyPlannedHours).toBe(0);
    expect(entry.snapshot?.weeklyActualHours).toBe(0);
  });

  it("omits empty narrative sections from markdown", () => {
    const entry = buildGeneratedWeeklyReportEntry({
      snapshot: createSnapshot(),
      period: reportingPeriods[1],
      profile: weeklyProfile,
      lineConfig,
      history: [],
      generatedAt: new Date(2026, 2, 15, 10, 0, 0),
    });

    const markdown = buildWeeklyMarkdown(entry.snapshot!, {
      goodNews: "🔥Курс 16 завершен",
      challenges: "",
      nextGoals: "",
      conclusions: "",
    });

    expect(markdown).toContain("Хорошие новости:");
    expect(markdown).not.toContain("С чем справляемся:");
    expect(markdown).not.toContain("Ключевые цели на будущую неделю:");
    expect(markdown).not.toContain("Выводы:");
  });

  it("builds clean report text from markdown while preserving report sections", () => {
    const entry = buildGeneratedWeeklyReportEntry({
      snapshot: createSnapshot(),
      period: reportingPeriods[1],
      profile: {
        ...weeklyProfile,
        idealConceptUrl: "https://example.com/ik",
      },
      lineConfig,
      history: [],
      generatedAt: new Date(2026, 2, 15, 10, 0, 0),
    });

    const cleanText = buildWeeklyCleanText(entry.markdown);

    expect(cleanText).toContain("09.03.2026 - 15.03.2026");
    expect(cleanText).toContain("Business Booster 6.0");
    expect(cleanText).toContain("Старт:");
    expect(cleanText).toContain("Прогресс по курсам:");
    expect(cleanText).toContain("Курс 16");
    expect(cleanText).toContain("ИК: https://example.com/ik");
    expect(cleanText).not.toContain("#####");
    expect(cleanText).not.toContain("**");
    expect(cleanText).not.toContain("🔥");
    expect(cleanText).not.toContain("🎯");
    expect(cleanText).not.toContain("▶️");
    expect(cleanText).not.toContain("🟩");
    expect(cleanText).not.toContain("⬜️");
  });
});
