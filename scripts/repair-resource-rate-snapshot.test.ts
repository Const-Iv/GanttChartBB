import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { prepareRateSnapshotRecovery, runRateSnapshotRepair } from "./repair-resource-rate-snapshot.mjs";

const roots: string[] = [];
const fixture = () => {
  const root = mkdtempSync(path.join(os.tmpdir(), "gantt-rate-repair-"));
  roots.push(root);
  return { root, inputPath: path.join(root, "export.json"), outputDir: path.join(root, "candidate") };
};
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })));
const rate = (id: string, hourlyRate: number, effectiveDate = "2026-11-01T21:00:00.000Z", resourceId = "employee") =>
  ({ id, resourceId, hourlyRate, effectiveDate, note: `metadata-${id}` });
const snapshot = (resourceRates = [rate("first", 10), rate("second", 20, "2026-11-02T12:00:00.000Z")]) => ({
  projectName: "Recovery test", resources: [{ id: "employee" }, { id: "other" }], resourceRates,
  tasks: [{ id: "task", data: { hours: 7 } }], assignments: [{ id: "assignment" }], custom: { kept: true },
});
const digest = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

describe("offline resource-rate snapshot recovery", () => {
  it.each(["2026-11-02T12:00:00.000Z", "2026-11-01T21:00:00.000Z"])(
    "rejects differing amounts regardless of timestamp order (%s), before any output", effectiveDate => {
      const files = fixture();
      const source = JSON.stringify(snapshot([rate("first", 10), rate("second", 20, effectiveDate)]));
      writeFileSync(files.inputPath, source);
      expect(() => runRateSnapshotRepair(files)).toThrow(/однозначно/);
      expect(existsSync(files.outputDir)).toBe(false);
      expect(readFileSync(files.inputPath, "utf8")).toBe(source);
    },
  );

  it("uses an explicit selection without touching future rates, other employees or non-rate payload data", () => {
    const future = rate("future", 99, "2026-11-09T21:00:00.000Z");
    const other = rate("other-rate", 35, undefined, "other");
    const state = snapshot([...snapshot().resourceRates, future, other]);
    const payload = { state, viewState: { tab: "team" }, envelopeMetadata: [1, 2, 3] };
    const before = structuredClone(payload);
    const result = prepareRateSnapshotRecovery(payload, ["first"]);
    expect(result.repairedPayload).toEqual({ ...payload, state: { ...state, resourceRates: [future, other, state.resourceRates[0]] } });
    expect(payload).toEqual(before);
    expect(result.counts).toEqual({ sourceRateCount: 4, repairedRateCount: 3, removedRateCount: 1,
      duplicateDayCount: 1, resolvedDayCount: 1, collapsedSameAmountDayCount: 0 });
    expect(result.selectedEntryIds).toEqual(["first"]);
    expect(result.notices).toEqual([expect.objectContaining({ kind: "explicit-selection", keptEntryId: "first", removedCount: 1 })]);
  });

  it("collapses identical amounts safely and reports the removed row", () => {
    const input = snapshot([rate("first", 10), rate("second", 10)]);
    const result = prepareRateSnapshotRecovery(input);
    expect(result.repairedPayload.resourceRates).toEqual([input.resourceRates[1]]);
    expect(result.counts.collapsedSameAmountDayCount).toBe(1);
    expect(result.notices[0]).toMatchObject({ kind: "identical-amount-collapse", removedCount: 1 });
  });

  it.each([
    { payload: snapshot([rate("", 10)]), choices: [], message: /IDs/ },
    { payload: snapshot([rate("same", 10), rate("same", 10)]), choices: [], message: /IDs/ },
    { payload: snapshot(), choices: ["missing"], message: /Unknown/ },
    { payload: snapshot(), choices: ["first", "second"], message: /Only one/ },
    { payload: snapshot(), choices: ["first", "first"], message: /Only one/ },
    { payload: snapshot([rate("single", 10)]), choices: ["single"], message: /outside/ },
    { payload: snapshot([rate("bad", -1), rate("valid", 20)]), choices: ["valid"], message: /прочитать/ },
    { payload: snapshot([rate("bad", 10, "2026-02-30")]), choices: [], message: /прочитать/ },
    { payload: { projectName: "Missing arrays" }, choices: [], message: /snapshot/ },
  ])("rejects invalid entries or invalid choices: $message", ({ payload, choices, message }) => {
    expect(() => prepareRateSnapshotRecovery(payload, choices)).toThrow(message);
  });

  it.each([null, {}, "first", [""]])("rejects a malformed resolutions array before writing: %j", choices => {
    const files = fixture();
    writeFileSync(files.inputPath, JSON.stringify(snapshot()));
    expect(() => runRateSnapshotRepair({ ...files, selectedEntryIds: choices })).toThrow(/array/);
    expect(existsSync(files.outputDir)).toBe(false);
  });

  it("writes exact rollback bytes, verified hashes and private modes without modifying input", () => {
    const files = fixture();
    const bytes = Buffer.from(` \n${JSON.stringify(snapshot(), null, "\t")}\n\n`);
    writeFileSync(files.inputPath, bytes);
    const result = runRateSnapshotRepair({ ...files, selectedEntryIds: ["second"] });
    const backup = readFileSync(path.join(files.outputDir, "source-backup.json"));
    const candidate = readFileSync(path.join(files.outputDir, "repaired.json"));
    const receipt = JSON.parse(readFileSync(path.join(files.outputDir, "receipt.json"), "utf8"));
    expect(result.verified).toBe(true);
    expect(backup.equals(bytes)).toBe(true);
    expect(readFileSync(files.inputPath).equals(bytes)).toBe(true);
    expect(receipt).toEqual(result.receipt);
    expect(receipt).toMatchObject({ status: "prepared-offline", sourceSha256: digest(bytes), candidateSha256: digest(candidate), selectedEntryIds: ["second"] });
    expect(JSON.parse(candidate.toString()).resourceRates).toEqual([snapshot().resourceRates[1]]);
    expect(statSync(files.outputDir).mode & 0o777).toBe(0o700);
    for (const name of ["source-backup.json", "repaired.json", "receipt.json"]) {
      expect(statSync(path.join(files.outputDir, name)).mode & 0o777).toBe(0o600);
    }
  });

  it.each(["directory", "file"])("refuses an existing destination %s without overwriting", kind => {
    const files = fixture();
    writeFileSync(files.inputPath, JSON.stringify(snapshot([])));
    if (kind === "directory") mkdirSync(files.outputDir);
    else writeFileSync(files.outputDir, "keep me");
    expect(() => runRateSnapshotRepair(files)).toThrow(/EEXIST/);
    if (kind === "file") expect(readFileSync(files.outputDir, "utf8")).toBe("keep me");
  });

  it("CLI reads reviewable resolution IDs from a file and advertises its offline boundary", () => {
    const script = path.resolve("scripts/repair-resource-rate-snapshot.mjs");
    const help = spawnSync(process.execPath, [script, "--help"], { encoding: "utf8" });
    expect(help.status).toBe(0);
    expect(help.stdout).toContain("--resolutions <choices.json>");
    expect(help.stdout).toContain("never applies data");
    const files = fixture();
    writeFileSync(files.inputPath, JSON.stringify(snapshot()));
    const resolutions = path.join(files.root, "choices.json");
    writeFileSync(resolutions, '["first"]');
    const run = spawnSync(process.execPath, [script, "--input", files.inputPath, "--output-dir", files.outputDir,
      "--resolutions", resolutions], { encoding: "utf8" });
    expect(run.status, run.stderr).toBe(0);
    expect(JSON.parse(run.stdout).verified).toBe(true);
    expect(JSON.parse(readFileSync(path.join(files.outputDir, "repaired.json"), "utf8")).resourceRates[0].id).toBe("first");
  });
});
