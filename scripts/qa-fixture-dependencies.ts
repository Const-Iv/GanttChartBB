import fs from "node:fs";
import path from "node:path";

/** Minimal installed graph for disposable conveyor tests; no registry/network or real QA tools. */
export const writeQaFixtureDependencies = (root: string) => {
  const write = (file: string, content: string) => {
    fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, content);
  };
  for (const [directory, names] of [[".", ["eslint", "typescript", "vitest", "next"]],
    ["backend", ["express", "cors", "better-sqlite3"]]] as const) {
    const base = path.join(root, directory);
    const manifestPath = path.join(base, "package.json");
    const prior = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, "utf8")) : {};
    const manifest = { ...prior, name: "qa-fixture", version: "1.0.0",
      dependencies: Object.fromEntries(names.map((name) => [name, "1.0.0"])) };
    write(manifestPath, JSON.stringify(manifest));
    write(path.join(base, "package-lock.json"), JSON.stringify({ lockfileVersion: 3, packages: {
      "": manifest, ...Object.fromEntries(names.map((name) => [`node_modules/${name}`, { version: "1.0.0" }])),
    } }));
    for (const name of names) {
      write(path.join(base, "node_modules", name, "package.json"), JSON.stringify({ name, version: "1.0.0" }));
      write(path.join(base, "node_modules", name, "index.js"), name === "better-sqlite3"
        ? "module.exports = function FixtureDatabase() { this.close = () => {}; };\n" : "module.exports = {};\n");
    }
  }
  for (const file of ["eslint/bin/eslint.js", "typescript/bin/tsc", "vitest/vitest.mjs", "next/dist/bin/next"]) {
    write(path.join(root, "node_modules", file), "// Conveyor fixture: the QA command is supplied by this test.\n");
  }
  write(path.join(root, "backend/node_modules/cors/lib/index.js"), "module.exports = {};\n");
};
