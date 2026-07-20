// @ts-check

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

/**
 * @param {string} flag
 * @returns {string}
 */
function valueAfter(flag) {
  const index = process.argv.indexOf(flag);
  return index >= 0 ? process.argv[index + 1] ?? "" : "";
}

const phase = valueAfter("--phase");
const contextPath = valueAfter("--context");
const mainRoot = path.resolve(process.cwd());
const checks = [];
const blocked = [];

try {
  const context = JSON.parse(readFileSync(contextPath, "utf8"));
  const exactMain = path.resolve(String(context.mainWorktreePath ?? "")) === mainRoot;
  checks.push({ id: "canonical_main_source", status: exactMain ? "passed" : "failed", details: exactMain ? "Verification runs from canonical main" : "Verification source mismatch" });
  if (!exactMain) blocked.push("Runtime verification must run from canonical main.");
} catch (error) {
  checks.push({ id: "verification_context", status: "failed", details: String(error) });
  blocked.push("Finish verification context is unreadable.");
}

const databasePath = path.join(mainRoot, "backend", "data", "gantt-bb.sqlite");
const databasePresent = existsSync(databasePath);
checks.push({ id: "sqlite_state_readback", status: databasePresent ? "passed" : "failed", details: databasePresent ? "Canonical main SQLite state is present" : "Canonical main SQLite state is missing" });
if (!databasePresent) blocked.push("Canonical main SQLite state is missing.");

const contracts = spawnSync("npm", ["run", "--silent", "qa:contracts"], { cwd: mainRoot, encoding: "utf8" });
const contractsPassed = contracts.status === 0;
checks.push({ id: "api_contract_readback", status: contractsPassed ? "passed" : "failed", details: contractsPassed ? "API route and persistence contracts passed" : "API contract verification failed" });
if (!contractsPassed) blocked.push("GanttBB API contract verification failed.");

console.log(JSON.stringify({
  version: 1,
  phase,
  status: blocked.length === 0 ? "passed" : "failed",
  checks,
  runtimeSourcePaths: [mainRoot, databasePath],
  blocked,
  notes: ["The local SQLite state is preserved declaratively; production DB migration/deploy is outside cleanup."]
}));
