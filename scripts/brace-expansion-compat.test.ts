import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

type LegacyBraceExpansion = {
  (pattern: string): string[];
  expand: (pattern: string) => string[];
  EXPANSION_MAX: number;
};

type ModernBraceExpansion = {
  expand: (pattern: string) => string[];
  EXPANSION_MAX: number;
};

type ModernMinimatch = {
  minimatch: (value: string, pattern: string) => boolean;
};

const requireFromHere = createRequire(import.meta.url);
const requireFromTypescriptEstree = createRequire(
  requireFromHere.resolve("@typescript-eslint/typescript-estree/package.json"),
);

describe("brace-expansion compatibility branches", () => {
  it("keeps the legacy minimatch callable API on the root adapter", () => {
    const legacyBraceExpansion = requireFromHere("brace-expansion") as LegacyBraceExpansion;

    expect(typeof legacyBraceExpansion).toBe("function");
    expect(legacyBraceExpansion.expand).toBe(legacyBraceExpansion);
    expect(legacyBraceExpansion.EXPANSION_MAX).toBeGreaterThan(0);
    expect(legacyBraceExpansion("file{a,b}.js")).toEqual(["filea.js", "fileb.js"]);
  });

  it("keeps the modern object API used by typescript-estree and minimatch 9", () => {
    const modernBraceExpansion = requireFromTypescriptEstree("brace-expansion") as ModernBraceExpansion;
    const modernMinimatch = requireFromTypescriptEstree("minimatch") as ModernMinimatch;

    expect(typeof modernBraceExpansion).toBe("object");
    expect(typeof modernBraceExpansion.expand).toBe("function");
    expect(modernBraceExpansion.EXPANSION_MAX).toBeGreaterThan(0);
    expect(modernBraceExpansion.expand("file{a,b}.js")).toEqual(["filea.js", "fileb.js"]);
    expect(modernMinimatch.minimatch("filea.js", "file{a,b}.js")).toBe(true);
  });
});
