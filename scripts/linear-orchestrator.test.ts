import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { SpawnSyncReturns } from "node:child_process";
import { describe, expect, it } from "vitest";
import {
  buildCodexExecArgs,
  buildFailureComment,
  buildReviewComment,
  buildTaskStartArgs,
  claimIssueRun,
  createLinearGraphqlClient,
  executeIssueRun,
  extractJsonObjectFromOutput,
  extractPromptTemplate,
  isIssueEligible,
  loadConfig,
  redactSecrets,
  renderAgentPrompt,
  resolveLinearSetup,
  summarizeProcessResult,
  validateConfigForLinear,
} from "./linear-orchestrator.mjs";

const makeTempDir = (prefix: string) => fs.mkdtempSync(path.join(os.tmpdir(), prefix));

const processResult = ({
  status,
  stdout = "",
  stderr = "",
}: {
  status: number | null;
  stdout?: string;
  stderr?: string;
}): SpawnSyncReturns<string> => ({
  pid: 0,
  output: [null, stdout, stderr],
  stdout,
  stderr,
  status,
  signal: null,
});

const baseConfig = {
  repoRoot: "/tmp/gantt-bb",
  configPath: "/tmp/gantt-bb/.codex/linear-orchestrator.local.json",
  linearApiKey: "lin_api_key_1234567890",
  teamId: "team-1",
  teamKey: "ENG",
  triggerLabel: "agent-ready",
  pollIntervalMs: 60000,
  maxConcurrentAgents: 1,
  baseRef: "origin/main",
  workflowPath: "WORKFLOW.md",
  statuses: {
    inProgress: "In Progress",
    review: "In Review",
    blocked: "Blocked",
  },
  codex: {
    command: "codex",
    model: "",
    sandbox: "workspace-write",
    approvalPolicy: "never",
    timeoutMs: 3600000,
  },
  linear: {
    apiUrl: "https://api.linear.app/graphql",
    issueLimit: 10,
  },
};

const issue = {
  id: "issue-1",
  identifier: "ENG-42",
  title: "Add report export",
  description: "Implement CSV export",
  url: "https://linear.app/acme/issue/ENG-42/add-report-export",
  archivedAt: null,
  state: {
    id: "todo-state",
    name: "Todo",
    type: "unstarted",
  },
  labels: {
    nodes: [
      {
        id: "label-1",
        name: "agent-ready",
      },
    ],
  },
};

const setupData = {
  viewer: {
    id: "viewer-1",
    name: "Agent Operator",
    email: "agent@example.com",
  },
  teams: {
    nodes: [
      {
        id: "team-1",
        key: "ENG",
        name: "Engineering",
        states: {
          nodes: [
            { id: "state-progress", name: "In Progress", type: "started", position: 10 },
            { id: "state-review", name: "In Review", type: "started", position: 20 },
            { id: "state-blocked", name: "Blocked", type: "unstarted", position: 30 },
          ],
        },
      },
    ],
  },
  issueLabels: {
    nodes: [
      {
        id: "label-1",
        name: "agent-ready",
        team: {
          id: "team-1",
          key: "ENG",
          name: "Engineering",
        },
      },
    ],
  },
};

describe("linear-orchestrator config and safety", () => {
  it("loads local config with env overrides and keeps token separate", () => {
    const repoRoot = makeTempDir("linear-orchestrator-config-");
    try {
      const configPath = path.join(repoRoot, ".codex", "linear-orchestrator.local.json");
      fs.mkdirSync(path.dirname(configPath), { recursive: true });
      fs.writeFileSync(
        configPath,
        JSON.stringify({
          teamKey: "OPS",
          statuses: {
            review: "Human Review",
          },
          codex: {
            model: "gpt-5.4",
          },
        }),
        "utf8",
      );

      const config = loadConfig({
        explicitPath: configPath,
        env: {
          ...process.env,
          LINEAR_API_KEY: "lin_12345678901234567890",
          LINEAR_TEAM_KEY: "ENG",
        },
      });

      expect(config.teamKey).toBe("ENG");
      expect(config.statuses.review).toBe("Human Review");
      expect(config.statuses.inProgress).toBe("In Progress");
      expect(config.codex.model).toBe("gpt-5.4");
      expect(config.linearApiKey).toBe("lin_12345678901234567890");
    } finally {
      fs.rmSync(repoRoot, { recursive: true, force: true });
    }
  });

  it("requires a token and team selector before network setup", () => {
    const validationIssues = validateConfigForLinear({
      ...baseConfig,
      linearApiKey: "",
      teamId: "",
      teamKey: "",
    });

    expect(validationIssues).toContain("LINEAR_API_KEY is required.");
    expect(validationIssues).toContain("Set teamId or teamKey in local config or env.");
  });

  it("redacts common secret fields and token-looking values", () => {
    const redacted = redactSecrets({
      LINEAR_API_KEY: "lin_123456789012345678901234567890",
      nested: {
        authorization: "Bearer abcdefghijklmnopqrstuvwxyz1234567890",
        safe: "visible",
      },
    });

    expect(redacted.LINEAR_API_KEY).toBe("[REDACTED]");
    expect(redacted.nested.authorization).toBe("[REDACTED]");
    expect(redacted.nested.safe).toBe("visible");
  });

  it("turns GraphQL errors into redacted exceptions", async () => {
    const client = createLinearGraphqlClient({
      apiUrl: "https://api.linear.app/graphql",
      apiKey: "lin_12345678901234567890",
      fetchImpl: async () => new Response(
        JSON.stringify({
          errors: [
            {
              message: "Token lin_12345678901234567890 was rejected",
            },
          ],
        }),
        { status: 200 },
      ),
    });

    await expect(client({ query: "{ viewer { id } }" })).rejects.toThrow("lin_…7890");
  });
});

