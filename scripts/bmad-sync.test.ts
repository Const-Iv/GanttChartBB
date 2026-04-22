import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  CODEX_SKILLS_DIR,
  EXPECTED_PROJECT_KNOWLEDGE_LINE,
  LEGACY_CLAUDE_SKILLS_DIR,
  syncCodexSkillsFromClaude,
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

  it("migrates generated Claude skills into Codex skills", () => {
    const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), "bmad-sync-"));
    const sourceDir = path.join(repoRoot, LEGACY_CLAUDE_SKILLS_DIR, "demo-skill");
    const targetFile = path.join(repoRoot, CODEX_SKILLS_DIR, "demo-skill", "SKILL.md");

    fs.mkdirSync(sourceDir, { recursive: true });
    fs.writeFileSync(path.join(sourceDir, "SKILL.md"), "# Demo\n", "utf8");

    const result = syncCodexSkillsFromClaude(repoRoot);

    expect(result.changed).toBe(true);
    expect(fs.existsSync(path.join(repoRoot, LEGACY_CLAUDE_SKILLS_DIR))).toBe(false);
    expect(fs.readFileSync(targetFile, "utf8")).toBe("# Demo\n");
  });

  it("leaves Codex skills unchanged when Claude skills are absent", () => {
    const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), "bmad-sync-"));
    const targetFile = path.join(repoRoot, CODEX_SKILLS_DIR, "demo-skill", "SKILL.md");

    fs.mkdirSync(path.dirname(targetFile), { recursive: true });
    fs.writeFileSync(targetFile, "# Existing\n", "utf8");

    const result = syncCodexSkillsFromClaude(repoRoot);

    expect(result.changed).toBe(false);
    expect(fs.readFileSync(targetFile, "utf8")).toBe("# Existing\n");
  });
});
