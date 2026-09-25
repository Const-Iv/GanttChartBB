import fs from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { prepareConstraintReconciliation } = require("../backend/src/lib/prepareConstraintReconciliation");
const args = process.argv.slice(2);
const option = name => {
  const index = args.indexOf(name);
  if (index < 0 || !args[index + 1] || args[index + 1].startsWith("--")) throw new Error(`Required: ${name}`);
  return args[index + 1];
};
const read = name => JSON.parse(fs.readFileSync(option(name), "utf8"));
const input = read("--input"), manifest = read("--manifest"), exceptions = read("--exceptions");
const bundle = prepareConstraintReconciliation({ projectId: option("--project-id"), revision: input.revision?.projectRevision,
  snapshot: input.state, manifest, exceptions });
fs.writeFileSync(option("--out"), JSON.stringify(bundle, null, 2), { flag: "wx", mode: 0o600 });
console.log(JSON.stringify({ mode: "prepared_only", projectId: bundle.projectId, revision: bundle.revision,
  sourceDigest: bundle.sourceDigest, ...bundle.summary }));
