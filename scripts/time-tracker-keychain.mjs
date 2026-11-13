import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SOURCE_PATH = fileURLToPath(new URL("./time-tracker-keychain-prompt.swift", import.meta.url));
const TASK_ROOT = fileURLToPath(new URL("../", import.meta.url));
export const KEYCHAIN_SERVICE = "GanttBB Time Tracker";
export const KEYCHAIN_ACCOUNT = "api-key";

export class TimeTrackerKeychainError extends Error {
  constructor(code, message, status = 503) {
    super(message);
    this.name = "TimeTrackerKeychainError";
    this.code = code;
    this.status = status;
  }
}

const execute = (file, args, options) => new Promise((resolve, reject) => {
  execFile(file, args, options, (error, stdout) => error ? reject(error) : resolve(stdout));
});

export const ensureKeychainHelper = async ({ execFileImpl = execute, platform = process.platform } = {}) => {
  if (platform !== "darwin") throw new TimeTrackerKeychainError("keychain_unavailable", "Связка ключей Time Tracker доступна только в macOS.");
  try {
    const source = await readFile(SOURCE_PATH);
    const hash = createHash("sha256").update(source).digest("hex");
    const directory = path.join(TASK_ROOT, "tmp", "time-tracker-keychain", hash);
    const helperPath = path.join(directory, "time-tracker-keychain");
    const existing = await stat(helperPath).catch(error => {
      if (error.code === "ENOENT") return null;
      throw error;
    });
    if (!existing?.isFile()) {
      await mkdir(directory, { recursive: true, mode: 0o700 });
      await execFileImpl("/usr/bin/xcrun", ["swiftc", SOURCE_PATH, "-o", helperPath, "-framework", "AppKit", "-framework", "Security"], { encoding: "utf8", timeout: 120_000, maxBuffer: 64 * 1024, shell: false });
    }
    return helperPath;
  } catch {
    throw new TimeTrackerKeychainError("keychain_helper_unavailable", "Не удалось подготовить защищённое окно Time Tracker.");
  }
};

const validToken = token => typeof token === "string" && token.length > 0 && token.length <= 4096 && token.trim() === token && !/[\p{Cc}\p{Cf}]/u.test(token);

export const createKeychainAccess = ({ execFileImpl = execute, ensureHelper = ensureKeychainHelper } = {}) => {
  let promptInFlight = false;
  const readToken = async () => {
    try {
      const helper = await ensureHelper();
      const token = await execFileImpl(helper, ["read"], { encoding: "utf8", timeout: 15_000, maxBuffer: 16 * 1024, shell: false });
      if (!validToken(token)) throw new Error("invalid token");
      return token;
    } catch {
      throw new TimeTrackerKeychainError("time_tracker_token_missing", "Ключ Time Tracker не найден или недоступен. Откройте защищённое окно подключения.");
    }
  };
  const openPrompt = async ({ preview = false } = {}) => {
    if (promptInFlight) throw new TimeTrackerKeychainError("keychain_prompt_busy", "Окно Time Tracker уже открыто.", 409);
    promptInFlight = true;
    let invoked = false;
    try {
      const helper = await ensureHelper();
      invoked = true;
      const stdout = await execFileImpl(helper, [preview ? "--preview" : "prompt"], { encoding: "utf8", timeout: 180_000, maxBuffer: 4096, shell: false, killSignal: "SIGTERM" });
      const result = JSON.parse(stdout);
      if (!result || Object.keys(result).length !== 1 || !["saved", "cancelled"].includes(result.status) || (preview && result.status !== "cancelled")) throw new Error("unknown outcome");
      return { status: result.status };
    } catch {
      throw new TimeTrackerKeychainError(invoked ? "keychain_prompt_outcome_unknown" : "keychain_helper_unavailable", invoked ? "Не удалось подтвердить результат окна Time Tracker. Проверьте подключение перед повторным сохранением." : "Не удалось подготовить защищённое окно Time Tracker.");
    } finally {
      promptInFlight = false;
    }
  };
  return { readToken, openPrompt };
};

const access = createKeychainAccess();
export const readToken = access.readToken;
export const openPrompt = access.openPrompt;
