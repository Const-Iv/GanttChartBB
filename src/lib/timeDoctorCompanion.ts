import type { TimeDoctorApiReport } from "@/lib/import/timeDoctorApiSource";

export type TimeDoctorCompanyOption = {
  id: string;
  name: string;
  timezone: string;
};

export type TimeDoctorProjectOption = {
  id: string;
  name: string;
  companyId: string;
  archived: boolean;
};

export type TimeDoctorCompanionCatalog = {
  companies: TimeDoctorCompanyOption[];
  projects: TimeDoctorProjectOption[];
};

export class TimeDoctorCompanionError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "TimeDoctorCompanionError";
    this.code = code;
  }
}

export const resolveTimeDoctorCompanionUrl = (value?: string) => {
  const candidate = value || "http://127.0.0.1:47831";
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    throw new TimeDoctorCompanionError(
      "invalid_companion_url",
      "Time Doctor companion должен использовать локальный loopback URL."
    );
  }
  if (
    url.protocol !== "http:" ||
    !["127.0.0.1", "localhost"].includes(url.hostname) ||
    url.username ||
    url.password ||
    (url.pathname !== "/" && url.pathname !== "") ||
    url.search ||
    url.hash
  ) {
    throw new TimeDoctorCompanionError(
      "invalid_companion_url",
      "Time Doctor companion должен использовать локальный loopback URL."
    );
  }
  return url.origin;
};

export const TIME_DOCTOR_COMPANION_URL = resolveTimeDoctorCompanionUrl(
  process.env.NEXT_PUBLIC_TIME_DOCTOR_COMPANION_URL
);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

const isValidTimeZone = (value: string) => {
  if (!value.trim()) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value }).format(0);
    return true;
  } catch {
    return false;
  }
};

const request = async (path: string, init?: RequestInit, timeoutMs = 45_000): Promise<unknown> => {
  let response: Response;
  try {
    response = await fetch(`${TIME_DOCTOR_COMPANION_URL}${path}`, {
      ...init,
      headers: {
        Accept: "application/json",
        ...(init?.body ? { "Content-Type": "application/json" } : {}),
        ...init?.headers,
      },
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    throw new TimeDoctorCompanionError(
      "companion_unavailable",
      "Локальный Time Doctor companion недоступен. Запустите его на Mac и разрешите браузеру доступ к локальной сети."
    );
  }

  const payload = (await response.json().catch(() => null)) as unknown;
  if (!response.ok) {
    const errorPayload =
      isRecord(payload) && isRecord(payload.error) ? payload.error : null;
    throw new TimeDoctorCompanionError(
      typeof errorPayload?.code === "string" ? errorPayload.code : "companion_error",
      typeof errorPayload?.message === "string"
        ? errorPayload.message
        : "Time Doctor companion не смог выполнить запрос."
    );
  }
  if (!payload) {
    throw new TimeDoctorCompanionError("invalid_response", "Time Doctor companion вернул пустой ответ.");
  }
  return payload;
};

const parseCatalog = (payload: unknown): TimeDoctorCompanionCatalog => {
  if (!isRecord(payload) || !Array.isArray(payload.companies) || !Array.isArray(payload.projects)) {
    throw new TimeDoctorCompanionError("invalid_response", "Companion вернул некорректный каталог Time Doctor.");
  }
  const companies = payload.companies.map(item => {
    if (
      !isRecord(item) ||
      typeof item.id !== "string" ||
      typeof item.name !== "string" ||
      typeof item.timezone !== "string" ||
      !isValidTimeZone(item.timezone)
    ) {
      throw new TimeDoctorCompanionError("invalid_response", "Companion вернул некорректную компанию Time Doctor.");
    }
    return { id: item.id, name: item.name, timezone: item.timezone };
  });
  const projects = payload.projects.map(item => {
    if (
      !isRecord(item) ||
      typeof item.id !== "string" ||
      typeof item.name !== "string" ||
      typeof item.companyId !== "string" ||
      typeof item.archived !== "boolean"
    ) {
      throw new TimeDoctorCompanionError("invalid_response", "Companion вернул некорректный проект Time Doctor.");
    }
    return { id: item.id, name: item.name, companyId: item.companyId, archived: item.archived };
  });
  if (companies.length === 0) {
    throw new TimeDoctorCompanionError(
      "no_accessible_companies",
      "Time Doctor не вернул доступных компаний. Проверьте Premium/Open API, права пользователя и обновите JWT в macOS Keychain."
    );
  }
  return { companies, projects };
};

const parseReport = (payload: unknown): TimeDoctorApiReport => {
  if (
    !isRecord(payload) ||
    typeof payload.companyId !== "string" ||
    typeof payload.companyTimezone !== "string" ||
    !isValidTimeZone(payload.companyTimezone) ||
    typeof payload.projectId !== "string" ||
    typeof payload.projectName !== "string" ||
    typeof payload.from !== "string" ||
    typeof payload.to !== "string" ||
    !Array.isArray(payload.rows)
  ) {
    throw new TimeDoctorCompanionError("invalid_response", "Companion вернул некорректный отчёт Time Doctor.");
  }
  const rows = payload.rows.map(item => {
    if (
      !isRecord(item) ||
      typeof item.projectId !== "string" ||
      typeof item.projectName !== "string" ||
      typeof item.userId !== "string" ||
      typeof item.userName !== "string" ||
      !(typeof item.taskId === "string" || item.taskId === null) ||
      typeof item.taskName !== "string" ||
      typeof item.date !== "string" ||
      !Number.isInteger(item.timeSeconds) ||
      Number(item.timeSeconds) <= 0
    ) {
      throw new TimeDoctorCompanionError("invalid_response", "Companion вернул повреждённую строку отчёта Time Doctor.");
    }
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

export const loadTimeDoctorCompanionCatalog = async () =>
  parseCatalog(await request("/catalog"));

export const loadTimeDoctorCompanionReport = (input: {
  companyId: string;
  projectId: string;
  from: string;
  to: string;
}) => {
  const load = async () => parseReport(await request("/report", {
    method: "POST",
    body: JSON.stringify(input),
  }, 180_000));
  return load().then(report => {
    if (
      report.companyId !== input.companyId ||
      report.projectId !== input.projectId ||
      report.from !== input.from ||
      report.to !== input.to
    ) {
      throw new TimeDoctorCompanionError(
        "selector_mismatch",
        "Companion вернул отчёт не для выбранной компании, проекта или периода."
      );
    }
    return report;
  });
};
