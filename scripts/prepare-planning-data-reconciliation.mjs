import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { preparePlanningDataReconciliation } = require("../backend/src/lib/planningDataReconciliation");
const { getTaskWorkingDateKeys, getTaskSegmentWorkingDateKeys } = require("../backend/src/periodPlans");
const args = process.argv.slice(2);
const option = name => args[args.indexOf(name) + 1];
for (const name of ["--input", "--project-id", "--boundary", "--out"]) {
  if (!args.includes(name) || !option(name) || option(name).startsWith("--")) throw new Error(`Required: ${name}`);
}
const input = JSON.parse(fs.readFileSync(option("--input"), "utf8"));
const bundle = preparePlanningDataReconciliation({ projectId: option("--project-id"),
  revision: input.revision?.projectRevision, snapshot: input.state, acceptedAt: new Date().toISOString(),
  request: { freezeMode: "boundary", freezeBoundary: option("--boundary") },
  getWorkingDateKeys: getTaskWorkingDateKeys, getSegmentWorkingDateKeys: getTaskSegmentWorkingDateKeys });
const output = path.resolve(option("--out"));
fs.writeFileSync(output, JSON.stringify(bundle, null, 2), { flag: "wx", mode: 0o600 });
console.log(JSON.stringify({ mode: "prepared_only", output, projectId: bundle.projectId,
  changedTaskCount: bundle.changedTaskIds.length, ...bundle.summary }));
