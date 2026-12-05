import { afterAll, describe, expect, it } from "vitest";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { buildHistoryHeavyProjectCalculationFixture } from "@/lib/perf/historyHeavyProjectFixture";
import { calculateProjectFromSnapshot } from "@/lib/calculation/projectCalculation";

import {
  resolvePerfEnvironmentKey,
  resolvePerfTargetBaselineMs,
  type PerfBaselineConfig,
} from "@/lib/perf/perfBaseline";
import {
  evaluatePerfGate,
  measureStableMedianMs,
  type StablePerfMeasurement,
} from "@/lib/perf/perfMeasurement";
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

type PerfAttemptArtifact = {
  attempt: number;
  status: "pass" | "retryable" | "fail";
  medianMs: number;
  batchMediansMs: number[];
  batchCount: number;
  iterationsPerBatch: number;
  warmup: number;
};

type PerfResultArtifact = {
  target: string;
  env: string;
  baselineMs: number;
  allowedMs: number;
  retryCeilingMs: number;
  passed: boolean;
  attempts: PerfAttemptArtifact[];
};

const perfArtifactResults: PerfResultArtifact[] = [];

const formatMs = (value: number) => Number(value.toFixed(3));

const toAttemptArtifact = (
  attempt: number,
  measurement: StablePerfMeasurement,
  status: "pass" | "retryable" | "fail",
): PerfAttemptArtifact => ({
  attempt,
  status,
  medianMs: formatMs(measurement.medianMs),
  batchMediansMs: measurement.batchMedians.map(formatMs),
  batchCount: measurement.batchCount,
  iterationsPerBatch: measurement.iterationsPerBatch,
  warmup: measurement.warmup,
});

const logPerfAttempt = ({
  target,
  allowed,
  baseline,
  retryCeiling,
  attempt,
}: {
  target: string;
  allowed: number;
  baseline: number;
  retryCeiling: number;
  attempt: PerfAttemptArtifact;
}) => {
  console.info(
    [
      `[perf-critical] target=${target}`,
      `env=${perfEnvironmentKey}`,
      `attempt=${attempt.attempt}`,
      `status=${attempt.status}`,
      `medianMs=${attempt.medianMs}`,
      `baselineMs=${formatMs(baseline)}`,
      `allowedMs=${formatMs(allowed)}`,
      `retryCeilingMs=${formatMs(retryCeiling)}`,
      `batchMediansMs=${attempt.batchMediansMs.join(",")}`,
    ].join(" "),
  );
};

const measureCriticalTarget = ({
  target,
  baseline,
  run,
}: {
  target: string;
  baseline: number;
  run: () => void;
}) => {
  const allowed = getAllowedTime(baseline);
  const attempts: PerfAttemptArtifact[] = [];
  let retryCeiling = allowed;

  const measureAttempt = (attemptNumber: number) => {
    const measurement = measureStableMedianMs(run);
    const evaluation = evaluatePerfGate({ medianMs: measurement.medianMs, allowedMs: allowed });
    retryCeiling = evaluation.retryCeilingMs;
    const attempt = toAttemptArtifact(attemptNumber, measurement, evaluation.status);
    attempts.push(attempt);
    logPerfAttempt({
      target,
      allowed,
      baseline,
      retryCeiling,
      attempt,
    });
    return evaluation.status;
  };

  let finalStatus = measureAttempt(1);
  if (finalStatus === "retryable") {
    console.warn(`[perf-critical] target=${target} retrying after retryable perf breach`);
    finalStatus = measureAttempt(2);
  }

  const passed = finalStatus === "pass";
  perfArtifactResults.push({
    target,
    env: perfEnvironmentKey,
    baselineMs: formatMs(baseline),
    allowedMs: formatMs(allowed),
    retryCeilingMs: formatMs(retryCeiling),
    passed,
    attempts,
  });

  return {
    passed,
    message: [
      `target=${target}`,
      `env=${perfEnvironmentKey}`,
      `baseline=${formatMs(baseline)}`,
      `allowed=${formatMs(allowed)}`,
      `attempts=${attempts
        .map((attempt) => `${attempt.attempt}:${attempt.status}:${attempt.medianMs}`)
        .join("|")}`,
    ].join(" "),
  };
};

