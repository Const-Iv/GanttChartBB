#!/usr/bin/env node
"use strict";
const { queryDiagnostics } = require("./store");

const main = async () => {
  const args = process.argv.slice(2);
  if (args.includes("--help")) {
    console.log("Read-only diagnostic search: node src/diagnostics/cli.js --dir <private-directory> [--from <ISO-time>] [--to <ISO-time>] [--project <id>] [--change <id>] [--request <uuid>] [--operation <uuid>] [--code <safe-code>] [--limit <1..1000>]");
    return;
  }
  const options = {};
  const names = { "--dir": "directory", "--from": "from", "--to": "to", "--project": "project", "--change": "change", "--request": "request", "--operation": "operation", "--code": "code", "--limit": "limit" };
  for (let index = 0; index < args.length; index += 2) {
    if (!names[args[index]] || !args[index + 1] || args[index + 1].startsWith("--")) throw new Error("Invalid arguments");
    options[names[args[index]]] = args[index] === "--limit" ? Number(args[index + 1]) : args[index + 1];
  }
  if (!options.directory) throw new Error("Missing directory");
  console.log(JSON.stringify(await queryDiagnostics(options), null, 2));
};
if (require.main === module) main().catch(() => { console.error("Diagnostic search unavailable: check arguments, private directory permissions and file integrity. No data was changed."); process.exitCode = 1; });
module.exports = { main };
