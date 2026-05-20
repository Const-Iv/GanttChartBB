import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const quickDevDir = path.join(process.cwd(), ".agents", "skills", "bmad-quick-dev");

function readQuickDevFile(fileName: string): string {
  return fs.readFileSync(path.join(quickDevDir, fileName), "utf8");
}

describe("bmad quick-dev implementation notes", () => {
  it("keeps implementation notes inside the spec artifact", () => {
    const template = readQuickDevFile("spec-template.md");

    expect(template).toContain("## Implementation Notes");
    expect(template).toContain("decisions outside the frozen spec");
  });

  it("requires implementation notes only for non-trivial execution decisions", () => {
    const implementStep = readQuickDevFile("step-03-implement.md");

    expect(implementStep).toContain("Implementation Notes");
    expect(implementStep).toContain("Do not log routine progress");
    expect(implementStep).toContain("Do not create separate implementation-notes");
  });

  it("surfaces implementation notes during handoff without replacing QA evidence", () => {
    const presentStep = readQuickDevFile("step-05-present.md");

    expect(presentStep).toContain("Implementation Notes");
    expect(presentStep).toContain("summarize whether any notes were added");
    expect(presentStep).toContain("does not replace verification");
  });
});
