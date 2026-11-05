#!/usr/bin/env node

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const {
  applyResourceRatePatchByCalendarDay,
  getResourceRateDayKey,
  normalizeResourceRatesByCalendarDay,
} = require("../backend/src/lib/resourceRateNormalization.js");

const isSnapshot = value => value && typeof value === "object"
  && typeof value.projectName === "string"
  && Array.isArray(value.resources) && Array.isArray(value.resourceRates);

export const prepareRateSnapshotRecovery = (payload, selectedEntryIds = []) => {
  const wrapped = !isSnapshot(payload) && isSnapshot(payload?.state);
  const state = wrapped ? payload.state : payload;
  if (!isSnapshot(state)) throw new Error("Expected a project snapshot with projectName, resources and resourceRates.");
  if (!Array.isArray(selectedEntryIds) || selectedEntryIds.some(id => typeof id !== "string" || !id.trim())) {
    throw new Error("Resolutions must be an array of non-empty entry IDs.");
  }

  const entriesById = new Map();
  const groups = new Map();
  for (const entry of state.resourceRates) {
    if (typeof entry?.id !== "string" || !entry.id.trim() || entriesById.has(entry.id)) {
      throw new Error("Rate entry IDs must be non-empty and unique.");
    }
    // Validate every source row before a choice can remove it.
    normalizeResourceRatesByCalendarDay([entry]);
    const key = JSON.stringify([entry.resourceId.trim(), getResourceRateDayKey(entry.effectiveDate)]);
    const group = groups.get(key) ?? [];
    group.push(entry);
    groups.set(key, group);
    entriesById.set(entry.id, { entry, key });
  }

  const selectedDays = new Set();
  const selected = [];
  const notices = [];
  for (const id of selectedEntryIds) {
    const match = entriesById.get(id);
    if (!match) throw new Error(`Unknown selected rate entry ID: ${id}`);
    const group = groups.get(match.key);
    if (group.length < 2) throw new Error(`Selected rate entry is outside a duplicate day: ${id}`);
    if (selectedDays.has(match.key)) throw new Error("Only one entry may be selected for each employee/day.");
    selectedDays.add(match.key);
    selected.push(match.entry);
    notices.push({
      kind: "explicit-selection", resourceId: match.entry.resourceId,
      dateKey: getResourceRateDayKey(match.entry.effectiveDate),
      keptEntryId: id, removedCount: group.length - 1,
    });
  }

  const assigned = applyResourceRatePatchByCalendarDay(state.resourceRates, { upsert: selected });
  const normalized = normalizeResourceRatesByCalendarDay(assigned);
  const repairedPayload = structuredClone(payload);
  // Keep source timestamps and metadata; normalization decides only validation and survivor IDs here.
  (wrapped ? repairedPayload.state : repairedPayload).resourceRates = normalized.entries.map(entry => structuredClone(entriesById.get(entry.id).entry));
  notices.push(...normalized.notices.map(notice => ({ kind: "identical-amount-collapse", ...notice })));
  return {
    repairedPayload,
    counts: {
      sourceRateCount: state.resourceRates.length,
      repairedRateCount: normalized.entries.length,
      removedRateCount: state.resourceRates.length - normalized.entries.length,
      duplicateDayCount: Array.from(groups.values()).filter(group => group.length > 1).length,
      resolvedDayCount: selectedDays.size,
      collapsedSameAmountDayCount: normalized.notices.length,
    },
    selectedEntryIds: [...selectedEntryIds],
    notices,
  };
};

const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const jsonBytes = value => Buffer.from(`${JSON.stringify(value, null, 2)}\n`, "utf8");
const readJson = (bytes, label) => {
  try { return JSON.parse(bytes.toString("utf8")); }
  catch { throw new Error(`${label} is not valid JSON.`); }
};

/** @param {{ inputPath: string, outputDir: string, selectedEntryIds?: unknown }} options */
export const runRateSnapshotRepair = ({ inputPath, outputDir, selectedEntryIds = [] }) => {
  if (!inputPath || !outputDir) throw new Error("Both inputPath and outputDir are required.");
  const sourcePath = path.resolve(inputPath);
  const destination = path.resolve(outputDir);
  const sourceBytes = readFileSync(sourcePath);
  const prepared = prepareRateSnapshotRecovery(readJson(sourceBytes, "Input snapshot"), selectedEntryIds);
  const candidateBytes = jsonBytes(prepared.repairedPayload);
  const receipt = {
    version: 1,
    status: "prepared-offline",
    sourcePath,
    sourceSha256: sha256(sourceBytes),
    candidateSha256: sha256(candidateBytes),
    counts: prepared.counts,
    selectedEntryIds: prepared.selectedEntryIds,
    notices: prepared.notices,
    files: { backup: "source-backup.json", candidate: "repaired.json", receipt: "receipt.json" },
  };
  const files = [
    [receipt.files.backup, sourceBytes],
    [receipt.files.candidate, candidateBytes],
    [receipt.files.receipt, jsonBytes(receipt)],
  ];
  // Non-recursive creation seals a new destination; existing paths are never reused.
  mkdirSync(destination, { mode: 0o700 });
  for (const [name, bytes] of files) {
    writeFileSync(path.join(destination, name), bytes, { flag: "wx", mode: 0o600 });
  }
  for (const [name, bytes] of files) {
    const filePath = path.join(destination, name);
    const actual = readFileSync(filePath);
    if (!actual.equals(bytes) || sha256(actual) !== sha256(bytes) || (statSync(filePath).mode & 0o777) !== 0o600) {
      throw new Error(`Output read-back failed: ${name}. Do not restore this candidate.`);
    }
  }
  if (!readFileSync(sourcePath).equals(sourceBytes) || (statSync(destination).mode & 0o777) !== 0o700) {
    throw new Error("Source or destination changed during preparation. Do not restore this candidate.");
  }
  return { receipt, outputDir: destination, verified: true };
};

const usage = `Usage:
  node scripts/repair-resource-rate-snapshot.mjs --input <export.json> --output-dir <NEW directory> [--resolutions <choices.json>]

choices.json must contain a JSON array of selected rate entry IDs, at most one per duplicate employee/day.
This offline command writes source-backup.json, repaired.json and receipt.json into a NEW private directory.
It never applies data to a database or server. Keep the backup; use the existing approved restore UI later.
`;

const runCli = argv => {
  if (argv.length === 1 && ["--help", "-h"].includes(argv[0])) {
    process.stdout.write(usage);
    return;
  }
  const args = new Map();
  for (let index = 0; index < argv.length; index += 2) {
    const key = argv[index];
    const value = argv[index + 1];
    if (!["--input", "--output-dir", "--resolutions"].includes(key) || !value || value.startsWith("--") || args.has(key)) {
      throw new Error("Invalid arguments. Use --help for usage.");
    }
    args.set(key, value);
  }
  const selectedEntryIds = args.has("--resolutions")
    ? readJson(readFileSync(args.get("--resolutions")), "Resolutions file") : [];
  const result = runRateSnapshotRepair({
    inputPath: args.get("--input"), outputDir: args.get("--output-dir"), selectedEntryIds,
  });
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
};

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try { runCli(process.argv.slice(2)); }
  catch (error) {
    console.error(`[rate-snapshot-repair] ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}
