import { execFile as execFileCallback } from "node:child_process";
import { promisify } from "node:util";
import timeDoctorApi from "../backend/src/timeDoctorApi.js";

const execFile = promisify(execFileCallback);

export const DEFAULT_KEYCHAIN_SERVICE = "Agent_Const_Business Booster";
export const DEFAULT_KEYCHAIN_ACCOUNT = "timedoctor_jwt";
export const {
  TIME_DOCTOR_API_BASE_URL,
  MAX_REPORT_DAYS,
  MAX_REPORT_ROWS,
  extractApiItems,
  flattenWorklog,
  assertIsoDate,
  splitDateRange,
  countInclusiveDays,
  zonedMidnightToUtc,
  splitRecordByLocalDate,
  createTimeDoctorApiClient,
} = timeDoctorApi;
export const CompanionError = timeDoctorApi.TimeDoctorApiError;
export const loadCatalog = timeDoctorApi.loadTimeDoctorCatalog;
export const loadReport = timeDoctorApi.loadTimeDoctorReport;

export const readTimeDoctorTokenFromKeychain = async ({
  service = process.env.GANTTBB_TIME_DOCTOR_KEYCHAIN_SERVICE || DEFAULT_KEYCHAIN_SERVICE,
  account = process.env.GANTTBB_TIME_DOCTOR_KEYCHAIN_ACCOUNT || DEFAULT_KEYCHAIN_ACCOUNT,
} = {}) => {
  try {
    const { stdout } = await execFile("/usr/bin/security", ["find-generic-password", "-a", account, "-s", service, "-w"], {
      encoding: "utf8",
      maxBuffer: 1024 * 1024,
    });
    const token = stdout.trim();
    if (!token) throw new Error("empty token");
    return token;
  } catch {
    throw new CompanionError("keychain_token_missing", "JWT Time Doctor не найден в macOS Keychain.", 503);
  }
};
