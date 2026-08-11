#!/usr/bin/env node

const {
  DB_PATH,
  applyPendingMigrations,
  getMigrationStatus,
  runIntegrityCheck,
} = require("./db");
const {
  backupDatabaseFile,
  createDatabaseManifest,
  inspectDatabaseSpace,
  resolveDbPath,
  restoreDatabaseFile,
  runIntegrityCheckForPath,
  swapCompactedDatabase,
  vacuumDatabaseInto,
} = require("./db-maintenance");

const parseArgs = (argv) => {
  const parsed = {
    command: null,
    json: false,
    dbPath: null,
    out: null,
    from: null,
    rollback: null,
    help: false,
  };

  const args = [...argv];
  parsed.command = args[0] || null;

  for (let i = 1; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === "--json") {
      parsed.json = true;
      continue;
    }
    if (arg === "--db-path") {
      parsed.dbPath = args[i + 1] || null;
      i += 1;
      continue;
    }
    if (arg === "--out") {
      parsed.out = args[i + 1] || null;
      i += 1;
      continue;
    }
    if (arg === "--from") {
      parsed.from = args[i + 1] || null;
      i += 1;
      continue;
    }
    if (arg === "--rollback") {
      parsed.rollback = args[i + 1] || null;
      i += 1;
      continue;
    }
    if (arg === "--help" || arg === "-h") {
      parsed.help = true;
      continue;
    }
  }

  return parsed;
};

const printUsage = () => {
  console.log("Usage:");
  console.log("  node src/db-cli.js status [--json]");
  console.log("  node src/db-cli.js migrate [--json]");
  console.log("  node src/db-cli.js integrity-check [--db-path <path>] [--json]");
  console.log("  node src/db-cli.js backup --out <file> [--db-path <path>] [--json]");
  console.log("  node src/db-cli.js restore --from <file> [--db-path <path>] [--json]");
  console.log("  node src/db-cli.js space-status [--db-path <path>] [--json]");
  console.log("  node src/db-cli.js manifest [--db-path <path>] [--json]");
  console.log("  node src/db-cli.js compact-into --out <file> [--db-path <path>] [--json]");
  console.log("  node src/db-cli.js swap-compacted --from <file> --rollback <file> [--db-path <path>] [--json]");
};

const printJson = (payload) => {
  process.stdout.write(`${JSON.stringify(payload)}\n`);
};

const printResult = ({ parsed, payload, lines }) => {
  if (parsed.json) {
    printJson(payload);
    return;
  }
  lines.forEach((line) => console.log(line));
};

const runStatus = ({ parsed }) => {
  const status = getMigrationStatus();
  const pendingIds = status.pending.map((entry) => entry.id);
  const payload = {
    command: "status",
    dbPath: DB_PATH,
    strictSchema: status.strictSchema,
    autoMigrate: status.autoMigrate,
    pendingCount: status.pending.length,
    pending: pendingIds,
    appliedCount: status.applied.length,
  };

  printResult({
    parsed,
    payload,
    lines: [
      `[db-cli] DB: ${payload.dbPath}`,
      `[db-cli] pending migrations: ${payload.pendingCount}`,
      ...(payload.pendingCount > 0 ? payload.pending.map((id) => `- ${id}`) : ["- none"]),
    ],
  });

};

const runMigrate = ({ parsed }) => {
  const before = getMigrationStatus();
  const applied = applyPendingMigrations();
  const after = getMigrationStatus();
  const payload = {
    command: "migrate",
    dbPath: DB_PATH,
    appliedCount: applied.length,
    applied,
    pendingCount: after.pending.length,
    pending: after.pending.map((entry) => entry.id),
  };

  printResult({
    parsed,
    payload,
    lines: [
      `[db-cli] DB: ${payload.dbPath}`,
      `[db-cli] applied migrations: ${payload.appliedCount}`,
      ...(payload.appliedCount > 0 ? payload.applied.map((id) => `- ${id}`) : ["- none"]),
      `[db-cli] pending migrations after run: ${payload.pendingCount}`,
      ...(before.pending.length === 0 ? ["[db-cli] Schema was already up to date."] : []),
    ],
  });
};

const runIntegrity = ({ parsed }) => {
  const dbPath = resolveDbPath(parsed.dbPath || DB_PATH);
  const result = parsed.dbPath ? runIntegrityCheckForPath(dbPath) : { dbPath, status: runIntegrityCheck() };
  const payload = {
    command: "integrity-check",
    dbPath: result.dbPath,
    status: result.status,
  };

  printResult({
    parsed,
    payload,
    lines: [
      `[db-cli] DB: ${payload.dbPath}`,
      `[db-cli] integrity_check: ${payload.status}`,
    ],
  });
};

