export type TimeDoctorApiReportRow = {
  projectId: string;
  projectName: string;
  userId: string;
  userName: string;
  taskId: string | null;
  taskName: string;
  date: string;
  timeSeconds: number;
};

export type TimeDoctorApiReport = {
  companyId: string;
  companyTimezone: string;
  projectId: string;
  projectName: string;
  from: string;
  to: string;
  rows: TimeDoctorApiReportRow[];
};

const CSV_HEADERS = ["Project", "User", "Task", "Date", "Time Tracked (Digital)"];

const escapeCsvCell = (value: string) => {
  if (!/[",\r\n]/.test(value)) return value;
  return `"${value.replace(/"/g, '""')}"`;
};

const assertIsoDate = (value: string, label: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error(`${label} must use YYYY-MM-DD.`);
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new Error(`${label} is not a valid date.`);
  }
};

const formatCsvDate = (value: string) => {
  assertIsoDate(value, "Time Doctor row date");
  const [year, month, day] = value.split("-");
  return `${month}/${day}/${year}`;
};

const formatDuration = (value: number) => {
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error("Time Doctor row duration must be a positive integer number of seconds.");
  }
  const hours = Math.floor(value / 3600);
  const minutes = Math.floor((value % 3600) / 60);
  const seconds = value % 60;
  return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
};

export const buildTimeDoctorApiVirtualFileName = (report: TimeDoctorApiReport) => {
  assertIsoDate(report.from, "Time Doctor report start date");
  assertIsoDate(report.to, "Time Doctor report end date");
  return `time-doctor-api_${report.from}_${report.to}.csv`;
};

export const serializeTimeDoctorApiReportToCsv = (report: TimeDoctorApiReport) => {
  if (!report.projectId.trim()) throw new Error("Time Doctor project is required.");
  if (!report.projectName.trim()) throw new Error("Time Doctor project name is required.");
  assertIsoDate(report.from, "Time Doctor report start date");
  assertIsoDate(report.to, "Time Doctor report end date");
  if (report.from > report.to) throw new Error("Time Doctor report start date must not exceed end date.");

  const lines = report.rows.map(row => {
    if (row.projectId !== report.projectId) {
      throw new Error("Time Doctor report contains a row from a different project.");
    }
    if (!row.projectName.trim() || !row.userName.trim() || !row.taskName.trim()) {
      throw new Error("Time Doctor report row is missing a required display value.");
    }
    if (row.date < report.from || row.date > report.to) {
      throw new Error("Time Doctor report contains a row outside the requested range.");
    }
    return [
      report.projectName,
      row.userName,
      row.taskName,
      formatCsvDate(row.date),
      formatDuration(row.timeSeconds),
    ]
      .map(escapeCsvCell)
      .join(",");
  });

  return [CSV_HEADERS.join(","), ...lines].join("\n");
};
