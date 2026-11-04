import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  TRIZ_STATUS,
  TRIZ_TRIGGER_REASONS,
  appendTrizUsageLog,
  classifyImpactZones,
  detectCrossModuleConflict,
  detectHistoricalRecurrence,
  detectQaChunkExhausted,
  detectQaRepeatStage,
  ensureTrizDefaults,
  evaluateTrizTriggers,
  markTrizApplied,
  markTrizRequired,
} from "./triz-trigger.mjs";

const tmpDirs: string[] = [];

afterEach(() => {
  while (tmpDirs.length > 0) {
    const dir = tmpDirs.pop();
    if (!dir) {
      continue;
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("triz-trigger helpers", () => {
  it("writes managed entries to the artifact sink without creating a tracked journal", () => {
    const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), "triz-artifact-"));
    tmpDirs.push(repoRoot);
    let saved = "";
    const result = appendTrizUsageLog({ repoRoot, timestamp: "2026-11-04", taskId: "task", branch: "codex/task",
      title: "fixture", eventName: "TRIZ_TRIGGER", status: "required", reasons: [], summary: "preserved", details: {},
      writeEntry: (content: string) => { saved = content; return "artifact-path"; } });
    expect(result).toBe("artifact-path");
    expect(saved).toContain("preserved");
    expect(fs.existsSync(path.join(repoRoot, "Docs/triz-usage-log.md"))).toBe(false);
  });
  it("detects impact zones and cross-module conflict", () => {
    const changedFiles = ["src/app/page.tsx", "backend/src/routes/state.js", "src/lib/schedule/calc.ts"];
    expect(classifyImpactZones(changedFiles)).toEqual(["api", "core", "ui"]);

    const conflict = detectCrossModuleConflict(changedFiles);
    expect(conflict?.zones).toEqual(["api", "core", "ui"]);
  });

  it("detects repeated failing stage in consecutive attempts", () => {
    const repeated = detectQaRepeatStage([
      { status: "PASS", firstFailedStage: null },
      { status: "FAIL", firstFailedStage: "lintInitial" },
      { status: "FAIL", firstFailedStage: "lintInitial" },
    ]);

    expect(repeated).not.toBeNull();
    expect(repeated?.stage).toBe("lintInitial");
    expect(repeated?.repeatCount).toBe(2);
  });

  it("detects chunk exhaustion after three failed attempts", () => {
    const exhausted = detectQaChunkExhausted({
      qaPassed: false,
      chunkAttempts: [
        { status: "FAIL" },
        { status: "FAIL" },
        { status: "FAIL" },
      ],
    });

    expect(exhausted?.attempts).toBe(3);
  });

  it("updates state when TRIZ trigger is required and later applied", () => {
    const state = ensureTrizDefaults({});
    expect(state.trizStatus).toBe(TRIZ_STATUS.NOT_NEEDED);

    const required = markTrizRequired({
      state,
      reasons: [TRIZ_TRIGGER_REASONS.CROSS_MODULE_CONFLICT],
      timestamp: "2026-02-24 20:00:00",
      summary: "Detected multi-zone conflict",
    });

    expect(required.newReasons).toEqual([TRIZ_TRIGGER_REASONS.CROSS_MODULE_CONFLICT]);
    expect(state.trizStatus).toBe(TRIZ_STATUS.REQUIRED);
    expect(state.trizTriggeredAt).toBe("2026-02-24 20:00:00");

    markTrizApplied({
      state,
      timestamp: "2026-02-24 20:05:00",
      summary: "Applied TRIZ principles 1 and 10",
    });

    expect(state.trizStatus).toBe(TRIZ_STATUS.APPLIED);
    expect(state.trizLastAppliedAt).toBe("2026-02-24 20:05:00");
  });

  it("detects historical recurrence from plans/qa log/change ledger", () => {
    const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), "triz-history-"));
    tmpDirs.push(repoRoot);

    fs.mkdirSync(path.join(repoRoot, "plans"), { recursive: true });
    fs.mkdirSync(path.join(repoRoot, "Docs"), { recursive: true });

    fs.writeFileSync(path.join(repoRoot, "plans", "2026-02-24-2000-heatmap-fix.md"), "heatmap regression fix", "utf8");
    fs.writeFileSync(path.join(repoRoot, "Docs", "qa-implementation-log.md"), "", "utf8");
    fs.writeFileSync(path.join(repoRoot, "Docs", "change-ledger.md"), "", "utf8");

    const historical = detectHistoricalRecurrence({
      repoRoot,
      title: "Исправить heatmap ошибку загрузки",
      changedFiles: ["src/app/page.tsx"],
    });

    expect(historical.matched).toBe(true);
    expect(historical.matches.length).toBeGreaterThan(0);
  });

  it("evaluates all triggers and writes TRIZ usage log", () => {
    const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), "triz-log-"));
    tmpDirs.push(repoRoot);

    fs.mkdirSync(path.join(repoRoot, "plans"), { recursive: true });
    fs.mkdirSync(path.join(repoRoot, "Docs"), { recursive: true });
    fs.writeFileSync(path.join(repoRoot, "plans", "2026-02-24-2100-gantt-heatmap.md"), "gantt heatmap issue", "utf8");
    fs.writeFileSync(path.join(repoRoot, "Docs", "qa-implementation-log.md"), "", "utf8");
    fs.writeFileSync(path.join(repoRoot, "Docs", "change-ledger.md"), "", "utf8");

    const trigger = evaluateTrizTriggers({
      repoRoot,
      title: "Gantt heatmap повторная ошибка",
      changedFiles: ["src/app/page.tsx", "backend/src/routes/state.js"],
      qaAttempts: [
        { status: "FAIL", firstFailedStage: "lintInitial" },
        { status: "FAIL", firstFailedStage: "lintInitial" },
      ],
      chunkAttempts: [
        { status: "FAIL" },
        { status: "FAIL" },
        { status: "FAIL" },
      ],
      qaPassed: false,
    });

    expect(trigger.reasons).toContain(TRIZ_TRIGGER_REASONS.CROSS_MODULE_CONFLICT);
    expect(trigger.reasons).toContain(TRIZ_TRIGGER_REASONS.QA_REPEAT_STAGE);
    expect(trigger.reasons).toContain(TRIZ_TRIGGER_REASONS.QA_CHUNK_EXHAUSTED);
    expect(trigger.reasons).toContain(TRIZ_TRIGGER_REASONS.HISTORICAL_RECURRENCE);

    const logPath = appendTrizUsageLog({
      repoRoot,
      timestamp: "2026-02-24 21:05:00",
      taskId: "20260224-210500-abcd",
      branch: "codex/20260224-210500-abcd-test",
      title: "TRIZ trigger test",
      eventName: "TRIZ_TRIGGER",
      status: "required",
      reasons: trigger.reasons,
      summary: "Trigger set for repeated QA + historical recurrence",
      details: trigger.details,
    });

    const content = fs.readFileSync(logPath, "utf8");
    expect(content).toContain("TRIZ Usage Log");
    expect(content).toContain("TRIZ_TRIGGER");
    expect(content).toContain("qa_repeat_stage");
  });
});
