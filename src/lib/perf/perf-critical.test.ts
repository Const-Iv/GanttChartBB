import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

import {
  resolvePerfEnvironmentKey,
  resolvePerfTargetBaselineMs,
  type PerfBaselineConfig,
} from "@/lib/perf/perfBaseline";
import { calculateSchedule } from "@/lib/schedule/calculateSchedule";
import { calculateScenarioMetrics } from "@/lib/scenarios/calculateScenarioMetrics";
import type {
  Resource,
  ResourceCalendar,
  ResourceLoadEntry,
  ScenarioLine,
  Task,
  TaskType,
  WorkNorm,
} from "@/lib/types";

const perfGuardDescribe = process.env.PERF_GUARD === "1" ? describe : describe.skip;

const perfBaseline = JSON.parse(
  readFileSync(path.resolve(process.cwd(), "Docs/qa-perf-baseline.json"), "utf8"),
) as PerfBaselineConfig;
const perfEnvironmentKey = resolvePerfEnvironmentKey();

const getAllowedTime = (baselineMs: number) =>
  Math.max(
    baselineMs * (1 + perfBaseline.thresholdPercent / 100),
    baselineMs + perfBaseline.absoluteSlackMs,
  );

const measureMedianMs = (fn: () => void, warmup = 5, iterations = 25) => {
  for (let i = 0; i < warmup; i += 1) {
    fn();
  }
  const times: number[] = [];
  for (let i = 0; i < iterations; i += 1) {
    const started = performance.now();
    fn();
    times.push(performance.now() - started);
  }
  times.sort((a, b) => a - b);
  return times[Math.floor(times.length / 2)] ?? Number.POSITIVE_INFINITY;
};

const buildScheduleFixture = (count: number): Task[] => {
  const tasks: Task[] = [];
  for (let i = 0; i < count; i += 1) {
    const id = `task-${i + 1}`;
    tasks.push({
      id,
      name: id,
      startDate: new Date(2026, 0, 5),
      duration: i % 3 === 0 ? 2 : 1,
      dependencies:
        i === 0
          ? []
          : [{ predecessorId: `task-${i}`, type: "FS", lag: i % 5 === 0 ? 1 : 0 }],
      status: "todo",
      groupId: "group-1",
      parentId: null,
      isParent: false,
      isCollapsed: false,
      level: 0,
      order: i,
      taskTypeId: null,
      workUnits: 1,
      work: 8,
      assignedResources: [],
      constraintType: "ASAP",
      constraintDate: null,
      progress: 0,
      actualStart: null,
      actualFinish: null,
      breakDates: [],
      manualWorkingDates: [],
    });
  }
  return tasks;
};

const taskTypes: TaskType[] = [{ id: "tt-1", name: "TaskType 1", preferredRoleIds: ["role-1"] }];
const workNorms: WorkNorm[] = [{ id: "wn-1", taskTypeId: "tt-1", unitCount: 1, minutesPerUnit: 60 }];
const resources: Resource[] = [
  {
    id: "res-1",
    firstName: "A",
    lastName: "B",
    roleId: "role-1",
    color: "#000",
    maxUnits: 40,
    hourlyRate: 10,
    isActive: true,
  },
];
const resourceLoads: ResourceLoadEntry[] = [];
const resourceCalendars: ResourceCalendar[] = [];

const scenarioContext = {
  projectStartDate: new Date(2026, 0, 5),
  groups: [{ id: "g-1" }],
  taskTypes,
  workNorms,
  resources,
  resourceLoads,
  resourceCalendars,
};

const buildScenarioLinesFixture = (count: number): ScenarioLine[] =>
  Array.from({ length: count }, (_, idx) => ({
    id: `line-${idx + 1}`,
    taskTypeId: "tt-1",
    units: 12,
    assignments: [{ resourceId: "res-1" }],
    dependencies:
      idx === 0
        ? []
        : [
            {
              predecessorLineId: `line-${idx}`,
              type: "FS",
              lag: 0,
            },
          ],
  }));

perfGuardDescribe("critical performance baseline", () => {
  it("calculateSchedule should not degrade over 20% from baseline", () => {
    const scheduleBaseline = resolvePerfTargetBaselineMs(
      perfBaseline.targets.calculateSchedule,
      perfEnvironmentKey,
    );
    const allowed = getAllowedTime(scheduleBaseline);
    const fixture = buildScheduleFixture(120);

    const medianMs = measureMedianMs(() => {
      const cloned = fixture.map((task) => ({
        ...task,
        startDate: new Date(task.startDate),
        dependencies: task.dependencies.map((dep) => ({ ...dep })),
      }));
      calculateSchedule(cloned, new Date(2026, 0, 5));
    });

    expect(
      medianMs,
      `env=${perfEnvironmentKey} baseline=${scheduleBaseline} allowed=${allowed}`,
    ).toBeLessThanOrEqual(allowed);
  });

  it("calculateScenarioMetrics should not degrade over 20% from baseline", () => {
    const metricsBaseline = resolvePerfTargetBaselineMs(
      perfBaseline.targets.calculateScenarioMetrics,
      perfEnvironmentKey,
    );
    const allowed = getAllowedTime(metricsBaseline);
    const lines = buildScenarioLinesFixture(35);

    const medianMs = measureMedianMs(() => {
      calculateScenarioMetrics(lines, scenarioContext);
    });

    expect(
      medianMs,
      `env=${perfEnvironmentKey} baseline=${metricsBaseline} allowed=${allowed}`,
    ).toBeLessThanOrEqual(allowed);
  });
});