afterAll(() => {
  const artifactPath = process.env.PERF_ARTIFACT_PATH;
  if (!artifactPath) {
    return;
  }
  const resolvedArtifactPath = path.resolve(process.cwd(), artifactPath);
  mkdirSync(path.dirname(resolvedArtifactPath), { recursive: true });
  writeFileSync(
    resolvedArtifactPath,
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        env: perfEnvironmentKey,
        githubSha: process.env.GITHUB_SHA || null,
        githubRunId: process.env.GITHUB_RUN_ID || null,
        results: perfArtifactResults,
      },
      null,
      2,
    ) + "\n",
  );
  console.info(`[perf-critical] artifact=${artifactPath}`);
});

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
  it("calculates the saved working plan and forecast of a history-heavy project within five seconds", () => {
    const durations: number[] = [];
    for (let run = 0; run < 6; run += 1) {
      const snapshot = buildHistoryHeavyProjectCalculationFixture();
      const startedAt = performance.now();
      const result = calculateProjectFromSnapshot(snapshot);
      if (run > 0) durations.push(performance.now() - startedAt);
      const serialized = JSON.stringify(result, (key, value) =>
        key === "calculatedAt" ? undefined : value instanceof Map ? Object.fromEntries(value) : value);
      const saved = new Map(snapshot.tasksData.filter(task => !task.isParent).map(task => [task.id,task]));
      for (const task of result.schedule.scheduledTasks) {
        const input = saved.get(task.id);
        if (input && task.startDate.getTime() !== input.startDate.getTime()) throw new Error("Working day changed for "+task.id);
      }
      expect(Object.keys(result.schedule.forecastStartDays ?? {})).toHaveLength(snapshot.tasksData.length);
      // Freeze the complete result of the saved-placement contract, including its independent forecast.
      expect(createHash("sha256").update(serialized).digest("hex"))
        .toBe("a3cc0550d9b7b41a42000326654acd726da7f21a87701aecdcc90dba7fe0e866");
    }
    const ordered = durations.toSorted((left, right) => left - right);
    console.info("[history-heavy-calculation]", JSON.stringify({
      durations, medianMs: ordered[2], maxMs: Math.max(...durations), budgetMs: 5_000,
    }));
    expect(ordered[2]).toBeLessThanOrEqual(5_000);
  });

  it("calculateSchedule should not degrade over 20% from baseline", () => {
    const scheduleBaseline = resolvePerfTargetBaselineMs(
      perfBaseline.targets.calculateSchedule,
      perfEnvironmentKey,
    );
    const fixture = buildScheduleFixture(120);

    const result = measureCriticalTarget({
      target: "calculateSchedule",
      baseline: scheduleBaseline,
      run: () => {
        const cloned = fixture.map((task) => ({
          ...task,
          startDate: new Date(task.startDate),
          dependencies: task.dependencies.map((dep) => ({ ...dep })),
        }));
        calculateSchedule(cloned, new Date(2026, 0, 5));
      },
    });

    expect(result.passed, result.message).toBe(true);
  });

  it("calculateScenarioMetrics should not degrade over 20% from baseline", () => {
    const metricsBaseline = resolvePerfTargetBaselineMs(
      perfBaseline.targets.calculateScenarioMetrics,
      perfEnvironmentKey,
    );
    const lines = buildScenarioLinesFixture(35);

    const result = measureCriticalTarget({
      target: "calculateScenarioMetrics",
      baseline: metricsBaseline,
      run: () => {
        calculateScenarioMetrics(lines, scenarioContext);
      },
    });

    expect(result.passed, result.message).toBe(true);
  });
});