const runBackup = ({ parsed }) => {
  if (!parsed.out) {
    throw new Error("Missing required --out <file> argument for backup.");
  }
  const result = backupDatabaseFile({
    dbPath: parsed.dbPath || DB_PATH,
    outPath: parsed.out,
  });
  const payload = {
    command: "backup",
    dbPath: result.sourcePath,
    outPath: result.outPath,
    copiedSidecars: result.copiedSidecars,
  };

  printResult({
    parsed,
    payload,
    lines: [
      `[db-cli] backup source: ${payload.dbPath}`,
      `[db-cli] backup target: ${payload.outPath}`,
      `[db-cli] copied sidecars: ${payload.copiedSidecars.join(", ") || "none"}`,
    ],
  });
};

const runRestore = ({ parsed }) => {
  if (!parsed.from) {
    throw new Error("Missing required --from <file> argument for restore.");
  }
  const result = restoreDatabaseFile({
    dbPath: parsed.dbPath || DB_PATH,
    fromPath: parsed.from,
  });
  const payload = {
    command: "restore",
    sourcePath: result.sourcePath,
    dbPath: result.targetPath,
    copiedSidecars: result.copiedSidecars,
  };

  printResult({
    parsed,
    payload,
    lines: [
      `[db-cli] restore source: ${payload.sourcePath}`,
      `[db-cli] restore target: ${payload.dbPath}`,
      `[db-cli] copied sidecars: ${payload.copiedSidecars.join(", ") || "none"}`,
    ],
  });
};

const runSpaceStatus = ({ parsed }) => {
  const payload = {
    command: "space-status",
    ...inspectDatabaseSpace(parsed.dbPath || DB_PATH),
  };
  printResult({
    parsed,
    payload,
    lines: [
      `[db-cli] DB: ${payload.dbPath}`,
      `[db-cli] file bytes: ${payload.fileSizeBytes}`,
      `[db-cli] pages: ${payload.pageCount}; free pages: ${payload.freePageCount}`,
      `[db-cli] reclaimable bytes: ${payload.reclaimableBytes}`,
    ],
  });
};

const runManifest = ({ parsed }) => {
  const dbPath = resolveDbPath(parsed.dbPath || DB_PATH);
  const payload = {
    command: "manifest",
    dbPath,
    manifest: createDatabaseManifest(dbPath),
  };
  printResult({
    parsed,
    payload,
    lines: [
      `[db-cli] DB: ${dbPath}`,
      `[db-cli] schema sha256: ${payload.manifest.schemaSha256}`,
      `[db-cli] tables: ${payload.manifest.tables.length}`,
    ],
  });
};

const runCompactInto = ({ parsed }) => {
  if (!parsed.out) {
    throw new Error("Missing required --out <file> argument for compact-into.");
  }
  const result = vacuumDatabaseInto({
    dbPath: parsed.dbPath || DB_PATH,
    outPath: parsed.out,
  });
  const payload = {
    command: "compact-into",
    dbPath: result.sourcePath,
    outPath: result.outPath,
    requiredFreeBytes: result.requiredFreeBytes,
    availableDiskBytes: result.availableDiskBytes,
    sourceSpace: result.sourceSpace,
    candidateSpace: result.candidateSpace,
    manifest: result.candidateManifest,
    integrity: result.integrity.status,
  };
  printResult({
    parsed,
    payload,
    lines: [
      `[db-cli] compact source: ${payload.dbPath}`,
      `[db-cli] compact candidate: ${payload.outPath}`,
      `[db-cli] integrity: ${payload.integrity}`,
    ],
  });
};

const runSwapCompacted = ({ parsed }) => {
  if (!parsed.from || !parsed.rollback) {
    throw new Error("swap-compacted requires --from <candidate> and --rollback <file>.");
  }
  const result = swapCompactedDatabase({
    dbPath: parsed.dbPath || DB_PATH,
    candidatePath: parsed.from,
    rollbackPath: parsed.rollback,
  });
  const payload = {
    command: "swap-compacted",
    ...result,
  };
  printResult({
    parsed,
    payload,
    lines: [
      `[db-cli] active DB: ${payload.dbPath}`,
      `[db-cli] rollback DB: ${payload.rollbackPath}`,
      `[db-cli] integrity: ${payload.integrity}`,
    ],
  });
};

const run = () => {
  const parsed = parseArgs(process.argv.slice(2));
  if (parsed.help || !parsed.command) {
    printUsage();
    return;
  }

  switch (parsed.command) {
    case "status":
      runStatus({ parsed });
      return;
    case "migrate":
      runMigrate({ parsed });
      return;
    case "integrity-check":
      runIntegrity({ parsed });
      return;
    case "backup":
      runBackup({ parsed });
      return;
    case "restore":
      runRestore({ parsed });
      return;
    case "space-status":
      runSpaceStatus({ parsed });
      return;
    case "manifest":
      runManifest({ parsed });
      return;
    case "compact-into":
      runCompactInto({ parsed });
      return;
    case "swap-compacted":
      runSwapCompacted({ parsed });
      return;
    default:
      throw new Error(`Unsupported command: ${parsed.command}`);
  }
};

try {
  run();
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`[db-cli] ${message}`);
  process.exit(1);
}
