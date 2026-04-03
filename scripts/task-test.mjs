#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import {
  describeTaskWorktreeDependencyFailure,
  ensureTaskWorktreeDependencies,
} from "./dependency-preflight.mjs";
import { resolveRepoRoot } from "./worktree-history.mjs";

const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm";

export const parseArgs = (argv) => {
  const parsed = {
    help: false,
    passThroughArgs: [],
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--" && parsed.passThroughArgs.length === 0) {
      continue;
    }
    if (arg === "--help" || arg === "-h") {
      parsed.help = true;
      continue;
    }
    parsed.passThroughArgs.push(arg);
  }

  return parsed;
};

const printUsage = () => {
  console.log("Usage:");
  console.log("  node scripts/task-test.mjs");
  console.log("  node scripts/task-test.mjs -- --run scripts/dependency-preflight.test.ts");
};

const run = () => {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printUsage();
    return;
  }

  const repoRoot = resolveRepoRoot();
  const dependencyBootstrap = ensureTaskWorktreeDependencies({
    repoRoot,
    stdio: "inherit",
  });
  if (dependencyBootstrap.status !== "ready") {
    throw new Error(
      `Task test dependency bootstrap failed: ${describeTaskWorktreeDependencyFailure(dependencyBootstrap)}`,
    );
  }

  const npmArgs = args.passThroughArgs.length > 0
    ? ["test", "--", ...args.passThroughArgs]
    : ["test"];
  const result = spawnSync(npmCommand, npmArgs, {
    cwd: repoRoot,
    stdio: "inherit",
    env: process.env,
  });

  if (result.error) {
    throw new Error(`npm ${npmArgs.join(" ")} failed: ${result.error.message}`);
  }
  process.exitCode = typeof result.status === "number" ? result.status : 1;
};

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    run();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[task-test] ${message}`);
    process.exit(1);
  }
}
