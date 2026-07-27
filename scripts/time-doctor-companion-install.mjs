#!/usr/bin/env node
import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import {
  ACTIVE_VERIFIED,
  buildActivationPreview,
  createActivationTransaction,
} from "./time-doctor-companion-activation.mjs";

const run = promisify(execFile);
const LABEL = "io.bbooster.ganttbb.timedoctor-companion";

const escapeXml = value =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const scriptPath = path.join(rootDir, "scripts", "time-doctor-companion.mjs");
const launchAgentsDir = path.join(os.homedir(), "Library", "LaunchAgents");
const plistPath = path.join(launchAgentsDir, `${LABEL}.plist`);
const logsDir = path.join(os.homedir(), "Library", "Logs", "GanttBB");
const stateDir = path.join(os.homedir(), "Library", "Application Support", "GanttBB");
const statePath = path.join(stateDir, "time-doctor-companion-state.json");
const domain = `gui/${process.getuid()}`;
const canaryUrl = `http://127.0.0.1:${process.env.GANTTBB_TIME_DOCTOR_COMPANION_PORT || 47831}/health`;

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
  return {
    rollback: async () => {
      await run("launchctl", ["bootout", domain, plistPath]).catch(() => undefined);
      if (backupPath) {
        await fs.copyFile(backupPath, plistPath);
        await run("launchctl", ["bootstrap", domain, plistPath]);
      } else {
        await fs.rename(plistPath, `${plistPath}.failed-${timestamp}`).catch(() => undefined);
      }
    },
  };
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

const readState = async () => {
  try {
    return JSON.parse(await fs.readFile(statePath, "utf8"));
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
    return null;
  }
};

const writeState = async state => {
  await fs.mkdir(stateDir, { recursive: true });
  const temporaryPath = `${statePath}.tmp-${process.pid}`;
  await fs.writeFile(temporaryPath, `${JSON.stringify(state, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
  await fs.rename(temporaryPath, statePath);
};

const canary = async () => {
  try {
    const response = await fetch(canaryUrl, { signal: AbortSignal.timeout(10_000) });
    const payload = await response.json().catch(() => null);
    const passed = response.ok && payload?.status === "ok";
    return { status: passed ? "passed" : "failed", url: canaryUrl, httpStatus: response.status };
  } catch {
    return { status: "failed", url: canaryUrl, httpStatus: null };
  }
};

const readBack = async () => {
  try {
    const { stdout } = await run("launchctl", ["print", `${domain}/${LABEL}`], { encoding: "utf8" });
    const loaded = stdout.includes(LABEL);
    const exactScript = stdout.includes(scriptPath);
    return { status: loaded && exactScript ? "passed" : "failed", loaded, exactScript, label: LABEL, plistPath, scriptPath };
  } catch {
    return { status: "failed", loaded: false, exactScript: false, label: LABEL, plistPath, scriptPath };
  }
};

const transaction = createActivationTransaction({
  apply: install,
  deactivate: uninstall,
  canary,
  readBack,
  readState,
  writeState,
});

const args = new Set(process.argv.slice(2));
const action = args.has("--uninstall") ? "uninstall" : "install";
if (path.resolve(process.argv[1] || "") === fileURLToPath(import.meta.url)) {
  if (args.has("--status")) {
    transaction.status().then(result => {
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
      if (result.status !== ACTIVE_VERIFIED) process.exitCode = 1;
    }).catch(error => {
      process.stderr.write(`${error instanceof Error ? error.message : "Status read-back failed."}\n`);
      process.exitCode = 1;
    });
  } else if (!args.has("--yes")) {
    const preview = buildActivationPreview({
      action: action === "install" ? "activate" : "disable",
      plistPath,
      scriptPath,
      canaryUrl,
    });
    process.stdout.write(`${JSON.stringify(preview, null, 2)}\nДля выполнения повторите команду с --yes.\n`);
  } else {
    (action === "install" ? transaction.activate() : transaction.disable()).then(result => {
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    }).catch(error => {
      process.stderr.write(`${error instanceof Error ? error.message : "Операция companion завершилась ошибкой."}\n`);
      process.exitCode = 1;
    });
  }
}

export { canaryUrl, statePath };
