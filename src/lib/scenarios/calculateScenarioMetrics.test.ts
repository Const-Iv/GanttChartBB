import { describe, it, expect } from "vitest";
import type { Resource, ResourceCalendar, ResourceLoadEntry, TaskType, WorkNorm } from "@/lib/types";
import { calculateScenarioMetrics } from "@/lib/scenarios/calculateScenarioMetrics";
import { formatDateKey, shiftWorkingDays } from "@/lib/schedule/dates";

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

  it("считает totalHours по нормативу: units × (unitCount × minutesPerUnit/60)", () => {
    const metrics = calculateScenarioMetrics(
      [{ id: "l-1", taskTypeId: "tt-1", units: 2, assignments: [], dependencies: [] }],
      context
    );
    expect(metrics.totalHours).toBeCloseTo(2, 6);
    expect(metrics.totalCost).toBeCloseTo(20, 6);
  });

  it("учитывает unitCount норматива: 5 задач × (10 × 2 мин / 60) = 1.666ч", () => {
    const contextWithUnitCountNorm = {
      ...context,
      workNorms: [
        { id: "wn-1", taskTypeId: "tt-1", unitCount: 10, unitName: "мин видео", minutesPerUnit: 2 },
      ],
    };
    const metrics = calculateScenarioMetrics(
      [{ id: "l-1", taskTypeId: "tt-1", units: 5, assignments: [{ resourceId: "res-1" }], dependencies: [] }],
      contextWithUnitCountNorm
    );
    expect(metrics.totalHours).toBeCloseTo(1.6666667, 6);
    expect(metrics.totalCost).toBeCloseTo(16.6666667, 6);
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

  it("использует недельную загрузку (maxUnits) для прогноза финиша: 80ч при 40ч/нед = 10 рабочих дней", () => {
    const metrics = calculateScenarioMetrics(
      [{ id: "l-1", taskTypeId: "tt-1", units: 80, assignments: [], dependencies: [] }],
      context
    );
    expect(metrics.forecastDurationDays).toBe(10);
    const expectedFinish = shiftWorkingDays(projectStartDate, 9);
    expect(formatDateKey(metrics.forecastFinish)).toBe(formatDateKey(expectedFinish));
  });

  it("учитывает загрузку из resourceLoads: 80ч при 20ч/нед = 20 рабочих дней", () => {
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
    expect(metrics.forecastDurationDays).toBe(20);
    const expectedFinish = shiftWorkingDays(projectStartDate, 19);
    expect(formatDateKey(metrics.forecastFinish)).toBe(formatDateKey(expectedFinish));
  });

  it("показывает 40ч при 40ч/нед как 5 рабочих дней (дедлайн — пятница)", () => {
    const metrics = calculateScenarioMetrics(
      [{ id: "l-1", taskTypeId: "tt-1", units: 40, assignments: [], dependencies: [] }],
      context
    );
    expect(metrics.forecastDurationDays).toBe(5);
    expect(formatDateKey(metrics.forecastFinish)).toBe(formatDateKey(shiftWorkingDays(projectStartDate, 4)));
    expect(metrics.forecastCalendarDurationDays).toBe(5);
  });

  it("показывает 32ч при 40ч/нед как 4 рабочих дня (дедлайн — четверг)", () => {
    const metrics = calculateScenarioMetrics(
      [{ id: "l-1", taskTypeId: "tt-1", units: 32, assignments: [], dependencies: [] }],
      context
    );
    expect(metrics.forecastDurationDays).toBe(4);
    expect(formatDateKey(metrics.forecastFinish)).toBe(formatDateKey(shiftWorkingDays(projectStartDate, 3)));
    expect(metrics.forecastCalendarDurationDays).toBe(4);
  });

  it("календарная длительность учитывает выходные (10 рабочих дней от Пн = 12 календарных)", () => {
    const metrics = calculateScenarioMetrics(
      [{ id: "l-1", taskTypeId: "tt-1", units: 80, assignments: [], dependencies: [] }],
      context
    );
    expect(metrics.forecastDurationDays).toBe(10);
    expect(metrics.forecastCalendarDurationDays).toBe(12);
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
