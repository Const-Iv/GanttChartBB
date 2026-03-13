#!/usr/bin/env node

import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm";
const gitCommand = process.platform === "win32" ? "git.exe" : "git";

const criticalTargets = [
  { id: "schedule", match: "src/lib/schedule/calculateSchedule.ts", threshold: 70 },
  { id: "scenarios-metrics", match: "src/lib/scenarios/calculateScenarioMetrics.ts", threshold: 70 },
  {
    id: "scenarios-resource-schedule",
    match: "src/lib/scenarios/calculateResourceBasedSchedule.ts",
    threshold: 70,
  },
  { id: "segments", match: "src/lib/gantt/segments.ts", threshold: 70 },
];

const createRuntimeReportDir = () =>
  mkdtempSync(path.join(tmpdir(), "gantt-bb-coverage-critical-"));

const runCoverage = (reportDir) =>
  spawnSync(
    npmCommand,
    [
      "run",
      "test",
      "--",
      "--run",
      "src/lib/schedule/dependencyRules.test.ts",
      "src/lib/schedule/calculateSchedule.dependency.test.ts",
      "src/lib/scenarios/calculateResourceBasedSchedule.test.ts",
      "src/lib/scenarios/calculateScenarioMetrics.test.ts",
      "src/lib/gantt/segments.test.ts",
      "src/lib/perf/perf-critical.test.ts",
      "--coverage.enabled",
      "--coverage.provider=v8",
      "--coverage.reporter=json-summary",
      `--coverage.reportsDirectory=${reportDir}`,
      "--coverage.include=src/lib/schedule/calculateSchedule.ts",
      "--coverage.include=src/lib/scenarios/calculateScenarioMetrics.ts",
      "--coverage.include=src/lib/scenarios/calculateResourceBasedSchedule.ts",
      "--coverage.include=src/lib/gantt/segments.ts",
    ],
    {
      stdio: "inherit",
      env: process.env,
    },
  );

const normalizePath = (value) => value.split(path.sep).join("/");

const getSummary = (reportDir) => {
  const reportFile = path.resolve(reportDir, "coverage-summary.json");
  const raw = readFileSync(reportFile, "utf8");
  return JSON.parse(raw);
};

const getGitStatusSnapshot = () => {
  const status = spawnSync(gitCommand, ["status", "--short"], {
    encoding: "utf8",
    env: process.env,
  });
  if (status.status !== 0) {
    const failureOutput = status.stderr || status.stdout || "unknown error";
    throw new Error(`Failed to inspect git status after coverage gate: ${failureOutput}`);
  }
  return String(status.stdout || "").trimEnd();
};

const calculateTargetCoverage = (entries, target) => {
  const match = normalizePath(target.match);
  const relevant = entries.filter(([filePath]) => normalizePath(filePath).includes(match));
  if (relevant.length === 0) {
    return { found: false, pct: 0 };
  }

  const totals = relevant.reduce(
    (acc, [, stats]) => {
      acc.covered += Number(stats.lines?.covered || 0);
      acc.total += Number(stats.lines?.total || 0);
      return acc;
    },
    { covered: 0, total: 0 },
  );

  const pct = totals.total > 0 ? (totals.covered / totals.total) * 100 : 100;
  return { found: true, pct };
};

const main = () => {
  const reportDir = createRuntimeReportDir();
  try {
    const gitStatusBefore = getGitStatusSnapshot();
    const coverageRun = runCoverage(reportDir);
    if (coverageRun.status !== 0) {
      process.exitCode = 1;
      return;
    }

    const summary = getSummary(reportDir);
    const entries = Object.entries(summary).filter(([key]) => key !== "total");
    const failures = [];

    criticalTargets.forEach((target) => {
      const result = calculateTargetCoverage(entries, target);
      if (!result.found) {
        failures.push(`${target.id}: файлы не найдены в coverage отчете`);
        return;
      }
      if (result.pct < target.threshold) {
        failures.push(
          `${target.id}: ${result.pct.toFixed(2)}% < ${target.threshold}%`,
        );
        return;
      }
      console.log(
        `Coverage ${target.id}: ${result.pct.toFixed(2)}% (threshold ${target.threshold}%)`,
      );
    });

    if (failures.length > 0) {
      console.error("Critical coverage gate: FAIL");
      failures.forEach((entry) => console.error(`- ${entry}`));
      process.exitCode = 1;
      return;
    }

    const gitStatusAfter = getGitStatusSnapshot();
    if (gitStatusBefore !== gitStatusAfter) {
      console.error("Critical coverage gate: FAIL");
      console.error("- qa:coverage:critical introduced working tree changes.");
      console.error("- Before:");
      console.error(gitStatusBefore || "(clean)");
      console.error("- After:");
      console.error(gitStatusAfter || "(clean)");
      process.exitCode = 1;
      return;
    }

    console.log("Critical coverage gate: PASS");
    process.exitCode = 0;
  } finally {
    rmSync(reportDir, { recursive: true, force: true });
  }
};

main();
