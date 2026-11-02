import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("audited security dependencies in the actual runtime", () => {
  it.each([
    { name: "body-parser", directory: "backend", minimum: [1, 20, 9] },
    { name: "next", directory: ".", minimum: [16, 4, 3] },
    { name: "vite", directory: ".", minimum: [7, 3, 7] },
    { name: "zod", directory: ".", minimum: [4, 6, 6] },
  ])("loads a patched $name matching its audited lockfile", ({ name, directory, minimum }) => {
    const root = path.resolve(process.cwd(), directory);
    const loader = createRequire(path.join(root, "package.json"));
    const installed = JSON.parse(readFileSync(loader.resolve(`${name}/package.json`), "utf8")) as { version: string };
    const lock = JSON.parse(readFileSync(path.join(root, "package-lock.json"), "utf8")) as {
      packages: Record<string, { version: string }>;
    };
    expect(installed.version, `${name} runtime must match the audited lockfile`).toBe(
      lock.packages[`node_modules/${name}`].version,
    );
    const [major, minor, patch] = installed.version.split(".").map(Number);
    expect(major).toBe(minimum[0]);
    expect(minor > minimum[1] || (minor === minimum[1] && patch >= minimum[2])).toBe(true);
  });
});
