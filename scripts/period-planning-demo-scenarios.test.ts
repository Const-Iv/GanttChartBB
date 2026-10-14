import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createCedarProject, createCedarRequest, independentPeriodCost, DEMO_AS_OF } from "../tests/fixtures/period-planning-demo/cedar.mjs";
import { buildPeriodPlanPreview } from "@/lib/period-planning/calculatePeriodPlanPreview";
import { calculatePeriodPlanScenarioSchedule } from "@/lib/period-planning/calculatePeriodPlanScenarioSchedule";
import { calculateProjectForecast } from "@/lib/period-planning/periodForecast";
import { validatePeriodPlan } from "@/lib/period-planning/validatePeriodPlan";
import { serializeSnapshot } from "@/lib/api";
import type { ProjectSnapshot } from "@/lib/types";
import type { PeriodPlanningRequest } from "@/lib/period-planning/types";

describe.each([DEMO_AS_OF, "2026-11-11"])("Cedar budget demonstration at %s", asOf => {
  it("calculates and independently checks all four states without changing source data", () => {
    const source = createCedarProject(asOf) as unknown as ProjectSnapshot;
    const before = serializeSnapshot(source);
    const results = [];
    for (const step of ["baseline", "cut", "recovery", "capacity"]) {
      const request = createCedarRequest(source, step, asOf) as PeriodPlanningRequest;
      const started = performance.now();
      const calculation = calculatePeriodPlanScenarioSchedule({ snapshot: source, request, projectId: "cedar-demo", projectRevision: 1,
        optimizationScope: process.env.CEDAR_FULL_SEARCH === "1" ? "full" : "current-only" });
      const preview = buildPeriodPlanPreview({ snapshot: source, request, projectRevision: 1, calculation });
      expect(preview.applyAllowed, JSON.stringify({ step, reason: preview.applyBlockedReason, errors: preview.blockingErrors, issues: preview.dataIssues })).toBe(true);
      const candidate = preview.application!.afterProjectState;
      const forecast = calculateProjectForecast({ source, snapshot: candidate, request });
      expect(forecast.issues).toEqual([]);
      const previousDay = new Date(new Date(`${asOf}T12:00:00Z`).getTime() - 86400000).toISOString().slice(0, 10);
      const actualCost = independentPeriodCost(source, "2026-10-07", previousDay).totalCost;
      const futureCost = independentPeriodCost(candidate, asOf, forecast.deadline!).totalCost;
      const lateServices = candidate.serviceExpenses.filter(s => s.kind === "plan" && s.date.toISOString().slice(0, 10) > forecast.deadline!)
        .reduce((sum, s) => sum + s.amount, 0);
      expect(forecast.forecastAtCompletion?.totalCost).toBe(Math.round((actualCost + futureCost + lateServices) * 100) / 100);
      expect(validatePeriodPlan({ source, candidate, request,
        activeBlockLimitPerResource: candidate.planningPolicy?.activeBlockLimitPerResource ?? 3 }).violations).toEqual([]);
      expect(candidate.assignments).toEqual(source.assignments);
      for (const row of preview.budgetDiagnostics) {
        expect(row.totalCost).not.toBeNull();
        expect(row.totalCost!).toBeLessThanOrEqual(row.budgetLimit + 0.01);
        expect(row.totalCost, `${step}/${row.startDate}`).toBe(independentPeriodCost(candidate, row.startDate, row.endDate).totalCost);
      }
      const result = { step, request, preview, forecast };
      results.push(result);
      console.log(JSON.stringify({ step, elapsedMs: Math.round(performance.now() - started), finish: forecast.deadline, cost: forecast.forecastAtCompletion?.totalCost,
        candidate: preview.optimizationCandidateId, weeks: preview.budgetDiagnostics.map(r => ({ spent: r.totalCost, limit: r.budgetLimit })) }));
    }
    expect(serializeSnapshot(source)).toEqual(before);
    if (process.env.CEDAR_EVIDENCE_DIR) {
      const target = path.resolve(process.env.CEDAR_EVIDENCE_DIR);
      if (!target.startsWith(path.resolve("tmp/period-planning-demo") + path.sep)) throw new Error("Cedar evidence must stay in its isolated directory");
      fs.mkdirSync(target, { recursive: true });
      fs.writeFileSync(path.join(target, `scenarios-${asOf}.json`), JSON.stringify({ source: before, results }, null, 2));
    }
  }, 120_000);
});