describe("linear-orchestrator setup and eligibility", () => {
  it("resolves team, workflow states and trigger label", () => {
    const resolved = resolveLinearSetup({ config: baseConfig, setupData });

    expect(resolved.team.id).toBe("team-1");
    expect(resolved.states.inProgress.id).toBe("state-progress");
    expect(resolved.states.review.id).toBe("state-review");
    expect(resolved.states.blocked.id).toBe("state-blocked");
    expect(resolved.triggerLabel.id).toBe("label-1");
  });

  it("accepts only issues with the trigger label and non-terminal state", () => {
    expect(isIssueEligible({ issue, config: baseConfig, runsDir: null }).eligible).toBe(true);

    expect(
      isIssueEligible({
        issue: {
          ...issue,
          labels: { nodes: [] },
        },
        config: baseConfig,
        runsDir: null,
      }),
    ).toEqual({ eligible: false, reason: "missing_trigger_label" });

    expect(
      isIssueEligible({
        issue: {
          ...issue,
          state: { id: "done", name: "Done", type: "completed" },
        },
        config: baseConfig,
        runsDir: null,
      }),
    ).toEqual({ eligible: false, reason: "terminal_state:completed" });
  });

  it("rejects issues already locked by an active local run", () => {
    const runsDir = makeTempDir("linear-orchestrator-runs-");
    try {
      const claim = claimIssueRun({ runsDir, issue, config: baseConfig });
      expect(claim.claimed).toBe(true);

      const eligibility = isIssueEligible({ issue, config: baseConfig, runsDir });
      expect(eligibility).toEqual({ eligible: false, reason: "active_local_run" });
    } finally {
      fs.rmSync(runsDir, { recursive: true, force: true });
    }
  });
});

describe("linear-orchestrator prompts and commands", () => {
  it("extracts the prompt template and renders issue placeholders", () => {
    const template = extractPromptTemplate([
      "---",
      "name: demo",
      "---",
      "# Contract",
      "",
      "## Prompt Template",
      "Task {{issue_identifier}}: {{issue_title}}",
      "{{issue_description}}",
      "",
      "## Review Handoff",
      "later",
    ].join("\n"));

    expect(template).toBe("Task {{issue_identifier}}: {{issue_title}}\n{{issue_description}}");
    expect(renderAgentPrompt({ template, issue })).toContain("Task ENG-42: Add report export");
    expect(renderAgentPrompt({ template, issue })).toContain("Implement CSV export");
  });

  it("builds task:start and codex exec commands without opening Codex Desktop", () => {
    const prompt = "Implement the Linear issue";
    expect(buildTaskStartArgs({ config: baseConfig, issue, prompt })).toEqual([
      "run",
      "task:start",
      "--",
      "--title",
      "ENG-42 Add report export",
      "--seed-message",
      prompt,
      "--base-ref",
      "origin/main",
      "--no-open",
      "--no-new-chat",
      "--no-seed-message",
    ]);

    expect(buildCodexExecArgs({ config: baseConfig, worktreePath: "/tmp/worktree" })).toEqual([
      "exec",
      "--cd",
      "/tmp/worktree",
      "--sandbox",
      "workspace-write",
      "--ask-for-approval",
      "never",
      "-",
    ]);
  });

  it("extracts the final JSON object from noisy task:start output", () => {
    const parsed = extractJsonObjectFromOutput([
      "From github.com:repo",
      "{\"status\":\"ok\",\"taskId\":\"task-1\",\"worktreePath\":\"/tmp/w\"}",
    ].join("\n"));

    expect(parsed).toEqual({
      status: "ok",
      taskId: "task-1",
      worktreePath: "/tmp/w",
    });
  });
});

