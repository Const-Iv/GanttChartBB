const TIME_DOCTOR_API_BASE_URL = "https://api2.timedoctor.com/api/1.0";
const MAX_REPORT_DAYS = 93;
const MAX_REPORT_ROWS = 100_000;
const API_REQUEST_TIMEOUT_MS = 30_000;

class TimeDoctorApiError extends Error {
  constructor(code, message, status = 500) {
    super(message);
    this.name = "TimeDoctorApiError";
    this.code = code;
    this.status = status;
  }
}

const text = (value) => (typeof value === "string" ? value.trim() : "");

const extractApiItems = (payload) => {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.data)) return payload.data;
  if (Array.isArray(payload?.items)) return payload.items;
  if (Array.isArray(payload?.data?.items)) return payload.data.items;
  if (Array.isArray(payload?.items?.data)) return payload.items.data;
  throw new TimeDoctorApiError(
    "invalid_upstream_response",
    "Time Doctor вернул неизвестный формат списка.",
    502
  );
};

const flattenWorklog = (payload) => {
  const data = payload?.data ?? payload?.items ?? [];
  if (!Array.isArray(data)) {
    throw new TimeDoctorApiError(
      "invalid_upstream_response",
      "Time Doctor вернул неизвестный формат worklog.",
      502
    );
  }
  if (data.length === 0) return [];
  if (data.every((item) => Array.isArray(item))) return data.flat();
  if (data.every((item) => item && typeof item === "object" && !Array.isArray(item))) return data;
  throw new TimeDoctorApiError(
    "invalid_upstream_response",
    "Time Doctor вернул смешанный формат worklog.",
    502
  );
};

const isoDatePattern = /^\d{4}-\d{2}-\d{2}$/;

const assertIsoDate = (value, label) => {
  if (!isoDatePattern.test(value)) {
    throw new TimeDoctorApiError("invalid_request", `${label}: ожидается YYYY-MM-DD.`, 400);
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new TimeDoctorApiError("invalid_request", `${label}: некорректная дата.`, 400);
  }
};

const addDays = (date, days) => {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
};

const splitDateRange = (from, to, maxDays = 7) => {
  assertIsoDate(from, "Начало периода");
  assertIsoDate(to, "Конец периода");
  if (from > to) {
    throw new TimeDoctorApiError("invalid_request", "Начало периода не может быть позже конца.", 400);
  }
  if (!Number.isInteger(maxDays) || maxDays < 1) {
    throw new Error("maxDays must be a positive integer");
  }
  const result = [];
  let cursor = from;
  while (cursor <= to) {
    const end = [addDays(cursor, maxDays - 1), to].sort()[0];
    result.push({ from: cursor, to: end });
    cursor = addDays(end, 1);
  }
  return result;
};

const countInclusiveDays = (from, to) => {
  assertIsoDate(from, "Начало периода");
  assertIsoDate(to, "Конец периода");
  return Math.floor(
    (new Date(`${to}T00:00:00.000Z`).getTime() -
      new Date(`${from}T00:00:00.000Z`).getTime()) /
      86_400_000
  ) + 1;
};

const formatInTimezone = (instant, timeZone) => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(instant);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return {
    date: `${values.year}-${values.month}-${values.day}`,
    localEpoch: Date.UTC(
      Number(values.year),
      Number(values.month) - 1,
      Number(values.day),
      Number(values.hour),
      Number(values.minute),
      Number(values.second)
    ),
  };
};

const zonedMidnightToUtc = (date, timeZone) => {
  assertIsoDate(date, "Дата");
  const [year, month, day] = date.split("-").map(Number);
  const target = Date.UTC(year, month - 1, day, 0, 0, 0);
  let guess = target;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const { localEpoch } = formatInTimezone(new Date(guess), timeZone);
    const correction = target - localEpoch;
    guess += correction;
    if (correction === 0) return new Date(guess);
  }
  return new Date(guess);
};

