import { describe, expect, it } from "vitest";

import {
  buildGeneratedWeeklyReportEntry,
  buildWeeklyArchiveMarkdown,
  buildWeeklyProfileFromEntry,
  parseLegacyWeeklyArchive,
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
    expect(entry.markdown).toContain("##### 09.03.2026 - 15.03.2026");
    expect(entry.markdown).toContain("**Business Booster 6.0**");
    expect(entry.markdown).toContain("Вехи:");
    expect(entry.markdown).toContain("Ключевые цели на будущую неделю:");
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
    expect(archive.indexOf("##### 09.03.2026 - 15.03.2026")).toBeLessThan(
      archive.indexOf("##### 02.03.2026 - 08.03.2026")
    );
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
});
