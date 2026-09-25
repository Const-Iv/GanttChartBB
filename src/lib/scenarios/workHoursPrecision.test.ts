import { describe, expect, it } from "vitest";
import workHours from "../../../backend/src/lib/taskWorkEstimate";
import { calculateResourceBasedSchedule } from "./calculateResourceBasedSchedule";
import { applyScenarioPlanningConstraints } from "./planningConstraints";
import { optimizeScenarioScheduleWithinFixedConstraints } from "./scenarioIterationOptimizer";
import type { ScenarioCatalog, ScenarioLine } from "@/lib/types";

const startDate = new Date(2026, 8, 18); // Friday; spillover must skip the weekend.
const fixture = (hours: number, capacity: number) => {
  const catalog: ScenarioCatalog = {
    roles: [], taskTypes: [{ id: "tt", name: "Work", preferredRoleIds: [], defaultUnits: 1 }], workNorms: [],
    resources: [{ id: "r", firstName: "A", lastName: "B", roleId: null, color: "#000000",
      maxUnits: capacity * 5, hourlyRate: 10, isActive: true }],
    resourceLoads: [], resourceRates: [], resourcePayments: [],
    resourceCalendars: [{ resourceId: "r", workingDays: [1, 2, 3, 4, 5], workingHoursPerDay: capacity, exceptions: [] }],
  };
  const lines: ScenarioLine[] = [{ id: "work", taskTypeId: "tt", units: 1, customHoursPerUnit: hours,
    assignments: [{ resourceId: "r" }], dependencies: [] }];
  const baseSchedule = calculateResourceBasedSchedule(lines, { projectStartDate: startDate, ...catalog });
  return { catalog, lines, baseSchedule };
};

describe.each(["resource", "budget", "compaction"] as const)("%s work precision", method => {
  it.each([
    { hours: 0.6, capacity: 0.6 - 1 / 3600 },
    { hours: 1 / 3600, capacity: 8 },
    { hours: 1e-10, capacity: 8 },
    { hours: 1e-10, capacity: 1e-11 },
    { hours: 0.6, capacity: 0.2 },
  ])("preserves $hours hours at daily capacity $capacity", ({ hours, capacity }) => {
    const { catalog, lines, baseSchedule } = fixture(hours, capacity);
    const schedule = method === "resource" ? baseSchedule : method === "budget"
      ? applyScenarioPlanningConstraints({ lines, catalog, baseSchedule, startDate,
        planningConstraint: { mode: "cycle_budget", cycleBudget: 1000, includeServices: false },
        reportingPeriods: [], serviceExpenses: [] })
      : optimizeScenarioScheduleWithinFixedConstraints({
        // A correct but late slot forces the compactor to allocate from scratch.
        schedule: calculateResourceBasedSchedule(lines, { ...catalog, projectStartDate: new Date(2026, 10, 2) }),
        lines, catalog, startDate, planningContext: { reportingPeriods: [], serviceExpenses: [] }, unfixableErrorCount: 0,
      }).schedule;
    const slot = schedule.slots[0];
    expect(slot).toBeDefined();
    expect(slot.startDate).toBe("2026-09-18");
    expect(workHours.sameHours(workHours.sumWorkHours(Object.values(slot.hoursPerDay)), hours)).toBe(true);
    for (const [day, amount] of Object.entries(slot.hoursPerDay)) {
      expect(amount).toBeGreaterThan(0);
      expect(amount <= capacity || workHours.sameHours(amount, capacity)).toBe(true);
      expect(["2026-09-19", "2026-09-20"]).not.toContain(day);
    }
    if (hours === 0.6 && capacity < 0.6 && capacity > 0.5) {
      expect(slot.endDate).toBe("2026-09-21");
      expect(slot.hoursPerDay["2026-09-21"]).toBeCloseTo(1 / 3600, 12);
    }
    if (capacity === 0.2) expect(slot.endDate).toBe("2026-09-22");
  });
});

it("carries the last second into the next budget cycle without exceeding its limit", () => {
  const { catalog, lines, baseSchedule } = fixture(0.6, 8);
  const limit = (0.6 - 1 / 3600) * 10;
  const schedule = applyScenarioPlanningConstraints({ lines, catalog, baseSchedule, startDate,
    planningConstraint: { mode: "cycle_budget", cycleBudget: limit, includeServices: false },
    reportingPeriods: [], serviceExpenses: [] });
  const slot = schedule.slots[0];
  expect(workHours.sameHours(workHours.sumWorkHours(Object.values(slot.hoursPerDay)), 0.6)).toBe(true);
  expect(slot.endDate > slot.startDate).toBe(true);
  expect(slot.hoursPerDay[slot.endDate]).toBeCloseTo(1 / 3600, 12);
  for (const cycle of schedule.cycleBudgetDiagnostics ?? []) {
    expect(cycle.laborCost <= limit || workHours.sameHours(cycle.laborCost, limit)).toBe(true);
  }
});
