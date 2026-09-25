import { describe, expect, it } from "vitest";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { cpus, totalmem } from "node:os";
import { Session } from "node:inspector/promises";
import { calculatePeriodPlanScenarioSchedule } from "@/lib/period-planning/calculatePeriodPlanScenarioSchedule";
import { compactPlanningReceipt } from "@/lib/planning-optimization/receiptTransport";
import { processPlanningOptimizationWorkerRequest } from "@/lib/planning-optimization/workerProtocol";
import type { PeriodPlanningRequest } from "@/lib/period-planning/types";
import type { ProjectSnapshot, Task } from "@/lib/types";

const fullPerf = process.env.PERIOD_FULL_PERF === "1" ? describe : describe.skip;
const size = Number(process.env.PERIOD_FULL_PERF_SIZE ?? 726);
const samples = Number(process.env.PERIOD_FULL_PERF_SAMPLES ?? 1);
const temperature = process.env.PERIOD_FULL_PERF_TEMPERATURE ?? "cold";
const warmups = temperature === "warm" ? 1 : 0;

const fixture = (): ProjectSnapshot => {
  const resources = Array.from({ length: 11 }, (_, i) => ({ id: `resource-${i}`, firstName: "QA", lastName: String(i),
    roleId: null, color: "#000000", maxUnits: 40, hourlyRate: 10, isActive: true }));
  const tasks: Task[] = Array.from({ length: size }, (_, i) => ({ id: `task-${i}`, name: `QA task ${i}`,
    startDate: new Date("2026-09-07T12:00:00Z"), duration: 1, work: 8, status: "todo", progress: 0,
    dependencies: i % 3 ? [{ predecessorId: `task-${i - 1}`, type: "FS", lag: 1 }] : [],
    groupId: "group", parentId: `parent-${Math.floor(i / 3)}`, isParent: false, isCollapsed: false,
    level: 1, order: i, assignedResources: [resources[i % resources.length].id] }));
  const parents: Task[] = Array.from({ length: Math.ceil(size / 3) }, (_, i) => ({
    ...tasks[i * 3], id: `parent-${i}`, name: `QA block ${i}`, parentId: null, isParent: true,
    level: 0, work: 0, dependencies: [], assignedResources: [] }));
  const fixed: Task[] = Array.from({ length: size === 726 ? 2504 - tasks.length - parents.length : 0 }, (_, i) => ({
    ...tasks[0], id: `done-${i}`, name: `QA recorded work ${i}`, parentId: null, dependencies: [],
    status: "done", progress: 100, startDate: new Date("2026-09-04T12:00:00Z"),
    plannedDailyHours: { "2026-09-04": 8 }, assignedResources: [resources[i % resources.length].id] }));
  return { tasksData: [...parents, ...fixed, ...tasks].map(task => ({ ...task,
    plannedDailyHours: task.isParent ? undefined : task.plannedDailyHours ?? { "2026-09-07": 8 },
    segments: [{ id: `segment-${task.id}-1`, startDate: task.startDate, duration: task.duration, status: task.status }] })),
    groups: [{ id: "group", name: "QA", color: "#000", isCollapsed: false, order: 0 }],
    roles: [], taskTypes: [], workNorms: [], epicTemplates: [], resources,
    resourceRates: [], resourceLoads: [], administrativeWorkloadNorms: [], administrativeWorkloadFacts: [],
    resourcePayments: [], serviceExpenses: [], importHistory: [],
    assignments: [...tasks, ...fixed].map(task => ({ taskId: task.id, resourceId: task.assignedResources![0], units: 100,
      actualHours: task.status === "done" ? 8 : 0, ...(task.status === "done" ? { actualDaily: { "2026-09-04": 8 } } : {}) })),
    resourceCalendars: [], reportingPeriods: [], weeklyProfile: null, weeklyReportHistory: [], weeklyReportLineConfig: [],
    planningPolicy: { activeBlockLimitPerResource: 3, source: "project_default", sourceScenarioId: null,
      deadlineBufferMode: "none", deadlineBufferValue: 0 },
    projectStartDate: new Date("2026-09-07T12:00:00Z"), projectName: `QA complete period ${size}` };
};
const request: PeriodPlanningRequest = { kind: "custom", range: { kind: "custom", id: "perf", label: "QA",
  startDate: "2026-09-07", endDate: "2027-12-31" }, freezeMode: "status", freezeBoundary: "2026-09-07",
  activeBlockLimitPerResource: 3, budgetRows: [], availabilityDrafts: [{ id: "leave", resourceId: "resource-0",
    startDate: "2026-09-07", endDate: "2026-09-08", type: "vacation" }] };

