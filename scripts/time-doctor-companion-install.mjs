#!/usr/bin/env node
import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const LABEL = "io.bbooster.ganttbb.timedoctor-companion";

const escapeXml = value =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const scriptPath = path.join(rootDir, "scripts", "time-doctor-companion.mjs");
const launchAgentsDir = path.join(os.homedir(), "Library", "LaunchAgents");
const plistPath = path.join(launchAgentsDir, `${LABEL}.plist`);
const logsDir = path.join(os.homedir(), "Library", "Logs", "GanttBB");
const domain = `gui/${process.getuid()}`;

const buildPlist = () => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${escapeXml(process.execPath)}</string>
    <string>${escapeXml(scriptPath)}</string>
  </array>
  <key>WorkingDirectory</key><string>${escapeXml(rootDir)}</string>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>${escapeXml(path.join(logsDir, "time-doctor-companion.log"))}</string>
  <key>StandardErrorPath</key><string>${escapeXml(path.join(logsDir, "time-doctor-companion.error.log"))}</string>
</dict>
</plist>
`;

export const resolveCanonicalWorktreeRoot = commonGitDir => path.dirname(path.resolve(commonGitDir));
export const isCanonicalWorktreeRoot = (candidateRoot, commonGitDir) =>
  path.resolve(candidateRoot) === resolveCanonicalWorktreeRoot(commonGitDir);

const assertCanonicalMain = async () => {
  const { stdout: commonGitDir } = await run(
    "git",
    ["rev-parse", "--path-format=absolute", "--git-common-dir"],
    { cwd: rootDir, encoding: "utf8" }
  );
  const [actualRoot, canonicalRoot] = await Promise.all([
    fs.realpath(rootDir),
    fs.realpath(resolveCanonicalWorktreeRoot(commonGitDir.trim())),
  ]);
  if (actualRoot !== canonicalRoot) {
    throw new Error("Автозапуск можно регистрировать только из canonical main worktree.");
  }
  const { stdout } = await run("git", ["branch", "--show-current"], { cwd: rootDir, encoding: "utf8" });
  if (stdout.trim() !== "main") {
    throw new Error("Автозапуск можно регистрировать только из canonical main после публикации feature.");
  }
  const { stdout: status } = await run("git", ["status", "--porcelain"], { cwd: rootDir, encoding: "utf8" });
  if (status.trim()) throw new Error("Для регистрации companion canonical main должен быть чистым.");
  await run("git", ["fetch", "origin", "main"], { cwd: rootDir });
  const [{ stdout: head }, { stdout: originMain }] = await Promise.all([
    run("git", ["rev-parse", "HEAD"], { cwd: rootDir, encoding: "utf8" }),
    run("git", ["rev-parse", "origin/main"], { cwd: rootDir, encoding: "utf8" }),
  ]);
  if (head.trim() !== originMain.trim()) {
    throw new Error("Canonical main не совпадает с origin/main; сначала синхронизируйте опубликованную версию.");
  }
};

const install = async () => {
  await assertCanonicalMain();
  await fs.mkdir(launchAgentsDir, { recursive: true });
  await fs.mkdir(logsDir, { recursive: true });
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const temporaryPath = `${plistPath}.tmp-${process.pid}`;
  let backupPath = "";
  try {
    await fs.access(plistPath);
    backupPath = `${plistPath}.backup-${timestamp}`;
    await fs.copyFile(plistPath, backupPath);
  } catch {
    // No previous plist to preserve.
  }
  await fs.writeFile(temporaryPath, buildPlist(), { encoding: "utf8", mode: 0o600 });
  await run("plutil", ["-lint", temporaryPath]);
  await run("launchctl", ["bootout", domain, plistPath]).catch(() => undefined);
  await fs.rename(temporaryPath, plistPath);
  try {
    await run("launchctl", ["bootstrap", domain, plistPath]);
  } catch (error) {
    if (backupPath) {
      await fs.copyFile(backupPath, plistPath);
      await run("launchctl", ["bootstrap", domain, plistPath]).catch(() => undefined);
    } else {
      await fs.rename(plistPath, `${plistPath}.failed-${timestamp}`).catch(() => undefined);
    }
    throw error;
  }
  process.stdout.write(`Companion зарегистрирован: ${plistPath}\n`);
};

const uninstall = async () => {
  await run("launchctl", ["bootout", domain, plistPath]).catch(() => undefined);
  try {
    await fs.rename(plistPath, `${plistPath}.disabled-${new Date().toISOString().replace(/[:.]/g, "-")}`);
    process.stdout.write("Companion остановлен; plist сохранён рядом с суффиксом .disabled.\n");
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
    process.stdout.write("Companion не был зарегистрирован.\n");
  }
};

const args = new Set(process.argv.slice(2));
const action = args.has("--uninstall") ? "uninstall" : "install";
if (path.resolve(process.argv[1] || "") === fileURLToPath(import.meta.url)) {
  if (!args.has("--yes")) {
    process.stdout.write(
      [
        `Действие: ${action}`,
        `LaunchAgent: ${plistPath}`,
        `Источник: ${scriptPath}`,
        `Для выполнения повторите команду с --yes.`,
      ].join("\n") + "\n"
    );
  } else {
    (action === "install" ? install() : uninstall()).catch(error => {
      process.stderr.write(`${error instanceof Error ? error.message : "Операция companion завершилась ошибкой."}\n`);
      process.exitCode = 1;
    });
  }
}