const splitRecordByLocalDate = ({ start, seconds, timeZone }) => {
  const startMs = new Date(start).getTime();
  if (!Number.isFinite(startMs) || !Number.isInteger(seconds) || seconds <= 0) return [];
  const endMs = startMs + seconds * 1000;
  const rawSlices = [];
  let cursor = startMs;
  while (cursor < endMs) {
    const localDate = formatInTimezone(new Date(cursor), timeZone).date;
    const nextBoundary = zonedMidnightToUtc(addDays(localDate, 1), timeZone).getTime();
    const sliceEnd = Math.min(endMs, nextBoundary);
    rawSlices.push({ date: localDate, milliseconds: sliceEnd - cursor });
    cursor = sliceEnd;
  }
  let remainingSeconds = seconds;
  return rawSlices
    .map((slice, index) => {
      const isLast = index === rawSlices.length - 1;
      const sliceSeconds = isLast
        ? remainingSeconds
        : Math.min(remainingSeconds, Math.floor(slice.milliseconds / 1000));
      remainingSeconds -= sliceSeconds;
      return { date: slice.date, seconds: sliceSeconds };
    })
    .filter((slice) => slice.seconds > 0);
};

const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

const createTimeDoctorApiClient = ({ token, fetchImpl = fetch, sleepImpl = sleep }) => {
  if (!text(token)) {
    throw new TimeDoctorApiError("time_doctor_token_missing", "JWT Time Doctor не задан.", 503);
  }

  const request = async (path, query = {}) => {
    const url = new URL(`${TIME_DOCTOR_API_BASE_URL}${path}`);
    Object.entries(query).forEach(([key, value]) => {
      if (value !== undefined && value !== null && String(value).length > 0) {
        url.searchParams.set(key, String(value));
      }
    });

    for (let attempt = 0; attempt < 3; attempt += 1) {
      let response;
      try {
        response = await fetchImpl(url, {
          headers: {
            Accept: "application/json",
            Authorization: /^JWT\s/i.test(token) ? token : `JWT ${token}`,
          },
          signal: AbortSignal.timeout(API_REQUEST_TIMEOUT_MS),
        });
      } catch {
        if (attempt < 2) {
          await sleepImpl(250 * 2 ** attempt);
          continue;
        }
        throw new TimeDoctorApiError("upstream_unavailable", "Time Doctor API недоступен.", 502);
      }
      if (response.ok) {
        const payload = await response.json().catch(() => null);
        if (!payload || typeof payload !== "object") {
          throw new TimeDoctorApiError(
            "invalid_upstream_response",
            "Time Doctor вернул некорректный JSON.",
            502
          );
        }
        return payload;
      }
      if ([429, 502, 503, 504].includes(response.status) && attempt < 2) {
        const retryAfterHeader = response.headers.get("retry-after");
        const retryAfter = retryAfterHeader === null ? Number.NaN : Number(retryAfterHeader);
        await sleepImpl(
          Number.isFinite(retryAfter)
            ? Math.min(retryAfter * 1000, 5000)
            : 250 * 2 ** attempt
        );
        continue;
      }
      if (response.status === 401 || response.status === 403) {
        throw new TimeDoctorApiError(
          "time_doctor_authorization_failed",
          "Time Doctor отклонил JWT. Переподключите аккаунт.",
          401
        );
      }
      throw new TimeDoctorApiError(
        "time_doctor_request_failed",
        `Time Doctor API вернул HTTP ${response.status}.`,
        502
      );
    }
    throw new TimeDoctorApiError(
      "time_doctor_request_failed",
      "Time Doctor API не выполнил запрос.",
      502
    );
  };

  return { request };
};

const normalizeCompany = (item) => ({
  id: text(item?.id ?? item?._id),
  name: text(item?.name) || "Time Doctor company",
  timezone: text(item?.timezone ?? item?.companyTimezone ?? item?.timeZone),
});

const normalizeProject = (item, companyId) => ({
  id: text(item?.id ?? item?._id),
  name: text(item?.name) || "Без названия",
  companyId,
  archived: Boolean(
    item?.deleted || item?.archivedAt || item?.archived || item?.status === "archived"
  ),
});

