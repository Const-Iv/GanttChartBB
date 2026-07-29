import { buildGlobalUrl, fetchWithSession } from "@/lib/api";
import type { TimeDoctorApiReport } from "@/lib/import/timeDoctorApiSource";
import type {
  TimeDoctorCompanionCatalog as TimeDoctorCatalog,
} from "@/lib/timeDoctorCompanion";

export type TimeDoctorConnectionStatus =
  | { status: "disconnected" }
  | {
      status: "connected" | "reconnect_required";
      authType: "legacy_jwt";
      accountLabel: string | null;
      lastVerifiedAt: string;
    };

export class TimeDoctorConnectionClientError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status: number) {
    super(message);
    this.name = "TimeDoctorConnectionClientError";
    this.code = code;
    this.status = status;
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

const invalidResponse = (message = "Сервер вернул некорректный ответ Time Doctor.") =>
  new TimeDoctorConnectionClientError("invalid_response", message, 502);

const isValidTimeZone = (value: string) => {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value }).format(0);
    return Boolean(value.trim());
  } catch {
    return false;
  }
};

const request = async (path: string, init?: RequestInit): Promise<unknown> => {
  let response: Response;
  try {
    response = await fetchWithSession(buildGlobalUrl(`/api/time-doctor${path}`), {
      ...init,
      headers: {
        Accept: "application/json",
        ...(init?.body ? { "Content-Type": "application/json" } : {}),
        ...init?.headers,
      },
      cache: "no-store",
    });
  } catch {
    throw new TimeDoctorConnectionClientError(
      "server_unavailable",
      "Сервер GanttBB недоступен. Повторите попытку.",
      503,
    );
  }

  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const publicError = isRecord(payload) && isRecord(payload.error) ? payload.error : null;
    throw new TimeDoctorConnectionClientError(
      typeof publicError?.code === "string" ? publicError.code : "time_doctor_request_failed",
      typeof publicError?.message === "string"
        ? publicError.message
        : "Не удалось выполнить запрос Time Doctor.",
      response.status,
    );
  }
  if (!payload) throw invalidResponse();
  return payload;
};

const parseStatus = (payload: unknown): TimeDoctorConnectionStatus => {
  if (!isRecord(payload)) throw invalidResponse();
  if (payload.status === "disconnected") return { status: "disconnected" };
  if (
    (payload.status === "connected" || payload.status === "reconnect_required") &&
    payload.authType === "legacy_jwt" &&
    (typeof payload.accountLabel === "string" || payload.accountLabel === null) &&
    typeof payload.lastVerifiedAt === "string"
  ) {
    return {
      status: payload.status,
      authType: "legacy_jwt",
      accountLabel: payload.accountLabel,
      lastVerifiedAt: payload.lastVerifiedAt,
    };
  }
  throw invalidResponse();
};

const parseCatalog = (payload: unknown): TimeDoctorCatalog => {
  if (!isRecord(payload) || !Array.isArray(payload.companies) || !Array.isArray(payload.projects)) {
    throw invalidResponse();
  }
  const companies = payload.companies.map((item) => {
    if (
      !isRecord(item) || typeof item.id !== "string" || typeof item.name !== "string" ||
      typeof item.timezone !== "string" || !isValidTimeZone(item.timezone)
    ) throw invalidResponse();
    return { id: item.id, name: item.name, timezone: item.timezone };
  });
  const projects = payload.projects.map((item) => {
    if (
      !isRecord(item) || typeof item.id !== "string" || typeof item.name !== "string" ||
      typeof item.companyId !== "string" || typeof item.archived !== "boolean"
    ) throw invalidResponse();
    return {
      id: item.id,
      name: item.name,
      companyId: item.companyId,
      archived: item.archived,
    };
  });
  return { companies, projects };
};

const parseReport = (payload: unknown): TimeDoctorApiReport => {
  if (
    !isRecord(payload) || typeof payload.companyId !== "string" ||
    typeof payload.companyTimezone !== "string" || !isValidTimeZone(payload.companyTimezone) ||
    typeof payload.projectId !== "string" || typeof payload.projectName !== "string" ||
    typeof payload.from !== "string" || typeof payload.to !== "string" || !Array.isArray(payload.rows)
  ) throw invalidResponse();
  const rows = payload.rows.map((item) => {
    if (
      !isRecord(item) || typeof item.projectId !== "string" || typeof item.projectName !== "string" ||
      typeof item.userId !== "string" || typeof item.userName !== "string" ||
      !(typeof item.taskId === "string" || item.taskId === null) || typeof item.taskName !== "string" ||
      typeof item.date !== "string" || !Number.isInteger(item.timeSeconds) || Number(item.timeSeconds) <= 0
    ) throw invalidResponse();
    return {
      projectId: item.projectId,
      projectName: item.projectName,
      userId: item.userId,
      userName: item.userName,
      taskId: item.taskId,
      taskName: item.taskName,
      date: item.date,
      timeSeconds: Number(item.timeSeconds),
    };
  });
  return {
    companyId: payload.companyId,
    companyTimezone: payload.companyTimezone,
    projectId: payload.projectId,
    projectName: payload.projectName,
    from: payload.from,
    to: payload.to,
    rows,
  };
};

export const getTimeDoctorConnectionStatus = async () =>
  parseStatus(await request("/connection"));

export const connectTimeDoctor = async (input: { token: string; accountLabel?: string | null }) =>
  parseStatus(await request("/connection", {
    method: "PUT",
    body: JSON.stringify(input),
  }));

export const disconnectTimeDoctor = async () =>
  parseStatus(await request("/connection", { method: "DELETE" }));

export const loadTimeDoctorCatalog = async () =>
  parseCatalog(await request("/catalog"));

export const loadTimeDoctorReport = async (input: {
  companyId: string;
  projectId: string;
  from: string;
  to: string;
}) => {
  const report = parseReport(await request("/report", {
    method: "POST",
    body: JSON.stringify(input),
  }));
  if (
    report.companyId !== input.companyId || report.projectId !== input.projectId ||
    report.from !== input.from || report.to !== input.to
  ) {
    throw new TimeDoctorConnectionClientError(
      "selector_mismatch",
      "Сервер вернул отчёт не для выбранной компании, проекта или периода.",
      502,
    );
  }
  return report;
};
