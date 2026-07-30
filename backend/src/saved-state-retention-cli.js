#!/usr/bin/env node

const fs = require("fs");
const path = require("path");
const {
  buildSavedStateRetentionPreview,
  exportSavedStateRetentionCandidates,
  applySavedStateRetentionPreview,
} = require("./savedStateRetentionOperator");

const parseArgs = (argv) => {
  const parsed = { command: argv[0] || null, json: false };
  for (let index = 1; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === "--json") {
      parsed.json = true;
      continue;
    }
    if (argument.startsWith("--")) {
      const key = argument.slice(2).replace(/-([a-z])/gu, (_match, letter) => letter.toUpperCase());
      parsed[key] = argv[index + 1] || null;
      index += 1;
    }
  }
  return parsed;
};

const printUsage = () => {
  console.log("Usage:");
  console.log("  node src/saved-state-retention-cli.js preview --db-path <file> --project-id <id> [--out <manifest>] [--json]");
  console.log("  node src/saved-state-retention-cli.js export --db-path <file> --project-id <id> --expected-hash <sha256> --out-dir <dir> [--json]");
  console.log("  node src/saved-state-retention-cli.js apply --db-path <file> --project-id <id> --expected-hash <sha256> --confirmation <exact phrase> --backup-receipt <file> [--json]");
};

const printResult = (parsed, fullPayload, summaryLines) => {
  if (parsed.json) {
    process.stdout.write(`${JSON.stringify(fullPayload)}\n`);
    return;
  }
  summaryLines.forEach((line) => console.log(line));
};

const writeManifest = (outPath, manifest) => {
  const resolved = path.resolve(outPath);
  if (fs.existsSync(resolved)) {
    throw new Error(`Manifest file already exists: ${resolved}`);
  }
  const parent = path.dirname(resolved);
  if (!fs.existsSync(parent) || !fs.statSync(parent).isDirectory()) {
    throw new Error(`Manifest parent directory not found: ${parent}`);
  }
  fs.writeFileSync(resolved, `${JSON.stringify(manifest, null, 2)}\n`, {
    encoding: "utf8",
    flag: "wx",
  });
  return resolved;
};

const run = () => {
  const parsed = parseArgs(process.argv.slice(2));
  if (!parsed.command || parsed.help) {
    printUsage();
    return;
  }
  if (parsed.command === "preview") {
    const preview = buildSavedStateRetentionPreview({
      dbPath: parsed.dbPath,
      projectId: parsed.projectId,
    });
    const manifestPath = parsed.out ? writeManifest(parsed.out, preview) : null;
    printResult(parsed, preview, [
      `[saved-state-retention] project: ${preview.project.id}`,
      `[saved-state-retention] total: ${preview.summary.totalBefore}`,
      `[saved-state-retention] candidates: ${preview.summary.candidateCount}`,
      `[saved-state-retention] preview hash: ${preview.previewHash}`,
      ...(manifestPath ? [`[saved-state-retention] manifest: ${manifestPath}`] : []),
    ]);
    return;
  }
  if (parsed.command === "export") {
    const result = exportSavedStateRetentionCandidates({
      dbPath: parsed.dbPath,
      projectId: parsed.projectId,
      expectedPreviewHash: parsed.expectedHash,
      outDir: parsed.outDir,
    });
    printResult(parsed, result, [
      `[saved-state-retention] exported: ${result.exportedCount}`,
      `[saved-state-retention] bytes: ${result.exportedBytes}`,
      `[saved-state-retention] manifest: ${result.manifestPath}`,
      `[saved-state-retention] preview hash: ${result.previewHash}`,
    ]);
    return;
  }
  if (parsed.command === "apply") {
    const result = applySavedStateRetentionPreview({
      dbPath: parsed.dbPath,
      projectId: parsed.projectId,
      expectedPreviewHash: parsed.expectedHash,
      confirmation: parsed.confirmation,
      backupReceipt: parsed.backupReceipt,
    });
    printResult(parsed, result, [
      `[saved-state-retention] deleted: ${result.deletedCount}`,
      `[saved-state-retention] total after: ${result.totalAfter}`,
      `[saved-state-retention] preview hash: ${result.previewHash}`,
    ]);
    return;
  }
  throw new Error(`Unsupported command: ${parsed.command}`);
};

try {
  run();
} catch (error) {
  const code = error?.code ? ` (${error.code})` : "";
  console.error(`[saved-state-retention]${code} ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
