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
    { id: "wn-1", taskTypeId: "tt-1", unitLabel: "unit", minutesPerUnit: 60 },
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

  it("считает totalHours с hoursOverride как часы/ед: units × hoursOverride", () => {
    const metrics = calculateScenarioMetrics(
      [{ id: "l-1", taskTypeId: "tt-1", units: 3, hoursOverride: 2, assignments: [], dependencies: [] }],
      context
    );
    expect(metrics.totalHours).toBeCloseTo(6, 6);
    expect(metrics.totalCost).toBeCloseTo(60, 6);
  });

  it("учитывает rateOverride при расчёте totalCost", () => {
    const metrics = calculateScenarioMetrics(
      [{ id: "l-1", taskTypeId: "tt-1", units: 3, hoursOverride: 2, rateOverride: 15, assignments: [], dependencies: [] }],
      context
    );
    expect(metrics.totalHours).toBeCloseTo(6, 6);
    expect(metrics.totalCost).toBeCloseTo(90, 6);
  });

  it("использует недельную загрузку (maxUnits) для прогноза финиша: 80ч при 40ч/нед = 10 рабочих дней", () => {
    const metrics = calculateScenarioMetrics(
      [{ id: "l-1", taskTypeId: "tt-1", units: 80, assignments: [], dependencies: [] }],
      context
    );
    const expectedFinish = shiftWorkingDays(projectStartDate, 10);
    expect(formatDateKey(metrics.forecastFinish)).toBe(formatDateKey(expectedFinish));
  });

  it("учитывает загрузку в часах (loadHours): 80ч при 20ч/нед = 20 рабочих дней", () => {
    const metrics = calculateScenarioMetrics(
      [
        {
          id: "l-1",
          taskTypeId: "tt-1",
          units: 80,
          assignments: [{ resourceId: "res-1", loadHours: 20 }],
          dependencies: [],
        },
      ],
      context
    );
    const expectedFinish = shiftWorkingDays(projectStartDate, 20);
    expect(formatDateKey(metrics.forecastFinish)).toBe(formatDateKey(expectedFinish));
  });

  it("поддерживает произвольные названия задач (без taskTypeId) при наличии hoursOverride", () => {
    const metrics = calculateScenarioMetrics(
      [
        {
          id: "l-1",
          taskTypeId: "",
          title: "Custom Task",
          units: 4,
          hoursOverride: 1.5,
          rateOverride: 20,
          assignments: [],
          dependencies: [],
        },
      ],
      context
    );
    expect(metrics.totalHours).toBeCloseTo(6, 6);
    expect(metrics.totalCost).toBeCloseTo(120, 6);
  });
});

