import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const modelPath = path.resolve(
  process.cwd(),
  "src/lib/design-review/dataConsistencyReview.ts",
);
const modelSource = existsSync(modelPath) ? readFileSync(modelPath, "utf8") : "";

describe("data consistency design-review model contract", () => {
  it("defines three task-scoped decisions and one recommendation per decision", () => {
    expect(modelSource).toContain("calendar-timezone-visibility");
    expect(modelSource).toContain("version-conflict-recovery");
    expect(modelSource).toContain("progress-metric-separation");
    expect(modelSource.match(/recommended: true/g)).toHaveLength(3);
  });

  it("keeps opt-in, one selected option and owner comments in persistent state", () => {
    expect(modelSource).toContain("enabledItemIds");
    expect(modelSource).toContain("optionByItemId");
    expect(modelSource).toContain("commentByItemId");
    expect(modelSource).toContain("slice(0, 2000)");
    expect(modelSource).toContain("ganttbb:design-review:data-consistency:20260810:v1");
  });

  it("uses the canonical implementation prompt and approved product scope", () => {
    expect(modelSource).toContain("buildDesignReviewImplementationPrompt");
    expect(modelSource).toContain(
      "plans/2026-08-10-1613-ssot-dates-versions-progress.md",
    );
    expect(modelSource).toContain("/gant/design-review/data-consistency/");
    expect(modelSource).toContain("UTC+3");
    expect(modelSource).toContain("production migration");
    expect(modelSource).toContain("historical progress");
  });
});
