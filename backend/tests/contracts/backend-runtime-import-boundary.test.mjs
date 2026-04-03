import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const backendSrcRoot = path.resolve(process.cwd(), "backend", "src");
const forbiddenImportPattern = /require\(\s*["'](?:\.\.\/)+src\//;

const collectRuntimeFiles = (dirPath) => {
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  return entries.flatMap((entry) => {
    const entryPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      return collectRuntimeFiles(entryPath);
    }
    return entry.isFile() && entry.name.endsWith(".js") ? [entryPath] : [];
  });
};

describe("backend runtime import boundary", () => {
  it("keeps production backend imports inside backend/src", () => {
    const offenders = collectRuntimeFiles(backendSrcRoot)
      .filter((filePath) => forbiddenImportPattern.test(fs.readFileSync(filePath, "utf8")))
      .map((filePath) => path.relative(process.cwd(), filePath));

    assert.deepEqual(
      offenders,
      [],
      `Backend runtime files must not import repo-root src modules: ${offenders.join(", ")}`
    );
  });
});