describe("linear-orchestrator run handling", () => {
  it("summarizes process failures without leaking full output", () => {
    const summary = summarizeProcessResult({
      status: null,
      signal: "SIGTERM",
      error: new Error("spawn timed out"),
      stdout: "ok",
      stderr: `Authorization: Bearer abcdefghijklmnopqrstuvwxyz1234567890`,
    });

    expect(summary.status).toBeNull();
    expect(summary.signal).toBe("SIGTERM");
    expect(summary.error).toBe("spawn timed out");
    expect(summary.stderrTail).toContain("Authorization: Bearer [REDACTED]");
  });

  it("writes review handoff comments with branch, worktree, QA and preview data", () => {
    const comment = buildReviewComment({
      issue,
      runRecord: {
        task: {
          branch: "codex/task",
          worktreePath: "/tmp/worktree",
        },
        codex: {
          exitCode: 0,
        },
        qa: {
          preview: {
            frontendUrl: "http://127.0.0.1:3100/gant",
            backendUrl: "http://127.0.0.1:4100/api/health",
          },
        },
      },
      changedFiles: ["scripts/linear-orchestrator.mjs"],
    });

    expect(comment).toContain("Branch: `codex/task`");
    expect(comment).toContain("task:qa:agent: PASS");
    expect(comment).toContain("scripts/linear-orchestrator.mjs");
    expect(comment).toContain("Merge/main/deploy are intentionally manual");
  });

  it("writes blocked comments for failed runs", () => {
    const comment = buildFailureComment({
      issue,
      runRecord: {
        task: {
          branch: "codex/task",
          worktreePath: "/tmp/worktree",
        },
      },
      reason: "task:qa:agent failed",
    });

    expect(comment).toContain("Reason: task:qa:agent failed");
    expect(comment).toContain("Next step: inspect the worktree/run record");
  });

  it("marks a run failed and sends blocked state when QA fails", async () => {
    const repoRoot = makeTempDir("linear-orchestrator-exec-");
    const worktreePath = path.join(repoRoot, "worktree");
    const statePath = path.join(repoRoot, "state.json");
    const runPath = path.join(repoRoot, "run.json");
    fs.mkdirSync(worktreePath, { recursive: true });
    fs.writeFileSync(path.join(repoRoot, "WORKFLOW.md"), "## Prompt Template\nDo {{issue_identifier}}", "utf8");
    fs.writeFileSync(statePath, JSON.stringify({ previewFrontendUrl: "http://preview" }), "utf8");

    const calls: string[] = [];
    const graphql = async ({ query, variables }: { query: string; variables: Record<string, unknown> }) => {
      if (query.includes("issueUpdate")) {
        calls.push(`state:${(variables.input as { stateId: string }).stateId}`);
        return { issueUpdate: { success: true, issue: { id: issue.id } } };
      }
      if (query.includes("commentCreate")) {
        calls.push(`comment:${(variables.input as { body: string }).body.split("\n")[0]}`);
        return { commentCreate: { success: true, comment: { id: "comment-1" } } };
      }
      throw new Error("unexpected query");
    };
    const commandRunner = (command: string, args: string[]) => {
      if (command === "npm" && args.includes("task:start")) {
        return processResult({
          status: 0,
          stdout: JSON.stringify({
            taskId: "task-1",
            branch: "codex/task",
            worktreePath,
            statePath,
          }),
        });
      }
      if (command === "codex") {
        return processResult({ status: 0, stdout: "done" });
      }
      return processResult({ status: 1, stderr: "qa failed" });
    };

    try {
      const record = await executeIssueRun({
        repoRoot,
        config: {
          ...baseConfig,
          repoRoot,
          workflowPath: "WORKFLOW.md",
        },
        setup: resolveLinearSetup({ config: baseConfig, setupData }),
        issue,
        runPath,
        record: {
          issueId: issue.id,
          issueIdentifier: issue.identifier,
          issueTitle: issue.title,
          status: "claimed",
          createdAt: "2026-05-05 12:00:00",
          updatedAt: "2026-05-05 12:00:00",
        },
        graphql,
        commandRunner,
      });

      expect(record.status).toBe("failed");
      expect(record.result).toEqual({ status: "FAIL", reason: "task:qa:agent failed" });
      expect(calls).toContain("state:state-progress");
      expect(calls).toContain("state:state-blocked");
      expect(calls.some((call) => call.startsWith("comment:Linear agent blocked"))).toBe(true);
    } finally {
      fs.rmSync(repoRoot, { recursive: true, force: true });
    }
  });
});
