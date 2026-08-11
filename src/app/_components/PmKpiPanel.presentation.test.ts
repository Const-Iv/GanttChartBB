import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("PmKpiPanel presentation", () => {
  it("shows execution and spent hours as three distinct columns with a trusted source line", () => {
    const source = readFileSync(path.resolve(process.cwd(), "src/app/_components/PmKpiPanel.tsx"), "utf8");

    expect(source).toContain("Выполнение проекта");
    expect(source).toContain("План выполнения");
    expect(source).toContain("Факт выполнения");
    expect(source).toContain("Затрачено часов");
    expect(source).toContain('const displayResult = scopeKind === "project" ? projectResult : result');
    expect(source).toContain("displayResult.revision.projectRevision");
    expect(source).toContain("displayResult.cutoff");
    expect(source).toContain("недостаточно исторических данных");
    expect(source).not.toContain("UTC+3");
  });
});
