#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const { hashPassword } = require("../backend/src/auth");

const USERNAME_PATTERN = /^[A-Za-z0-9._@+-]{1,128}$/u;

export const parseArgs = (argv) => {
  const parsed = { usernames: [], usersFile: null, output: null, help: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--username") {
      parsed.usernames.push(argv[index + 1] ?? "");
      index += 1;
      continue;
    }
    if (arg === "--users-file") {
      parsed.usersFile = argv[index + 1] ?? null;
      index += 1;
      continue;
    }
    if (arg === "--output") {
      parsed.output = argv[index + 1] ?? null;
      index += 1;
      continue;
    }
    if (arg === "--help" || arg === "-h") parsed.help = true;
  }
  return parsed;
};

export const parseUsernamesFileContent = (content) =>
  String(content || "")
    .split(/\r?\n/gu)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"));

const validateAccounts = (accounts) => {
  if (!Array.isArray(accounts) || accounts.length < 1) {
    throw new Error("Добавьте хотя бы один логин.");
  }
  const seen = new Set();
  accounts.forEach(({ username, passwordHash }) => {
    if (!USERNAME_PATTERN.test(username)) {
      throw new Error("Логин может содержать только латинские буквы, цифры и . _ @ + -.");
    }
    const key = username.toLowerCase();
    if (seen.has(key)) throw new Error(`Логин повторяется: ${username}`);
    seen.add(key);
    if (typeof passwordHash !== "string" || passwordHash.length === 0) {
      throw new Error(`Отсутствует хеш пароля для логина ${username}.`);
    }
  });
};

export const buildAuthEnvContent = ({ accounts, sessionSecret }) => {
  validateAccounts(accounts);
  return [
    "AUTH_ENABLED=1",
    `AUTH_USERS_JSON='${JSON.stringify(accounts)}'`,
    `AUTH_SESSION_SECRET='${sessionSecret}'`,
    "",
  ].join("\n");
};

export const readHiddenLine = (prompt) => new Promise((resolve, reject) => {
  if (!process.stdin.isTTY || !process.stdout.isTTY || typeof process.stdin.setRawMode !== "function") {
    reject(new Error("Команда требует интерактивный терминал."));
    return;
  }

  let value = "";
  const cleanup = () => {
    process.stdin.off("keypress", onKeypress);
    process.stdin.setRawMode(false);
    process.stdin.pause();
    process.stdout.write("\n");
  };
  const onKeypress = (input, key = {}) => {
    if (key.ctrl && key.name === "c") {
      cleanup();
      reject(new Error("Ввод отменен."));
      return;
    }
    if (key.name === "return" || key.name === "enter") {
      cleanup();
      resolve(value);
      return;
    }
    if (key.name === "backspace") {
      value = Array.from(value).slice(0, -1).join("");
      return;
    }
    if (!key.ctrl && !key.meta && typeof input === "string" && input.length > 0) {
      value += input;
    }
  };

  process.stdout.write(prompt);
  readline.emitKeypressEvents(process.stdin);
  process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdin.on("keypress", onKeypress);
});

const assertIgnoredOutput = (outputPath) => {
  const result = spawnSync("git", ["check-ignore", "-q", "--", outputPath], {
    cwd: process.cwd(),
    stdio: "ignore",
  });
  if (result.status !== 0) {
    throw new Error("Output должен находиться в gitignored-пути, например tmp/gantt-auth.env.");
  }
};

const printUsage = () => {
  console.log("Usage:");
  console.log("  npm run auth:generate -- --username <login> --output tmp/gantt-auth.env");
  console.log("  npm run auth:generate -- --users-file tmp/gantt-auth-users.txt --output tmp/gantt-auth.env");
};

const run = async () => {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printUsage();
    return;
  }
  if (!args.output) {
    throw new Error("Передайте gitignored output через --output.");
  }

  const fileUsernames = args.usersFile
    ? parseUsernamesFileContent(fs.readFileSync(path.resolve(process.cwd(), args.usersFile), "utf8"))
    : [];
  const usernames = [...args.usernames, ...fileUsernames].map((username) => String(username || "").trim());
  const seenUsernames = new Set();
  usernames.forEach((username) => {
    if (!USERNAME_PATTERN.test(username)) {
      throw new Error(`Некорректный логин: ${username || "<пусто>"}.`);
    }
    const key = username.toLowerCase();
    if (seenUsernames.has(key)) throw new Error(`Логин повторяется: ${username}`);
    seenUsernames.add(key);
  });
  if (usernames.length < 1) {
    throw new Error("Добавьте хотя бы один логин через --username или --users-file.");
  }

  const outputPath = path.resolve(process.cwd(), args.output);
  assertIgnoredOutput(outputPath);
  if (fs.existsSync(outputPath)) {
    throw new Error(`Файл уже существует и не будет перезаписан: ${args.output}`);
  }

  const accounts = [];
  for (const username of usernames) {
    const password = await readHiddenLine(`Пароль для ${username} (минимум 12 символов): `);
    const confirmation = await readHiddenLine(`Повторите пароль для ${username}: `);
    if (password !== confirmation) throw new Error(`Пароли для ${username} не совпадают.`);
    if (Array.from(password).length < 12) {
      throw new Error(`Пароль для ${username} должен содержать минимум 12 символов.`);
    }
    accounts.push({ username, passwordHash: await hashPassword(password) });
  }
  const sessionSecret = randomBytes(32).toString("base64url");
  const content = buildAuthEnvContent({ accounts, sessionSecret });
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, content, { encoding: "utf8", flag: "wx", mode: 0o600 });
  console.log(`Auth env создан с правами 600: ${args.output}`);
  console.log("Содержимое не выводится. Передайте файл на сервер через защищенный канал.");
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run().catch((error) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[auth:generate] ${message}`);
    process.exit(1);
  });
}
