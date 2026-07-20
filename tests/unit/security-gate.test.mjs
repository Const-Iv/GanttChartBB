// @ts-check

import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));

test("security gate blocks a critical vulnerability that exists only in dev dependencies", () => {
  const fakeBin = mkdtempSync(path.join(tmpdir(), "ganttbb-security-gate-"));
  const fakeNpm = path.join(fakeBin, "npm");

  writeFileSync(
    fakeNpm,
    `#!/usr/bin/env node
const omitsDev = process.argv.includes("--omit=dev");
const vulnerabilities = omitsDev
  ? { info: 0, low: 0, moderate: 0, high: 0, critical: 0, total: 0 }
  : { info: 0, low: 0, moderate: 0, high: 0, critical: 1, total: 1 };
process.stdout.write(JSON.stringify({ metadata: { vulnerabilities } }));
process.exit(omitsDev ? 0 : 1);
`,
    "utf8",
  );
  chmodSync(fakeNpm, 0o755);

  try {
    const result = spawnSync(process.execPath, ["scripts/security-gate.mjs"], {
      cwd: REPO_ROOT,
      encoding: "utf8",
      env: {
        ...process.env,
        PATH: `${fakeBin}${path.delimiter}${process.env.PATH ?? ""}`,
      },
    });

    assert.equal(result.status, 1);
    assert.match(result.stderr, /Dependency audit: FAIL \(high=0, critical=1\)/);
  } finally {
    rmSync(fakeBin, { recursive: true, force: true });
  }
});
