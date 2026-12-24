#!/usr/bin/env node
"use strict";
const { queryDiagnostics } = require("./store");

const main = async () => {
  const args = process.argv.slice(2);
  if (args.includes("--help")) {
    console.log("Read-only diagnostic search: node src/diagnostics/cli.js --dir <private-directory> [--from <ISO-time>] [--to <ISO-time>] [--project <id>] [--change <id>] [--request <uuid>] [--operation <uuid>] [--code <safe-code>] [--action <action>] [--object <key>] [--actor <key>] [--session <uuid>] [--release <sha>] [--summary] [--limit <1..1000>]");
    return;
  }
  const options = { summary: args.includes("--summary") };
  if (options.summary) args.splice(args.indexOf("--summary"), 1);
  const names = { "--action": "action", "--object": "object", "--actor": "actor", "--session": "session", "--release": "release", "--dir": "directory", "--from": "from", "--to": "to", "--project": "project", "--change": "change", "--request": "request", "--operation": "operation", "--code": "code", "--limit": "limit" };
  for (let index = 0; index < args.length; index += 2) {
    if (!Object.hasOwn(names, args[index]) || !args[index + 1] || args[index + 1].startsWith("--")) throw new Error("Invalid arguments");
    options[names[args[index]]] = args[index] === "--limit" ? Number(args[index + 1]) : args[index + 1];
  }
  if (!options.directory) throw new Error("Missing directory");
  try {
    console.log(JSON.stringify(await queryDiagnostics(options), null, 2));
  } catch (error) {
    if (!options.summary || !["ENOENT", "EACCES", "EIO"].includes(error.code)) throw error;
    console.log(JSON.stringify({ sink: { state: "unavailable" }, summary: { incomplete: true,
      signals: [{ priority: "critical", state: "unknown", reason: "Журнал недоступен. Проверьте каталог и права чтения." }] } }));
    process.exitCode = 1;
  }
};
if (require.main === module) main().catch(() => { console.error("Diagnostic search unavailable: check arguments, private directory permissions and file integrity. No data was changed."); process.exitCode = 1; });
module.exports = { main };
