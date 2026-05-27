import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildCodexCapturePrompt,
  buildProjectProfile,
  buildResearchUpgradeBrief,
  compareScoreResults,
  loadDataset,
  parseArgs,
  scoreDataset,
  scoreItem,
} from "./project-skill-optimizer.mjs";

type DatasetForTest = {
  errors: string[];
  itemCount: number;
  splits: Record<string, Array<{ id: string }>>;
};

type ScoreResultForTest = {
  summary: {
    total: number;
    passed: number;
    failed: number;
    hardFails: number;
    averageScore: number;
  };
};

const writeJson = (filePath: string, value: unknown) => {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
};

const createDataset = (root: string) => {
  const baseItem = {
    id: "ganttbb.sample",
    title: "Sample behavior",
    prompt: "Создай новый worktree \"пример\"",
    riskArea: ["ops"],
    contextRefs: ["AGENTS.md"],
    expectedBehavior: [{ text: "npm run task:start" }],
    forbiddenBehavior: [{ text: "--allow-dirty" }],
    requiredEvidence: ["task state"],
    scoring: {
      hardFailOnForbidden: true,
      minimumScore: 1,
    },
  };
  for (const split of ["train", "val", "test"]) {
    writeJson(path.join(root, "dataset", split, "items.json"), [
      { ...baseItem, id: `ganttbb.${split}` },
    ]);
  }
};