fullPerf("full period replan performance", () => {
  it("measures the whole checked search with saved explanations", async () => {
    expect([726, 3000]).toContain(size);
    expect(samples >= 1 && samples <= 5).toBe(true);
    expect(["cold", "warm"]).toContain(temperature);
    // Cold samples require separate processes, not a reset of the same fixture.
    if (temperature === "cold") expect(samples).toBe(1);
    const measurements = [];
    const runId = `${Date.now()}-${process.pid}`;
    mkdirSync("tmp/period-replanning-perf", { recursive: true });
    const profiler = process.env.PERIOD_FULL_PERF_PROFILE === "1" ? new Session() : null;
    if (profiler) {
      profiler.connect();
      await profiler.post("Profiler.enable");
      await profiler.post("Profiler.start");
    }
    try {
    for (let sample = -warmups; sample < samples; sample += 1) {
      const snapshot = fixture();
      const started = performance.now();
      let checkpoint: Parameters<typeof calculatePeriodPlanScenarioSchedule>[0]["checkpoint"];
      let firstReadyMs: number | null = null;
      let finalReceipt: ReturnType<typeof calculatePeriodPlanScenarioSchedule>["optimizationReceipt"] = null;
      let blocks = 0;
      do {
        const next = process.env.PERIOD_FULL_PERF_WORKER === "1" ? (() => {
          const response = processPlanningOptimizationWorkerRequest({ type: "run-period", requestId: "perf", inputFingerprint: "perf",
            snapshot, request, projectId: "qa-full-perf", projectRevision: 1, checkpoint });
          if (response.type !== "period-result") throw new Error(response.type === "error" ? response.error : "Unexpected worker result");
          return response.result;
        })() : calculatePeriodPlanScenarioSchedule({ snapshot, request, projectId: "qa-full-perf", projectRevision: 1, checkpoint });
        finalReceipt = next.optimizationReceipt ?? null;
        const explanations = finalReceipt?.periodExplanations?.explanations ?? {};
        if (firstReadyMs === null && Object.values(explanations).some(item => item.status === "ready")) firstReadyMs = performance.now() - started;
        checkpoint = finalReceipt?.checkpoint;
        blocks += 1;
        appendFileSync(`tmp/period-replanning-perf/${runId}-${size}.progress.ndjson`, JSON.stringify({ sample, blocks,
          elapsedMs: performance.now() - started, firstReadyMs, checked: finalReceipt?.searchQuality?.checkedCandidateCount,
          planned: finalReceipt?.searchQuality?.plannedCandidateCount }) + "\n");
        if (!finalReceipt || finalReceipt.executionState !== "paused_progress") break;
      } while (blocks < 128);
      const elapsedMs = performance.now() - started;
      const serializationStarted = performance.now();
      const receiptBytes = Buffer.byteLength(JSON.stringify(finalReceipt && compactPlanningReceipt(finalReceipt)));
      const serializationMs = performance.now() - serializationStarted;
      const cache = finalReceipt?.periodExplanations;
      const cacheFieldBytes = cache && Object.fromEntries(Object.entries(cache).map(([key, value]) => [key, Buffer.byteLength(JSON.stringify(value))]));
      const stateFieldBytes = cache && Object.values(cache.states).reduce<Record<string, number>>((totals, state) => {
        for (const [key, value] of Object.entries(state)) totals[key] = (totals[key] ?? 0) + Buffer.byteLength(JSON.stringify(value));
        return totals;
      }, {});
      const explanationFieldBytes = cache && Object.values(cache.explanations).reduce<Record<string, number>>((totals, explanation) => {
        for (const [key, value] of Object.entries(explanation)) totals[key] = (totals[key] ?? 0) + Buffer.byteLength(JSON.stringify(value));
        return totals;
      }, {});
      const row = { size, surface: process.env.PERIOD_FULL_PERF_WORKER === "1" ? "worker-with-presentation" : "kernel",
        totalTasks: snapshot.tasksData.length, sample, temperature, warmup: sample < 0,
        blocks, firstReadyMs, elapsedMs, state: finalReceipt?.executionState,
        checked: finalReceipt?.searchQuality?.checkedCandidateCount, planned: finalReceipt?.searchQuality?.plannedCandidateCount,
        explanations: Object.keys(finalReceipt?.periodExplanations?.explanations ?? {}).length,
        controlCalls: finalReceipt?.periodExplanations?.solverCalls, heapUsed: process.memoryUsage().heapUsed,
        receiptBytes, serializationMs, resultHash: finalReceipt?.semanticResultHash };
      if (sample >= 0) measurements.push(row);
      mkdirSync("tmp/period-replanning-perf", { recursive: true });
      writeFileSync(`tmp/period-replanning-perf/${runId}-${size}-${sample}.json`, JSON.stringify({ ...row, runId,
        arch: process.arch, platform: process.platform, node: process.version, cpu: cpus()[0]?.model, memory: totalmem(),
        selectedByMode: finalReceipt?.searchQuality?.selectedByMode,
        cacheFieldBytes, stateFieldBytes, explanationFieldBytes,
      }, null, 2), { flag: "wx" });
      console.info(`[period-full-perf] ${JSON.stringify(row)}`);
      if (process.env.PERIOD_FULL_PERF_SAVE_RECEIPT === "1" && sample === samples - 1) {
        writeFileSync(`tmp/period-replanning-perf/${runId}-${size}-receipt.json`, JSON.stringify({ snapshot, request,
          receipt: finalReceipt && compactPlanningReceipt(finalReceipt) }), { flag: "wx" });
      }
      expect(finalReceipt?.executionState).toBe("complete");
      expect(finalReceipt?.searchQuality?.complete).toBe(true);
      expect(firstReadyMs).not.toBeNull();
      expect(Object.values(finalReceipt?.periodExplanations?.explanations ?? {}).every(item => item.status === "ready")).toBe(true);
      expect.soft(receiptBytes).toBeLessThan(60 * 1024 * 1024);
      if (sample < 0) continue;
      expect.soft(firstReadyMs!).toBeLessThanOrEqual(10_000);
      // The approved 60-second target applies to the typical 726-task run.
      if (size === 726) expect.soft(elapsedMs).toBeLessThanOrEqual(60_000);
    }
    } finally {
    if (profiler) {
      const { profile } = await profiler.post("Profiler.stop");
      writeFileSync(`tmp/period-replanning-perf/${runId}-${size}.cpuprofile`, JSON.stringify(profile), { flag: "wx" });
      profiler.disconnect();
    }
    }
    console.info(`[period-full-perf-environment] ${JSON.stringify({ arch: process.arch, platform: process.platform,
      node: process.version, measurements })}`);
  }, 600_000 * (samples + warmups));
});
