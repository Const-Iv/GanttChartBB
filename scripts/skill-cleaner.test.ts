import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildSkillAuditReport,
  discoverSkills,
  parseArgs,
  runSkillAudit,
  scanUsage,
} from "./skill-cleaner.mjs";

const makeTempDir = (name: string) => fs.mkdtempSync(path.join(os.tmpdir(), name));

const writeSkill = ({
  root,
  name,
  description,
  body = "Use this skill for focused work.",
}: {
  root: string;
  name: string;
  description: string;
  body?: string;
}) => {
  const skillDir = path.join(root, name);
  fs.mkdirSync(skillDir, { recursive: true });
  fs.writeFileSync(
    path.join(skillDir, "SKILL.md"),
    [
      "---",
      `name: ${name}`,
      `description: "${description}"`,
      "---",
      "",
      body,
      "",
    ].join("\n"),
    "utf8",
  );
};

describe("skill-cleaner", () => {
  it("parses audit command options", () => {
    expect(parseArgs(["--months", "6", "--include-logs", "--root", "~/skills", "--out", "report.md"])).toEqual({
      months: 6,
      includeLogs: true,
      deepLogs: false,
      includeAll: false,
      model: "gpt-5.5",
      budgetPercent: 2,
      contextTokens: 0,
      charsPerToken: 4,
      maxLogMb: 300,
      out: "report.md",
      json: false,
      writeCards: false,
      health: false,
      onlyChanged: false,
      state: "",
      extraRoots: ["~/skills"],
    });
    expect(parseArgs(["--write-cards"])).toMatchObject({ writeCards: true });
    expect(parseArgs(["--health", "--only-changed", "--state", ".agent-optimization/state/skill-health-state.json"])).toMatchObject({
      health: true,
      onlyChanged: true,
      state: ".agent-optimization/state/skill-health-state.json",
    });
  });

  it("audits current Codex and repo skill roots without treating no-log mode as unused evidence", () => {
    const sandbox = makeTempDir("skill-cleaner-no-logs-");
    const homeDir = path.join(sandbox, "home");
    const repoRoot = path.join(sandbox, "repo");
    const codexRoot = path.join(homeDir, ".codex/skills");
    const repoSkillRoot = path.join(repoRoot, ".agents/skills");
    fs.mkdirSync(codexRoot, { recursive: true });
    fs.mkdirSync(repoSkillRoot, { recursive: true });
    writeSkill({
      root: codexRoot,
      name: "duplicate-skill",
      description: "Audit duplicate skills and compact descriptions.",
      body: "Same reusable body.",
    });
    writeSkill({
      root: repoSkillRoot,
      name: "duplicate-skill",
      description: "Audit duplicate skills and compact descriptions.",
      body: "Same reusable body.",
    });
    writeSkill({
      root: repoSkillRoot,
      name: "verbose-skill",
      description:
        "Use when the user needs a very long explanation for cleaning, auditing, validating, comparing, documenting, and reviewing local skills across multiple agent runtimes.",
    });

    const skills = discoverSkills({ homeDir, repoRoot });
    const report = buildSkillAuditReport({
      skills,
      usage: scanUsage({ skills, logFiles: [] }),
      logFiles: [],
      options: {
        includeLogs: false,
        months: 3,
        model: "gpt-5.5",
        budgetPercent: 2,
        contextTokens: 10000,
        charsPerToken: 4,
      },
      generatedAt: "2026-06-01T00:00:00.000Z",
    });

    expect(report).toContain("# Skill Cleaner Report");
    expect(report).toContain("skills: 3 discovered, 3 considered");
    expect(report).toContain("## Skill Budget");
    expect(report).toContain("included_skills_after_budget:");
    expect(report).toContain("truncated_description_chars:");
    expect(report).toContain("## Description Candidates");
    expect(report).toContain("verbose-skill");
    expect(report).toContain("## Duplicates By Name");
    expect(report).toContain("duplicate-skill");
    expect(report).toContain("## Unused Candidates");
    expect(report).toContain("skipped because log scanning is disabled by default");
  });

  it("uses explicit log scanning only when requested and marks repo-local unused candidates", () => {
    const sandbox = makeTempDir("skill-cleaner-logs-");
    const homeDir = path.join(sandbox, "home");
    const repoRoot = path.join(sandbox, "repo");
    const repoSkillRoot = path.join(repoRoot, ".agents/skills");
    const sessionsRoot = path.join(homeDir, ".codex/sessions");
    fs.mkdirSync(repoSkillRoot, { recursive: true });
    fs.mkdirSync(sessionsRoot, { recursive: true });
    writeSkill({
      root: repoSkillRoot,
      name: "used-skill",
      description: "Use when testing usage detection.",
    });
    writeSkill({
      root: repoSkillRoot,
      name: "unused-skill",
      description: "Use when testing unused detection.",
    });
    fs.writeFileSync(path.join(homeDir, ".codex/history.jsonl"), "User asked for $used-skill yesterday\n", "utf8");

    const skills = discoverSkills({ homeDir, repoRoot });
    const usage = scanUsage({
      skills,
      logFiles: [path.join(homeDir, ".codex/history.jsonl")],
    });
    const report = buildSkillAuditReport({
      skills,
      usage,
      logFiles: [path.join(homeDir, ".codex/history.jsonl")],
      options: {
        includeLogs: true,
        months: 3,
        model: "gpt-5.5",
        budgetPercent: 2,
        contextTokens: 10000,
        charsPerToken: 4,
      },
      generatedAt: "2026-06-01T00:00:00.000Z",
    });

    expect(report).toContain("log_files_scanned: 1");
    const unusedLines = report
      .split("\n")
      .filter((line) => line.startsWith("- ") && line.includes("usage=$0, reads=0, text=0"));
    expect(unusedLines.some((line) => line.includes("- unused-skill: repo;"))).toBe(true);
    expect(unusedLines.some((line) => line.includes("- used-skill: repo;"))).toBe(false);
  });

  it("writes an ignored report artifact without modifying skill roots", () => {
    const sandbox = makeTempDir("skill-cleaner-run-");
    const homeDir = path.join(sandbox, "home");
    const repoRoot = path.join(sandbox, "repo");
    const codexRoot = path.join(homeDir, ".codex/skills");
    fs.mkdirSync(codexRoot, { recursive: true });
    writeSkill({
      root: codexRoot,
      name: "budget-skill",
      description: "Use when testing report output.",
    });

    const result = runSkillAudit({
      homeDir,
      repoRoot,
      out: ".agent-optimization/reports/skill-cleaner-test.md",
      includeLogs: false,
      months: 3,
      model: "gpt-5.5",
      budgetPercent: 2,
      contextTokens: 10000,
      charsPerToken: 4,
      generatedAt: "2026-06-01T00:00:00.000Z",
    });

    expect(path.relative(repoRoot, result.reportPath)).toBe(".agent-optimization/reports/skill-cleaner-test.md");
    expect(fs.readFileSync(result.reportPath, "utf8")).toContain("budget-skill");
    expect(fs.existsSync(path.join(codexRoot, "budget-skill/SKILL.md"))).toBe(true);
  });

  it("reports trust-card coverage for project skills and executable repo skills", () => {
    const sandbox = makeTempDir("skill-cleaner-trust-cards-");
    const homeDir = path.join(sandbox, "home");
    const repoRoot = path.join(sandbox, "repo");
    const repoSkillRoot = path.join(repoRoot, ".agents/skills");
    const projectSkillRoot = path.join(repoRoot, ".agent-optimization/skills");
    const cardRoot = path.join(repoRoot, ".agent-optimization/skill-cards");
    fs.mkdirSync(repoSkillRoot, { recursive: true });
    fs.mkdirSync(projectSkillRoot, { recursive: true });
    fs.mkdirSync(cardRoot, { recursive: true });
    writeSkill({
      root: repoSkillRoot,
      name: "scripted-skill",
      description: "Use when testing executable skill trust cards.",
    });
    fs.mkdirSync(path.join(repoSkillRoot, "scripted-skill/scripts"), { recursive: true });
    fs.writeFileSync(path.join(repoSkillRoot, "scripted-skill/scripts/helper.py"), "print('ok')\n", "utf8");
    fs.writeFileSync(path.join(projectSkillRoot, "initial_skill.md"), "# Initial Skill\n", "utf8");
    fs.writeFileSync(
      path.join(cardRoot, "scripted-skill.md"),
      [
        "---",
        "skill: .agents/skills/scripted-skill/SKILL.md",
        "name: scripted-skill",
        "status: pilot",
        "risk: medium",
        "---",
        "",
        "# Skill Card",
        "",
      ].join("\n"),
      "utf8",
    );

    const skills = discoverSkills({ homeDir, repoRoot });
    const report = buildSkillAuditReport({
      skills,
      usage: scanUsage({ skills, logFiles: [] }),
      logFiles: [],
      repoRoot,
      options: {
        includeLogs: false,
        months: 3,
        model: "gpt-5.5",
        budgetPercent: 2,
        contextTokens: 10000,
        charsPerToken: 4,
      },
      generatedAt: "2026-06-01T00:00:00.000Z",
    });

    expect(report).toContain("## Trust Cards");
    expect(report).toContain("cards: 1");
    expect(report).toContain("covered_high_attention_targets: 1");
    expect(report).toContain("missing_high_attention_targets: 1");
    expect(report).toContain(".agent-optimization/skills/initial_skill.md");
    expect(report).toContain(".agents/skills/scripted-skill/SKILL.md");
  });

  it("writes missing generated trust cards for all discovered skills without overwriting manual cards", () => {
    const sandbox = makeTempDir("skill-cleaner-write-cards-");
    const homeDir = path.join(sandbox, "home");
    const repoRoot = path.join(sandbox, "repo");
    const codexRoot = path.join(homeDir, ".codex/skills");
    const repoSkillRoot = path.join(repoRoot, ".agents/skills");
    const cardRoot = path.join(repoRoot, ".agent-optimization/skill-cards");
    fs.mkdirSync(codexRoot, { recursive: true });
    fs.mkdirSync(repoSkillRoot, { recursive: true });
    fs.mkdirSync(cardRoot, { recursive: true });
    writeSkill({
      root: codexRoot,
      name: "external-skill",
      description: "Use when testing external generated cards.",
    });
    writeSkill({
      root: repoSkillRoot,
      name: "manual-skill",
      description: "Use when testing manual cards.",
    });
    const manualCardPath = path.join(cardRoot, "manual-skill.md");
    fs.writeFileSync(
      manualCardPath,
      [
        "---",
        "skill: .agents/skills/manual-skill/SKILL.md",
        "name: manual-skill",
        "status: pilot",
        "risk: low",
        "---",
        "",
        "# Manual Card",
        "",
      ].join("\n"),
      "utf8",
    );

    const result = runSkillAudit({
      homeDir,
      repoRoot,
      out: ".agent-optimization/reports/skill-cleaner-test.md",
      writeCards: true,
      includeLogs: false,
      months: 3,
      model: "gpt-5.5",
      budgetPercent: 2,
      contextTokens: 10000,
      charsPerToken: 4,
      generatedAt: "2026-06-01T00:00:00.000Z",
    });

    const cardFiles = fs.readdirSync(cardRoot).filter((file) => file.endsWith(".md"));
    expect(cardFiles).toHaveLength(2);
    expect(fs.readFileSync(manualCardPath, "utf8")).toContain("# Manual Card");
    expect(result.report).toContain("skill_targets: 2");
    expect(result.report).toContain("covered_skill_targets: 2");
    expect(result.report).toContain("missing_skill_targets: 0");
    expect(result.report).toContain("generated_cards_created: 1");
    const generatedCard = cardFiles.find((file) => file !== "manual-skill.md");
    expect(generatedCard).toBeDefined();
    expect(fs.readFileSync(path.join(cardRoot, generatedCard ?? ""), "utf8")).toContain("status: generated-review");
  });

  it("tracks health inventory changes for post-install skill checks", () => {
    const sandbox = makeTempDir("skill-cleaner-health-");
    const homeDir = path.join(sandbox, "home");
    const repoRoot = path.join(sandbox, "repo");
    const codexRoot = path.join(homeDir, ".codex/skills");
    const statePath = ".agent-optimization/state/skill-health-state.json";
    fs.mkdirSync(codexRoot, { recursive: true });
    writeSkill({
      root: codexRoot,
      name: "first-skill",
      description: "Use when testing health fingerprints.",
    });

    const first = runSkillAudit({
      homeDir,
      repoRoot,
      out: ".agent-optimization/reports/skill-health.md",
      state: statePath,
      health: true,
      writeCards: true,
      includeLogs: false,
      months: 3,
      model: "gpt-5.5",
      budgetPercent: 2,
      contextTokens: 10000,
      charsPerToken: 4,
      generatedAt: "2026-06-01T00:00:00.000Z",
    });
    const second = runSkillAudit({
      homeDir,
      repoRoot,
      out: ".agent-optimization/reports/skill-health.md",
      state: statePath,
      health: true,
      writeCards: true,
      includeLogs: false,
      months: 3,
      model: "gpt-5.5",
      budgetPercent: 2,
      contextTokens: 10000,
      charsPerToken: 4,
      generatedAt: "2026-06-01T00:01:00.000Z",
    });
    writeSkill({
      root: codexRoot,
      name: "second-skill",
      description: "Use when testing changed health fingerprints.",
    });
    const third = runSkillAudit({
      homeDir,
      repoRoot,
      out: ".agent-optimization/reports/skill-health.md",
      state: statePath,
      health: true,
      writeCards: true,
      includeLogs: false,
      months: 3,
      model: "gpt-5.5",
      budgetPercent: 2,
      contextTokens: 10000,
      charsPerToken: 4,
      generatedAt: "2026-06-01T00:02:00.000Z",
    });

    expect(first.health).toMatchObject({ inventoryChanged: true, skills: 1, missingSkillTargets: 0 });
    expect(second.health).toMatchObject({ inventoryChanged: false, skills: 1, missingSkillTargets: 0 });
    expect(third.health).toMatchObject({ inventoryChanged: true, skills: 2, missingSkillTargets: 0 });
    expect(fs.existsSync(path.join(repoRoot, statePath))).toBe(true);
  });
});
