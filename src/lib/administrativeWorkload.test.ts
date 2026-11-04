import { describe, expect, it } from "vitest";

import {
  buildAdministrativeFactId,
  buildAdministrativeWorkloadAnalytics,
  mergeAdministrativeWorkloadFact,
  normalizeAdministrativeWeeklyHours,
  resolveAdministrativeHoursForDate,
  resolveAdministrativeWorkloadNorm,
} from "@/lib/administrativeWorkload";
import type {
  AdministrativeWorkloadNorm,
  ProjectSnapshot,
} from "@/lib/types";

const date = (value: string) => new Date(`${value}T00:00:00`);

const createNorm = (
  overrides: Partial<AdministrativeWorkloadNorm> = {},
): AdministrativeWorkloadNorm => ({
  id: "norm-1",
  resourceId: "res-1",
  effectiveDate: date("2026-08-01"),
  mode: "percent",
  capacityPercent: 10,
  fixedWeeklyHours: 0,
  dailyHoursPerWorkingDay: 0,
  weeklyCategoryHours: 0,
  otherWeeklyHours: 0,
  ...overrides,
});

const createSnapshot = (): ProjectSnapshot => ({
  tasksData: [],
  groups: [],
  roles: [],
  taskTypes: [],
  workNorms: [],
  epicTemplates: [],
  resources: [{
    id: "res-1",
    firstName: "Анна",
    lastName: "Иванова",
    roleId: null,
    color: "#111111",
    maxUnits: 40,
    hourlyRate: 1000,
    isActive: true,
  }],
  resourceRates: [],
  resourceLoads: [],
  resourcePayments: [],
  serviceExpenses: [],
  assignments: [],
  resourceCalendars: [{
    resourceId: "res-1",
    workingDays: [1, 2, 3, 4, 5],
    workingHoursPerDay: 8,
    exceptions: [],
  }],
  reportingPeriods: [],
  weeklyProfile: null,
  weeklyReportHistory: [],
  weeklyReportLineConfig: [],
  administrativeWorkloadNorms: [createNorm()],
  administrativeWorkloadFacts: [],
  projectStartDate: date("2026-08-01"),
  projectName: "Admin workload",
});

describe("administrativeWorkload", () => {
  it.each([
    { endDate: "2026-12-30", hours: 16.8, cost: 420 },
    { endDate: "2026-11-03", hours: 0.4, cost: 10 },
  ])("counts project administration inclusively through $endDate without changing the snapshot", ({ endDate, hours, cost }) => {
    const snapshot = createSnapshot();
    snapshot.resources[0].hourlyRate = 25;
    snapshot.administrativeWorkloadNorms = [createNorm({ mode: "hours", fixedWeeklyHours: 2 })];
    const before = structuredClone(snapshot);

    const result = buildAdministrativeWorkloadAnalytics({
      snapshot,
      startDate: date("2026-11-03"),
      endDate: date(endDate),
    });

    expect(result.plannedHours).toBe(hours);
    expect(result.plannedCost).toBe(cost);
    expect(snapshot).toEqual(before);
  });

  it("normalizes all three modes into weekly category hours", () => {
    expect(normalizeAdministrativeWeeklyHours(createNorm(), 40)).toEqual({
      daily: 0,
      weekly: 0,
      other: 4,
    });
    expect(normalizeAdministrativeWeeklyHours(createNorm({ mode: "hours", fixedWeeklyHours: 3 }), 40)).toEqual({
      daily: 0,
      weekly: 0,
      other: 3,
    });
    expect(normalizeAdministrativeWeeklyHours(createNorm({
      mode: "detailed",
      dailyHoursPerWorkingDay: 0.5,
      weeklyCategoryHours: 1,
      otherWeeklyHours: 1.5,
    }), 40)).toEqual({ daily: 2.5, weekly: 1, other: 1.5 });
  });

  it("selects the latest effective norm without rewriting prior dates", () => {
    const norms = [
      createNorm(),
      createNorm({ id: "norm-2", effectiveDate: date("2026-08-15"), capacityPercent: 20 }),
    ];
    expect(resolveAdministrativeWorkloadNorm(norms, "res-1", date("2026-08-14"))?.id).toBe("norm-1");
    expect(resolveAdministrativeWorkloadNorm(norms, "res-1", date("2026-08-15"))?.id).toBe("norm-2");
  });

  it("subtracts only working-day admin hours and honors effective project capacity", () => {
    const snapshot = createSnapshot();
    snapshot.resourceLoads = [{
      id: "load-1",
      resourceId: "res-1",
      effectiveDate: date("2026-08-03"),
      maxUnits: 30,
    }];
    const context = {
      resources: snapshot.resources,
      resourceLoads: snapshot.resourceLoads,
      resourceCalendars: snapshot.resourceCalendars,
      administrativeWorkloadNorms: snapshot.administrativeWorkloadNorms ?? [],
    };
    expect(resolveAdministrativeHoursForDate("res-1", date("2026-08-03"), context)).toBe(0.6);
    expect(resolveAdministrativeHoursForDate("res-1", date("2026-08-08"), context)).toBe(0);
  });

  it("builds period plan/fact hours and budget with employee category breakdown", () => {
    const snapshot = createSnapshot();
    snapshot.administrativeWorkloadFacts = [{
      id: buildAdministrativeFactId("res-1", "2026-08-03", "daily"),
      resourceId: "res-1",
      date: date("2026-08-03"),
      category: "daily",
      hours: 1.5,
    }];
    const analytics = buildAdministrativeWorkloadAnalytics({
      snapshot,
      startDate: date("2026-08-03"),
      endDate: date("2026-08-07"),
    });
    expect(analytics).toMatchObject({
      plannedHours: 4,
      actualHours: 1.5,
      varianceHours: -2.5,
      plannedCost: 4000,
      actualCost: 1500,
      varianceCost: -2500,
    });
    expect(analytics.resources[0]?.categories.daily.actualHours).toBe(1.5);
    expect(analytics.resources[0]?.categories.other.plannedHours).toBe(4);
  });

  it("returns empty analytics when resources exist but admin norms and facts are absent", () => {
    const snapshot = createSnapshot();
    snapshot.administrativeWorkloadNorms = [];
    snapshot.administrativeWorkloadFacts = [];
    snapshot.resourceRates = [{
      id: "rate-1",
      resourceId: "res-1",
      effectiveDate: date("2026-08-01"),
      hourlyRate: 2000,
    }];

    expect(buildAdministrativeWorkloadAnalytics({
      snapshot,
      startDate: date("2026-08-03"),
      endDate: date("2026-08-07"),
    })).toEqual({
      plannedHours: 0,
      actualHours: 0,
      varianceHours: 0,
      plannedCost: 0,
      actualCost: 0,
      varianceCost: 0,
      resources: [],
    });
  });

  it("merges facts idempotently by Time Doctor source row", () => {
    const id = buildAdministrativeFactId("res-1", "2026-08-03", "daily");
    const incoming = {
      id,
      resourceId: "res-1",
      date: date("2026-08-03"),
      category: "daily" as const,
      hours: 1,
      provenance: [{
        source: "time-doctor" as const,
        sourceFileName: "td.csv",
        sourceHash: "hash",
        batchId: "batch",
        sourceRowId: "row-1",
        importedAt: "2026-08-18T00:00:00.000Z",
        operation: "append" as const,
        seconds: 3600,
      }],
    };
    const first = mergeAdministrativeWorkloadFact([], incoming);
    const second = mergeAdministrativeWorkloadFact(first, incoming);
    expect(second[0]?.hours).toBe(1);
    expect(second[0]?.provenance).toHaveLength(1);
  });
});
