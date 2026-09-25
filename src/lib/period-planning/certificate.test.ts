import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { createPeriodPlanCertificate } from "./certificate";
import { serializeSnapshot, deserializeSnapshot } from "@/lib/api";
import { buildSemanticHash, stableSerialize } from "@/lib/planning-optimization/stableHash";
import type { ProjectSnapshot } from "@/lib/types";
import type { PeriodPlanningRequest } from "./types";
import { calculateProjectForecast } from "./periodForecast";

const source = (): ProjectSnapshot => ({
  projectName: "QA", projectStartDate: new Date("2026-09-01T00:00:00Z"),
  tasksData: [{ id: "work", name: "Work", startDate: new Date("2026-09-02T00:00:00Z"), duration: 1,
    work: 4, plannedDailyHours: { "2026-09-02": 4 }, dependencies: [], assignedResources: ["resource"],
    status: "todo", progress: 0, isParent: false, isCollapsed: false, parentId: null, level: 0, order: 1, groupId: "group" }],
  assignments: [{ taskId: "work", resourceId: "resource", units: 100, actualHours: 0 }],
  resources: [{ id: "resource", firstName: "QA", lastName: "Worker", roleId: null, color: "#000", maxUnits: 40, hourlyRate: 10, isActive: true }],
  planningPolicy: { activeBlockLimitPerResource: 1, deadlineBufferMode: "none", deadlineBufferValue: 0, source: "period_replan", sourceScenarioId: null },
  groups: [], roles: [], taskTypes: [], workNorms: [], epicTemplates: [], resourceCalendars: [],
  resourceRates: [], resourceLoads: [], resourcePayments: [], serviceExpenses: [], reportingPeriods: [],
  weeklyProfile: null, weeklyReportHistory: [], weeklyReportLineConfig: [],
});
const request: PeriodPlanningRequest = { kind: "week",
  range: { kind: "week", id: "week", label: "Week", startDate: "2026-09-02", endDate: "2026-09-08" },
  freezeMode: "status", freezeBoundary: "2026-09-02", budgetRows: [], availabilityDrafts: [] };

describe("period certificate transport", () => {
  it("keeps fractional assignment cost stable when storage reorders otherwise identical assignments", () => {
    const before = source();
    before.resources[0].hourlyRate = 10000;
    before.resources.push({ ...before.resources[0], id: "resource-z", hourlyRate: 0 });
    before.tasksData[0].work = 0.0001;
    before.tasksData[0].plannedDailyHours = { "2026-09-02": 0.0001 };
    before.tasksData[0].assignedResources = ["resource", "resource-z"];
    before.assignments.push({ ...before.assignments[0], resourceId: "resource-z" });
    const reordered = { ...before, assignments: [...before.assignments].reverse() };
    const cost = (snapshot: ProjectSnapshot) => calculateProjectForecast({ source: snapshot, request }).forecastAtCompletion?.totalCost;
    expect(cost(before)).toBe(0.5);
    expect(cost(reordered)).toBe(cost(before));
    const input = { source: before, candidate: before, request, activeBlockLimitPerResource: 1, projectRevision: 1 };
    expect(createPeriodPlanCertificate(input)).toEqual(createPeriodPlanCertificate({ ...input, source: reordered, candidate: reordered }));
  });

  it.each(["resourceRates", "resourceLoads", "administrativeWorkloadNorms"] as const)(
    "blocks ambiguous same-day %s before transport can change the effective entry", field => {
      const before = source();
      const dates = [new Date("2026-09-01T18:00:00Z"), new Date("2026-09-01T06:00:00Z")];
      if (field === "resourceRates") before.resourceRates = dates.map((effectiveDate, index) => ({ id: `rate-${index}`, resourceId: "resource", effectiveDate, hourlyRate: index ? 20 : 100 }));
      if (field === "resourceLoads") before.resourceLoads = dates.map((effectiveDate, index) => ({ id: `load-${index}`, resourceId: "resource", effectiveDate, maxUnits: index ? 20 : 40 }));
      if (field === "administrativeWorkloadNorms") before.administrativeWorkloadNorms = dates.map((effectiveDate, index) => ({ id: `norm-${index}`, resourceId: "resource", effectiveDate,
        mode: "hours", fixedWeeklyHours: index ? 0 : 5, capacityPercent: 0, dailyHoursPerWorkingDay: 0, weeklyCategoryHours: 0, otherWeeklyHours: 0 }));
      const input = { source: before, candidate: before, request, activeBlockLimitPerResource: 1, projectRevision: 1 };
      const validation = createPeriodPlanCertificate(input).validation;
      expect(validation.valid).toBe(false);
      expect(validation.violations).toContainEqual(expect.objectContaining({ code: "duplicate_effective_resource_day", resourceId: "resource", date: "2026-09-01" }));
      const transmitted = deserializeSnapshot(serializeSnapshot(before));
      expect(createPeriodPlanCertificate({ ...input, source: transmitted, candidate: transmitted }).validation.valid).toBe(false);
    });
  it("uses standard SHA-256 for stable serialized UTF-8 input", () => {
    for (const value of [{ b: 2, a: "Проверка 🔒" }, [], "", { hours: 0.0001 }]) {
      expect(buildSemanticHash(value)).toBe(`sha256:${createHash("sha256").update(stableSerialize(value)).digest("hex")}`);
    }
  });

  it("keeps its identity through the actual API serializer and reload", () => {
    const before = source();
    const candidate = structuredClone(before);
    candidate.tasksData[0].startDate = new Date("2026-09-03T00:00:00Z");
    candidate.tasksData[0].plannedDailyHours = { "2026-09-03": 4 };
    const input = { source: before, candidate, request, activeBlockLimitPerResource: 1, projectRevision: 7 };
    const certificate = createPeriodPlanCertificate(input);
    expect(certificate.validation.valid).toBe(true);
    const require = createRequire(import.meta.url);
    const { assertPeriodPlanCertificate } = require("../../../backend/src/lib/periodPlanCertificate");
    const transmitted = JSON.parse(JSON.stringify({ ...input, source: serializeSnapshot(before), candidate: serializeSnapshot(candidate), certificate }));
    expect(assertPeriodPlanCertificate(transmitted)).toEqual(certificate);
    expect(createPeriodPlanCertificate({ ...input, source: deserializeSnapshot(transmitted.source), candidate: deserializeSnapshot(transmitted.candidate) }))
      .toEqual(certificate);
  });
});
