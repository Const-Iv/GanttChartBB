#!/usr/bin/env node

import { pathToFileURL } from "node:url";
import { isQaProjectName, normalizeQaBaseUrl } from "./qa-project-policy.mjs";

const parseArgs = (argv) => {
  const parsed = {
    baseUrl: null,
    backendOrigin: null,
    includeLegacy: false,
    dryRun: false,
    help: false,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--base-url") {
      parsed.baseUrl = argv[index + 1] ?? null;
      index += 1;
      continue;
    }
    if (arg === "--backend-origin") {
      parsed.backendOrigin = argv[index + 1] ?? null;
      index += 1;
      continue;
    }
    if (arg === "--include-legacy") {
      parsed.includeLegacy = true;
      continue;
    }
    if (arg === "--dry-run") {
      parsed.dryRun = true;
      continue;
    }
    if (arg === "--help" || arg === "-h") {
      parsed.help = true;
    }
  }

  return parsed;
};

const printUsage = () => {
  console.log("Usage:");
  console.log("  node scripts/qa-cleanup-projects.mjs");
  console.log("  node scripts/qa-cleanup-projects.mjs --base-url http://127.0.0.1:3000/gant");
  console.log("Options:");
  console.log("  --backend-origin   Explicit backend origin override for list/delete requests.");
  console.log("  --include-legacy   Also delete legacy prefixes (`QA project`, `QA debug`).");
  console.log("  --dry-run          Print matched QA projects without deleting.");
  console.log("  --help");
};

export const buildProjectApiUrls = (baseUrl, backendOrigin = null) => {
  const normalizedBaseUrl = normalizeQaBaseUrl(baseUrl);
  const parsed = new URL(normalizedBaseUrl);
  const origins = new Set([parsed.origin]);
  const normalizedBackendOrigin =
    typeof backendOrigin === "string" && backendOrigin.trim().length > 0
      ? new URL(normalizeQaBaseUrl(backendOrigin, backendOrigin)).origin
      : null;
  if (normalizedBackendOrigin) {
    origins.add(normalizedBackendOrigin);
  }
  if (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost") {
    origins.add("http://127.0.0.1:4000");
    origins.add("http://localhost:4000");
  }
  const prefixes = new Set([""]);
  const trimmedPathname = parsed.pathname.replace(/\/+$/, "");
  if (trimmedPathname && trimmedPathname !== "/") {
    prefixes.add(trimmedPathname);
  }

  const urls = new Set();
  origins.forEach((origin) => {
    prefixes.forEach((prefix) => {
      urls.add(`${origin}${prefix}/api/projects`);
    });
  });

  return [...urls];
};

export const resolveQaProjectCandidates = (items, options = {}) =>
  (Array.isArray(items) ? items : []).filter((item) => isQaProjectName(item?.name, options));

const listProjectsViaApi = async ({ baseUrl, backendOrigin, fetchImpl }) => {
  const errors = [];
  for (const listUrl of buildProjectApiUrls(baseUrl, backendOrigin)) {
    try {
      const response = await fetchImpl(listUrl, { method: "GET" });
      if (!response.ok) {
        errors.push(`${listUrl} -> HTTP ${response.status}`);
        continue;
      }
      const payload = await response.json();
      const items = Array.isArray(payload?.items) ? payload.items : [];
      return {
        items,
        listUrl,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      errors.push(`${listUrl} -> ${message}`);
    }
  }
  throw new Error(`Не удалось получить список проектов для cleanup: ${errors.join("; ")}`);
};

const deleteProjectViaApi = async ({ baseUrl, backendOrigin, projectId, fetchImpl }) => {
  const encodedProjectId = encodeURIComponent(projectId);
  const errors = [];
  let sawNotFound = false;
  for (const rootUrl of buildProjectApiUrls(baseUrl, backendOrigin)) {
    const deleteUrl = `${rootUrl}/${encodedProjectId}`;
    try {
      const response = await fetchImpl(deleteUrl, { method: "DELETE" });
      if (response.ok) {
        return deleteUrl;
      }
      if (response.status === 404) {
        sawNotFound = true;
        continue;
      }
      errors.push(`${deleteUrl} -> HTTP ${response.status}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      errors.push(`${deleteUrl} -> ${message}`);
    }
  }
  if (sawNotFound && errors.length === 0) {
    return null;
  }
  throw new Error(`Не удалось удалить QA-проект "${projectId}": ${errors.join("; ")}`);
};

export const cleanupQaProjectsViaApi = async (options = {}) => {
  const baseUrl = normalizeQaBaseUrl(options.baseUrl);
  const backendOrigin =
    typeof options.backendOrigin === "string" && options.backendOrigin.trim().length > 0
      ? options.backendOrigin.trim()
      : (process.env.QA_BACKEND_ORIGIN ?? null);
  const includeLegacy = options.includeLegacy === true;
  const dryRun = options.dryRun === true;
  const fetchImpl = options.fetchImpl ?? fetch;

  const { items, listUrl } = await listProjectsViaApi({ baseUrl, backendOrigin, fetchImpl });
  const candidates = resolveQaProjectCandidates(items, { includeLegacy });
  const deleted = [];

  if (!dryRun) {
    for (const item of candidates) {
      await deleteProjectViaApi({
        baseUrl,
        backendOrigin,
        projectId: item.id,
        fetchImpl,
      });
      deleted.push(item.id);
    }
  }

  return {
    baseUrl,
    listUrl,
    candidates,
    deleted,
    deletedCount: deleted.length,
    dryRun,
    includeLegacy,
  };
};

const run = async () => {
  const parsed = parseArgs(process.argv.slice(2));
  if (parsed.help) {
    printUsage();
    return;
  }

  const result = await cleanupQaProjectsViaApi({
    baseUrl: parsed.baseUrl,
    backendOrigin: parsed.backendOrigin,
    includeLegacy: parsed.includeLegacy,
    dryRun: parsed.dryRun,
  });

  console.log(`[qa-cleanup] baseUrl: ${result.baseUrl}`);
  console.log(`[qa-cleanup] source: ${result.listUrl}`);
  console.log(`[qa-cleanup] matched: ${result.candidates.length}`);
  result.candidates.forEach((item) => {
    const action = result.dryRun ? "match" : "deleted";
    console.log(`[qa-cleanup] ${action}: ${item.id} | ${item.name}`);
  });

  if (result.dryRun) {
    console.log("[qa-cleanup] dry-run only, no deletions performed.");
  } else {
    console.log(`[qa-cleanup] deleted: ${result.deletedCount}`);
  }
};

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  run().catch((error) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[qa-cleanup] ${message}`);
    process.exit(1);
  });
}

export { parseArgs };
