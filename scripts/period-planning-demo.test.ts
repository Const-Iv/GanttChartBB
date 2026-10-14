import { describe, expect, it } from "vitest";
import { createCedarProject, createCedarRequest, summarizeCedar, DEMO_AS_OF, TEAM } from "../tests/fixtures/period-planning-demo/cedar.mjs";
import { calculatePeriodForecast, calculateProjectForecast } from "@/lib/period-planning/periodForecast";
import { validatePeriodPlan } from "@/lib/period-planning/validatePeriodPlan";
import { deserializeSnapshot, serializeSnapshot } from "@/lib/api";
import type { ProjectSnapshot } from "@/lib/types";
import type { PeriodPlanningRequest } from "@/lib/period-planning/types";

const fixture = () => createCedarProject(DEMO_AS_OF) as unknown as ProjectSnapshot;
const requestFor = (snapshot: ProjectSnapshot) => createCedarRequest(snapshot) as PeriodPlanningRequest;

describe("Cedar synthetic period-planning project", () => {
  it("is reproducible, uses eighteen real reporting weeks and conserves every deliverable", () => {
    const snapshot = fixture();
    expect(snapshot).toEqual(fixture());
    const summary = summarizeCedar(snapshot);
    expect(summary).toMatchObject({ start: "2026-10-07", end: "2027-02-04", weekCount: 18, taskCount: 52, totalTaskHours: 537 });
    expect(snapshot.resources.map(r => r.id)).toEqual(TEAM.map(r => r.id));
    expect(validatePeriodPlan({ source: snapshot, candidate: snapshot, request: requestFor(snapshot),
      activeBlockLimitPerResource: 3, baseline: true }).violations).toEqual([]);
    for (const task of snapshot.tasksData.filter(t => !t.isParent)) {
      const actual = snapshot.assignments.find(a => a.taskId === task.id)!.actualHours!;
      expect(actual + task.remainingHours!).toBeCloseTo(task.work!, 8);
      expect(Object.values(task.plannedDailyHours!).reduce((a, b) => a + b, 0)).toBeCloseTo(task.work!, 8);
    }
  });

  it("agrees with an independent hours-times-rate calculation in every future week", () => {
    const snapshot = fixture();
    const request = requestFor(snapshot);
    for (const mode of ["boundary", "status"] as const) for (const week of summarizeCedar(snapshot).weeks.filter(w => w.start >= DEMO_AS_OF)) {
      const forecast = calculatePeriodForecast({ source: snapshot, request: { ...request, freezeMode: mode }, startDate: week.start, endDate: week.end });
      expect(forecast.issues).toEqual([]);
      expect(forecast.forecastAtCompletion?.totalCost, week.start).toBe(week.totalCost);
    }
    expect(calculateProjectForecast({ source: snapshot, request }).forecastAtCompletion?.totalCost).toBe(33988.4);
  });

  it("preserves dated facts, remaining work, calendars and costs through API serialization", () => {
    const snapshot = fixture();
    const reloaded = deserializeSnapshot(JSON.parse(JSON.stringify(serializeSnapshot(snapshot))));
    expect(reloaded.assignments).toEqual(snapshot.assignments);
    expect(reloaded.tasksData.map(t => t.remainingHours)).toEqual(snapshot.tasksData.map(t => t.remainingHours));
    expect(calculateProjectForecast({ source: reloaded, request: requestFor(snapshot) }).forecastAtCompletion?.totalCost).toBe(33988.4);
  });
});
