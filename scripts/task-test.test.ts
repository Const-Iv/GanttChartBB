import { describe, expect, it } from "vitest";
import { parseArgs } from "./task-test.mjs";

describe("task-test args", () => {
  it("keeps pass-through vitest args", () => {
    const parsed = parseArgs(["--", "--run", "scripts/dependency-preflight.test.ts"]);

    expect(parsed.help).toBe(false);
    expect(parsed.passThroughArgs).toEqual(["--run", "scripts/dependency-preflight.test.ts"]);
  });

  it("parses help flag", () => {
    const parsed = parseArgs(["--help"]);
    expect(parsed.help).toBe(true);
    expect(parsed.passThroughArgs).toEqual([]);
  });
});
