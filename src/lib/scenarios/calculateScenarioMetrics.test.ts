import { describe, it, expect } from "vitest";
import type { Resource, ResourceCalendar, ResourceLoadEntry, TaskType, WorkNorm } from "@/lib/types";
import { calculateScenarioMetrics } from "@/lib/scenarios/calculateScenarioMetrics";
import { formatDateKey } from "@/lib/schedule/dates";

describe("calculateScenarioMetrics (Scenario Estimation)", () => {
  const projectStartDate = new Date(2026, 0, 5); // 2026-01-05 (Mon)

  const taskTypes: TaskType[] = [
    { id: "tt-1", name: "TaskType 1", preferredRoleIds: ["role-1"], defaultUnits: 0 },
  ];

  const workNorms: WorkNorm[] = [
    { id: "wn-1", taskTypeId: "tt-1", unitCount: 1, unitName: "unit", minutesPerUnit: 60 },
  ];

  const resources: Resource[] = [
    {
      id: "res-1",
      firstName: "A",
      lastName: "B",
      roleId: "role-1",
      color: "#000000",
      maxUnits: 40, // hours/week
      hourlyRate: 10,
      isActive: true,
    },
  ];

  const resourceLoads: ResourceLoadEntry[] = [];
  const resourceCalendars: ResourceCalendar[] = [];

  const context = {
    projectStartDate,
    groups: [{ id: "g-1" }],
    taskTypes,
    workNorms,
    resources,
    resourceLoads,
    resourceCalendars,
  };

  it("считает totalHours по нормативу: units × (minutesPerUnit/60)", () => {
    const metrics = calculateScenarioMetrics(
      [{ id: "l-1", taskTypeId: "tt-1", units: 2, assignments: [], dependencies: [] }],
      context
    );
    expect(metrics.totalHours).toBeCloseTo(2, 6);
    expect(metrics.totalCost).toBeCloseTo(20, 6);
  });

  it("считает totalHours с customHoursPerUnit как часы/ед: units × customHoursPerUnit", () => {
    const metrics = calculateScenarioMetrics(
      [{ id: "l-1", taskTypeId: "tt-1", units: 3, customHoursPerUnit: 2, assignments: [], dependencies: [] }],
      context
    );
    expect(metrics.totalHours).toBeCloseTo(6, 6);
    expect(metrics.totalCost).toBeCloseTo(60, 6);
  });

  it("учитывает hourlyRate ресурса при расчёте totalCost", () => {
    // Ресурс с hourlyRate=10, 6 часов работы = 60
    const metrics = calculateScenarioMetrics(
      [{ id: "l-1", taskTypeId: "tt-1", units: 3, customHoursPerUnit: 2, assignments: [{ resourceId: "res-1" }], dependencies: [] }],
      context
    );
    expect(metrics.totalHours).toBeCloseTo(6, 6);
    expect(metrics.totalCost).toBeCloseTo(60, 6);
  });

  it("учитывает same-day FS (lag=0): даже длинная цепочка единиц даёт 1 рабочий день прогноза", () => {
    const metrics = calculateScenarioMetrics(
      [{ id: "l-1", taskTypeId: "tt-1", units: 80, assignments: [], dependencies: [] }],
      context
    );
    expect(metrics.forecastDurationDays).toBe(1);
    const expectedFinish = projectStartDate;
    expect(formatDateKey(metrics.forecastFinish)).toBe(formatDateKey(expectedFinish));
  });

  it("учитывает загрузку из resourceLoads, но при same-day FS итоговый прогноз остаётся 1 рабочим днем", () => {
    // Используем resourceLoads для задания недельной загрузки 20 часов
    const contextWith20h = {
      ...context,
      resourceLoads: [
        { id: "rl-1", resourceId: "res-1", effectiveDate: new Date(2026, 0, 1), maxUnits: 20 }
      ],
    };
    const metrics = calculateScenarioMetrics(
      [
        {
          id: "l-1",
          taskTypeId: "tt-1",
          units: 80,
          assignments: [{ resourceId: "res-1" }],
          dependencies: [],
        },
      ],
      contextWith20h
    );
    expect(metrics.forecastDurationDays).toBe(1);
    const expectedFinish = projectStartDate;
    expect(formatDateKey(metrics.forecastFinish)).toBe(formatDateKey(expectedFinish));
  });

  it("показывает 40ч при same-day FS как 1 рабочий день (дедлайн — день старта)", () => {
    const metrics = calculateScenarioMetrics(
      [{ id: "l-1", taskTypeId: "tt-1", units: 40, assignments: [], dependencies: [] }],
      context
    );
    expect(metrics.forecastDurationDays).toBe(1);
    expect(formatDateKey(metrics.forecastFinish)).toBe(formatDateKey(projectStartDate));
    expect(metrics.forecastCalendarDurationDays).toBe(1);
  });

  it("показывает 32ч при same-day FS как 1 рабочий день (дедлайн — день старта)", () => {
    const metrics = calculateScenarioMetrics(
      [{ id: "l-1", taskTypeId: "tt-1", units: 32, assignments: [], dependencies: [] }],
      context
    );
    expect(metrics.forecastDurationDays).toBe(1);
    expect(formatDateKey(metrics.forecastFinish)).toBe(formatDateKey(projectStartDate));
    expect(metrics.forecastCalendarDurationDays).toBe(1);
  });

  it("календарная длительность при same-day FS остаётся 1 календарным днём", () => {
    const metrics = calculateScenarioMetrics(
      [{ id: "l-1", taskTypeId: "tt-1", units: 80, assignments: [], dependencies: [] }],
      context
    );
    expect(metrics.forecastDurationDays).toBe(1);
    expect(metrics.forecastCalendarDurationDays).toBe(1);
  });

  it("поддерживает произвольные названия задач (без taskTypeId) при наличии customHoursPerUnit", () => {
    // Создаем ресурс с hourlyRate=20 для теста
    const contextWithCustomRate = {
      ...context,
      resources: [
        { ...resources[0], hourlyRate: 20 },
      ],
    };
    const metrics = calculateScenarioMetrics(
      [
        {
          id: "l-1",
          taskTypeId: "",
          title: "Custom Task",
          units: 4,
          customHoursPerUnit: 1.5,
          assignments: [{ resourceId: "res-1" }],
          dependencies: [],
        },
      ],
      contextWithCustomRate
    );
    expect(metrics.totalHours).toBeCloseTo(6, 6);
    expect(metrics.totalCost).toBeCloseTo(120, 6);
  });
});
