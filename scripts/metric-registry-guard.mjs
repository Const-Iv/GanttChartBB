#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REQUIRED_FIELDS = [
  "metricId",
  "definition",
  "nature",
  "unit",
  "writers",
  "readers",
  "facts",
  "formulaVersion",
  "baseline",
  "scope",
  "range",
  "fallbacks",
  "persistence",
  "viewDependencies",
  "completeness",
  "regressionGuard",
  "evidence",
  "sourceRefs",
  "recommendations",
];

const ALLOWED_NATURES = new Set([
  "plan",
  "actual",
  "forecast",
  "readiness",
  "calendar",
  "capacity",
  "labor_cost",
  "service_cost",
  "payment",
]);

const ALLOWED_UNITS = new Set(["seconds", "hours", "currency", "percent", "days", "count"]);

const REQUIRED_RECOMMENDATIONS = [
  "P0-1",
  ...Array.from({ length: 24 }, (_, index) => `P1-${index + 1}`),
  ...Array.from({ length: 10 }, (_, index) => `P2-${index + 1}`),
];

const isNonEmptyString = (value) => typeof value === "string" && value.trim().length > 0;
const isNonEmptyStringArray = (value) => Array.isArray(value) && value.length > 0 && value.every(isNonEmptyString);

const resolveRepoRoot = () => path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const loadRegistry = (repoRoot) => {
  const registryPath = path.join(repoRoot, "src", "lib", "metrics", "registry.json");
  return {
    registryPath,
    entries: JSON.parse(fs.readFileSync(registryPath, "utf8")),
  };
};

export const runMetricRegistryGuard = ({ repoRoot = resolveRepoRoot() } = {}) => {
  const { registryPath, entries } = loadRegistry(repoRoot);
  const errors = [];

  if (!Array.isArray(entries) || entries.length === 0) {
    errors.push("registry must be a non-empty array");
  }

  const ids = new Set();
  const recommendationOwners = new Map(REQUIRED_RECOMMENDATIONS.map((id) => [id, []]));

  for (const [index, entry] of entries.entries()) {
    const label = isNonEmptyString(entry?.metricId) ? entry.metricId : `entry[${index}]`;
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      errors.push(`${label}: entry must be an object`);
      continue;
    }

    for (const field of REQUIRED_FIELDS) {
      if (!(field in entry)) errors.push(`${label}: missing field ${field}`);
    }

    if (!isNonEmptyString(entry.metricId) || !/^[a-z0-9]+(?:[._][a-z0-9]+)*$/.test(entry.metricId)) {
      errors.push(`${label}: invalid metricId`);
    } else if (ids.has(entry.metricId)) {
      errors.push(`${label}: duplicate metricId`);
    } else {
      ids.add(entry.metricId);
    }

    for (const field of ["definition", "formulaVersion", "baseline", "scope", "range", "completeness", "regressionGuard"]) {
      if (!isNonEmptyString(entry[field])) errors.push(`${label}: ${field} must be a non-empty string`);
    }

    for (const field of ["writers", "readers", "facts", "fallbacks", "persistence", "viewDependencies", "evidence", "recommendations"]) {
      if (!isNonEmptyStringArray(entry[field])) errors.push(`${label}: ${field} must be a non-empty string array`);
    }

    if (!ALLOWED_NATURES.has(entry.nature)) errors.push(`${label}: unsupported nature ${entry.nature}`);
    if (!ALLOWED_UNITS.has(entry.unit)) errors.push(`${label}: unsupported unit ${entry.unit}`);

    if (!Array.isArray(entry.sourceRefs) || entry.sourceRefs.length === 0) {
      errors.push(`${label}: sourceRefs must be non-empty`);
    } else {
      for (const sourceRef of entry.sourceRefs) {
        if (!sourceRef || !isNonEmptyString(sourceRef.file) || !isNonEmptyString(sourceRef.pattern)) {
          errors.push(`${label}: invalid sourceRef`);
          continue;
        }
        const sourcePath = path.join(repoRoot, sourceRef.file);
        if (!fs.existsSync(sourcePath)) {
          errors.push(`${label}: source file not found: ${sourceRef.file}`);
          continue;
        }
        const sourceText = fs.readFileSync(sourcePath, "utf8");
        if (!sourceText.includes(sourceRef.pattern)) {
          errors.push(`${label}: source marker not found: ${sourceRef.file} :: ${sourceRef.pattern}`);
        }
      }
    }

    for (const recommendation of entry.recommendations ?? []) {
      if (!recommendationOwners.has(recommendation)) {
        errors.push(`${label}: unknown recommendation ${recommendation}`);
        continue;
      }
      recommendationOwners.get(recommendation).push(label);
    }
  }

  for (const [recommendation, owners] of recommendationOwners) {
    if (owners.length === 0) errors.push(`uncovered recommendation ${recommendation}`);
  }

  if (errors.length > 0) {
    throw new Error(`Metric registry guard failed (${errors.length}):\n- ${errors.join("\n- ")}`);
  }

  return {
    registryPath,
    metricCount: entries.length,
    recommendationCount: REQUIRED_RECOMMENDATIONS.length,
    sourceReferenceCount: entries.reduce((sum, entry) => sum + entry.sourceRefs.length, 0),
  };
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = runMetricRegistryGuard();
    console.log(JSON.stringify({ ok: true, ...result }, null, 2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
