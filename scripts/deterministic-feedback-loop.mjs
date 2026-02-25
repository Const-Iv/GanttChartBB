#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
import {
  describeDependencyPreflightFailure,
  ensureDependenciesInstalled,
  isDependencyPreflightSuccessful,
  QA_REQUIRED_FILES,
} from "./dependency-preflight.mjs";

const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm";

const stageOrder = [
  { key: "lintInitial", title: "lint (initial)", script: "lint" },
  { key: "lintFix", title: "lint:fix (auto-fix changed files)", script: "lint:fix:changed" },
  { key: "lintRecheck", title: "lint (re-check)", script: "lint" },
  { key: "typecheck", title: "typecheck", script: "typecheck" },
  { key: "tests", title: "tests", script: "test" },
  { key: "build", title: "build", script: "build" },
];

const stageResults = {};
const failureAudit = [];

const setStageResult = (key, status, exitCode) => {
  stageResults[key] = { status, exitCode };
};

const skipStage = (key) => {
  setStageResult(key, "SKIP", null);
};

const runStage = (key) => {
  const stage = stageOrder.find((entry) => entry.key === key);
  if (!stage) {
    throw new Error(`Unknown stage key: ${key}`);
  }

  console.log(`\n=== ${stage.title} ===`);
  const result = spawnSync(npmCommand, ["run", stage.script], {
    stdio: "inherit",
    env: process.env,
  });

  const exitCode = typeof result.status === "number" ? result.status : 1;
  if (result.error) {
    console.error(`Failed to execute "npm run ${stage.script}": ${result.error.message}`);
  }

  const passed = !result.error && exitCode === 0;
  setStageResult(key, passed ? "PASS" : "FAIL", exitCode);
  if (!passed) {
    failureAudit.push(
      `${stage.title}: exit ${exitCode}${result.error ? `; ${result.error.message}` : ""}`,
    );
  }
  return passed;
};

const finalizeRun = ({ failed }) => {
  printSummary();
  const machineSummary = buildMachineSummary({ failed });
  console.log(`QA_AGENT_MACHINE_SUMMARY: ${JSON.stringify(machineSummary)}`);
  persistMachineSummary(machineSummary);
  process.exitCode = failed ? 1 : 0;
};

const printSummary = () => {
  console.log("\n=== deterministic feedback loop summary ===");
  for (const stage of stageOrder) {
    const result = stageResults[stage.key] ?? { status: "SKIP", exitCode: null };
    const code = result.exitCode === null ? "-" : String(result.exitCode);
    console.log(`[${result.status}] ${stage.title} (exit: ${code})`);
  }

  if (failureAudit.length > 0) {
    console.log("\n=== self-audit (failure reasons) ===");
    for (const reason of failureAudit) {
      console.log(`- ${reason}`);
    }
  } else {
    console.log("\n=== self-audit ===");
    console.log("- No failed stages detected.");
  }
};

const buildMachineSummary = ({ failed }) => {
  const stages = stageOrder.map((stage) => {
    const result = stageResults[stage.key] ?? { status: "SKIP", exitCode: null };
    return {
      key: stage.key,
      title: stage.title,
      status: result.status,
      exitCode: result.exitCode,
    };
  });

  const failedStages = stages
    .filter((stage) => stage.status === "FAIL")
    .map((stage) => stage.key);

  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    status: failed ? "FAIL" : "PASS",
    firstFailedStage: failedStages[0] ?? null,
    failedStageKeys: failedStages,
    stages,
    failureAudit: [...failureAudit],
  };
};

const persistMachineSummary = (summary) => {
  const summaryPath = process.env.QA_AGENT_SUMMARY_PATH;
  if (!summaryPath || summaryPath.trim().length === 0) {
    return;
  }

  const resolvedPath = path.resolve(summaryPath);
  fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  fs.writeFileSync(resolvedPath, `${JSON.stringify(summary, null, 2)}\n`, "utf8");
};

const run = () => {
  let failed = false;

  const dependencyPreflight = ensureDependenciesInstalled({
    repoRoot: process.cwd(),
    requiredFiles: QA_REQUIRED_FILES,
    installArgs: ["ci"],
    label: "qa:agent",
    stdio: "inherit",
  });
  if (!isDependencyPreflightSuccessful(dependencyPreflight.status)) {
    failureAudit.push(`dependency preflight: ${describeDependencyPreflightFailure(dependencyPreflight)}`);
    setStageResult("lintInitial", "FAIL", dependencyPreflight.installExitCode ?? 1);
    skipStage("lintFix");
    skipStage("lintRecheck");
    skipStage("typecheck");
    skipStage("tests");
    skipStage("build");
    finalizeRun({ failed: true });
    return;
  }

  const lintInitialPassed = runStage("lintInitial");
  if (lintInitialPassed) {
    skipStage("lintFix");
    skipStage("lintRecheck");
  } else {
    runStage("lintFix");
    if (!runStage("lintRecheck")) {
      failed = true;
    }
  }

  const remainingStageKeys = ["typecheck", "tests", "build"];
  for (let i = 0; i < remainingStageKeys.length; i += 1) {
    const key = remainingStageKeys[i];
    if (failed) {
      skipStage(key);
      continue;
    }

    if (!runStage(key)) {
      failed = true;
      for (let j = i + 1; j < remainingStageKeys.length; j += 1) {
        skipStage(remainingStageKeys[j]);
      }
    }
  }

  finalizeRun({ failed });
};

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  run();
}

export {
  buildMachineSummary,
  run,
};