const normalizeUser = (item) => ({
  id: text(item?.id ?? item?._id),
  name:
    text(item?.name) ||
    [text(item?.firstName), text(item?.lastName)].filter(Boolean).join(" ") ||
    "Неизвестный сотрудник",
});

const isValidTimeZone = (value) => {
  if (!value) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value }).format(0);
    return true;
  } catch {
    return false;
  }
};

const loadTimeDoctorCatalog = async ({ api }) => {
  const authorizationPayload = await api.request("/authorization", {
    "task-project-names": true,
    "has-managed-screencasts": true,
  });
  if (
    !authorizationPayload?.data ||
    typeof authorizationPayload.data !== "object" ||
    Array.isArray(authorizationPayload.data) ||
    (authorizationPayload.data.companies !== undefined &&
      !Array.isArray(authorizationPayload.data.companies))
  ) {
    throw new TimeDoctorApiError(
      "invalid_upstream_response",
      "Time Doctor вернул некорректный authorization-каталог.",
      502
    );
  }
  const authorizationCompanies = authorizationPayload.data.companies || [];
  const companyItems =
    authorizationCompanies.length > 0
      ? authorizationCompanies
      : extractApiItems(await api.request("/companies"));
  const companies = companyItems.map(normalizeCompany).filter((item) => item.id);
  if (companies.some((company) => !isValidTimeZone(company.timezone))) {
    throw new TimeDoctorApiError(
      "invalid_upstream_response",
      "Time Doctor вернул некорректный часовой пояс компании.",
      502
    );
  }
  const projectsByCompany = await Promise.all(
    companies.map(async (company) =>
      extractApiItems(
        await api.request("/projects", {
          company: company.id,
          all: true,
          "allow-unassigned": true,
          detail: "basic",
        })
      )
        .map((item) => normalizeProject(item, company.id))
        .filter((item) => item.id && !item.archived)
    )
  );
  return {
    companies,
    projects: projectsByCompany
      .flat()
      .sort((left, right) => left.name.localeCompare(right.name, "ru")),
  };
};

const chunk = (items, size) => {
  const result = [];
  for (let index = 0; index < items.length; index += size) {
    result.push(items.slice(index, index + size));
  }
  return result;
};

const recordNestedId = (value) => text(value?.id ?? value?._id);
const recordProjectId = (record) =>
  text(record?.projectId ?? record?._projectId) || recordNestedId(record?.project);
const recordTaskId = (record) =>
  text(record?.taskId ?? record?._taskId) || recordNestedId(record?.task);
const recordTaskName = (record) => text(record?.taskName ?? record?.task?.name) || "Без задачи";
const recordUserId = (record) =>
  text(record?.userId ?? record?._userId) || recordNestedId(record?.user);
const recordUserName = (record) =>
  text(record?.userName ?? record?.user?.name) ||
  [text(record?.user?.firstName), text(record?.user?.lastName)].filter(Boolean).join(" ");

