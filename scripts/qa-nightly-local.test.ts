import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { afterEach, describe, expect, it } from "vitest";
import { consecutivePasses, finalizeReport, isolatedEnv, runStages, scheduleState, snapshot, stages, validateSource } from "./qa-nightly-local.mjs";
import { checkArchive, extractTools, sha256 } from "./nightly-tools.mjs";

const scratch: string[] = [];
const temp = () => { const root = fs.mkdtempSync(path.join(os.tmpdir(), "nightly-test-")); scratch.push(root); return root; };
afterEach(() => { for (const root of scratch.splice(0)) fs.rmSync(root, { recursive: true, force: true }); });
const sha = "a".repeat(40);
const clean = { branch: "main", dirty: false, sha, remoteSha: sha, canonical: true, candidate: null, digest: "digest" };

describe("local Nightly source proof", () => {
  it("accepts only clean fresh canonical main in scheduled mode", () => {
    expect(() => validateSource(clean)).not.toThrow();
    for (const change of [{ dirty: true }, { remoteSha: "b".repeat(40) }, { remoteSha: "" }, { canonical: false }, { branch: "codex/task" }]) {
      expect(() => validateSource({ ...clean, ...change })).toThrow();
    }
  });
  it("binds candidate authorization to exact digest and codex branch", () => {
    expect(() => validateSource({ ...clean, branch: "codex/task", dirty: true, candidate: "digest" })).not.toThrow();
    expect(() => validateSource({ ...clean, branch: "codex/task", candidate: "old" })).toThrow();
    expect(() => validateSource({ ...clean, candidate: "digest" })).toThrow();
  });
  it("detects tracked, new and deleted files without including ignored secrets/data", () => {
    const root = temp();
    execFileSync("git", ["init", "--quiet"], { cwd: root });
    fs.writeFileSync(path.join(root, ".gitignore"), ".env\nbackend/data/\n");
    fs.writeFileSync(path.join(root, "file.txt"), "original");
    execFileSync("git", ["add", "."], { cwd: root });
    const original = snapshot(root);
    fs.writeFileSync(path.join(root, ".env"), "private fixture");
    fs.mkdirSync(path.join(root, "backend/data"), { recursive: true });
    fs.writeFileSync(path.join(root, "backend/data/test.sqlite"), "private fixture");
    expect(snapshot(root).digest).toBe(original.digest);
    fs.writeFileSync(path.join(root, "file.txt"), "changed");
    expect(snapshot(root).digest).not.toBe(original.digest);
    fs.unlinkSync(path.join(root, "file.txt"));
    const deleted = snapshot(root).digest;
    fs.writeFileSync(path.join(root, "new.txt"), "new");
    expect(snapshot(root).digest).not.toBe(deleted);
    expect(snapshot(root, false).digest).toBe(deleted);
  });
  it("rejects symlinks and forced tracked environment files", () => {
    const root = temp();
    execFileSync("git", ["init", "--quiet"], { cwd: root });
    fs.symlinkSync("/etc/hosts", path.join(root, "link"));
    expect(() => snapshot(root)).toThrow(/regular file/);
    fs.unlinkSync(path.join(root, "link"));
    fs.writeFileSync(path.join(root, ".env"), "fixture");
    expect(() => snapshot(root)).toThrow(/Unsafe/);
  });
});

