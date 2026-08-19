import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";

const require = createRequire(import.meta.url);
const golden = JSON.parse(
  fs.readFileSync(new URL("../fixtures/pm-kpi-golden.json", import.meta.url), "utf8")
);
const {
  buildActualCostBreakdown,
  buildPmKpi,
  buildPmKpiFromSnapshots,
  buildPmPlanManifest,
  buildPlannedCostBreakdown,
} = require("../../src/pmKpi");
const { getHourlyRateDetailsForDate } = require("../../src/periodPlans");

describe("PM KPI canonical calculator", () => {
  it("keeps task-count, weighted progress and project-wide cost as separate metrics", () => {
    const result = buildPmKpi({
      plan: golden.plan,
      actual: golden.actual,
    });

    assert.equal(result.tasks.plan, golden.expected.plannedTaskCount);
    assert.equal(result.tasks.fact, golden.expected.actualTaskCount);
    assert.equal(result.taskCompletionPercent.fact, golden.expected.taskCompletionPercent);
    assert.equal(result.weightedProgressPercent, golden.expected.weightedProgressPercent);
    assert.equal(result.costPerProgressPercent.plan, golden.expected.plannedCostPerPercent);
    assert.equal(result.costPerProgressPercent.fact, golden.expected.actualCostPerPercent);
    assert.deepEqual(result.tasks.unplannedActualTaskIds, golden.expected.unplannedActualTaskIds);
  });

  it("returns an undefined percentage when the approved task plan is zero", () => {
    const result = buildPmKpi({
      plan: { tasks: [], plannedLaborCost: 0, plannedServiceCost: 0 },
      actual: { completedTaskIds: ["extra"], laborCost: 0, serviceCost: 0 },
    });

    assert.equal(result.tasks.plan, 0);
    assert.equal(result.tasks.fact, 1);
    assert.equal(result.taskCompletionPercent.fact, null);
    assert.equal(result.costPerProgressPercent.fact, null);
  });

  it("prices one earned percent from labor plus services", () => {
    const result = buildPmKpi({
      plan: {
        tasks: [{ id: "task", progress: 1, plannedHours: 10000 }],
        plannedLaborCost: 4500,
        plannedServiceCost: 500,
      },
      actual: { completedTaskIds: [], laborCost: 42, serviceCost: 3 },
    });

    assert.equal(result.weightedProgressPercent, 1);
    assert.equal(result.costPerProgressPercent.plan, 50);
    assert.equal(result.costPerProgressPercent.fact, 45);
  });

  it("prices a reporting period from period costs and earned planned hours", () => {
    const planSnapshot = {
      projectStartDate: "2026-01-01T00:00:00.000Z",
      groups: [],
      workNorms: [],
      resources: [{ id: "r1", firstName: "Анна", lastName: "Петрова", hourlyRate: 10 }],
      resourceRates: [],
      serviceExpenses: [],
      tasksData: [
        {
          id: "t1",
          name: "Задача периода",
          startDate: "2026-01-15T00:00:00.000Z",
          duration: 1,
          work: 100,
          progress: 0,
          status: "todo",
          plannedDailyHours: { "2026-01-15": 100 },
          assignedResources: ["r1"],
        },
        {
          id: "t2",
          name: "Остальной проект",
          startDate: "2026-02-15T00:00:00.000Z",
          duration: 1,
          work: 900,
          progress: 0,
          status: "todo",
          plannedDailyHours: { "2026-02-15": 900 },
          assignedResources: ["r1"],
        },
      ],
      assignments: [
        { taskId: "t1", resourceId: "r1", units: 100, actualHours: 0 },
        { taskId: "t2", resourceId: "r1", units: 100, actualHours: 0 },
      ],
    };
    const currentSnapshot = {
      ...planSnapshot,
      tasksData: planSnapshot.tasksData.map((task) => task.id === "t1"
        ? { ...task, progress: 100, status: "done", actualFinish: "2026-01-15T18:00:00.000Z" }
        : task),
      assignments: [
        { taskId: "t1", resourceId: "r1", units: 100, actualHours: 4, actualDaily: { "2026-01-15": 4 } },
        { taskId: "t2", resourceId: "r1", units: 100, actualHours: 0 },
      ],
    };
    const projectManifest = {
      tasks: [
        { id: "t1", plannedHours: 100 },
        { id: "t2", plannedHours: 900 },
      ],
    };
    const taskManifest = { tasks: [{ id: "t1", plannedHours: 100 }] };

    const result = buildPmKpiFromSnapshots({
      projectPlanManifest: projectManifest,
      taskPlanManifest: taskManifest,
      projectPlanSnapshot: planSnapshot,
      taskPlanSnapshot: planSnapshot,
      currentSnapshot,
      completedTaskIds: ["t1"],
      approvedTaskIds: new Set(),
      scopeKind: "cycle",
      scopeKey: "cycle-jan",
      rangeStart: "2026-01-01T00:00:00.000Z",
      rangeEnd: "2026-01-31T23:59:59.999Z",
      cutoff: "2026-01-31T23:59:59.999Z",
    });
    const plannedKpi = buildPlannedCostBreakdown(planSnapshot, {
      scopeKind: "cycle",
      scopeKey: "cycle-jan",
      rangeStart: "2026-01-01T00:00:00.000Z",
      rangeEnd: "2026-01-31T23:59:59.999Z",
      totalProjectPlannedHours: 1000,
    });

    assert.equal(result.progress.plan, plannedKpi.progressDelta);
    assert.equal(result.progress.plan, 10);
    assert.equal(result.progress.fact, 10);
    assert.equal(result.costBreakdown.plan.totalCost, plannedKpi.totalCost);
    assert.equal(result.costPerProgressPercent.plan, plannedKpi.costPerProgressPercent);
    assert.equal(result.costPerProgressPercent.plan, 100);
    assert.equal(result.costPerProgressPercent.fact, 4);
    assert.equal(result.costBreakdown.fact.laborHours, 4);
    assert.equal(result.costBreakdown.fact.laborCost, 40);
    assert.equal(result.progress.attributionMethod, "completion_events");
  });

  it("uses completed baseline work instead of current partial progress or spent hours", () => {
    const baseline = {
      projectStartDate: "2026-01-01T12:00:00.000Z",
      groups: [], workNorms: [], resources: [], resourceRates: [], serviceExpenses: [], assignments: [],
      tasksData: [
        { id: "partial", name: "Partial", work: 100, progress: 0, isParent: false },
        { id: "done", name: "Done", work: 900, progress: 0, isParent: false },
      ],
    };
    const current = {
      ...baseline,
      tasksData: [
        { ...baseline.tasksData[0], progress: 50, status: "in-progress" },
        { ...baseline.tasksData[1], progress: 100, status: "done" },
      ],
      assignments: [{ taskId: "partial", resourceId: "r1", actualHours: 800, actualDaily: { "2026-01-10": 800 } }],
    };
    const manifest = { tasks: [{ id: "partial", plannedHours: 100 }, { id: "done", plannedHours: 900 }] };

    const result = buildPmKpiFromSnapshots({
      projectPlanManifest: manifest,
      taskPlanManifest: manifest,
      projectPlanSnapshot: baseline,
      taskPlanSnapshot: baseline,
      currentSnapshot: current,
      completedTaskIds: ["done"],
      approvedTaskIds: new Set(),
      scopeKind: "project",
      scopeKey: "project",
      cutoff: "2026-01-31T23:59:59.999Z",
      historicalFactAvailable: true,
    });

    assert.equal(result.progress.fact, 90);
    assert.equal(result.progress.earnedPlannedHours, 900);
    assert.equal(result.progress.attributionMethod, "completion_events");
  });

  it("returns unavailable historical progress when a legacy period has no completion history", () => {
    const baseline = {
      projectStartDate: "2026-01-01T12:00:00.000Z",
      groups: [], workNorms: [], resources: [], resourceRates: [], serviceExpenses: [], assignments: [],
      tasksData: [{ id: "legacy", name: "Legacy", work: 100, progress: 0, isParent: false }],
    };
    const current = {
      ...baseline,
      tasksData: [{ ...baseline.tasksData[0], progress: 100, status: "done" }],
      assignments: [{ taskId: "legacy", resourceId: "r1", actualHours: 10, actualDaily: { "2026-01-10": 10 } }],
    };
    const manifest = { tasks: [{ id: "legacy", plannedHours: 100 }] };

    const result = buildPmKpiFromSnapshots({
      projectPlanManifest: manifest,
      taskPlanManifest: manifest,
      projectPlanSnapshot: baseline,
      taskPlanSnapshot: baseline,
      currentSnapshot: current,
      completedTaskIds: [],
      approvedTaskIds: new Set(),
      scopeKind: "week",
      scopeKey: "legacy-week",
      rangeStart: "2026-01-05T12:00:00.000Z",
      rangeEnd: "2026-01-11T12:00:00.000Z",
      cutoff: "2026-01-11T23:59:59.999Z",
      historicalFactAvailable: false,
    });

    assert.equal(result.progress.fact, null);
    assert.equal(result.weightedProgressPercent, null);
    assert.equal(result.costBreakdown.fact.laborHours, 10);
    assert.equal(result.tasks.fact, null);
    assert.equal(result.taskCompletionPercent.fact, null);
  });

  it("does not expose project progress from current completed ids without completion history", () => {
    const baseline = {
      projectStartDate: "2026-01-01T12:00:00.000Z",
      groups: [], workNorms: [], resources: [], resourceRates: [], serviceExpenses: [], assignments: [],
      tasksData: [{ id: "task-1", name: "Legacy complete", work: 100, progress: 0, isParent: false }],
    };
    const current = {
      ...baseline,
      tasksData: [{ ...baseline.tasksData[0], progress: 100, status: "done" }],
    };
    const manifest = { tasks: [{ id: "task-1", plannedHours: 100 }] };
    const result = buildPmKpiFromSnapshots({
      projectPlanManifest: manifest,
      taskPlanManifest: manifest,
      projectPlanSnapshot: baseline,
      taskPlanSnapshot: baseline,
      currentSnapshot: current,
      completedTaskIds: ["task-1"],
      approvedTaskIds: new Set(["task-1"]),
      scopeKind: "project",
      scopeKey: "project",
      rangeStart: null,
      rangeEnd: null,
      cutoff: "2026-08-10T12:00:00.000Z",
      historicalFactAvailable: false,
    });

    assert.equal(result.progress.fact, null);
    assert.equal(result.weightedProgressPercent, null);
    assert.equal(result.progress.historicalFactAvailable, false);
    assert.equal(result.tasks.fact, null);
    assert.equal(result.taskCompletionPercent.fact, null);
  });

  it("keeps UTC+3 reporting boundaries as business date keys", () => {
    const snapshot = {
      projectStartDate: "2026-03-31T21:00:00.000Z",
      groups: [],
      workNorms: [],
      resources: [{ id: "r1", firstName: "Анна", lastName: "Петрова", hourlyRate: 10 }],
      resourceRates: [],
      serviceExpenses: [],
      tasksData: [{
        id: "t1",
        name: "Задача на старте отчетной недели",
        startDate: "2026-03-31T21:00:00.000Z",
        duration: 1,
        work: 4,
        progress: 0,
        status: "todo",
        plannedDailyHours: { "2026-04-01": 4 },
        assignedResources: ["r1"],
      }],
      assignments: [{ taskId: "t1", resourceId: "r1", units: 100, actualHours: 0 }],
    };

    const manifest = buildPmPlanManifest({
      snapshot,
      scopeKind: "week",
      scopeKey: "reporting-week-2026-04-01",
      rangeStart: "2026-03-31T21:00:00.000Z",
      rangeEnd: "2026-04-06T21:00:00.000Z",
    });

    assert.equal(manifest.rangeStart, "2026-04-01");
    assert.equal(manifest.rangeEnd, "2026-04-07");
    assert.deepEqual(manifest.tasks.map((task) => task.id), ["t1"]);
  });

  it("uses the manifest task boundary for planned KPI without changing the project denominator", () => {
    const snapshot = {
      projectStartDate: "2026-04-01T00:00:00.000Z",
      groups: [],
      workNorms: [],
      resources: [{ id: "r1", firstName: "Анна", lastName: "Петрова", hourlyRate: 10 }],
      resourceRates: [],
      serviceExpenses: [],
      tasksData: [
        {
          id: "remaining", name: "Осталось сделать", startDate: "2026-04-01T00:00:00.000Z",
          work: 4, progress: 0, status: "todo",
          isParent: false, plannedDailyHours: { "2026-04-01": 4 }, assignedResources: ["r1"],
        },
        {
          id: "completed", name: "Уже завершено", startDate: "2026-04-01T00:00:00.000Z",
          work: 6, progress: 100, status: "done",
          isParent: false, plannedDailyHours: { "2026-04-01": 6 }, assignedResources: ["r1"],
        },
      ],
      assignments: [
        { taskId: "remaining", resourceId: "r1", units: 100, actualHours: 0 },
        { taskId: "completed", resourceId: "r1", units: 100, actualHours: 0 },
      ],
    };
    const projectManifest = buildPmPlanManifest({
      snapshot, scopeKind: "project", scopeKey: "project", rangeStart: null, rangeEnd: null,
    });
    const taskManifest = buildPmPlanManifest({
      snapshot,
      scopeKind: "cycle",
      scopeKey: "cycle-1",
      rangeStart: "2026-04-01",
      rangeEnd: "2026-04-07",
      includedTaskIds: ["remaining"],
    });

    const result = buildPmKpiFromSnapshots({
      projectPlanManifest: projectManifest,
      taskPlanManifest: taskManifest,
      projectPlanSnapshot: snapshot,
      taskPlanSnapshot: snapshot,
      currentSnapshot: snapshot,
      completedTaskIds: [],
      approvedTaskIds: new Set(),
      scopeKind: "cycle",
      scopeKey: "cycle-1",
      rangeStart: "2026-04-01",
      rangeEnd: "2026-04-07",
      cutoff: "2026-04-07T23:59:59.999Z",
    });

    assert.deepEqual(taskManifest.tasks.map((task) => task.id), ["remaining"]);
    assert.equal(taskManifest.plannedHours, 4);
    assert.equal(taskManifest.plannedLaborCost, 40);
    assert.equal(result.costBreakdown.plan.laborHours, 4);
    assert.equal(result.costBreakdown.plan.laborCost, 40);
    assert.equal(result.progress.plan, 40);
  });

  it("shows rate provenance and flags a material outlier in the plan breakdown", () => {
    const snapshot = {
      projectStartDate: "2026-01-01T00:00:00.000Z",
      groups: [],
      workNorms: [],
      resources: [
        { id: "r1", firstName: "Анна", lastName: "Петрова", hourlyRate: 10 },
        { id: "r2", firstName: "Евгения", lastName: "Баварова", hourlyRate: 7 },
      ],
      resourceRates: [{ id: "rate-1", resourceId: "r2", effectiveDate: "2026-01-01", hourlyRate: 1000 }],
      serviceExpenses: [],
      tasksData: [{
        id: "t1",
        name: "Дорогая задача",
        startDate: "2026-01-15T00:00:00.000Z",
        duration: 1,
        work: 8,
        plannedDailyHours: { "2026-01-15": 8 },
        assignedResources: ["r2"],
      }],
      assignments: [{ taskId: "t1", resourceId: "r2", units: 100, actualHours: 0 }],
    };

    const breakdown = buildPlannedCostBreakdown(snapshot, {
      scopeKind: "project",
      scopeKey: "project",
      rangeStart: null,
      rangeEnd: null,
    });

    assert.equal(breakdown.laborCost, 8000);
    assert.equal(breakdown.laborRows[0].hourlyRate, 1000);
    assert.equal(breakdown.laborRows[0].rateSource, "resource_rate");
    assert.equal(breakdown.laborRows[0].isRateOutlier, true);
  });

  it("uses the latest approved rate when multiple entries share one effective day", () => {
    const snapshot = {
      resources: [{ id: "r1", firstName: "Евгения", lastName: "Баварова", hourlyRate: 5 }],
      resourceRates: [
        { id: "rate-later", resourceId: "r1", effectiveDate: "2026-04-23T19:00:00.000Z", hourlyRate: 7 },
        { id: "rate-earlier", resourceId: "r1", effectiveDate: "2026-04-23T11:29:18.341Z", hourlyRate: 1000 },
      ],
    };

    const rate = getHourlyRateDetailsForDate(snapshot, "r1", new Date("2026-04-27T12:00:00"));

    assert.equal(rate.hourlyRate, 7);
    assert.equal(rate.effectiveDate, "2026-04-23T19:00:00.000Z");
  });

  it("prices actual hours with the rate effective in each reporting month", () => {
    const snapshot = {
      groups: [],
      workNorms: [],
      resources: [{ id: "r1", firstName: "Анна", lastName: "Петрова", hourlyRate: 8 }],
      resourceRates: [
        { id: "rate-june", resourceId: "r1", effectiveDate: "2026-06-01T09:00:00.000Z", hourlyRate: 10 },
        { id: "rate-july", resourceId: "r1", effectiveDate: "2026-07-01T09:00:00.000Z", hourlyRate: 11 },
      ],
      serviceExpenses: [],
      tasksData: [{ id: "t1", name: "Работа по периодам", isParent: false }],
      assignments: [{
        taskId: "t1",
        resourceId: "r1",
        actualHours: 19,
        actualDaily: { "2026-06-15": 10, "2026-07-15": 9 },
      }],
    };

    const breakdown = buildActualCostBreakdown(snapshot, { cutoff: "2026-07-31T23:59:59.999Z" });

    assert.equal(breakdown.laborHours, 19);
    assert.equal(breakdown.laborCost, 199);
    assert.deepEqual(
      breakdown.laborRows.map((row) => [row.dateFrom, row.hours, row.hourlyRate, row.cost]),
      [["2026-06-15", 10, 10, 100], ["2026-07-15", 9, 11, 99]]
    );
  });
});
