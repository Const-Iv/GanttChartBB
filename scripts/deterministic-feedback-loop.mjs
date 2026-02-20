#!/usr/bin/env node

import { spawnSync } from "node:child_process";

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

const run = () => {
  let failed = false;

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

  printSummary();
  process.exitCode = failed ? 1 : 0;
};

run();
