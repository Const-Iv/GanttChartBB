"use strict";

const fs = require("fs");
const path = require("path");

const targetPath = path.join(
  __dirname,
  "..",
  "node_modules",
  "next",
  "dist",
  "lib",
  "get-network-host.js"
);

const patchMarker = "interfaces = _os.default.networkInterfaces()";
const originalLine = "    const interfaces = _os.default.networkInterfaces();";
const patchedBlock = [
  "    let interfaces;",
  "    try {",
  "        interfaces = _os.default.networkInterfaces();",
  "    } catch (error) {",
  "        return [];",
  "    }",
].join("\n");

if (!fs.existsSync(targetPath)) {
  // Nothing to patch (install not done yet or Next version changed).
  process.exit(0);
}

const current = fs.readFileSync(targetPath, "utf8");

if (current.includes("let interfaces;") && current.includes(patchMarker)) {
  process.exit(0);
}

if (!current.includes(originalLine)) {
  process.exit(0);
}

const next = current.replace(originalLine, patchedBlock);
fs.writeFileSync(targetPath, next, "utf8");
