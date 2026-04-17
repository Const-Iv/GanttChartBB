import { describe, expect, it } from "vitest";
import {
  EXPECTED_PROJECT_KNOWLEDGE_LINE,
  syncBmadConfigContent,
} from "./bmad-sync.mjs";

describe("bmad-sync", () => {
  it("rewrites project_knowledge to the memory bank", () => {
    const input = `project_name: gantt-bb\nproject_knowledge: "{project-root}/docs"\n`;

    const result = syncBmadConfigContent(input);

    expect(result.changed).toBe(true);
    expect(result.content).toContain(EXPECTED_PROJECT_KNOWLEDGE_LINE);
  });

  it("stays idempotent when config is already adapted", () => {
    const input = `project_name: gantt-bb\n${EXPECTED_PROJECT_KNOWLEDGE_LINE}\n`;

    const result = syncBmadConfigContent(input);

    expect(result.changed).toBe(false);
    expect(result.content).toBe(input);
  });

  it("throws when project_knowledge is missing", () => {
    expect(() => syncBmadConfigContent("project_name: gantt-bb\n")).toThrow(
      /project_knowledge/i,
    );
  });
});
