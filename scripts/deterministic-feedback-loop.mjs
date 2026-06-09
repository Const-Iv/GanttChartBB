#!/usr/bin/env node

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
import {
  describeTaskWorktreeDependencyFailure,
  ensureTaskWorktreeDependencies,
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

const ANSI_ESCAPE_PATTERN = /\u001B\[[0-9;]*m/g;

const stripAnsi = (value) => String(value ?? "").replace(ANSI_ESCAPE_PATTERN, "");

const normalizeFailureText = (value) => {
  return stripAnsi(value)
    .toLowerCase()
    .replace(/\b[0-9a-f]{7,40}\b/g, "<hex>")
    .replace(/\b\d+(?:\.\d+)?(?:ms|s|mb|kb|gb|%)?\b/g, "<num>")
    .replace(/\s+/g, " ")
    .trim();
};

const buildFailureDigest = (value) => {
  const normalized = normalizeFailureText(value);
  if (!normalized) {
    return null;
  }
  return crypto.createHash("sha1").update(normalized).digest("hex").slice(0, 16);
};

const extractFailureExcerpt = (value, maxLines = 40, maxChars = 2000) => {
  const normalized = stripAnsi(value)
    .replaceAll("\r\n", "\n")
    .trim();
  if (!normalized) {
    return null;
  }

  const lines = normalized.split("\n");
  const excerpt = lines.slice(Math.max(lines.length - maxLines, 0)).join("\n").trim();
  if (excerpt.length <= maxChars) {
    return excerpt;
  }
  return excerpt.slice(Math.max(excerpt.length - maxChars, 0));
};

const setStageResult = (key, status, exitCode, metadata = {}) => {
  stageResults[key] = {
    status,
    exitCode,
    failureExcerpt: metadata.failureExcerpt ?? null,
    failureDigest: metadata.failureDigest ?? null,
  };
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
    stdio: ["ignore", "pipe", "pipe"],
    encoding: "utf8",
    env: process.env,
  });
  if (result.stdout) {
    process.stdout.write(result.stdout);
  }
  if (result.stderr) {
    process.stderr.write(result.stderr);
  }

  const exitCode = typeof result.status === "number" ? result.status : 1;
  if (result.error) {
    console.error(`Failed to execute "npm run ${stage.script}": ${result.error.message}`);
  }

  const passed = !result.error && exitCode === 0;
  const failureExcerpt = passed
    ? null
    : extractFailureExcerpt([result.stdout ?? "", result.stderr ?? ""].filter(Boolean).join("\n"));
  const failureDigest = passed ? null : buildFailureDigest(failureExcerpt);
  setStageResult(key, passed ? "PASS" : "FAIL", exitCode, {
    failureExcerpt,
    failureDigest,
  });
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
      failureExcerpt: result.failureExcerpt ?? null,
      failureDigest: result.failureDigest ?? null,
    };
  });

  const failedStages = stages
    .filter((stage) => stage.status === "FAIL")
    .map((stage) => stage.key);
  const firstFailedStage = failedStages[0] ?? null;
  const firstFailedStageDetails = stages.find((stage) => stage.key === firstFailedStage) ?? null;

  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    status: failed ? "FAIL" : "PASS",
    firstFailedStage,
    failedStageKeys: failedStages,
    firstFailedStageTitle: firstFailedStageDetails?.title ?? null,
    firstFailedStageOutputExcerpt: firstFailedStageDetails?.failureExcerpt ?? null,
    firstFailedStageOutputDigest: firstFailedStageDetails?.failureDigest ?? null,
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

  const dependencyPreflight = ensureTaskWorktreeDependencies({
    repoRoot: process.cwd(),
    stdio: "inherit",
    logger: console.log,
  });
  if (dependencyPreflight.status !== "ready") {
    const dependencyFailure = `dependency preflight: ${describeTaskWorktreeDependencyFailure(dependencyPreflight)}`;
    const installExitCode =
      dependencyPreflight.status === "root_failed"
        ? dependencyPreflight.root.installExitCode
        : dependencyPreflight.backend?.installExitCode;
    failureAudit.push(dependencyFailure);
    setStageResult("lintInitial", "FAIL", installExitCode ?? 1, {
      failureExcerpt: dependencyFailure,
      failureDigest: buildFailureDigest(dependencyFailure),
    });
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
