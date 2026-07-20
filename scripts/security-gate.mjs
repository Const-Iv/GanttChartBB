#!/usr/bin/env node

import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";

const runCommand = (command, args) =>
  spawnSync(command, args, {
    encoding: "utf8",
    env: process.env,
  });

const getTrackedFiles = () => {
  const git = runCommand("git", ["ls-files", "-z"]);
  if (git.status !== 0) {
    throw new Error(git.stderr.trim() || "Не удалось получить список файлов из git.");
  }
  return git.stdout.split("\0").filter(Boolean);
};

const secretPatterns = [
  { name: "Private key block", regex: /-----BEGIN [A-Z ]*PRIVATE KEY-----/g },
  { name: "AWS access key", regex: /\bA(KIA|SIA)[0-9A-Z]{16}\b/g },
  { name: "GitHub token", regex: /\bghp_[A-Za-z0-9]{36}\b/g },
  { name: "OpenAI key", regex: /\bsk-[A-Za-z0-9]{20,}\b/g },
  { name: "Slack token", regex: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g },
];

const scanSecrets = () => {
  const hits = [];
  const files = getTrackedFiles();

  files.forEach((filePath) => {
    const absolute = path.resolve(process.cwd(), filePath);
    let content = "";
    try {
      content = readFileSync(absolute, "utf8");
    } catch {
      return;
    }

    if (content.includes("\u0000")) {
      return;
    }

    const lines = content.split(/\r?\n/u);
    lines.forEach((line, index) => {
      secretPatterns.forEach((pattern) => {
        pattern.regex.lastIndex = 0;
        if (pattern.regex.test(line)) {
          hits.push({
            filePath,
            line: index + 1,
            pattern: pattern.name,
          });
        }
      });
    });
  });

  return hits;
};

const runAudit = () => {
  const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm";
  const audit = runCommand(npmCommand, ["audit", "--audit-level=high", "--json"]);
  const output = [audit.stdout, audit.stderr].filter(Boolean).join("\n").trim();

  if (audit.status === 0) {
    return { status: "PASS", high: 0, critical: 0 };
  }

  let parsed = null;
  try {
    parsed = JSON.parse(audit.stdout || "{}");
  } catch {
    parsed = null;
  }

  const vulnerabilities = parsed?.metadata?.vulnerabilities;
  const high = Number(vulnerabilities?.high || 0);
  const critical = Number(vulnerabilities?.critical || 0);

  return {
    status: "FAIL",
    high,
    critical,
    rawOutput: output,
  };
};

const main = () => {
  const findings = scanSecrets();
  if (findings.length > 0) {
    console.error("Secret scan: FAIL");
    findings.forEach((entry) => {
      console.error(`- ${entry.filePath}:${entry.line} [${entry.pattern}]`);
    });
    process.exitCode = 1;
    return;
  }
  console.log("Secret scan: PASS");

  const audit = runAudit();
  if (audit.status === "PASS") {
    console.log("Dependency audit: PASS (root graph incl. dev; high=0, critical=0)");
    process.exitCode = 0;
    return;
  }

  console.error(
    `Dependency audit: FAIL (high=${audit.high}, critical=${audit.critical})`,
  );
  if (audit.rawOutput) {
    console.error(audit.rawOutput);
  }
  process.exitCode = 1;
};

main();