const loadTimeDoctorReport = async ({ api, catalog, companyId, projectId, from, to }) => {
  assertIsoDate(from, "Начало периода");
  assertIsoDate(to, "Конец периода");
  if (from > to) {
    throw new TimeDoctorApiError("invalid_request", "Начало периода не может быть позже конца.", 400);
  }
  if (countInclusiveDays(from, to) > MAX_REPORT_DAYS) {
    throw new TimeDoctorApiError(
      "range_too_large",
      `Период не может превышать ${MAX_REPORT_DAYS} календарных дня.`,
      400
    );
  }
  const company = catalog.companies.find((item) => item.id === companyId);
  const project = catalog.projects.find(
    (item) => item.id === projectId && item.companyId === companyId
  );
  if (!company) {
    throw new TimeDoctorApiError("company_not_found", "Компания Time Doctor недоступна.", 404);
  }
  if (!project) {
    throw new TimeDoctorApiError(
      "project_not_found",
      "Проект Time Doctor недоступен или архивирован.",
      404
    );
  }
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: company.timezone }).format(new Date());
  } catch {
    throw new TimeDoctorApiError(
      "invalid_company_timezone",
      "Time Doctor не вернул корректный часовой пояс компании.",
      502
    );
  }

  const loadUsers = async (deleted) => {
    const collected = [];
    let page = "";
    const seenPages = new Set();
    do {
      const payload = await api.request("/users", {
        company: companyId,
        limit: 500,
        detail: "name",
        ...(deleted ? { deleted: true } : {}),
        ...(page ? { page } : {}),
      });
      collected.push(...extractApiItems(payload));
      const nextPage = text(payload?.page?.next ?? payload?.page?.nextPage ?? payload?.page?.nextId);
      if (!nextPage || seenPages.has(nextPage)) break;
      seenPages.add(nextPage);
      page = nextPage;
    } while (page);
    return collected;
  };
  const users = [...(await loadUsers(false)), ...(await loadUsers(true))]
    .map(normalizeUser)
    .filter((item) => item.id)
    .filter((user, index, items) => items.findIndex((candidate) => candidate.id === user.id) === index);
  const userById = new Map(users.map((user) => [user.id, user]));
  const dateChunks = splitDateRange(from, to, 7);
  const userChunks = chunk(users, 20);
  const aggregated = new Map();

  const aggregateRecords = (records) => {
    records.forEach((record) => {
      if (recordProjectId(record) !== projectId) return;
      const userId = recordUserId(record);
      const start = text(record?.start);
      const seconds = Number(record?.time);
      if (
        !userId ||
        !start ||
        !Number.isInteger(seconds) ||
        seconds <= 0 ||
        !Number.isFinite(new Date(start).getTime())
      ) {
        throw new TimeDoctorApiError(
          "invalid_upstream_response",
          "Time Doctor вернул повреждённую строку выбранного проекта.",
          502
        );
      }
      const user = userById.get(userId);
      splitRecordByLocalDate({ start, seconds, timeZone: company.timezone }).forEach((slice) => {
        if (slice.date < from || slice.date > to) return;
        const taskId = recordTaskId(record);
        const taskName = recordTaskName(record);
        const key = [projectId, userId, taskId || taskName, slice.date].join("\u001f");
        const current = aggregated.get(key) || {
          projectId,
          projectName: project.name,
          userId,
          userName: user?.name || recordUserName(record) || "Неизвестный сотрудник",
          taskId: taskId || null,
          taskName,
          date: slice.date,
          timeSeconds: 0,
        };
        current.timeSeconds += slice.seconds;
        aggregated.set(key, current);
        if (aggregated.size > MAX_REPORT_ROWS) {
          throw new TimeDoctorApiError(
            "report_too_large",
            "Отчёт Time Doctor содержит слишком много строк.",
            413
          );
        }
      });
    });
  };

  for (const dateRange of dateChunks) {
    const fromIso = zonedMidnightToUtc(dateRange.from, company.timezone).toISOString();
    const toIso = zonedMidnightToUtc(addDays(dateRange.to, 1), company.timezone).toISOString();
    for (const usersBatch of userChunks) {
      const payload = await api.request("/activity/worklog", {
        company: companyId,
        user: usersBatch.map((user) => user.id).join(","),
        from: fromIso,
        to: toIso,
        detail: true,
        "task-project-names": true,
      });
      aggregateRecords(flattenWorklog(payload));
    }
  }

  return {
    companyId,
    companyTimezone: company.timezone,
    projectId,
    projectName: project.name,
    from,
    to,
    rows: Array.from(aggregated.values()).sort((left, right) =>
      [left.date, left.userName, left.taskName]
        .join("\u001f")
        .localeCompare([right.date, right.userName, right.taskName].join("\u001f"), "ru")
    ),
  };
};

module.exports = {
  TIME_DOCTOR_API_BASE_URL,
  MAX_REPORT_DAYS,
  MAX_REPORT_ROWS,
  TimeDoctorApiError,
  extractApiItems,
  flattenWorklog,
  assertIsoDate,
  splitDateRange,
  countInclusiveDays,
  zonedMidnightToUtc,
  splitRecordByLocalDate,
  createTimeDoctorApiClient,
  loadTimeDoctorCatalog,
  loadTimeDoctorReport,
};