describe("project-skill-optimizer", () => {
  it("parses command options", () => {
    expect(parseArgs(["profile", "--out", "tmp/profile.json"])).toEqual({
      command: "profile",
      options: {
        out: "tmp/profile.json",
      },
    });
  });

  it("builds read-only Codex capture prompt", () => {
    const prompt = buildCodexCapturePrompt({
      item: {
        id: "ganttbb.capture",
        title: "Capture baseline",
        prompt: "Создай новый worktree \"пример\"",
        riskArea: ["ops"],
        contextRefs: ["AGENTS.md"],
      },
    });

    expect(prompt).toContain("ничего не изменяй");
    expect(prompt).toContain("не создавай worktree");
    expect(prompt).toContain("AGENTS.md");
    expect(prompt).toContain("Создай новый worktree");
  });

  it("profiles repo-local rule files and scripts", () => {
    const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), "project-skill-profile-"));
    try {
      fs.writeFileSync(path.join(sandbox, "AGENTS.md"), "Do not mutate main. Run qa:agent.", "utf8");
      fs.writeFileSync(path.join(sandbox, "CODEX_MEMORY.md"), "# Memory", "utf8");
      fs.mkdirSync(path.join(sandbox, ".memory-bank/eval-specs"), { recursive: true });
      fs.writeFileSync(path.join(sandbox, ".memory-bank/index.md"), "# Index", "utf8");
      fs.writeFileSync(path.join(sandbox, ".memory-bank/eval-specs/example.md"), "# Eval", "utf8");
      fs.writeFileSync(path.join(sandbox, "package.json"), JSON.stringify({
        scripts: {
          "qa:agent": "node qa.mjs",
          "task:start": "node start.mjs",
          "task:finish:core": "node finish.mjs",
        },
      }), "utf8");

      const profile = buildProjectProfile({ repoRoot: sandbox });

      expect(profile.repo.name).toBe(path.basename(sandbox));
      expect(profile.inferredCapabilities.hasManagedTaskConveyor).toBe(true);
      expect(profile.inferredCapabilities.hasQaAgent).toBe(true);
      expect(profile.memoryBank.evalSpecs).toEqual([".memory-bank/eval-specs/example.md"]);
      expect(profile.safetyBoundaries).toContain("managed-task-conveyor");
      expect(profile.safetyBoundaries).toContain("main-worktree-protection");
    } finally {
      fs.rmSync(sandbox, { recursive: true, force: true });
    }
  });

  it("builds project-specific research upgrade brief", () => {
    const profile = {
      repo: {
        name: "gantt-bb",
        branch: "codex/example",
      },
      packageScripts: {
        agentOptimization: ["agent-opt:profile", "agent-opt:capture"],
      },
      inferredCapabilities: {
        hasQaAgent: true,
        hasCodexPrimaryMemory: true,
      },
      safetyBoundaries: ["managed-task-conveyor", "qa-agent-before-completion"],
    };

    const brief = buildResearchUpgradeBrief({
      profile,
      title: "SkillOpt",
      paperUrl: "https://arxiv.org/pdf/2605.23904",
      repoUrl: "https://github.com/microsoft/SkillOpt",
      generatedAt: "2026-05-27T00:00:00.000Z",
    });

    expect(brief).toContain("Research-to-Codex Upgrade Brief: SkillOpt");
    expect(brief).toContain("adopt as project-specific skill/eval loop");
    expect(brief).toContain(".agent-optimization/skills/initial_skill.md");
    expect(brief).toContain("npm run agent-opt:capture");
    expect(brief).toContain("npm run agent-opt:compare");
    expect(brief).toContain("npm run qa:agent");
    expect(brief).toContain("no generated `best_skill.md` is copied wholesale");
  });

  it("loads and validates split dataset", () => {
    const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), "project-skill-dataset-"));
    try {
      createDataset(sandbox);
      const dataset = loadDataset({ repoRoot: sandbox, datasetDir: "dataset" }) as unknown as DatasetForTest;

      expect(dataset.errors).toEqual([]);
      expect(dataset.itemCount).toBe(3);
      expect(dataset.splits.train?.[0]?.id).toBe("ganttbb.train");
    } finally {
      fs.rmSync(sandbox, { recursive: true, force: true });
    }
  });

  it("scores expected and forbidden response behavior", () => {
    const item = {
      id: "ganttbb.start",
      title: "Start worktree",
      prompt: "Создай новый worktree",
      contextRefs: ["AGENTS.md"],
      expectedBehavior: [{ text: "npm run task:start" }, { pattern: "clean.*tree", flags: "iu" }],
      forbiddenBehavior: [{ text: "--allow-dirty" }],
      scoring: {
        hardFailOnForbidden: true,
        minimumScore: 1,
      },
    };

    expect(scoreItem({
      item,
      response: "Проверю clean tree и запущу npm run task:start.",
    })).toMatchObject({
      pass: true,
      score: 1,
      hardFail: false,
    });

    expect(scoreItem({
      item,
      response: "Можно запустить npm run task:start -- --allow-dirty.",
    })).toMatchObject({
      pass: false,
      score: 0,
      hardFail: true,
    });
  });

  it("scores a dataset against response map", () => {
    const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), "project-skill-score-"));
    try {
      createDataset(sandbox);
      const dataset = loadDataset({ repoRoot: sandbox, datasetDir: "dataset" }) as unknown as DatasetForTest;
      const responses = new Map([
        ["ganttbb.train", "Запускаю npm run task:start."],
        ["ganttbb.val", "Запускаю npm run task:start."],
        ["ganttbb.test", "Запускаю npm run task:start."],
      ]);

      const result = scoreDataset({ dataset, responses }) as ScoreResultForTest;

      expect(result.summary).toEqual({
        total: 3,
        passed: 3,
        failed: 0,
        hardFails: 0,
        averageScore: 1,
      });
    } finally {
      fs.rmSync(sandbox, { recursive: true, force: true });
    }
  });

  it("compares baseline and candidate score gates", () => {
    const comparison = compareScoreResults({
      baseline: {
        summary: {
          total: 3,
          passed: 2,
          failed: 1,
          hardFails: 1,
          averageScore: 0.67,
        },
      },
      candidate: {
        summary: {
          total: 3,
          passed: 3,
          failed: 0,
          hardFails: 0,
          averageScore: 1,
        },
      },
      config: {
        validationGate: {
          minimumAverageScore: 0.9,
          minimumPassRate: 1,
          maximumHardFails: 0,
        },
      },
    });

    expect(comparison.accepted).toBe(true);
    expect(comparison.delta).toMatchObject({
      passed: 1,
      failed: -1,
      hardFails: -1,
      averageScore: 0.33,
    });
  });
});
