#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import { extname } from "node:path";

const lintExtensions = new Set([".js", ".cjs", ".mjs", ".ts", ".tsx", ".jsx"]);
const eslintArgsPrefix = [
  "./node_modules/eslint/bin/eslint.js",
  "--fix",
  "--fix-type=problem,suggestion",
  "--ignore-pattern",
  "src/app/page \\(*\\).tsx",
];

const runCommand = (command, args) =>
  spawnSync(command, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });

const splitNullSeparated = (value) =>
  value
    .split("\u0000")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);

const getPaths = (command, args) => {
  const result = runCommand(command, args);
  if (result.error) {
    throw new Error(`Failed to run ${command} ${args.join(" ")}: ${result.error.message}`);
  }
  if (result.status !== 0) {
    throw new Error(`Command failed (${result.status}): ${command} ${args.join(" ")}\n${result.stderr}`);
  }
  return splitNullSeparated(result.stdout);
};

const getChangedLintableFiles = () => {
  const tracked = getPaths("git", ["diff", "--name-only", "--diff-filter=ACMR", "-z", "HEAD"]);
  const untracked = getPaths("git", ["ls-files", "--others", "--exclude-standard", "-z"]);
  const all = new Set([...tracked, ...untracked]);

  return Array.from(all).filter((filePath) => lintExtensions.has(extname(filePath)));
};

const run = () => {
  let lintableFiles = [];
  try {
    lintableFiles = getChangedLintableFiles();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[lint:fix:changed] Cannot detect changed files: ${message}`);
    process.exit(1);
  }

  if (lintableFiles.length === 0) {
    console.log("[lint:fix:changed] No changed lintable files. Skip auto-fix.");
    process.exit(0);
  }

  console.log("[lint:fix:changed] Running ESLint --fix for changed files:");
  for (const filePath of lintableFiles) {
    console.log(`- ${filePath}`);
  }

  const result = spawnSync("node", [...eslintArgsPrefix, ...lintableFiles], {
    stdio: "inherit",
    env: process.env,
  });

  process.exitCode = typeof result.status === "number" ? result.status : 1;
  if (result.error) {
    console.error(`[lint:fix:changed] Execution error: ${result.error.message}`);
  }
};

run();