describe("mandatory gates", () => {
  it("matches the five package stages and the GitHub workflow order", () => {
    const scripts = JSON.parse(fs.readFileSync("package.json", "utf8")).scripts;
    expect(stages.slice(2).map((stage: string) => `npm run ${stage}`).join(" && ")).toBe(scripts["qa:nightly"]);
    const workflow = fs.readFileSync(".github/workflows/qa-nightly.yml", "utf8");
    const offsets = stages.slice(2).map((stage: string) => workflow.indexOf(`run: npm run ${stage}`));
    expect(offsets.every((offset: number, i: number) => offset >= 0 && (!i || offset > offsets[i - 1]))).toBe(true);
    expect(workflow).not.toMatch(/^  schedule:/m);
    expect(workflow).toContain("workflow_dispatch:");
  });
  it("runs every gate exactly once in order", () => {
    const seen: string[] = [];
    const result = runStages({ execute: (stage: string) => { seen.push(stage); return 0; }, check: () => undefined });
    expect(seen).toEqual(stages);
    expect(result.firstFailure).toBeNull();
    expect(result.results.every((r: { status: string }) => r.status === "PASS")).toBe(true);
  });
  it.each(stages)("preserves first failure at %s and skips all subsequent gates", (failed: string) => {
    const seen: string[] = [];
    const result = runStages({ execute: (stage: string) => { seen.push(stage); return stage === failed ? 1 : 0; }, check: () => undefined });
    expect(result.firstFailure).toBe(failed);
    expect(seen).toEqual(stages.slice(0, stages.indexOf(failed) + 1));
    expect(result.results.filter((r: { status: string }) => r.status === "FAIL")).toHaveLength(1);
  });
  it("fails a successful command that changes the snapshot", () => {
    let changed = false;
    const result = runStages({ execute: () => { changed = true; return 0; }, check: () => { if (changed) throw new Error("drift"); } });
    expect(result.firstFailure).toBe("snapshot-integrity");
    expect(result.results[0].status).toBe("FAIL");
    expect(result.results.slice(1).every((r: { status: string }) => r.status === "SKIP")).toBe(true);
  });
  it("does not hide a real stage failure behind subsequent drift", () => {
    let changed = false;
    const result = runStages({ execute: () => { changed = true; return 1; }, check: () => { if (changed) throw new Error("drift"); } });
    expect(result.firstFailure).toBe("workflow-lint");
  });
  it("reports a command startup exception against the actual stage", () => {
    const result = runStages({ execute: () => { throw new Error("cannot spawn"); }, check: () => undefined });
    expect(result.firstFailure).toBe("workflow-lint");
  });
  it("blocks missing or corrupted pinned tools", () => {
    const root = temp();
    expect(() => extractTools(root, path.join(root, "bin"))).toThrow(/Missing|support/);
    expect(() => checkArchive(Buffer.from("changed"), { name: "tool", sha256: sha256("expected") })).toThrow(/checksum/);
  });
  it("does not inherit production credentials or QA weakening overrides", () => {
    const env = isolatedEnv({ PATH: "/bin", HOME: "/home/test", GH_TOKEN: "fixture", DB_PATH: "/production", QA_SKIP_WEBSERVER: "1", PERF_GUARD: "0", NODE_OPTIONS: "--require=bad.js" });
    expect(env).toEqual({ PATH: "/bin", HOME: "/home/test", CI: "1", NEXT_TELEMETRY_DISABLED: "1", GIT_TERMINAL_PROMPT: "0" });
  });
  it("cannot seal PASS when final source read-back or export cleanup fails", () => {
    let cleaned = false;
    expect(finalizeReport({ status: "PASS", firstFailure: null }, false, () => { cleaned = true; })).toMatchObject({ status: "FAIL", firstFailure: "source-postflight" });
    expect(cleaned).toBe(false);
    expect(finalizeReport({ status: "PASS", firstFailure: null }, true, () => { throw new Error("busy export"); })).toMatchObject({ status: "FAIL", firstFailure: "artifact-cleanup" });
    expect(finalizeReport({ status: "FAIL", firstFailure: "qa:security" }, false, () => { cleaned = true; })).toMatchObject({ status: "FAIL", firstFailure: "qa:security" });
    expect(finalizeReport({ status: "PASS", firstFailure: null }, true, () => { cleaned = true; })).toMatchObject({ status: "PASS", sourceUnchanged: true });
    expect(cleaned).toBe(true);
  });
});

describe("scheduled evidence", () => {
  const pass = (slot: string) => ({ slot, mode: "scheduled", status: "PASS", freshness: "on_time", sourceUnchanged: true, sha, remoteSha: sha, digest: "a".repeat(64), results: stages.map((stage: string) => ({ stage, status: "PASS" })) });
  it("uses Kirov 00:15 boundaries and reports missed days", () => {
    expect(scheduleState(new Date("2026-09-08T21:14:00Z")).slot).toBe("2026-09-08");
    const state = scheduleState(new Date("2026-09-08T21:16:00Z"), [pass("2026-09-06")]);
    expect(state).toMatchObject({ slot: "2026-09-09", freshness: "on_time", missedDays: 2 });
    expect(scheduleState(new Date("2026-09-09T06:00:00Z")).freshness).toBe("late");
    expect(scheduleState(new Date("2026-09-08T21:16:00Z")).missedDays).toBeNull();
  });
  it("counts only consecutive unique timely scheduled PASS, never candidate/manual evidence", () => {
    const reports = [pass("2026-09-07"), pass("2026-09-08"), pass("2026-09-09")];
    expect(consecutivePasses(reports)).toBe(3);
    expect(consecutivePasses([...reports, { ...pass("2026-09-10"), mode: "candidate" }])).toBe(3);
    expect(consecutivePasses([...reports, { ...pass("2026-09-10"), status: "INCOMPLETE" }])).toBe(0);
    expect(consecutivePasses([...reports, { ...pass("2026-09-10"), freshness: "late" }])).toBe(0);
    expect(consecutivePasses([...reports, pass("2026-09-11")])).toBe(1);
    expect(consecutivePasses([...reports, pass("2026-09-09")])).toBe(0);
    expect(consecutivePasses([{ ...pass("2026-09-10"), results: [] }])).toBe(0);
    expect(consecutivePasses([{ ...pass("2026-09-10"), sourceUnchanged: false }])).toBe(0);
  });
});
