#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { readHiddenLine } from "./generate-auth-env.mjs";

const require = createRequire(import.meta.url);
const { parseAccountAccess } = require("../backend/src/projectAccess");
const { hashPassword, parsePasswordHash } = require("../backend/src/auth");
const USERNAME = /^[A-Za-z0-9._@+-]{1,128}$/;
const key = (username) => username.toLowerCase();

// Read a literal assignment only; never evaluate or source operator credentials.
/** @param {string} source @param {object} policy @param {string | null} addUser */
export const inspectAccessChange = (source, policy, addUser = null) => {
  const lines = source.split(/(?<=\n)/);
  const matches = lines.map((line, index) => ({ index, match: line.match(/^(?:export\s+)?AUTH_USERS_JSON=(.*?)\r?\n?$/) })).filter(row => row.match);
  if (matches.length !== 1) throw new Error("Требуется ровно одна строка AUTH_USERS_JSON без подстановок shell.");
  const { index, match } = matches[0];
  let literal = match[1].trim();
  if (literal.startsWith("'") && literal.endsWith("'")) literal = literal.slice(1, -1);
  let accounts;
  try { accounts = JSON.parse(literal); } catch { throw new Error("AUTH_USERS_JSON должен содержать literal JSON в одинарных кавычках или без кавычек."); }
  if (!Array.isArray(accounts) || !accounts.length) throw new Error("Исходный список аккаунтов пуст.");
  const existing = new Set();
  for (const account of accounts) {
    if (!account || !USERNAME.test(account.username ?? "") || existing.has(key(account.username))) throw new Error("Некорректный или повторный логин в исходном файле.");
    existing.add(key(account.username));
    parsePasswordHash(account.passwordHash);
  }
  if (!policy || Object.keys(policy).some(name => name !== "accounts") || !Array.isArray(policy.accounts)) throw new Error("Policy должен содержать accounts.");
  const updates = new Map();
  for (const row of policy.accounts) {
    if (!row || Object.keys(row).some(name => !["username", "access"].includes(name)) || !USERNAME.test(row.username ?? "") || updates.has(key(row.username)) || row.access === undefined) throw new Error("Некорректная или повторная запись policy.");
    updates.set(key(row.username), { username: row.username, access: parseAccountAccess(row.access) });
  }
  if (addUser && (!USERNAME.test(addUser) || existing.has(key(addUser)) || !updates.has(key(addUser)))) throw new Error("Новый логин должен отсутствовать в источнике и явно присутствовать в policy.");
  for (const name of updates.keys()) if (!existing.has(name) && name !== (addUser ? key(addUser) : null)) throw new Error("Policy содержит неизвестный аккаунт; для создания укажите --add-user.");
  accounts = accounts.map(account => {
    const update = updates.get(key(account.username));
    if (!update && account.access === undefined) throw new Error("Для прежних аккаунтов без прав нужно явное назначение в policy.");
    return { ...account, access: parseAccountAccess(update?.access ?? account.access) };
  });
  const addition = addUser ? updates.get(key(addUser)) : null;
  const digest = createHash("sha256").update(JSON.stringify([source, policy, addUser])).digest("hex");
  return { accounts, addition, digest, index, lines };
};

/** @param {ReturnType<typeof inspectAccessChange>} inspection @param {string | null} newPasswordHash */
export const buildAccessCandidate = (inspection, newPasswordHash = null) => {
  const accounts = [...inspection.accounts];
  if (inspection.addition) {
    parsePasswordHash(newPasswordHash);
    accounts.push({ ...inspection.addition, passwordHash: newPasswordHash });
  }
  const serialized = JSON.stringify(accounts);
  if (serialized.includes("'") || serialized.includes("\n")) throw new Error("Конфигурация не может быть безопасно записана как literal shell.");
  const lines = [...inspection.lines];
  const ending = lines[inspection.index].endsWith("\r\n") ? "\r\n" : lines[inspection.index].endsWith("\n") ? "\n" : "";
  lines[inspection.index] = `AUTH_USERS_JSON='${serialized}'${ending}`;
  return lines.join("");
};

export const writeAccessCandidate = ({ output, content, sourcePath, cwd = process.cwd() }) => {
  const target = path.resolve(cwd, output);
  if (target === path.resolve(sourcePath) || fs.existsSync(target)) throw new Error("Источник и существующие файлы не перезаписываются.");
  // Reject symlink parents as well as an existing symlink target.
  for (let parent = path.dirname(target); parent !== path.dirname(parent); parent = path.dirname(parent)) {
    if (fs.existsSync(parent) && fs.lstatSync(parent).isSymbolicLink()) throw new Error("Путь через symlink запрещён.");
  }
  const ignored = spawnSync("git", ["check-ignore", "-q", "--", target], { cwd, stdio: "ignore" });
  if (ignored.status !== 0) throw new Error("Новый файл должен находиться в gitignored-папке, например tmp/.");
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content, { encoding: "utf8", flag: "wx", mode: 0o600 });
};

const run = async () => {
  const [command, ...argv] = process.argv.slice(2);
  const options = {};
  const allowed = new Set(["--source", "--policy", "--add-user", "--output", "--confirm"]);
  for (let i = 0; i < argv.length; i += 2) {
    if (!allowed.has(argv[i]) || options[argv[i]] || !argv[i + 1] || argv[i + 1].startsWith("--")) throw new Error("Некорректные аргументы.");
    options[argv[i]] = argv[i + 1];
  }
  if (!["preview", "prepare"].includes(command) || !options["--source"] || !options["--policy"]) throw new Error("Usage: npm run auth:access -- preview|prepare --source <env> --policy <json> [--add-user <login>] [--output tmp/<new>.env --confirm <digest>]");
  const sourcePath = path.resolve(options["--source"]);
  const inspection = inspectAccessChange(fs.readFileSync(sourcePath, "utf8"), JSON.parse(fs.readFileSync(options["--policy"], "utf8")), options["--add-user"] ?? null);
  const summary = [...inspection.accounts, ...(inspection.addition ? [inspection.addition] : [])].map(({ username, access }) => ({ username, access }));
  console.log(JSON.stringify({ accounts: summary, digest: inspection.digest, activation: "not-applied" }, null, 2));
  if (command === "preview") return;
  if (!options["--output"] || options["--confirm"] !== inspection.digest) throw new Error("Нужны новый --output и точный --confirm из актуального preview.");
  let passwordHash = null;
  if (inspection.addition) {
    const password = await readHiddenLine(`Пароль нового аккаунта ${inspection.addition.username} (минимум 12 символов): `);
    const confirmation = await readHiddenLine("Повторите пароль: ");
    if (password !== confirmation || Array.from(password).length < 12) throw new Error("Пароли должны совпадать и содержать минимум 12 символов.");
    passwordHash = await hashPassword(password);
  }
  writeAccessCandidate({ output: options["--output"], content: buildAccessCandidate(inspection, passwordHash), sourcePath });
  console.log("Создан отдельный файл с правами 600. Источник сохранён. Активация не выполнялась.");
};
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) run().catch(() => {
  // Never echo JSON parser input or credential values from third-party errors.
  console.error("[auth:access] Настройки не подготовлены. Проверьте policy, аргументы, digest и доступность нового ignored-пути. Источник не изменён.");
  process.exitCode = 1;
});
