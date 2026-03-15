import { describe, expect, it } from "vitest";

import {
  buildBudgetImportPreview,
  buildBudgetImportResult,
} from "@/lib/import/budgetImportPlanner";
import type { Resource, Role } from "@/lib/types";

const roles: Role[] = [
  {
    id: "role-dev",
    name: "Developer",
    color: "#2563EB",
  },
];

const resources: Resource[] = [
  {
    id: "res-1",
    firstName: "Наталья",
    lastName: "Лаврик",
    nickname: "Nataliya Lavryk",
    roleId: "role-dev",
    color: "#E5E7EB",
    maxUnits: 40,
    hourlyRate: 25,
    isActive: true,
  },
];

const parseDateKey = (value: string) => {
  const [year, month, day] = value.split("-").map((part) => Number.parseInt(part, 10));
  return new Date(year, (month || 1) - 1, day || 1);
};

const buildTaskScheduleFromDates = (dateKeys: string[]) => {
  const sorted = dateKeys.slice().sort();
  const startDate = parseDateKey(sorted[0]);
  const endDate = parseDateKey(sorted[sorted.length - 1]);
  return {
    startDate,
    duration: Math.max(sorted.length, 1),
    breakDates: [],
    actualStart: startDate,
    actualFinish: endDate,
  };
};

const mergeManualWorkingDatesFromDateKeys = (
  existing: string[] | undefined,
  dateKeys: string[],
) => Array.from(new Set([...(existing ?? []), ...dateKeys])).sort();

describe("budgetImportPlanner", () => {
  it("автоматически маппит переставленные budget-колонки и различает labor/service строки", () => {
    const csvText = [
      "Сотрудник,Время,Rate,Задача,Дата,Role,Cost",
      "Наталья Лаврик,2:30,25,Подготовка ТЗ,2026-03-10,Developer,62.5",
      "Ahrefs,,120,,2026-03-10,SEO,120",
    ].join("\n");

    const preview = buildBudgetImportPreview({
      csvText,
      fileName: "budget.csv",
      resources,
      roles,
      serviceRoleKeys: ["SEO"],
    });

    expect(preview.hasBlockingColumnIssues).toBe(false);
    expect(preview.rowsCount).toBe(1);
    expect(preview.totalHours).toBe(2.5);
    expect(preview.entries).toHaveLength(1);
    expect(preview.entries[0].taskName).toBe("Подготовка ТЗ");
    expect(preview.entries[0].dateHours["2026-03-10"]).toBe(2.5);
    expect(preview.serviceEntries).toHaveLength(1);
    expect(preview.serviceEntries[0].name).toBe("Ahrefs");
    expect(preview.serviceEntries[0].amount).toBe(120);
    expect(preview.people).toHaveLength(1);
    expect(preview.people[0].matchedResourceId).toBe("res-1");
    expect(preview.columnResolutions.find((item) => item.role === "date")?.index).toBe(4);
    expect(preview.columnResolutions.find((item) => item.role === "task")?.index).toBe(3);
    expect(preview.columnResolutions.find((item) => item.role === "user")?.index).toBe(0);
    expect(preview.columnResolutions.find((item) => item.role === "hours")?.index).toBe(1);
    expect(preview.columnResolutions.find((item) => item.role === "rate")?.index).toBe(2);
    expect(preview.columnResolutions.find((item) => item.role === "amount")?.index).toBe(6);
  });

  it("блокирует headerless budget CSV до явного override и снимает блокировку после подтверждения", () => {
    const csvText = "2026-03-10,Подготовка ТЗ,Наталья Лаврик,Developer,2:00,25,50";

    const preview = buildBudgetImportPreview({
      csvText,
      fileName: "budget-no-header.csv",
      resources,
      roles,
      serviceRoleKeys: ["SEO"],
    });

    expect(preview.hasBlockingColumnIssues).toBe(true);
    const confirmedPreview = buildBudgetImportPreview({
      csvText,
      fileName: "budget-no-header.csv",
      resources,
      roles,
      serviceRoleKeys: ["SEO"],
      columnOverrides: {
        date: 0,
        task: 1,
        user: 2,
        role: 3,
        hours: 4,
        rate: 5,
        amount: 6,
      },
    });

    expect(confirmedPreview.hasBlockingColumnIssues).toBe(false);
    expect(confirmedPreview.entries).toHaveLength(1);
    expect(confirmedPreview.entries[0].totalHours).toBe(2);
  });

  it("строит результат импорта через shared planner и использует group-map из tech works CSV", () => {
    const preview = buildBudgetImportPreview({
      csvText: [
        "Сотрудник,Время,Rate,Задача,Дата,Role,Cost",
        "Наталья Лаврик,2:30,25,Подготовка ТЗ,2026-03-10,Developer,62.5",
        "Ahrefs,,120,,2026-03-10,SEO,120",
      ].join("\n"),
      fileName: "budget.csv",
      resources,
      roles,
      serviceRoleKeys: ["SEO"],
    });

    const result = buildBudgetImportResult({
      preview: {
        ...preview,
        people: preview.people.map((person) => ({
          ...person,
          matchedResourceId: "res-1",
          roleId: "role-dev",
        })),
      },
      resources,
      roles,
      techWorksCsv: [
        "Группа,Задача",
        "Курс 2,Подготовка ТЗ",
      ].join("\n"),
      getMappedGroupName: () => "Budget Imported",
      hoursPerDay: 8,
      budgetImportGroupName: "Budget Imported",
      buildTaskScheduleFromDates,
      mergeManualWorkingDatesFromDateKeys,
    });

    expect(result.tasksNext).toHaveLength(1);
    expect(result.tasksNext[0].name).toBe("Подготовка ТЗ");
    expect(result.assignmentsNext).toHaveLength(1);
    expect(result.assignmentsNext[0].actualDaily).toEqual({ "2026-03-10": 2.5 });
    expect(result.serviceExpensesNext).toHaveLength(1);
    expect(result.serviceExpensesNext[0].name).toBe("Ahrefs");

    const taskGroup = result.groupsNext.find((group) => group.id === result.tasksNext[0].groupId);
    expect(taskGroup?.name).toBe("Курс 2");
    expect(result.resourcesNext).toHaveLength(1);
    expect(result.resourcesNext[0].id).toBe("res-1");
  });
});
