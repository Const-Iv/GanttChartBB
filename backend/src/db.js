const fs = require("fs");
const path = require("path");
const { createHash, randomUUID } = require("crypto");
const Database = require("better-sqlite3");
const taskLoadModel = require("./lib/taskLoadModel");
const { assertTaskWorkMetadata } = require("./lib/taskWorkPersistence");
const { hasActualWork, startTaskWithActual } = require("./lib/taskActualStatus");
const { isDeepStrictEqual } = require("node:util");
const { buildPeriodPlanPayload, buildPeriodPlanSnapshotComparison } = require("./periodPlans");
const { buildPmPlanManifest, isTaskComplete } = require("./pmKpi");
const { buildManualPmPlanReview } = require("./manualPmPlan");
const { buildResourceOperationPlan } = require("./resourceSafety");
const { applyTimeTrackerHistoryMigration } = require("./timeTrackerHistoryMigration");
const { validateTimeTrackerImportTransition, assertTimeTrackerFactsPreserved } = require("./timeTrackerImportValidation");
const { normalizeProjectPlanningPolicy } = require("./lib/projectPlanningPolicy");
const { assertPeriodPlanCertificate, snapshotHash: periodCertificateSnapshotHash,
  snapshotIdentity: periodCertificateSnapshotIdentity } = require("./lib/periodPlanCertificate");
const { assertPeriodCandidateEvidence } = require("./lib/periodCandidateEvidence");
const {
  assertResourceRatesUniqueByCalendarDay,
  applyResourceRatePatchByCalendarDay,
  normalizeResourceRatesByCalendarDay,
} = require("./lib/resourceRateNormalization");
const {
  addProjectCalendarDays,
  formatProjectDateKey,
  normalizeProjectDate,
} = require("./lib/projectTimeZone");
const {
  assertImportChangesAllowed,
  buildImportRollbackChanges,
  createImportRollbackError,
  createImportRollbackManifest,
  IMPORT_ROLLBACK_SCHEMA_VERSION,
  parseAndVerifyImportRollbackManifest,
  stableStringify,
} = require("./importRollback");

const {
  normalizePlannedDailyHours: normalizeSharedPlannedDailyHours,
} = taskLoadModel;

const DATA_DIR = path.join(__dirname, "..", "data");
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = process.env.DB_PATH || path.join(DATA_DIR, "gantt-bb.sqlite");
const db = new Database(DB_PATH);

const parseBooleanEnv = (value, fallback) => {
  if (value === undefined || value === null || value === "") {
    return fallback;
  }
  const normalized = String(value).trim().toLowerCase();
  if (["1", "true", "yes", "on"].includes(normalized)) {
    return true;
  }
  if (["0", "false", "no", "off"].includes(normalized)) {
    return false;
  }
  return fallback;
};

const isProductionRuntime = process.env.NODE_ENV === "production";
const DB_AUTO_MIGRATE = parseBooleanEnv(process.env.DB_AUTO_MIGRATE, !isProductionRuntime);
const DB_STRICT_SCHEMA = parseBooleanEnv(process.env.DB_STRICT_SCHEMA, isProductionRuntime);
const SCHEMA_MIGRATIONS_TABLE = "schema_migrations";

const DEFAULT_PROJECT_ID = "default";
const LOCAL_PROJECT_VIEW_PRINCIPAL = "system:local";
const DEFAULT_PROJECT_REPORTING_TIMEZONE = "Indian/Antananarivo";
const SAVED_STATE_ORDINARY_LIMIT = 20;
const SAVED_STATE_PINNED_LIMIT = 10;

const normalizeProjectReportingTimezone = (value) =>
  String(value || "").trim() === DEFAULT_PROJECT_REPORTING_TIMEZONE
    ? DEFAULT_PROJECT_REPORTING_TIMEZONE
    : DEFAULT_PROJECT_REPORTING_TIMEZONE;

const resolveProjectId = (projectId) => {
  const normalized = typeof projectId === "string" ? projectId.trim() : "";
  return normalized || DEFAULT_PROJECT_ID;
};

const normalizeProjectViewPrincipal = (username) => {
  const normalized = typeof username === "string" ? username.trim().toLowerCase() : "";
  return normalized ? `user:${normalized}` : LOCAL_PROJECT_VIEW_PRINCIPAL;
};

const normalizeDateString = (value) => {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string") return value;
  return null;
};

const buildResourceNameResolver = (resources) => {
  const nameById = new Map((Array.isArray(resources) ? resources : []).map(resource => {
    const resourceId = typeof resource?.id === "string" ? resource.id : "";
    const fullName = `${typeof resource?.firstName === "string" ? resource.firstName : ""} ${
      typeof resource?.lastName === "string" ? resource.lastName : ""
    }`.trim();
    const nickname = typeof resource?.nickname === "string" ? resource.nickname.trim() : "";
    return [resourceId, fullName || nickname || resourceId];
  }));
  return (resourceId) => nameById.get(resourceId) || resourceId;
};

const areProjectStartDatesEquivalent = (left, right) => {
  if (!left || !right) return left === right;
  const leftDateKey = formatProjectDateKey(left);
  const rightDateKey = formatProjectDateKey(right);
  if (!leftDateKey || !rightDateKey) return left === right;
  return leftDateKey === rightDateKey;
};

const normalizeImportTimestamp = (value) => {
  const normalized = normalizeDateString(value);
  const timestamp = normalized ? Date.parse(normalized) : Number.NaN;
  if (!Number.isFinite(timestamp)) {
    throw new Error("Invalid project import history timestamp.");
  }
  return new Date(timestamp).toISOString();
};

const normalizeImportHistoryForComparison = (entries) => (Array.isArray(entries) ? entries : [])
  .map((entry) => ({
    id: String(entry.id || ""),
    kind: entry.kind,
    importedAt: normalizeImportTimestamp(entry.importedAt),
    sourceHash: entry.sourceHash ?? null,
    sourceFileName: entry.sourceFileName ?? null,
    previewHours: entry.previewHours ?? null,
    actualHours: entry.actualHours ?? null,
    previewAccruedAmount: entry.previewAccruedAmount ?? null,
    actualAccruedAmount: entry.actualAccruedAmount ?? null,
    previewPaidAmount: entry.previewPaidAmount ?? null,
    actualPaidAmount: entry.actualPaidAmount ?? null,
    rowReceipts: Array.isArray(entry.rowReceipts) ? entry.rowReceipts : null,
    receiptSummary: entry.receiptSummary ?? null,
  }))
  .sort((left, right) => left.id.localeCompare(right.id));

const toJson = (value, fallback = null) =>
  JSON.stringify(value ?? fallback);

const canonicalizeJsonValue = (value) => {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(canonicalizeJsonValue);
  if (!value || typeof value !== "object") return value;
  return Object.keys(value)
    .sort()
    .reduce((result, key) => {
      const normalized = canonicalizeJsonValue(value[key]);
      if (normalized !== undefined) result[key] = normalized;
      return result;
    }, {});
};

const buildCanonicalHash = (value) =>
  createHash("sha256").update(JSON.stringify(canonicalizeJsonValue(value))).digest("hex");

const { periodPlanningStateIdentity } = require("./lib/periodPlanningStateIdentity");
const buildPeriodPlanningStateHash = (snapshot) => buildCanonicalHash(periodPlanningStateIdentity(snapshot));

const formatJsonFieldContext = (context = {}) => {
  const location = context.table && context.field
    ? `${context.table}.${context.field}`
    : context.field || "unknown_field";
  const parts = [location];
  if (context.projectId) {
    parts.push(`projectId=${context.projectId}`);
  }
  if (context.rowId) {
    parts.push(`rowId=${context.rowId}`);
  }
  return parts.join(", ");
};

const createJsonCorruptionError = (context, error) => {
  const details = formatJsonFieldContext(context);
  const corruptionError = new Error(`Corrupted JSON in ${details}`);
  corruptionError.cause = error;
  return corruptionError;
};

const parseJsonField = (value, fallback, context = { mode: "optional" }) => {
  if (!value) return fallback;
  try {
    return JSON.parse(value);
  } catch (error) {
    if (context.mode === "critical") {
      throw createJsonCorruptionError(context, error);
    }
    console.warn(
      `[db] Optional JSON parse fallback for ${formatJsonFieldContext(context)}`
    );
    return fallback;
  }
};

const parseCriticalJsonField = (value, fallback, context) =>
  parseJsonField(value, fallback, { ...context, mode: "critical" });

const loadProtectedProjectImportHistory = (resolvedProjectId) => {
  const hasProtectedHistory = db.prepare(`
    SELECT 1
    FROM project_import_rollbacks
    WHERE project_id = ?
    LIMIT 1
  `).get(resolvedProjectId);
  if (!hasProtectedHistory) return null;

  return db.prepare(`
    SELECT id, kind, imported_at, source_hash, source_file_name,
           preview_hours, actual_hours, preview_accrued_amount, actual_accrued_amount,
           preview_paid_amount, actual_paid_amount, receipt_json, receipt_summary_json
    FROM project_import_history
    WHERE project_id = ?
    ORDER BY (applied_revision IS NOT NULL) DESC,
             applied_revision DESC,
             imported_at DESC,
             id DESC
  `).all(resolvedProjectId).map((row) => ({
    id: row.id,
    kind: row.kind,
    importedAt: row.imported_at,
    sourceHash: row.source_hash,
    sourceFileName: row.source_file_name,
    previewHours: row.preview_hours,
    actualHours: row.actual_hours,
    previewAccruedAmount: row.preview_accrued_amount,
    actualAccruedAmount: row.actual_accrued_amount,
    previewPaidAmount: row.preview_paid_amount,
    actualPaidAmount: row.actual_paid_amount,
    ...(row.receipt_json ? { rowReceipts: parseCriticalJsonField(row.receipt_json, [], {
      table: "project_import_history",
      field: "receipt_json",
      projectId: resolvedProjectId,
      rowId: row.id,
    }) } : {}),
    ...(row.receipt_summary_json ? { receiptSummary: parseCriticalJsonField(
      row.receipt_summary_json,
      null,
      {
        table: "project_import_history",
        field: "receipt_summary_json",
        projectId: resolvedProjectId,
        rowId: row.id,
      }
    ) } : {}),
  }));
};

const parseOptionalJsonField = (value, fallback, context) =>
  parseJsonField(value, fallback, { ...context, mode: "optional" });

const isPlainObject = (value) =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

const assertAssignmentActualProvenanceUnique = (assignments) => {
  (Array.isArray(assignments) ? assignments : []).forEach((assignment) => {
    const provenance = assignment?.actualProvenance;
    if (provenance === null || provenance === undefined) return;
    if (!isPlainObject(provenance)) {
      throw new Error(
        `Invalid actual provenance for task=${assignment?.taskId || "unknown"}, resource=${assignment?.resourceId || "unknown"}`
      );
    }

    Object.entries(provenance).forEach(([dateKey, refs]) => {
      if (!Array.isArray(refs)) {
        throw new Error(
          `Invalid actual provenance rows for task=${assignment?.taskId || "unknown"}, resource=${assignment?.resourceId || "unknown"}, date=${dateKey}`
        );
      }
      const sourceRowIds = new Set();
      refs.forEach((ref) => {
        const sourceRowId = typeof ref?.sourceRowId === "string" ? ref.sourceRowId.trim() : "";
        if (!sourceRowId) {
          throw new Error(
            `Missing actual provenance sourceRowId for task=${assignment?.taskId || "unknown"}, resource=${assignment?.resourceId || "unknown"}, date=${dateKey}`
          );
        }
        if (sourceRowIds.has(sourceRowId)) {
          throw new Error(
            `Duplicate actual provenance for task=${assignment?.taskId || "unknown"}, resource=${assignment?.resourceId || "unknown"}, date=${dateKey}, sourceRowId=${sourceRowId}`
          );
        }
        sourceRowIds.add(sourceRowId);
      });
    });
  });
};

const sumActualDailyHours = (actualDaily) =>
  Object.entries(isPlainObject(actualDaily) ? actualDaily : {}).reduce((total, [dateKey, value]) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return total;
    const hours = Number(value);
    return Number.isFinite(hours) && hours > 0 ? total + hours : total;
  }, 0);

const assertAssignmentActualFactContract = (projectId, assignmentsPatch) => {
  const upserts = Array.isArray(assignmentsPatch?.upsert) ? assignmentsPatch.upsert : [];
  if (upserts.length === 0) return;
  const existingRows = db.prepare(`
    SELECT task_id, resource_id, actual_hours, actual_daily
    FROM assignments
    WHERE project_id = ?
  `).all(projectId);
  const existingByKey = new Map(existingRows.map((row) => [
    `${row.task_id}::${row.resource_id}`,
    row,
  ]));

  upserts.forEach((assignment) => {
    if (!isPlainObject(assignment)) return;
    const key = `${assignment.taskId}::${assignment.resourceId}`;
    const existing = existingByKey.get(key);
    const actualHours = Number(assignment.actualHours ?? 0);
    const actualDaily = isPlainObject(assignment.actualDaily) ? assignment.actualDaily : null;
    const existingDaily = existing?.actual_daily ? parseOptionalJsonField(existing.actual_daily, null, {
      table: "assignments",
      field: "actual_daily",
      projectId,
      rowId: key,
    }) : null;
    const existingHours = Number(existing?.actual_hours ?? 0);
    const actualFieldsUnchanged = Boolean(existing) &&
      Math.abs(existingHours - actualHours) < 0.000001 &&
      stableStringify(existingDaily ?? null) === stableStringify(actualDaily ?? null);

    if (!Number.isFinite(actualHours) || actualHours < 0) {
      const error = createImportRollbackError(
        "ACTUAL_FACT_INVALID",
        `Invalid actual hours for assignment ${key}.`
      );
      throw error;
    }

    if (actualHours > 0 && !actualDaily) {
      // Preserve pre-contract legacy facts only when the actual fields are untouched.
      if (actualFieldsUnchanged && !existingDaily) return;
      throw createImportRollbackError(
        "ACTUAL_DAILY_REQUIRED",
        `Positive actual hours require dated actualDaily for assignment ${key}.`
      );
    }

    if (!actualDaily) return;
    const derivedHours = sumActualDailyHours(actualDaily);
    if (derivedHours <= 0 && actualHours > 0) {
      throw createImportRollbackError(
        "ACTUAL_DAILY_REQUIRED",
        `Positive actual hours require at least one dated actualDaily entry for assignment ${key}.`
      );
    }
    if (derivedHours > 0 && Math.abs(derivedHours - actualHours) > 0.02 && !actualFieldsUnchanged) {
      throw createImportRollbackError(
        "ACTUAL_FACT_DERIVATION_MISMATCH",
        `actualHours must equal the sum of actualDaily for assignment ${key}.`
      );
    }
  });
};

const validateTimeDoctorImportReceipts = ({ entry, afterState }) => {
  const receipts = Array.isArray(entry?.rowReceipts) ? entry.rowReceipts : [];
  if (receipts.length === 0) {
    if (entry?.receiptSummary && Number(entry?.actualHours ?? 0) > 0) {
      throw createImportRollbackError(
        "IMPORT_RECEIPT_INVALID",
        "Time Doctor import with positive actual hours must contain row receipts."
      );
    }
    return;
  }
  const assignments = Array.isArray(afterState?.assignments) ? afterState.assignments : [];
  const assignmentByKey = new Map(assignments.map((assignment) => [
    `${assignment.taskId}::${assignment.resourceId}`,
    assignment,
  ]));
  const administrativeFacts = Array.isArray(afterState?.administrativeWorkloadFacts)
    ? afterState.administrativeWorkloadFacts
    : [];
  const administrativeRefBySourceRowId = new Map();
  administrativeFacts.forEach((fact) => {
    const resourceId = typeof fact?.resourceId === "string" ? fact.resourceId.trim() : "";
    const dateKey = fact?.date instanceof Date
      ? fact.date.toISOString().slice(0, 10)
      : typeof fact?.date === "string"
        ? fact.date.slice(0, 10)
        : "";
    if (!resourceId || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return;
    (Array.isArray(fact?.provenance) ? fact.provenance : []).forEach((ref) => {
      const sourceRowId = typeof ref?.sourceRowId === "string" ? ref.sourceRowId.trim() : "";
      if (!sourceRowId || administrativeRefBySourceRowId.has(sourceRowId)) return;
      administrativeRefBySourceRowId.set(sourceRowId, {
        source: ref?.source,
        resourceId,
        dateKey,
        seconds: Number(ref?.seconds),
      });
    });
  });
  const seenSourceRowIds = new Set();
  const counts = {
    sourceRowCount: 0,
    appliedRowCount: 0,
    duplicateRowCount: 0,
    excludedRowCount: 0,
    blockedRowCount: 0,
    conflictRowCount: 0,
    sourceSeconds: 0,
    appliedSeconds: 0,
  };

  receipts.forEach((receipt) => {
    if (!isPlainObject(receipt)) {
      throw createImportRollbackError("IMPORT_RECEIPT_INVALID", "Invalid Time Doctor row receipt.");
    }
    const sourceRowId = typeof receipt.sourceRowId === "string" ? receipt.sourceRowId.trim() : "";
    const seconds = Number(receipt.seconds);
    const status = receipt.status;
    if (!sourceRowId || seenSourceRowIds.has(sourceRowId) || !Number.isSafeInteger(seconds) || seconds < 0 || (seconds === 0 && !(status === "blocked" && receipt.operation === "skip" && receipt.reason && receipt.seconds === 0))) {
      throw createImportRollbackError("IMPORT_RECEIPT_INVALID", "Time Doctor row receipt identity or seconds are invalid.");
    }
    if (!["applied", "duplicate", "excluded", "blocked", "conflict"].includes(status)) {
      throw createImportRollbackError("IMPORT_RECEIPT_INVALID", "Time Doctor row receipt status is invalid.");
    }
    seenSourceRowIds.add(sourceRowId);
    counts.sourceRowCount += 1;
    counts.sourceSeconds += seconds;
    if (status === "applied") {
      counts.appliedRowCount += 1;
      counts.appliedSeconds += seconds;
    } else if (status === "duplicate") counts.duplicateRowCount += 1;
    else if (status === "excluded") counts.excludedRowCount += 1;
    else if (status === "blocked") counts.blockedRowCount += 1;
    else counts.conflictRowCount += 1;

    if (status !== "applied" && status !== "duplicate") return;
    const taskId = typeof receipt.taskId === "string" ? receipt.taskId.trim() : "";
    const resourceId = typeof receipt.resourceId === "string" ? receipt.resourceId.trim() : "";
    const dateKey = typeof receipt.dateKey === "string" ? receipt.dateKey.trim() : "";
    if (!resourceId || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
      throw createImportRollbackError("IMPORT_RECEIPT_INVALID", `Dated receipt fields are missing for ${sourceRowId}.`);
    }
    if (!taskId) {
      const administrativeRef = administrativeRefBySourceRowId.get(sourceRowId);
      if (
        !administrativeRef ||
        administrativeRef.source !== "time-doctor" ||
        administrativeRef.resourceId !== resourceId ||
        administrativeRef.dateKey !== dateKey ||
        administrativeRef.seconds !== seconds
      ) {
        throw createImportRollbackError(
          "IMPORT_RECEIPT_READBACK_MISMATCH",
          `Time Doctor receipt ${sourceRowId} is not present in canonical administrative provenance.`
        );
      }
      return;
    }
    const assignment = assignmentByKey.get(`${taskId}::${resourceId}`);
    const refs = assignment?.actualProvenance?.[dateKey];
    const matchingRef = Array.isArray(refs)
      ? refs.find((ref) => ref?.sourceRowId === sourceRowId && ref?.source === "time-doctor")
      : null;
    if (!matchingRef || Number(matchingRef.seconds) !== seconds) {
      throw createImportRollbackError(
        "IMPORT_RECEIPT_READBACK_MISMATCH",
        `Time Doctor receipt ${sourceRowId} is not present in canonical actual provenance.`
      );
    }
  });

  if (entry.receiptSummary) {
    const expected = entry.receiptSummary;
    const keys = Object.keys(counts);
    keys.forEach((key) => {
      if (Number(expected[key]) !== counts[key]) {
        throw createImportRollbackError("IMPORT_RECEIPT_INVALID", `Time Doctor receipt summary mismatch for ${key}.`);
      }
    });
    if (expected.parity !== "verified") {
      throw createImportRollbackError("IMPORT_RECEIPT_INVALID", "Time Doctor receipt summary is not verified.");
    }
  }
};

const hasEntityPatchOperations = (patch) =>
  isPlainObject(patch) &&
  ((Array.isArray(patch.upsert) && patch.upsert.length > 0) ||
    (Array.isArray(patch.delete) && patch.delete.length > 0));

const isProjectSnapshotPayload = (value) =>
  isPlainObject(value) &&
  Array.isArray(value.tasksData) &&
  Array.isArray(value.groups) &&
  Array.isArray(value.roles) &&
  typeof value.projectName === "string";

const applyEntityPatchToList = (currentItems, patch, getKey) => {
  const map = new Map(
    (Array.isArray(currentItems) ? currentItems : []).map((item) => [getKey(item), item])
  );

  (Array.isArray(patch?.delete) ? patch.delete : []).forEach((id) => {
    map.delete(id);
  });

  (Array.isArray(patch?.upsert) ? patch.upsert : []).forEach((item) => {
    map.set(getKey(item), item);
  });

  return Array.from(map.values());
};

const prepareProjectResourceRatePatch = (projectId, patch) => {
  if (!hasEntityPatchOperations(patch)) return patch;
  const currentRates = db.prepare(`
    SELECT id, resource_id, effective_date, hourly_rate
    FROM resource_rates
    WHERE project_id = ?
  `).all(projectId).map(row => ({
    id: row.id,
    resourceId: row.resource_id,
    effectiveDate: row.effective_date,
    hourlyRate: row.hourly_rate,
  }));
  const prospectiveRates = applyResourceRatePatchByCalendarDay(currentRates, patch);
  const resources = db.prepare(`
    SELECT id, first_name, last_name, nickname
    FROM resources
    WHERE project_id = ?
  `).all(projectId).map(row => ({
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    nickname: row.nickname,
  }));
  assertResourceRatesUniqueByCalendarDay(prospectiveRates, {
    getResourceName: buildResourceNameResolver(resources),
  });
  const remainingIds = new Set(prospectiveRates.map(entry => entry.id));
  const incomingIds = new Set((Array.isArray(patch.upsert) ? patch.upsert : []).map(entry => entry.id));
  const currentById = new Map(currentRates.map(entry => [entry.id, entry]));
  return {
    delete: [...new Set([
      ...(Array.isArray(patch.delete) ? patch.delete : []),
      ...currentRates.filter(entry => !remainingIds.has(entry.id)).map(entry => entry.id),
    ])].filter(id => !remainingIds.has(id)),
    upsert: prospectiveRates.filter(entry => {
      if (!incomingIds.has(entry.id)) return false;
      const current = currentById.get(entry.id);
      return !current || current.resourceId !== entry.resourceId
        || normalizeDateString(current.effectiveDate) !== normalizeDateString(entry.effectiveDate)
        || Number(current.hourlyRate) !== Number(entry.hourlyRate);
    }),
  };
};

const parseUnitLabelFallback = (value) => {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw) return { unitCount: 1, unitName: "" };
  const normalized = raw.replace(",", ".");
  const parsed = Number(normalized);
  if (Number.isFinite(parsed) && /^-?\d+(\.\d+)?$/.test(normalized)) {
    return { unitCount: parsed > 0 ? parsed : 1, unitName: "" };
  }
  return { unitCount: 1, unitName: raw.slice(0, 15) };
};

const normalizeUnitCount = (value) => {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value > 0 ? value : 1;
  }
  const parsed = Number(String(value ?? "").replace(",", "."));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
};

const normalizeUnitName = (value) => {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, 15);
};

const resolveWorkNormUnits = (row) => {
  const fallback = parseUnitLabelFallback(row.unit_label);
  const unitCount = normalizeUnitCount(
    row.unit_count === null || row.unit_count === undefined ? fallback.unitCount : row.unit_count
  );
  const unitName = normalizeUnitName(row.unit_name);
  return { unitCount, unitName: unitName || fallback.unitName };
};

const prepareWorkNormUnitsForSave = (norm) => {
  const unitCount = normalizeUnitCount(norm.unitCount);
  const unitName = normalizeUnitName(norm.unitName);
  const unitLabel = unitName || String(unitCount);
  return { unitCount, unitName, unitLabel };
};

const normalizeSegmentStatus = (value) => {
  if (value === "done" || value === "in-progress") return value;
  return "todo";
};

const roundSegmentMetric = (value) => value;

const normalizeSegmentMetricValue = (value) => {
  if (value === null || value === undefined || value === "") return undefined;
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return undefined;
  return roundSegmentMetric(Math.max(0, numeric));
};

const normalizePlannedDailyHoursPayload = (value) => normalizeSharedPlannedDailyHours(value);

const formatDateKey = formatProjectDateKey;

const isWorkingDay = (date) => {
  const normalized = normalizeProjectDate(date);
  const day = normalized ? normalized.getUTCDay() : null;
  return day !== 0 && day !== 6;
};

const isTaskWorkingDate = (date, breakSet, manualSet) => {
  const key = formatDateKey(date);
  if (breakSet.has(key)) return false;
  return isWorkingDay(date) || manualSet.has(key);
};

const alignToTaskWorkingDayForward = (date, breakSet, manualSet) => {
  let result = normalizeProjectDate(date);
  if (!result) return null;
  let safety = 0;
  while (!isTaskWorkingDate(result, breakSet, manualSet) && safety < 10000) {
    safety += 1;
    result = addProjectCalendarDays(result, 1);
  }
  return result;
};

const buildTaskWorkingDatesForSegments = (taskLike) => {
  const startDate = taskLike.startDate ? normalizeProjectDate(taskLike.startDate) : null;
  if (!startDate || Number.isNaN(startDate.getTime())) return [];
  const duration = Math.max(1, Math.floor(Number(taskLike.duration) || 1));
  const breakSet = new Set(Array.isArray(taskLike.breakDates) ? taskLike.breakDates : []);
  const manualSet = new Set(Array.isArray(taskLike.manualWorkingDates) ? taskLike.manualWorkingDates : []);
  const alignedStart = alignToTaskWorkingDayForward(startDate, breakSet, manualSet);
  let cursor = new Date(alignedStart);
  const dates = [];
  let safety = 0;
  while (dates.length < duration && safety < 20000) {
    safety += 1;
    if (isTaskWorkingDate(cursor, breakSet, manualSet)) {
      dates.push(new Date(cursor));
    }
    cursor = addProjectCalendarDays(cursor, 1);
  }
  return dates;
};

const buildSegmentsFromWorkingDates = (taskId, workingDates) => {
  if (!Array.isArray(workingDates) || workingDates.length === 0) return [];
  const segments = [];
  let segmentStartIndex = 0;
  for (let i = 1; i <= workingDates.length; i += 1) {
    const prev = workingDates[i - 1];
    const current = workingDates[i];
    const isBreak = !current || Math.round((current.getTime() - prev.getTime()) / (24 * 60 * 60 * 1000)) !== 1;
    if (!isBreak) continue;
    segments.push({
      id: `segment-${taskId}-${segments.length + 1}`,
      startDate: new Date(workingDates[segmentStartIndex]).toISOString(),
      duration: i - segmentStartIndex,
      status: "todo",
    });
    segmentStartIndex = i;
  }
  return segments;
};

const clampProgress = (value) => {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0;
  return Math.max(0, Math.min(100, Math.round(numeric)));
};

const distributeSegmentStatusesByProgress = (segments, progress) => {
  const safeProgress = clampProgress(progress);
  const normalized = (Array.isArray(segments) ? segments : []).map((segment) => ({
    ...segment,
    status: normalizeSegmentStatus(segment.status),
    duration: Math.max(1, Math.floor(Number(segment.duration) || 1)),
  }));
  const total = normalized.reduce((sum, segment) => sum + segment.duration, 0);
  if (total <= 0) return normalized;
  let remaining = (total * safeProgress) / 100;
  let inProgressAssigned = false;
  return normalized.map((segment) => {
    if (remaining >= segment.duration - 1e-9) {
      remaining -= segment.duration;
      return { ...segment, status: "done" };
    }
    if (remaining > 1e-9 && !inProgressAssigned) {
      inProgressAssigned = true;
      remaining = 0;
      return { ...segment, status: "in-progress" };
    }
    return { ...segment, status: "todo" };
  });
};

const normalizeSegmentsPayload = (task) => {
  const inputSegments = Array.isArray(task.segments) ? task.segments : null;
  if (inputSegments && inputSegments.length > 0) {
    const normalized = inputSegments.map((segment, index) => ({
      id: segment.id || `segment-${task.id}-${index + 1}`,
      startDate: normalizeDateString(segment.startDate),
      duration: Math.max(1, Math.floor(Number(segment.duration) || 1)),
      status: normalizeSegmentStatus(segment.status),
      loadHours: normalizeSegmentMetricValue(segment.loadHours),
      unitCount: normalizeSegmentMetricValue(segment.unitCount),
      remainingHours: normalizeSegmentMetricValue(segment.remainingHours),
    }));
    const hasExplicitStatus = inputSegments.some(
      (segment) => segment && typeof segment.status === "string"
    );
    const withStatuses = hasExplicitStatus
      ? normalized
      : distributeSegmentStatusesByProgress(normalized, task.progress ?? 0);
    return withStatuses;
  }
  const workingDates = buildTaskWorkingDatesForSegments(task);
  const fallback = buildSegmentsFromWorkingDates(task.id, workingDates);
  if (fallback.length > 0) {
    const withStatuses = distributeSegmentStatusesByProgress(fallback, task.progress ?? 0);
    return withStatuses;
  }
  const single = [
    {
      id: `segment-${task.id}-1`,
      startDate: normalizeDateString(task.startDate),
      duration: Math.max(1, Math.floor(Number(task.duration) || 1)),
      status: "todo",
    },
  ];
  const withStatuses = distributeSegmentStatusesByProgress(single, task.progress ?? 0);
  return withStatuses;
};

const GROUP_PERSISTENCE_COLUMNS = ["name", "color", "is_collapsed", "order_index"];
const GROUP_COLLAPSE_COLUMN_INDEX = GROUP_PERSISTENCE_COLUMNS.indexOf("is_collapsed");

const buildGroupPersistenceValues = (group) => [
  group.name,
  group.color,
  group.isCollapsed ? 1 : 0,
  group.order,
];

const TASK_PERSISTENCE_COLUMNS = [
  "name",
  "start_date",
  "duration",
  "dependencies",
  "status",
  "group_id",
  "parent_id",
  "is_parent",
  "is_milestone",
  "is_collapsed",
  "level",
  "order_index",
  "task_type_id",
  "work_units",
  "work",
  "work_plan",
  "planning_history",
  "constraint_metadata",
  "manual_start_day",
  "remaining_hours",
  "remaining_units",
  "assigned_resources",
  "constraint_type",
  "constraint_date",
  "progress",
  "actual_start",
  "actual_finish",
  "break_dates",
  "manual_working_dates",
  "planned_daily_hours",
  "segments",
  "early_start",
  "early_finish",
  "late_start",
  "late_finish",
  "float",
  "is_critical",
];
const TASK_COLLAPSE_COLUMN_INDEX = TASK_PERSISTENCE_COLUMNS.indexOf("is_collapsed");

const preserveManualStartDay = (task, stored) => {
  if (task.manualStartDay !== undefined || !stored?.manual_start_day) return task;
  const previous = JSON.parse(stored.planning_history || "null");
  const history = previous?.assignedDays ? { ...previous, ...task.planningHistory,
    assignedDays: previous.assignedDays } : task.planningHistory;
  return { ...task, manualStartDay: stored.manual_start_day, planningHistory: history };
};

const buildTaskPersistenceValues = (task) => {
  assertTaskWorkMetadata(task);
  const normalizedPlannedDailyHours = normalizePlannedDailyHoursPayload(task.plannedDailyHours);
  const normalizedSegments = normalizeSegmentsPayload(task);
  return [
    task.name,
    normalizeDateString(task.startDate),
    task.duration,
    toJson(task.dependencies, []),
    task.status,
    task.groupId,
    task.parentId ?? null,
    task.isParent ? 1 : 0,
    task.isMilestone ? 1 : 0,
    task.isCollapsed ? 1 : 0,
    task.level,
    task.order,
    task.taskTypeId ?? null,
    task.workUnits ?? null,
    task.work ?? null,
    toJson(task.workPlan ?? null, null),
    toJson(task.planningHistory ?? null, null),
    toJson(task.constraintMetadata ?? null, null),
    task.manualStartDay ?? null,
    task.remainingHours ?? null,
    task.remainingUnits ?? null,
    toJson(task.assignedResources ?? [], []),
    task.constraintType ?? null,
    normalizeDateString(task.constraintDate),
    task.progress ?? 0,
    normalizeDateString(task.actualStart),
    normalizeDateString(task.actualFinish),
    toJson(task.breakDates ?? [], []),
    toJson(task.manualWorkingDates ?? [], []),
    toJson(normalizedPlannedDailyHours ?? {}, {}),
    toJson(normalizedSegments, []),
    normalizeDateString(task.earlyStart),
    normalizeDateString(task.earlyFinish),
    normalizeDateString(task.lateStart),
    normalizeDateString(task.lateFinish),
    task.float ?? null,
    task.isCritical ? 1 : 0,
  ];
};

const applyLegacySchemaMigration = () => {
  db.exec(`
    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      start_date TEXT,
      view_state TEXT NOT NULL DEFAULT 'null',
      weekly_profile TEXT NOT NULL DEFAULT 'null',
      weekly_report_history TEXT NOT NULL DEFAULT '[]',
      weekly_report_line_config TEXT NOT NULL DEFAULT '[]',
      administrative_workload_norms TEXT NOT NULL DEFAULT '[]',
      administrative_workload_facts TEXT NOT NULL DEFAULT '[]',
      reporting_timezone TEXT NOT NULL DEFAULT '${DEFAULT_PROJECT_REPORTING_TIMEZONE}',
      saved_state_retention_enabled_at TEXT
    );

    CREATE TABLE IF NOT EXISTS groups (
      id TEXT NOT NULL,
      project_id TEXT NOT NULL,
      name TEXT NOT NULL,
      color TEXT NOT NULL,
      is_collapsed INTEGER NOT NULL,
      order_index INTEGER NOT NULL,
      PRIMARY KEY (project_id, id)
    );

    CREATE TABLE IF NOT EXISTS roles (
      id TEXT NOT NULL,
      project_id TEXT NOT NULL,
      name TEXT NOT NULL,
      color TEXT NOT NULL,
      sort_order INTEGER NOT NULL,
      PRIMARY KEY (project_id, id)
    );

    CREATE TABLE IF NOT EXISTS task_types (
      id TEXT NOT NULL,
      project_id TEXT NOT NULL,
      name TEXT NOT NULL,
      preferred_role_ids TEXT,
      default_units REAL,
      PRIMARY KEY (project_id, id)
    );

    CREATE TABLE IF NOT EXISTS work_norms (
      id TEXT NOT NULL,
      project_id TEXT NOT NULL,
      task_type_id TEXT NOT NULL,
      unit_label TEXT NOT NULL,
      unit_count REAL NOT NULL DEFAULT 1,
      unit_name TEXT NOT NULL DEFAULT '',
      minutes_per_unit REAL NOT NULL,
      PRIMARY KEY (project_id, id)
    );

    CREATE TABLE IF NOT EXISTS resources (
      id TEXT NOT NULL,
      project_id TEXT NOT NULL,
      first_name TEXT NOT NULL,
      last_name TEXT NOT NULL,
      nickname TEXT,
      aliases TEXT NOT NULL DEFAULT '[]',
      telegram_tag TEXT,
      role_id TEXT,
      color TEXT NOT NULL,
      max_units REAL NOT NULL,
      hourly_rate REAL NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      PRIMARY KEY (project_id, id)
    );

    CREATE TABLE IF NOT EXISTS assignments (
      project_id TEXT NOT NULL,
      task_id TEXT NOT NULL,
      resource_id TEXT NOT NULL,
      units REAL NOT NULL,
      actual_hours REAL NOT NULL DEFAULT 0,
      actual_daily TEXT,
      actual_provenance TEXT,
      PRIMARY KEY (project_id, task_id, resource_id)
    );

    CREATE TABLE IF NOT EXISTS resource_rates (
      id TEXT NOT NULL,
      project_id TEXT NOT NULL,
      resource_id TEXT NOT NULL,
      effective_date TEXT,
      hourly_rate REAL NOT NULL,
      PRIMARY KEY (project_id, id)
    );

    CREATE TABLE IF NOT EXISTS resource_loads (
      id TEXT NOT NULL,
      project_id TEXT NOT NULL,
      resource_id TEXT NOT NULL,
      effective_date TEXT,
      max_units REAL NOT NULL,
      PRIMARY KEY (project_id, id)
    );

    CREATE TABLE IF NOT EXISTS resource_payments (
      id TEXT NOT NULL,
      project_id TEXT NOT NULL,
      resource_id TEXT NOT NULL,
      payment_date TEXT,
      amount REAL NOT NULL,
      note TEXT,
      PRIMARY KEY (project_id, id)
    );

    CREATE TABLE IF NOT EXISTS service_expenses (
      id TEXT NOT NULL,
      project_id TEXT NOT NULL,
      name TEXT NOT NULL,
      expense_date TEXT,
      amount REAL NOT NULL,
      kind TEXT NOT NULL,
      note TEXT,
      PRIMARY KEY (project_id, id)
    );

    CREATE TABLE IF NOT EXISTS resource_calendars (
      project_id TEXT NOT NULL,
      resource_id TEXT NOT NULL,
      working_days TEXT NOT NULL,
      working_hours_per_day REAL NOT NULL,
      exceptions TEXT NOT NULL,
      PRIMARY KEY (project_id, resource_id)
    );

    CREATE TABLE IF NOT EXISTS reporting_periods (
      project_id TEXT NOT NULL,
      id TEXT NOT NULL,
      kind TEXT NOT NULL,
      label TEXT NOT NULL,
      start_date TEXT,
      end_date TEXT,
      order_index INTEGER NOT NULL,
      parent_id TEXT,
      PRIMARY KEY (project_id, id)
    );

    CREATE TABLE IF NOT EXISTS epic_templates (
      project_id TEXT NOT NULL,
      id TEXT NOT NULL,
      name TEXT NOT NULL,
      tasks TEXT NOT NULL,
      PRIMARY KEY (project_id, id)
    );

    CREATE TABLE IF NOT EXISTS tasks (
      project_id TEXT NOT NULL,
      id TEXT NOT NULL,
      name TEXT NOT NULL,
      start_date TEXT,
      duration INTEGER NOT NULL,
      dependencies TEXT NOT NULL,
      status TEXT NOT NULL,
      group_id TEXT NOT NULL,
      parent_id TEXT,
      is_parent INTEGER NOT NULL,
      is_milestone INTEGER NOT NULL DEFAULT 0,
      is_collapsed INTEGER NOT NULL,
      level INTEGER NOT NULL,
      order_index INTEGER NOT NULL,
      task_type_id TEXT,
      work_units REAL,
      work REAL,
      assigned_resources TEXT NOT NULL,
      constraint_type TEXT,
      constraint_date TEXT,
      progress REAL NOT NULL,
      actual_start TEXT,
      actual_finish TEXT,
      break_dates TEXT NOT NULL,
      manual_working_dates TEXT NOT NULL,
      planned_daily_hours TEXT NOT NULL DEFAULT '{}',
      segments TEXT NOT NULL DEFAULT '[]',
      early_start TEXT,
      early_finish TEXT,
      late_start TEXT,
      late_finish TEXT,
      float REAL,
      is_critical INTEGER NOT NULL,
      PRIMARY KEY (project_id, id)
    );

    CREATE TABLE IF NOT EXISTS saved_states (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      name TEXT NOT NULL,
      created_at TEXT NOT NULL,
      payload TEXT NOT NULL,
      is_pinned INTEGER NOT NULL DEFAULT 0 CHECK (is_pinned IN (0, 1)),
      pinned_at TEXT
    );
    CREATE TABLE IF NOT EXISTS scenarios (
      id TEXT NOT NULL,
      project_id TEXT NOT NULL,
      name TEXT NOT NULL,
      start_date TEXT,
      catalog TEXT,
      lines TEXT NOT NULL,
      created_at TEXT NOT NULL,
      planning_constraint TEXT,
      PRIMARY KEY (project_id, id)
    );

  `);

  const resourceColumns = db.prepare("PRAGMA table_info(resources)").all();
  const hasIsActive = resourceColumns.some((column) => column.name === "is_active");
  if (!hasIsActive) {
    db.prepare("ALTER TABLE resources ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1").run();
  }
  const hasHourlyRate = resourceColumns.some((column) => column.name === "hourly_rate");
  if (!hasHourlyRate) {
    db.prepare("ALTER TABLE resources ADD COLUMN hourly_rate REAL NOT NULL DEFAULT 0").run();
  }
  const hasNickname = resourceColumns.some((column) => column.name === "nickname");
  if (!hasNickname) {
    db.prepare("ALTER TABLE resources ADD COLUMN nickname TEXT").run();
  }
  const hasTelegramTag = resourceColumns.some((column) => column.name === "telegram_tag");
  if (!hasTelegramTag) {
    db.prepare("ALTER TABLE resources ADD COLUMN telegram_tag TEXT").run();
  }

  const assignmentColumns = db.prepare("PRAGMA table_info(assignments)").all();
  const hasActualHours = assignmentColumns.some((column) => column.name === "actual_hours");
  if (!hasActualHours) {
    db.prepare("ALTER TABLE assignments ADD COLUMN actual_hours REAL NOT NULL DEFAULT 0").run();
  }
  const hasActualDaily = assignmentColumns.some((column) => column.name === "actual_daily");
  if (!hasActualDaily) {
    db.prepare("ALTER TABLE assignments ADD COLUMN actual_daily TEXT").run();
  }

  const taskColumns = db.prepare("PRAGMA table_info(tasks)").all();
  const hasManualWorkingDates = taskColumns.some((column) => column.name === "manual_working_dates");
  if (!hasManualWorkingDates) {
    db.prepare("ALTER TABLE tasks ADD COLUMN manual_working_dates TEXT NOT NULL DEFAULT '[]'").run();
  }
  const hasIsMilestone = taskColumns.some((column) => column.name === "is_milestone");
  if (!hasIsMilestone) {
    db.prepare("ALTER TABLE tasks ADD COLUMN is_milestone INTEGER NOT NULL DEFAULT 0").run();
  }
  db.prepare("UPDATE tasks SET is_milestone = 0 WHERE is_milestone IS NULL").run();
  const hasPlannedDailyHours = taskColumns.some((column) => column.name === "planned_daily_hours");
  if (!hasPlannedDailyHours) {
    db.prepare("ALTER TABLE tasks ADD COLUMN planned_daily_hours TEXT NOT NULL DEFAULT '{}'").run();
  }
  const hasSegments = taskColumns.some((column) => column.name === "segments");
  if (!hasSegments) {
    db.prepare("ALTER TABLE tasks ADD COLUMN segments TEXT NOT NULL DEFAULT '[]'").run();
  }
  const segmentRows = db
    .prepare(
      `SELECT project_id, id, start_date, duration, break_dates, manual_working_dates, segments
       , progress, work, work_units
       FROM tasks
       WHERE segments IS NULL OR segments = '' OR segments = '[]'`
    )
    .all();
  if (segmentRows.length > 0) {
    const updateSegments = db.prepare(
      "UPDATE tasks SET segments = ? WHERE project_id = ? AND id = ?"
    );
    segmentRows.forEach((row) => {
      const normalizedSegments = normalizeSegmentsPayload({
        id: row.id,
        startDate: row.start_date,
        duration: row.duration,
        progress: row.progress,
        breakDates: parseCriticalJsonField(row.break_dates, [], {
          table: "tasks",
          field: "break_dates",
          projectId: row.project_id,
          rowId: row.id,
        }),
        manualWorkingDates: parseCriticalJsonField(row.manual_working_dates, [], {
          table: "tasks",
          field: "manual_working_dates",
          projectId: row.project_id,
          rowId: row.id,
        }),
        segments: parseCriticalJsonField(row.segments, [], {
          table: "tasks",
          field: "segments",
          projectId: row.project_id,
          rowId: row.id,
        }),
        work: row.work,
        workUnits: row.work_units,
      });
      updateSegments.run(toJson(normalizedSegments, []), row.project_id, row.id);
    });
  }

  const workNormColumns = db.prepare("PRAGMA table_info(work_norms)").all();
  const hasUnitCount = workNormColumns.some((column) => column.name === "unit_count");
  if (!hasUnitCount) {
    db.prepare("ALTER TABLE work_norms ADD COLUMN unit_count REAL NOT NULL DEFAULT 1").run();
  }
  const hasUnitName = workNormColumns.some((column) => column.name === "unit_name");
  if (!hasUnitName) {
    db.prepare("ALTER TABLE work_norms ADD COLUMN unit_name TEXT NOT NULL DEFAULT ''").run();
  }
  if (!hasUnitCount || !hasUnitName) {
    const rows = db.prepare("SELECT project_id, id, unit_label FROM work_norms").all();
    const update = db.prepare(`
      UPDATE work_norms
      SET unit_count = ?, unit_name = ?
      WHERE project_id = ? AND id = ?
    `);
    rows.forEach((row) => {
      const fallback = parseUnitLabelFallback(row.unit_label);
      update.run(fallback.unitCount, fallback.unitName, row.project_id, row.id);
    });
  }

  const scenarioColumns = db.prepare("PRAGMA table_info(scenarios)").all();
  const hasScenarioStartDate = scenarioColumns.some((column) => column.name === "start_date");
  if (!hasScenarioStartDate) {
    db.prepare("ALTER TABLE scenarios ADD COLUMN start_date TEXT").run();
  }
  const hasScenarioCatalog = scenarioColumns.some((column) => column.name === "catalog");
  if (!hasScenarioCatalog) {
    db.prepare("ALTER TABLE scenarios ADD COLUMN catalog TEXT").run();
  }
  const hasCalculatedSchedule = scenarioColumns.some((column) => column.name === "calculated_schedule");
  if (!hasCalculatedSchedule) {
    db.prepare("ALTER TABLE scenarios ADD COLUMN calculated_schedule TEXT").run();
  }
  const hasPlanningConstraint = scenarioColumns.some((column) => column.name === "planning_constraint");
  if (!hasPlanningConstraint) {
    db.prepare("ALTER TABLE scenarios ADD COLUMN planning_constraint TEXT").run();
  }

  // Migration: Add archived_at and updated_at columns to projects
  const projectColumns = db.prepare("PRAGMA table_info(projects)").all();
  const hasArchivedAt = projectColumns.some((column) => column.name === "archived_at");
  if (!hasArchivedAt) {
    db.prepare("ALTER TABLE projects ADD COLUMN archived_at TEXT").run();
    // Migrate from old is_archived column if it exists
    const hasOldIsArchived = projectColumns.some((column) => column.name === "is_archived");
    if (hasOldIsArchived) {
      const now = new Date().toISOString();
      db.prepare("UPDATE projects SET archived_at = ? WHERE is_archived = 1").run(now);
    }
  }
  const hasUpdatedAt = projectColumns.some((column) => column.name === "updated_at");
  if (!hasUpdatedAt) {
    db.prepare("ALTER TABLE projects ADD COLUMN updated_at TEXT").run();
  }

  // Migration: Create plan_baselines table
  ensurePlanBaselinesTableSchema();

  db.exec(`
    CREATE TABLE IF NOT EXISTS period_plan_versions (
      id TEXT NOT NULL,
      project_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      range_id TEXT NOT NULL,
      label TEXT NOT NULL,
      status TEXT NOT NULL,
      baseline_id TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'generated',
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      payload TEXT NOT NULL,
      markdown TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      published_at TEXT,
      PRIMARY KEY (project_id, id)
    );
    CREATE INDEX IF NOT EXISTS idx_period_plan_versions_project_kind_created
      ON period_plan_versions(project_id, kind, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_period_plan_versions_project_status_created
      ON period_plan_versions(project_id, status, created_at DESC);
  `);
};

const applyTasksPlannedDailyHoursMigration = () => {
  const taskColumns = db.prepare("PRAGMA table_info(tasks)").all();
  const hasPlannedDailyHours = taskColumns.some((column) => column.name === "planned_daily_hours");
  if (!hasPlannedDailyHours) {
    db.prepare("ALTER TABLE tasks ADD COLUMN planned_daily_hours TEXT NOT NULL DEFAULT '{}'").run();
  }
  db.prepare(
    "UPDATE tasks SET planned_daily_hours = '{}' WHERE planned_daily_hours IS NULL OR TRIM(planned_daily_hours) = ''"
  ).run();
};

const applyLegacySchemaRepairPassMigration = () => {
  // Repair known schema drift where planned_daily_hours migration marker exists
  // but the column is physically missing in legacy databases.
  applyTasksPlannedDailyHoursMigration();
};

const applyTasksIsMilestoneMigration = () => {
  const taskColumns = db.prepare("PRAGMA table_info(tasks)").all();
  const hasIsMilestone = taskColumns.some((column) => column.name === "is_milestone");
  if (!hasIsMilestone) {
    db.prepare("ALTER TABLE tasks ADD COLUMN is_milestone INTEGER NOT NULL DEFAULT 0").run();
  }
  db.prepare("UPDATE tasks SET is_milestone = 0 WHERE is_milestone IS NULL").run();
};

const getPrimaryKeyColumns = (tableName) => {
  const columns = db.prepare(`PRAGMA table_info(${tableName})`).all();
  return columns
    .filter((column) => Number(column.pk) > 0)
    .sort((left, right) => Number(left.pk) - Number(right.pk))
    .map((column) => column.name);
};

const hasCompositePrimaryKey = (tableName, expectedColumns) => {
  const actualColumns = getPrimaryKeyColumns(tableName);
  if (actualColumns.length !== expectedColumns.length) {
    return false;
  }
  return expectedColumns.every((column, index) => actualColumns[index] === column);
};

const ensurePlanBaselinesTableSchema = () => {
  db.exec(`
    CREATE TABLE IF NOT EXISTS plan_baselines (
      id TEXT NOT NULL,
      project_id TEXT NOT NULL,
      name TEXT NOT NULL,
      created_at TEXT NOT NULL,
      payload TEXT NOT NULL,
      PRIMARY KEY (project_id, id)
    );
  `);

  if (hasCompositePrimaryKey("plan_baselines", ["project_id", "id"])) {
    return;
  }

  db.exec(`
    DROP TABLE IF EXISTS plan_baselines_legacy_repair;
    ALTER TABLE plan_baselines RENAME TO plan_baselines_legacy_repair;
    CREATE TABLE plan_baselines (
      id TEXT NOT NULL,
      project_id TEXT NOT NULL,
      name TEXT NOT NULL,
      created_at TEXT NOT NULL,
      payload TEXT NOT NULL,
      PRIMARY KEY (project_id, id)
    );
    INSERT OR REPLACE INTO plan_baselines (id, project_id, name, created_at, payload)
    SELECT id, project_id, name, created_at, payload
    FROM plan_baselines_legacy_repair;
    DROP TABLE plan_baselines_legacy_repair;
  `);
};

const applyPeriodPlanVersionsMigration = () => {
  db.exec(`
    CREATE TABLE IF NOT EXISTS period_plan_versions (
      id TEXT NOT NULL,
      project_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      range_id TEXT NOT NULL,
      label TEXT NOT NULL,
      status TEXT NOT NULL,
      baseline_id TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'generated',
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      payload TEXT NOT NULL,
      markdown TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      published_at TEXT,
      PRIMARY KEY (project_id, id)
    );
    CREATE INDEX IF NOT EXISTS idx_period_plan_versions_project_kind_created
      ON period_plan_versions(project_id, kind, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_period_plan_versions_project_status_created
      ON period_plan_versions(project_id, status, created_at DESC);
  `);
};

const applyPeriodReplansMigration = () => {
  db.exec(`
    CREATE TABLE IF NOT EXISTS period_replans (
      id TEXT NOT NULL,
      project_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      applied_by TEXT,
      period_kind TEXT NOT NULL,
      period_label TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      freeze_mode TEXT NOT NULL,
      freeze_boundary TEXT,
      budget_total REAL NOT NULL,
      old_deadline TEXT,
      new_deadline TEXT,
      preview_hash TEXT,
      warnings_json TEXT NOT NULL DEFAULT '[]',
      summary_json TEXT NOT NULL,
      before_snapshot_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'applied',
      rolled_back_at TEXT,
      PRIMARY KEY (project_id, id)
    );
    CREATE INDEX IF NOT EXISTS idx_period_replans_project_created
      ON period_replans(project_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_period_replans_project_status_created
      ON period_replans(project_id, status, created_at DESC);
  `);
};

const applyPmPlanGovernanceMigration = () => {
  db.exec(`
    CREATE TABLE IF NOT EXISTS pm_plan_versions (
      id TEXT NOT NULL,
      project_id TEXT NOT NULL,
      scope_kind TEXT NOT NULL,
      scope_key TEXT NOT NULL,
      name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'draft',
      baseline_id TEXT NOT NULL,
      range_start TEXT,
      range_end TEXT,
      manifest_json TEXT NOT NULL DEFAULT '{}',
      reason TEXT NOT NULL DEFAULT '',
      effective_from TEXT,
      formula_version TEXT NOT NULL DEFAULT 'pm-kpi/v1',
      created_at TEXT NOT NULL,
      approved_at TEXT,
      archived_at TEXT,
      PRIMARY KEY (project_id, id)
    );
    CREATE INDEX IF NOT EXISTS idx_pm_plan_versions_scope_created
      ON pm_plan_versions(project_id, scope_kind, scope_key, created_at DESC);

    CREATE TABLE IF NOT EXISTS pm_plan_correct_assignments (
      id TEXT NOT NULL,
      project_id TEXT NOT NULL,
      scope_kind TEXT NOT NULL,
      scope_key TEXT NOT NULL,
      version_id TEXT NOT NULL,
      reason TEXT NOT NULL,
      effective_from TEXT NOT NULL,
      selected_at TEXT NOT NULL,
      replaced_at TEXT,
      PRIMARY KEY (project_id, id)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS uq_pm_plan_correct_assignment_active
      ON pm_plan_correct_assignments(project_id, scope_kind, scope_key)
      WHERE replaced_at IS NULL;
    CREATE INDEX IF NOT EXISTS idx_pm_plan_correct_assignment_history
      ON pm_plan_correct_assignments(project_id, scope_kind, scope_key, effective_from DESC, selected_at DESC);

    CREATE TABLE IF NOT EXISTS pm_plan_deletion_backups (
      id TEXT NOT NULL,
      project_id TEXT NOT NULL,
      version_id TEXT NOT NULL,
      action TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (project_id, id)
    );

    CREATE TABLE IF NOT EXISTS task_completion_events (
      id TEXT NOT NULL,
      project_id TEXT NOT NULL,
      task_id TEXT NOT NULL,
      is_countable INTEGER NOT NULL DEFAULT 1,
      event_type TEXT NOT NULL,
      occurred_at TEXT NOT NULL,
      source TEXT NOT NULL,
      change_id TEXT,
      created_at TEXT NOT NULL,
      PRIMARY KEY (project_id, id)
    );
    CREATE INDEX IF NOT EXISTS idx_task_completion_events_project_time
      ON task_completion_events(project_id, occurred_at, task_id);
    CREATE UNIQUE INDEX IF NOT EXISTS uq_task_completion_events_transition
      ON task_completion_events(project_id, task_id, event_type, occurred_at, source);
  `);
};

const applyTaskCompletionCountableMigration = () => {
  const columns = db.prepare("PRAGMA table_info(task_completion_events)").all();
  if (columns.length === 0) {
    applyPmPlanGovernanceMigration();
    return;
  }
  if (!columns.some((column) => column.name === "is_countable")) {
    db.prepare(
      "ALTER TABLE task_completion_events ADD COLUMN is_countable INTEGER NOT NULL DEFAULT 1"
    ).run();
  }
  const taskColumnNames = new Set(
    db.prepare("PRAGMA table_info(tasks)").all().map((column) => column.name)
  );
  if (!["project_id", "id", "is_parent"].every((column) => taskColumnNames.has(column))) {
    return;
  }
  db.exec(`
    UPDATE task_completion_events
    SET is_countable = 0
    WHERE EXISTS (
      SELECT 1
      FROM tasks
      WHERE tasks.project_id = task_completion_events.project_id
        AND tasks.id = task_completion_events.task_id
        AND tasks.is_parent = 1
    );
  `);
};

const applyPlanBaselinesProjectScopeRepairMigration = () => {
  ensurePlanBaselinesTableSchema();
};

const applyProjectsWeeklyFieldsMigration = () => {
  const projectColumns = db.prepare("PRAGMA table_info(projects)").all();
  if (projectColumns.length === 0) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        start_date TEXT,
        view_state TEXT NOT NULL DEFAULT 'null',
        weekly_profile TEXT NOT NULL DEFAULT 'null',
        weekly_report_history TEXT NOT NULL DEFAULT '[]',
        weekly_report_line_config TEXT NOT NULL DEFAULT '[]',
        reporting_timezone TEXT NOT NULL DEFAULT '${DEFAULT_PROJECT_REPORTING_TIMEZONE}'
      );
    `);
    return;
  }
  const hasWeeklyProfile = projectColumns.some((column) => column.name === "weekly_profile");
  const hasWeeklyHistory = projectColumns.some((column) => column.name === "weekly_report_history");
  const hasWeeklyLineConfig = projectColumns.some((column) => column.name === "weekly_report_line_config");

  if (!hasWeeklyProfile) {
    db.prepare("ALTER TABLE projects ADD COLUMN weekly_profile TEXT NOT NULL DEFAULT 'null'").run();
  }
  if (!hasWeeklyHistory) {
    db.prepare("ALTER TABLE projects ADD COLUMN weekly_report_history TEXT NOT NULL DEFAULT '[]'").run();
  }
  if (!hasWeeklyLineConfig) {
    db.prepare("ALTER TABLE projects ADD COLUMN weekly_report_line_config TEXT NOT NULL DEFAULT '[]'").run();
  }

  db.prepare(
    "UPDATE projects SET weekly_profile = 'null' WHERE weekly_profile IS NULL OR TRIM(weekly_profile) = ''"
  ).run();
  db.prepare(
    "UPDATE projects SET weekly_report_history = '[]' WHERE weekly_report_history IS NULL OR TRIM(weekly_report_history) = ''"
  ).run();
  db.prepare(
    "UPDATE projects SET weekly_report_line_config = '[]' WHERE weekly_report_line_config IS NULL OR TRIM(weekly_report_line_config) = ''"
  ).run();
};

const applyProjectsViewStateMigration = () => {
  const projectColumns = db.prepare("PRAGMA table_info(projects)").all();
  if (projectColumns.length === 0) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        start_date TEXT,
        view_state TEXT NOT NULL DEFAULT 'null',
        weekly_profile TEXT NOT NULL DEFAULT 'null',
        weekly_report_history TEXT NOT NULL DEFAULT '[]',
        weekly_report_line_config TEXT NOT NULL DEFAULT '[]',
        reporting_timezone TEXT NOT NULL DEFAULT '${DEFAULT_PROJECT_REPORTING_TIMEZONE}'
      );
    `);
    return;
  }

  const hasViewState = projectColumns.some((column) => column.name === "view_state");
  if (!hasViewState) {
    db.prepare("ALTER TABLE projects ADD COLUMN view_state TEXT NOT NULL DEFAULT 'null'").run();
  }

  db.prepare(
    "UPDATE projects SET view_state = 'null' WHERE view_state IS NULL OR TRIM(view_state) = ''"
  ).run();
};

const applyProjectsReportingTimezoneMigration = () => {
  const projectColumns = db.prepare("PRAGMA table_info(projects)").all();
  if (projectColumns.length === 0) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        start_date TEXT,
        view_state TEXT NOT NULL DEFAULT 'null',
        weekly_profile TEXT NOT NULL DEFAULT 'null',
        weekly_report_history TEXT NOT NULL DEFAULT '[]',
        weekly_report_line_config TEXT NOT NULL DEFAULT '[]',
        reporting_timezone TEXT NOT NULL DEFAULT '${DEFAULT_PROJECT_REPORTING_TIMEZONE}'
      );
    `);
    return;
  }

  const hasReportingTimezone = projectColumns.some((column) => column.name === "reporting_timezone");
  if (!hasReportingTimezone) {
    db.prepare(
      `ALTER TABLE projects ADD COLUMN reporting_timezone TEXT NOT NULL DEFAULT '${DEFAULT_PROJECT_REPORTING_TIMEZONE}'`
    ).run();
  }
  db.prepare(
    "UPDATE projects SET reporting_timezone = ? WHERE reporting_timezone IS NULL OR TRIM(reporting_timezone) = ''"
  ).run(DEFAULT_PROJECT_REPORTING_TIMEZONE);
};

const applyProjectsPlanningPolicyMigration = () => {
  const projectColumns = db.prepare("PRAGMA table_info(projects)").all();
  if (!projectColumns.some((column) => column.name === "planning_policy")) {
    db.prepare("ALTER TABLE projects ADD COLUMN planning_policy TEXT NOT NULL DEFAULT 'null'").run();
  }
  db.prepare(
    "UPDATE projects SET planning_policy = 'null' WHERE planning_policy IS NULL OR TRIM(planning_policy) = ''"
  ).run();
};

const applyProjectsAdministrativeWorkloadMigration = () => {
  const projectColumns = db.prepare("PRAGMA table_info(projects)").all();
  if (!projectColumns.some((column) => column.name === "administrative_workload_norms")) {
    db.prepare(
      "ALTER TABLE projects ADD COLUMN administrative_workload_norms TEXT NOT NULL DEFAULT '[]'"
    ).run();
  }
  if (!projectColumns.some((column) => column.name === "administrative_workload_facts")) {
    db.prepare(
      "ALTER TABLE projects ADD COLUMN administrative_workload_facts TEXT NOT NULL DEFAULT '[]'"
    ).run();
  }
  db.prepare(
    "UPDATE projects SET administrative_workload_norms = '[]' WHERE administrative_workload_norms IS NULL OR TRIM(administrative_workload_norms) = ''"
  ).run();
  db.prepare(
    "UPDATE projects SET administrative_workload_facts = '[]' WHERE administrative_workload_facts IS NULL OR TRIM(administrative_workload_facts) = ''"
  ).run();
};

const applyProjectWriteRevisionsMigration = () => {
  const projectColumns = db.prepare("PRAGMA table_info(projects)").all();
  if (!projectColumns.some((column) => column.name === "business_revision")) {
    db.prepare("ALTER TABLE projects ADD COLUMN business_revision INTEGER NOT NULL DEFAULT 0").run();
  }
  if (!projectColumns.some((column) => column.name === "view_revision")) {
    db.prepare("ALTER TABLE projects ADD COLUMN view_revision INTEGER NOT NULL DEFAULT 0").run();
  }
  if (!projectColumns.some((column) => column.name === "view_updated_at")) {
    db.prepare("ALTER TABLE projects ADD COLUMN view_updated_at TEXT").run();
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS project_write_receipts (
      project_id TEXT NOT NULL,
      change_id TEXT NOT NULL,
      business_revision INTEGER NOT NULL,
      view_revision INTEGER NOT NULL,
      applied INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (project_id, change_id)
    );
    CREATE INDEX IF NOT EXISTS idx_project_write_receipts_created
      ON project_write_receipts(project_id, created_at DESC);
  `);
};

const applyProjectUserViewsMigration = () => {
  db.exec(`
    CREATE TABLE IF NOT EXISTS project_user_views (
      project_id TEXT NOT NULL,
      principal_key TEXT NOT NULL,
      view_state TEXT NOT NULL DEFAULT 'null',
      view_revision INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT,
      PRIMARY KEY (project_id, principal_key),
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );
  `);

  const receiptColumns = db.prepare("PRAGMA table_info(project_write_receipts)").all();
  if (receiptColumns.length === 0) {
    db.exec(`
      CREATE TABLE project_write_receipts (
        project_id TEXT NOT NULL,
        principal_key TEXT NOT NULL,
        change_id TEXT NOT NULL,
        business_revision INTEGER NOT NULL,
        view_revision INTEGER NOT NULL,
        applied INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY (project_id, principal_key, change_id)
      );
    `);
  } else if (!receiptColumns.some((column) => column.name === "principal_key")) {
    db.exec(`
      DROP INDEX IF EXISTS idx_project_write_receipts_created;
      ALTER TABLE project_write_receipts RENAME TO project_write_receipts_legacy_principal;
      CREATE TABLE project_write_receipts (
        project_id TEXT NOT NULL,
        principal_key TEXT NOT NULL,
        change_id TEXT NOT NULL,
        business_revision INTEGER NOT NULL,
        view_revision INTEGER NOT NULL,
        applied INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY (project_id, principal_key, change_id)
      );
      INSERT INTO project_write_receipts (
        project_id, principal_key, change_id, business_revision, view_revision, applied, created_at
      )
      SELECT project_id, '${LOCAL_PROJECT_VIEW_PRINCIPAL}', change_id,
             business_revision, view_revision, applied, created_at
      FROM project_write_receipts_legacy_principal;
      DROP TABLE project_write_receipts_legacy_principal;
    `);
  }

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_project_write_receipts_created
      ON project_write_receipts(project_id, principal_key, created_at DESC);
  `);
};

const applyResourcesTelegramTagRepairMigration = () => {
  const resourceColumns = db.prepare("PRAGMA table_info(resources)").all();
  if (resourceColumns.length === 0) {
    return;
  }
  const hasTelegramTag = resourceColumns.some((column) => column.name === "telegram_tag");
  if (!hasTelegramTag) {
    db.prepare("ALTER TABLE resources ADD COLUMN telegram_tag TEXT").run();
  }
};

const applyResourcesAliasesMigration = () => {
  const resourceColumns = db.prepare("PRAGMA table_info(resources)").all();
  if (resourceColumns.length === 0) return;
  if (!resourceColumns.some((column) => column.name === "aliases")) {
    db.prepare("ALTER TABLE resources ADD COLUMN aliases TEXT NOT NULL DEFAULT '[]'").run();
  }
};

const applyScenariosPlanningConstraintMigration = () => {
  const scenarioColumns = db.prepare("PRAGMA table_info(scenarios)").all();
  if (scenarioColumns.length === 0) {
    return;
  }
  const hasPlanningConstraint = scenarioColumns.some((column) => column.name === "planning_constraint");
  if (!hasPlanningConstraint) {
    db.prepare("ALTER TABLE scenarios ADD COLUMN planning_constraint TEXT").run();
  }
};

const applyAssignmentsActualProvenanceMigration = () => {
  const assignmentColumns = db.prepare("PRAGMA table_info(assignments)").all();
  if (assignmentColumns.length === 0) return;
  const hasActualProvenance = assignmentColumns.some((column) => column.name === "actual_provenance");
  if (!hasActualProvenance) {
    db.prepare("ALTER TABLE assignments ADD COLUMN actual_provenance TEXT").run();
  }
};

const applyFactNaturalKeyGuardsMigration = () => {
  const tableExists = (table) => Boolean(
    db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get(table)
  );
  const assertNoCollisions = ({ label, sql }) => {
    const count = Number(db.prepare(sql).get()?.count ?? 0);
    if (count > 0) {
      throw new Error(`Natural-key collision preflight failed for ${label}: ${count}`);
    }
  };

  if (tableExists("resource_rates")) {
    assertNoCollisions({
      label: "resource_rates(project_id, resource_id, effective_date)",
      sql: `SELECT COUNT(*) AS count FROM (
        SELECT project_id, resource_id, COALESCE(effective_date, '') AS effective_key
        FROM resource_rates
        GROUP BY project_id, resource_id, effective_key
        HAVING COUNT(*) > 1
      )`,
    });
    db.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS uq_resource_rates_natural
      ON resource_rates(project_id, resource_id, COALESCE(effective_date, ''));

      CREATE TRIGGER IF NOT EXISTS ck_resource_rates_nonnegative_insert
      BEFORE INSERT ON resource_rates
      WHEN NEW.hourly_rate < 0
      BEGIN SELECT RAISE(ABORT, 'resource rate must be nonnegative'); END;

      CREATE TRIGGER IF NOT EXISTS ck_resource_rates_nonnegative_update
      BEFORE UPDATE OF hourly_rate ON resource_rates
      WHEN NEW.hourly_rate < 0
      BEGIN SELECT RAISE(ABORT, 'resource rate must be nonnegative'); END;
    `);
  }

  if (tableExists("resource_loads")) {
    assertNoCollisions({
      label: "resource_loads(project_id, resource_id, effective_date)",
      sql: `SELECT COUNT(*) AS count FROM (
        SELECT project_id, resource_id, COALESCE(effective_date, '') AS effective_key
        FROM resource_loads
        GROUP BY project_id, resource_id, effective_key
        HAVING COUNT(*) > 1
      )`,
    });
    db.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS uq_resource_loads_natural
      ON resource_loads(project_id, resource_id, COALESCE(effective_date, ''));

      CREATE TRIGGER IF NOT EXISTS ck_resource_loads_nonnegative_insert
      BEFORE INSERT ON resource_loads
      WHEN NEW.max_units < 0
      BEGIN SELECT RAISE(ABORT, 'resource load must be nonnegative'); END;

      CREATE TRIGGER IF NOT EXISTS ck_resource_loads_nonnegative_update
      BEFORE UPDATE OF max_units ON resource_loads
      WHEN NEW.max_units < 0
      BEGIN SELECT RAISE(ABORT, 'resource load must be nonnegative'); END;
    `);
  }

  if (tableExists("assignments")) {
    db.exec(`
      CREATE TRIGGER IF NOT EXISTS ck_assignments_nonnegative_insert
      BEFORE INSERT ON assignments
      WHEN NEW.units < 0 OR NEW.actual_hours < 0
      BEGIN SELECT RAISE(ABORT, 'assignments units/actual_hours must be nonnegative'); END;

      CREATE TRIGGER IF NOT EXISTS ck_assignments_nonnegative_update
      BEFORE UPDATE OF units, actual_hours ON assignments
      WHEN NEW.units < 0 OR NEW.actual_hours < 0
      BEGIN SELECT RAISE(ABORT, 'assignments units/actual_hours must be nonnegative'); END;
    `);
  }
};

const applyTimeDoctorConnectionsMigration = () => {
  db.exec(`
    CREATE TABLE IF NOT EXISTS time_doctor_connections (
      username_key TEXT PRIMARY KEY,
      envelope_json TEXT NOT NULL,
      auth_type TEXT NOT NULL,
      account_label TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      last_verified_at TEXT NOT NULL,
      reconnect_required INTEGER NOT NULL DEFAULT 0 CHECK (reconnect_required IN (0, 1))
    );
  `);
};

const applyTimeTrackerConnectionsMigration = () => {
  db.exec(`
    CREATE TABLE IF NOT EXISTS time_tracker_connections (
      username_key TEXT PRIMARY KEY,
      envelope_json TEXT NOT NULL,
      auth_type TEXT NOT NULL,
      account_label TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      last_verified_at TEXT NOT NULL,
      reconnect_required INTEGER NOT NULL DEFAULT 0 CHECK (reconnect_required IN (0, 1))
    );
  `);
};

const applySavedStateRetentionMigration = () => {
  db.exec(`
    CREATE TABLE IF NOT EXISTS saved_states (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      name TEXT NOT NULL,
      created_at TEXT NOT NULL,
      payload TEXT NOT NULL,
      is_pinned INTEGER NOT NULL DEFAULT 0 CHECK (is_pinned IN (0, 1)),
      pinned_at TEXT
    );
  `);

  const projectColumns = db.prepare("PRAGMA table_info(projects)").all();
  if (!projectColumns.some((column) => column.name === "saved_state_retention_enabled_at")) {
    db.prepare("ALTER TABLE projects ADD COLUMN saved_state_retention_enabled_at TEXT").run();
  }

  const savedStateColumns = db.prepare("PRAGMA table_info(saved_states)").all();
  if (!savedStateColumns.some((column) => column.name === "is_pinned")) {
    db.prepare(
      "ALTER TABLE saved_states ADD COLUMN is_pinned INTEGER NOT NULL DEFAULT 0 CHECK (is_pinned IN (0, 1))"
    ).run();
  }
  if (!savedStateColumns.some((column) => column.name === "pinned_at")) {
    db.prepare("ALTER TABLE saved_states ADD COLUMN pinned_at TEXT").run();
  }

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_saved_states_project_created
      ON saved_states(project_id, created_at DESC, id DESC);
    CREATE INDEX IF NOT EXISTS idx_saved_states_project_pinned_created
      ON saved_states(project_id, is_pinned, created_at ASC, id ASC);
  `);
};

const applyProjectImportHistoryMigration = () => {
  db.exec(`
    CREATE TABLE IF NOT EXISTS project_import_history (
      project_id TEXT NOT NULL,
      id TEXT NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('time-doctor', 'payment-csv')),
      imported_at TEXT NOT NULL,
      source_hash TEXT,
      source_file_name TEXT,
      preview_hours REAL,
      actual_hours REAL,
      preview_accrued_amount REAL,
      actual_accrued_amount REAL,
      preview_paid_amount REAL,
      actual_paid_amount REAL,
      PRIMARY KEY (project_id, id),
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
      CHECK ((preview_hours IS NULL) = (actual_hours IS NULL)),
      CHECK ((preview_accrued_amount IS NULL) = (actual_accrued_amount IS NULL)),
      CHECK ((preview_paid_amount IS NULL) = (actual_paid_amount IS NULL)),
      CHECK (
        (
          kind = 'time-doctor' AND
          preview_hours IS NOT NULL AND
          preview_accrued_amount IS NOT NULL AND
          preview_paid_amount IS NULL
        ) OR (
          kind = 'payment-csv' AND
          preview_hours IS NULL AND
          preview_accrued_amount IS NULL AND
          preview_paid_amount IS NOT NULL
        )
      )
    );
    CREATE INDEX IF NOT EXISTS idx_project_import_history_latest
      ON project_import_history(project_id, imported_at DESC, id DESC);
  `);
};

const applyProjectImportRollbackMigration = () => {
  const historyColumns = db.prepare("PRAGMA table_info(project_import_history)").all();
  if (!historyColumns.some((column) => column.name === "applied_revision")) {
    db.prepare("ALTER TABLE project_import_history ADD COLUMN applied_revision INTEGER").run();
  }
  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS uq_project_import_history_applied_revision
      ON project_import_history(project_id, applied_revision)
      WHERE applied_revision IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_project_import_history_server_order
      ON project_import_history(project_id, applied_revision DESC, imported_at DESC, id DESC);
    CREATE TABLE IF NOT EXISTS project_import_rollbacks (
      project_id TEXT NOT NULL,
      import_id TEXT NOT NULL,
      applied_revision INTEGER NOT NULL,
      schema_version INTEGER NOT NULL,
      manifest_json TEXT NOT NULL,
      checksum TEXT NOT NULL,
      size_bytes INTEGER NOT NULL CHECK (size_bytes >= 0),
      created_at TEXT NOT NULL,
      PRIMARY KEY (project_id, import_id),
      UNIQUE (project_id, applied_revision),
      FOREIGN KEY (project_id, import_id)
        REFERENCES project_import_history(project_id, id) ON DELETE CASCADE,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_project_import_rollbacks_latest
      ON project_import_rollbacks(project_id, applied_revision DESC);
  `);
};

const applyProjectImportReceiptMigration = () => {
  const historyColumns = db.prepare("PRAGMA table_info(project_import_history)").all();
  if (!historyColumns.some((column) => column.name === "receipt_json")) {
    db.prepare("ALTER TABLE project_import_history ADD COLUMN receipt_json TEXT").run();
  }
  if (!historyColumns.some((column) => column.name === "receipt_summary_json")) {
    db.prepare("ALTER TABLE project_import_history ADD COLUMN receipt_summary_json TEXT").run();
  }
};

const applyPlanningOptimizationRunsMigration = () => {
  db.exec(`
    CREATE TABLE IF NOT EXISTS planning_optimization_runs (
      project_id TEXT NOT NULL,
      run_id TEXT NOT NULL,
      input_fingerprint TEXT NOT NULL,
      project_revision INTEGER NOT NULL CHECK (project_revision >= 0),
      methodology_version TEXT NOT NULL,
      registry_version TEXT NOT NULL,
      policy_version TEXT NOT NULL,
      checkpoint_revision INTEGER NOT NULL CHECK (checkpoint_revision >= 1),
      writer_id TEXT,
      writer_lease_until TEXT,
      execution_state TEXT NOT NULL,
      validity TEXT NOT NULL,
      completeness TEXT NOT NULL,
      checkpoint_json TEXT NOT NULL,
      receipt_json TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (project_id, run_id),
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_planning_optimization_runs_active
      ON planning_optimization_runs(project_id, updated_at DESC, run_id);
  `);
};

const applyTaskWorkPlanningMigration = () => {
  const columns = new Set(db.prepare("PRAGMA table_info(tasks)").all().map(column => column.name));
  for (const [name, type] of [["work_plan", "TEXT"], ["remaining_hours", "REAL"], ["remaining_units", "REAL"]]) {
    if (!columns.has(name)) db.exec(`ALTER TABLE tasks ADD COLUMN ${name} ${type}`);
  }
};

const MIGRATIONS = [
  {
    id: "20260226_legacy_schema_bootstrap",
    description: "Legacy schema bootstrap and compatibility columns",
    apply: applyLegacySchemaMigration,
  },
  {
    id: "20260225_tasks_planned_daily_hours",
    description: "Ensure tasks.planned_daily_hours column exists for scenario transfer load profile",
    apply: applyTasksPlannedDailyHoursMigration,
  },
  {
    id: "20260302_legacy_schema_repair_pass",
    description: "Repair tasks.planned_daily_hours for already-applied legacy schemas",
    apply: applyLegacySchemaRepairPassMigration,
  },
  {
    id: "20260304_tasks_is_milestone",
    description: "Ensure tasks.is_milestone column exists for milestone support",
    apply: applyTasksIsMilestoneMigration,
  },
  {
    id: "20260312_period_plan_versions",
    description: "Create period_plan_versions table for generated team plans",
    apply: applyPeriodPlanVersionsMigration,
  },
  {
    id: "20260324_plan_baselines_project_scope_repair",
    description: "Repair plan_baselines primary key for cross-project workspace restore",
    apply: applyPlanBaselinesProjectScopeRepairMigration,
  },
  {
    id: "20260313_projects_weekly_fields",
    description: "Add weekly profile/history/config fields to projects",
    apply: applyProjectsWeeklyFieldsMigration,
  },
  {
    id: "20260313_projects_view_state",
    description: "Add persisted workspace view_state field to projects",
    apply: applyProjectsViewStateMigration,
  },
  {
    id: "20260316_resources_telegram_tag_repair",
    description: "Repair resources.telegram_tag for already-applied legacy schemas",
    apply: applyResourcesTelegramTagRepairMigration,
  },
  {
    id: "20260422_scenarios_planning_constraint",
    description: "Ensure scenarios.planning_constraint column exists for scenario planning constraints",
    apply: applyScenariosPlanningConstraintMigration,
  },
  {
    id: "20260518_period_replans",
    description: "Create period_replans table for period planning apply and rollback snapshots",
    apply: applyPeriodReplansMigration,
  },
  {
    id: "20260518_projects_reporting_timezone",
    description: "Persist project reporting timezone for date-only accounting",
    apply: applyProjectsReportingTimezoneMigration,
  },
  {
    id: "20260723_project_write_revisions",
    description: "Add idempotent project write receipts and separate business/view revisions",
    apply: applyProjectWriteRevisionsMigration,
  },
  {
    id: "20260805_project_user_views",
    description: "Persist project view preferences and receipts by authenticated principal",
    apply: applyProjectUserViewsMigration,
  },
  {
    id: "20260723_assignments_actual_provenance",
    description: "Persist source provenance for dated actual work facts",
    apply: applyAssignmentsActualProvenanceMigration,
  },
  {
    id: "20260723_fact_natural_key_guards",
    description: "Add collision-safe natural keys and nonnegative fact guards",
    apply: applyFactNaturalKeyGuardsMigration,
  },
  {
    id: "20260729_time_doctor_connections",
    description: "Store encrypted personal Time Doctor connections by authenticated principal",
    apply: applyTimeDoctorConnectionsMigration,
  },
  {
    id: "20260729_project_import_history",
    description: "Persist project import preview and canonical actual history",
    apply: applyProjectImportHistoryMigration,
  },
  {
    id: "20260730_pm_plan_governance",
    description: "Add immutable PM plan lifecycle, correct assignments, deletion backups and completion ledger",
    apply: applyPmPlanGovernanceMigration,
  },
  {
    id: "20260730_task_completion_countable",
    description: "Persist countable-task semantics for historical completion events",
    apply: applyTaskCompletionCountableMigration,
  },
  {
    id: "20260730_saved_state_retention_20_10",
    description: "Add opt-in saved-state retention metadata and project-scoped indexes",
    apply: applySavedStateRetentionMigration,
  },
  {
    id: "20260731_project_import_rollbacks",
    description: "Persist atomic LIFO rollback manifests for project imports",
    apply: applyProjectImportRollbackMigration,
  },
  {
    id: "20260812_project_import_receipts",
    description: "Persist atomic Time Doctor row receipts and import parity summaries",
    apply: applyProjectImportReceiptMigration,
  },
  {
    id: "20260804_resources_aliases",
    description: "Persist stable employee identity aliases",
    apply: applyResourcesAliasesMigration,
  },
  {
    id: "20260811_projects_planning_policy",
    description: "Persist project WIP planning policy and provenance",
    apply: applyProjectsPlanningPolicyMigration,
  },
  {
    id: "20260818_projects_administrative_workload",
    description: "Persist project administrative workload norms and facts",
    apply: applyProjectsAdministrativeWorkloadMigration,
  },
  {
    id: "20260824_planning_optimization_runs",
    description: "Persist one resumable planning optimization checkpoint and final receipt per run",
    apply: applyPlanningOptimizationRunsMigration,
  },
  {
    id: "20260907_task_work_planning",
    description: "Persist task estimate origin, norm snapshot and independent remaining work",
    apply: applyTaskWorkPlanningMigration,
  },
  {
    id: "20260908_task_planning_history",
    description: "Preserve planning before-images and exact historical decisions without rewriting task data",
    apply: () => {
      if (!db.prepare("PRAGMA table_info(tasks)").all().some(column => column.name === "planning_history")) {
        db.exec("ALTER TABLE tasks ADD COLUMN planning_history TEXT");
      }
    },
  },
  {
    id: "20260909_task_constraint_metadata",
    description: "Preserve planning anchor and external constraint provenance",
    apply: () => {
      if (!db.prepare("PRAGMA table_info(tasks)").all().some(column => column.name === "constraint_metadata")) {
        db.exec("ALTER TABLE tasks ADD COLUMN constraint_metadata TEXT");
      }
    },
  },
  {
    id: "20261111_storage_warning_receipts",
    description: "Persist account-scoped server storage warning receipts",
    apply: () => db.exec(`
      CREATE TABLE storage_warning_receipts (
        username_key TEXT PRIMARY KEY,
        last_shown_ms INTEGER NOT NULL CHECK (last_shown_ms >= 0),
        claim_token TEXT NOT NULL
      );
    `),
  },
  {
    id: "20261111_time_tracker_import_history",
    description: "Preserve import history and rollback manifests while adding Time Tracker imports",
    apply: () => applyTimeTrackerHistoryMigration(db),
  },
  {
    id: "20261118_time_tracker_connections",
    description: "Store encrypted personal Time Tracker connections by authenticated principal",
    apply: applyTimeTrackerConnectionsMigration,
  },
  {
    id: "20261203_task_manual_start_day",
    description: "Store the selected planning day independently of external constraints",
    apply: () => {
      if (!db.prepare("PRAGMA table_info(tasks)").all().some(column => column.name === "manual_start_day")) {
        db.exec("ALTER TABLE tasks ADD COLUMN manual_start_day TEXT");
      }
    },
  },
  {
    id: "20261224_personal_hours_drafts",
    description: "Separate private hours review decisions from project snapshots",
    apply: () => db.exec(`CREATE TABLE IF NOT EXISTS project_hours_drafts (
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      principal_key TEXT NOT NULL,
      report_key TEXT NOT NULL,
      file_name TEXT NOT NULL,
      content TEXT NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (project_id, principal_key, report_key)
    )`),
  },
];

const STORAGE_WARNING_INTERVAL_MS = 12 * 60 * 60 * 1000;
const STORAGE_WARNING_DISPLAY_GRACE_MS = 30_000;
const isStorageWarningClaimToken = (token) => typeof token === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(token);
const normalizeStorageWarningPrincipal = (username) =>
  typeof username === "string" ? username.trim().toLowerCase() : "";

const validateStorageWarningClaim = (username, nowMs) => {
  const principal = normalizeStorageWarningPrincipal(username);
  if (!principal || !Number.isSafeInteger(nowMs) || nowMs < 0) {
    throw new Error("Invalid storage warning principal or timestamp");
  }
  return principal;
};

const isStorageWarningEligible = (username, nowMs) => {
  const principal = validateStorageWarningClaim(username, nowMs);
  const row = db.prepare("SELECT last_shown_ms FROM storage_warning_receipts WHERE username_key = ?").get(principal);
  return !row || row.last_shown_ms <= nowMs - STORAGE_WARNING_INTERVAL_MS;
};

const claimStorageWarning = (username, nowMs) => {
  const principal = validateStorageWarningClaim(username, nowMs);
  const token = randomUUID();
  // last_shown_ms is the conservative upper bound for the eventual display time.
  const latestDisplayMs = nowMs + STORAGE_WARNING_DISPLAY_GRACE_MS;
  if (!Number.isSafeInteger(latestDisplayMs)) throw new Error("Invalid storage warning timestamp");
  // A single conditional statement arbitrates tabs, processes and server restarts.
  const accepted = db.prepare(`
    INSERT INTO storage_warning_receipts (username_key, last_shown_ms, claim_token) VALUES (?, ?, ?)
    ON CONFLICT(username_key) DO UPDATE SET last_shown_ms = excluded.last_shown_ms, claim_token = excluded.claim_token
    WHERE storage_warning_receipts.last_shown_ms <= ?
  `).run(principal, latestDisplayMs, token, nowMs - STORAGE_WARNING_INTERVAL_MS).changes === 1;
  return accepted ? token : null;
};

const releaseStorageWarning = (username, claimToken) => {
  const principal = normalizeStorageWarningPrincipal(username);
  if (!principal || !isStorageWarningClaimToken(claimToken)) throw new Error("Invalid storage warning release");
  return db.prepare("DELETE FROM storage_warning_receipts WHERE username_key = ? AND claim_token = ?")
    .run(principal, claimToken).changes === 1;
};

const ensureSchemaMigrationsTable = () => {
  db.exec(`
    CREATE TABLE IF NOT EXISTS ${SCHEMA_MIGRATIONS_TABLE} (
      id TEXT PRIMARY KEY,
      description TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);
};

const getMigrationStatus = () => {
  ensureSchemaMigrationsTable();
  const appliedRows = db
    .prepare(
      `SELECT id, description, applied_at FROM ${SCHEMA_MIGRATIONS_TABLE} ORDER BY applied_at ASC, id ASC`
    )
    .all();
  const appliedMap = new Map(appliedRows.map((row) => [row.id, row]));

  const all = MIGRATIONS.map((migration) => {
    const applied = appliedMap.get(migration.id);
    return {
      id: migration.id,
      description: migration.description,
      appliedAt: applied ? applied.applied_at : null,
      status: applied ? "applied" : "pending",
    };
  });

  return {
    dbPath: DB_PATH,
    strictSchema: DB_STRICT_SCHEMA,
    autoMigrate: DB_AUTO_MIGRATE,
    all,
    pending: all.filter((entry) => entry.status === "pending"),
    applied: all.filter((entry) => entry.status === "applied"),
  };
};

const getMigrationStatusForPath = (databasePath) => {
  const resolvedPath = path.resolve(String(databasePath || DB_PATH));
  const handle = new Database(resolvedPath, { readonly: true, fileMustExist: true });
  try {
    const tableExists = Boolean(
      handle
        .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ? LIMIT 1")
        .get(SCHEMA_MIGRATIONS_TABLE),
    );
    const appliedRows = tableExists
      ? handle
          .prepare(
            `SELECT id, description, applied_at FROM ${SCHEMA_MIGRATIONS_TABLE} ORDER BY id ASC`,
          )
          .all()
      : [];
    const appliedIds = new Set(appliedRows.map((row) => row.id));
    return {
      dbPath: resolvedPath,
      strictSchema: DB_STRICT_SCHEMA,
      autoMigrate: DB_AUTO_MIGRATE,
      applied: appliedRows.map((row) => ({
        id: row.id,
        description: row.description,
        appliedAt: row.applied_at,
        status: "applied",
      })),
      pending: MIGRATIONS
        .filter((migration) => !appliedIds.has(migration.id))
        .map((migration) => ({
          id: migration.id,
          description: migration.description,
          appliedAt: null,
          status: "pending",
        })),
    };
  } finally {
    handle.close();
  }
};

const applyPendingMigrations = () => {
  ensureSchemaMigrationsTable();
  const status = getMigrationStatus();
  const pendingMigrations = status.pending
    .map((entry) => MIGRATIONS.find((migration) => migration.id === entry.id))
    .filter(Boolean);

  if (pendingMigrations.length === 0) {
    return [];
  }

  const insertApplied = db.prepare(
    `INSERT INTO ${SCHEMA_MIGRATIONS_TABLE} (id, description, applied_at) VALUES (?, ?, ?)`
  );

  const appliedIds = [];
  pendingMigrations.forEach((migration) => {
    db.exec("BEGIN IMMEDIATE");
    try {
      migration.apply();
      insertApplied.run(migration.id, migration.description, new Date().toISOString());
      db.exec("COMMIT");
      appliedIds.push(migration.id);
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  });

  return appliedIds;
};

const buildPendingMigrationsError = (pending) => {
  const pendingList = pending.map((entry) => entry.id).join(", ");
  return new Error(
    "Обнаружены непримененные миграции БД: " +
      `${pendingList}. ` +
      "Запустите ручную команду миграции (например, npm --prefix backend run db:migrate). " +
      "Автомиграции в текущем режиме отключены."
  );
};

const ensureSchemaReady = () => {
  const status = getMigrationStatus();
  if (status.pending.length === 0) {
    return status;
  }

  if (isProductionRuntime) {
    throw buildPendingMigrationsError(status.pending);
  }

  if (!DB_STRICT_SCHEMA && DB_AUTO_MIGRATE) {
    applyPendingMigrations();
    return getMigrationStatus();
  }

  throw buildPendingMigrationsError(status.pending);
};

const initDb = () => {
  return ensureSchemaReady();
};

const runIntegrityCheck = () => {
  const rows = db.prepare("PRAGMA integrity_check").all();
  const values = rows
    .map((row) => {
      const firstValue = Object.values(row)[0];
      return typeof firstValue === "string" ? firstValue : String(firstValue);
    })
    .filter((value) => value.length > 0);
  const ok = values.length === 1 && values[0] === "ok";
  if (!ok) {
    throw new Error(`PRAGMA integrity_check failed: ${values.join("; ") || "unknown_error"}`);
  }
  return "ok";
};

const normalizeTimeDoctorUsername = (username) => {
  const normalized = typeof username === "string" ? username.trim().toLowerCase() : "";
  if (!normalized) throw new Error("Authenticated username is required for Time Doctor connection.");
  return normalized;
};

const mapTimeDoctorConnectionRow = (row) => {
  if (!row) return null;
  return {
    usernameKey: row.username_key,
    envelope: parseJsonField(row.envelope_json, null, {
      mode: "critical",
      table: "time_doctor_connections",
      field: "envelope_json",
      rowId: row.username_key,
    }),
    authType: row.auth_type,
    accountLabel: row.account_label,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastVerifiedAt: row.last_verified_at,
    reconnectRequired: Number(row.reconnect_required) === 1,
  };
};

const getTimeDoctorConnection = (username) => {
  const usernameKey = normalizeTimeDoctorUsername(username);
  const row = db
    .prepare("SELECT * FROM time_doctor_connections WHERE username_key = ?")
    .get(usernameKey);
  return mapTimeDoctorConnectionRow(row);
};

const upsertTimeDoctorConnection = (username, {
  envelope,
  authType = "legacy_jwt",
  accountLabel = null,
  verifiedAt,
} = {}) => {
  const usernameKey = normalizeTimeDoctorUsername(username);
  const timestamp = typeof verifiedAt === "string" && verifiedAt ? verifiedAt : new Date().toISOString();
  const envelopeJson = JSON.stringify(envelope);
  db.prepare(`
    INSERT INTO time_doctor_connections (
      username_key, envelope_json, auth_type, account_label,
      created_at, updated_at, last_verified_at, reconnect_required
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 0)
    ON CONFLICT(username_key) DO UPDATE SET
      envelope_json = excluded.envelope_json,
      auth_type = excluded.auth_type,
      account_label = excluded.account_label,
      updated_at = excluded.updated_at,
      last_verified_at = excluded.last_verified_at,
      reconnect_required = 0
  `).run(
    usernameKey,
    envelopeJson,
    String(authType || "legacy_jwt"),
    typeof accountLabel === "string" && accountLabel.trim() ? accountLabel.trim() : null,
    timestamp,
    timestamp,
    timestamp,
  );
  return getTimeDoctorConnection(usernameKey);
};

const deleteTimeDoctorConnection = (username) => {
  const usernameKey = normalizeTimeDoctorUsername(username);
  return db
    .prepare("DELETE FROM time_doctor_connections WHERE username_key = ?")
    .run(usernameKey).changes > 0;
};

const markTimeDoctorConnectionReconnectRequired = (username) => {
  const usernameKey = normalizeTimeDoctorUsername(username);
  return db.prepare(`
    UPDATE time_doctor_connections
    SET reconnect_required = 1, updated_at = ?
    WHERE username_key = ?
  `).run(new Date().toISOString(), usernameKey).changes > 0;
};

const normalizeTimeTrackerUsername = (username) => {
  const normalized = typeof username === "string" ? username.trim().toLowerCase() : "";
  if (!normalized) throw new Error("Authenticated username is required for Time Tracker connection.");
  return normalized;
};

const mapTimeTrackerConnectionRow = (row) => {
  if (!row) return null;
  return {
    usernameKey: row.username_key,
    envelope: parseJsonField(row.envelope_json, null, {
      mode: "critical",
      table: "time_tracker_connections",
      field: "envelope_json",
      rowId: row.username_key,
    }),
    authType: row.auth_type,
    accountLabel: row.account_label,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastVerifiedAt: row.last_verified_at,
    reconnectRequired: Number(row.reconnect_required) === 1,
  };
};

const getTimeTrackerConnection = (username) => {
  const usernameKey = normalizeTimeTrackerUsername(username);
  const row = db
    .prepare("SELECT * FROM time_tracker_connections WHERE username_key = ?")
    .get(usernameKey);
  return mapTimeTrackerConnectionRow(row);
};

const upsertTimeTrackerConnection = (username, {
  envelope,
  authType = "api_key",
  accountLabel = null,
  verifiedAt,
} = {}) => {
  const usernameKey = normalizeTimeTrackerUsername(username);
  const timestamp = typeof verifiedAt === "string" && verifiedAt ? verifiedAt : new Date().toISOString();
  const envelopeJson = JSON.stringify(envelope);
  db.prepare(`
    INSERT INTO time_tracker_connections (
      username_key, envelope_json, auth_type, account_label,
      created_at, updated_at, last_verified_at, reconnect_required
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 0)
    ON CONFLICT(username_key) DO UPDATE SET
      envelope_json = excluded.envelope_json,
      auth_type = excluded.auth_type,
      account_label = excluded.account_label,
      updated_at = excluded.updated_at,
      last_verified_at = excluded.last_verified_at,
      reconnect_required = 0
  `).run(
    usernameKey,
    envelopeJson,
    String(authType || "api_key"),
    typeof accountLabel === "string" && accountLabel.trim() ? accountLabel.trim() : null,
    timestamp,
    timestamp,
    timestamp,
  );
  return getTimeTrackerConnection(usernameKey);
};

const deleteTimeTrackerConnection = (username) => {
  const usernameKey = normalizeTimeTrackerUsername(username);
  return db
    .prepare("DELETE FROM time_tracker_connections WHERE username_key = ?")
    .run(usernameKey).changes > 0;
};

const markTimeTrackerConnectionReconnectRequired = (username, expectedEnvelope) => {
  if (expectedEnvelope === undefined || expectedEnvelope === null) return false;
  const usernameKey = normalizeTimeTrackerUsername(username);
  return db.prepare(`
    UPDATE time_tracker_connections
    SET reconnect_required = 1, updated_at = ?
    WHERE username_key = ? AND envelope_json = ?
  `).run(new Date().toISOString(), usernameKey, JSON.stringify(expectedEnvelope)).changes > 0;
};

// ============ Project Archive & Timestamp Helpers ============

const assertProjectWritable = (projectId) => {
  const resolvedProjectId = resolveProjectId(projectId);
  const row = db.prepare("SELECT archived_at FROM projects WHERE id = ?").get(resolvedProjectId);
  if (row && row.archived_at !== null) {
    throw new Error("Project is archived.");
  }
};

const touchProjectUpdatedAt = (projectId) => {
  const resolvedProjectId = resolveProjectId(projectId);
  const now = new Date().toISOString();
  db.prepare(
    "UPDATE projects SET updated_at = ?, business_revision = business_revision + 1 WHERE id = ?"
  ).run(now, resolvedProjectId);
};

// ============ Project Management ============

const listProjects = () => {
  return db
    .prepare("SELECT id, name, start_date, archived_at, updated_at FROM projects ORDER BY updated_at DESC, name ASC")
    .all()
    .map((row) => ({
      id: row.id,
      name: row.name,
      startDate: row.start_date ?? null,
      archivedAt: row.archived_at ?? null,
      updatedAt: row.updated_at ?? null,
    }));
};

const getProjectUserViewRow = (projectId, principal) => {
  const resolvedProjectId = resolveProjectId(projectId);
  const principalKey = normalizeProjectViewPrincipal(principal);
  return db
    .prepare(
      `SELECT view_state, view_revision, updated_at
       FROM project_user_views
       WHERE project_id = ? AND principal_key = ?`
    )
    .get(resolvedProjectId, principalKey) ?? null;
};

const getProjectStateMetadata = (projectId, principal) => {
  const resolvedProjectId = resolveProjectId(projectId);
  const principalKey = normalizeProjectViewPrincipal(principal);
  const row = db
    .prepare(
      "SELECT id, updated_at, view_updated_at, business_revision, view_revision FROM projects WHERE id = ?"
    )
    .get(resolvedProjectId);
  const userViewRow = row ? getProjectUserViewRow(resolvedProjectId, principal) : null;
  return {
    projectId: resolvedProjectId,
    principalKey,
    exists: Boolean(row),
    updatedAt: row?.updated_at ?? null,
    viewUpdatedAt: userViewRow?.updated_at ?? row?.view_updated_at ?? null,
    projectRevision: Number(row?.business_revision ?? 0),
    viewRevision: Number(userViewRow?.view_revision ?? row?.view_revision ?? 0),
  };
};

// Table and key identifiers are fixed here, never taken from a request.
const PROJECT_READ_OBJECTS = Object.freeze({
  saves: ["saved_states", "id"], scenarios: ["scenarios", "id"], plans: ["plan_baselines", "id"],
  "period-plans": ["period_plan_versions", "id"], "pm-plans": ["pm_plan_versions", "id"],
  "period-replans": ["period_replans", "id"], "planning-optimization-runs": ["planning_optimization_runs", "run_id"],
});
const projectObjectExists = (resource, id, projectId) => {
  const identifiers = Object.hasOwn(PROJECT_READ_OBJECTS, resource) ? PROJECT_READ_OBJECTS[resource] : null;
  if (!identifiers || typeof id !== "string" || !id || typeof projectId !== "string" || !projectId) return false;
  const [table, key] = identifiers;
  return Boolean(db.prepare(`SELECT 1 FROM ${table} WHERE project_id = ? AND ${key} = ?`).get(projectId, id));
};

const createProject = (id, input = {}) => {
  if (!id) {
    throw new Error("Missing project id.");
  }
  const existing = db
    .prepare("SELECT id, name, start_date, archived_at, updated_at FROM projects WHERE id = ?")
    .get(id);
  if (existing) {
    return {
      id: existing.id,
      name: existing.name,
      startDate: existing.start_date ?? null,
      archivedAt: existing.archived_at ?? null,
      updatedAt: existing.updated_at ?? null,
    };
  }
  const now = new Date().toISOString();
  const name = String(input.name || "Untitled project");
  const startDate = normalizeDateString(input.startDate) ?? now;
  const reportingTimezone = normalizeProjectReportingTimezone(input.reportingTimezone);
  db.prepare(
    `
      INSERT INTO projects (
        id, name, start_date, archived_at, updated_at, reporting_timezone,
        saved_state_retention_enabled_at
      )
      VALUES (?, ?, ?, NULL, ?, ?, ?)
    `
  ).run(id, name, startDate, now, reportingTimezone, now);
  return {
    id,
    name,
    startDate,
    archivedAt: null,
    updatedAt: now,
  };
};

const setProjectArchived = (id, archived) => {
  if (!id) {
    throw new Error("Missing project id.");
  }
  const row = db.prepare("SELECT id, name, start_date, archived_at, updated_at FROM projects WHERE id = ?").get(id);
  if (!row) {
    throw new Error("Project not found.");
  }
  const now = new Date().toISOString();
  const archivedAt = archived ? now : null;
  db.prepare("UPDATE projects SET archived_at = ?, updated_at = ? WHERE id = ?").run(archivedAt, now, id);
  return {
    id: row.id,
    name: row.name,
    startDate: row.start_date ?? null,
    archivedAt,
    updatedAt: now,
  };
};

const deleteProject = (id) => {
  if (!id) {
    throw new Error("Missing project id.");
  }
  const row = db.prepare("SELECT id FROM projects WHERE id = ?").get(id);
  if (!row) {
    throw new Error("Project not found.");
  }

  const transaction = db.transaction(() => {
    // Delete all project-related data
    clearProjectData(id);
    // Delete scenarios
    db.prepare("DELETE FROM scenarios WHERE project_id = ?").run(id);
    // Delete saved states
    db.prepare("DELETE FROM saved_states WHERE project_id = ?").run(id);
    // Delete plan baselines
    db.prepare("DELETE FROM pm_plan_correct_assignments WHERE project_id = ?").run(id);
    db.prepare("DELETE FROM pm_plan_deletion_backups WHERE project_id = ?").run(id);
    db.prepare("DELETE FROM task_completion_events WHERE project_id = ?").run(id);
    db.prepare("DELETE FROM pm_plan_versions WHERE project_id = ?").run(id);
    db.prepare("DELETE FROM plan_baselines WHERE project_id = ?").run(id);
    db.prepare("DELETE FROM period_plan_versions WHERE project_id = ?").run(id);
    // Delete the project itself
    db.prepare("DELETE FROM projects WHERE id = ?").run(id);
  });

  transaction();
  return true;
};

// ============ Plan Baselines ============

const PLAN_BASELINE_V2_SCHEMA = "metric-baseline/v2";

const buildPlanBaselineScopeHash = (state) => {
  const taskScope = (Array.isArray(state?.tasksData) ? state.tasksData : [])
    .map((task) => ({
      id: String(task?.id || ""),
      parentId: task?.parentId ? String(task.parentId) : null,
      groupId: String(task?.groupId || ""),
      isParent: task?.isParent === true,
      isMilestone: task?.isMilestone === true,
    }))
    .sort((left, right) => left.id.localeCompare(right.id));
  const assignmentScope = (Array.isArray(state?.assignments) ? state.assignments : [])
    .map((assignment) => ({
      taskId: String(assignment?.taskId || ""),
      resourceId: String(assignment?.resourceId || ""),
    }))
    .sort((left, right) =>
      left.taskId.localeCompare(right.taskId) || left.resourceId.localeCompare(right.resourceId)
    );
  return createHash("sha256")
    .update(JSON.stringify({ taskScope, assignmentScope }))
    .digest("hex");
};

const normalizePlanBaselineMetadata = (state, createdAt, input = {}) => {
  const reportingMode = input.reportingMode === "restated" ? "restated" : "as-reported";
  const sourceBaselineId = typeof input.sourceBaselineId === "string" && input.sourceBaselineId.trim()
    ? input.sourceBaselineId.trim()
    : null;
  if (reportingMode === "restated" && !sourceBaselineId) {
    throw new Error("Restated baseline requires sourceBaselineId.");
  }
  const effectiveFrom = typeof input.effectiveFrom === "string" && !Number.isNaN(Date.parse(input.effectiveFrom))
    ? new Date(input.effectiveFrom).toISOString()
    : createdAt;
  return {
    schemaVersion: PLAN_BASELINE_V2_SCHEMA,
    reportingMode,
    effectiveFrom,
    reason: typeof input.reason === "string" && input.reason.trim() ? input.reason.trim() : "Snapshot created",
    scopeHash: buildPlanBaselineScopeHash(state),
    formulaVersion: "plan-baseline/v2",
    sourceBaselineId,
    immutable: true,
  };
};

const parsePlanBaselinePayload = (payload) => {
  if (
    isPlainObject(payload) &&
    payload.schemaVersion === PLAN_BASELINE_V2_SCHEMA &&
    isPlainObject(payload.metadata) &&
    isProjectSnapshotPayload(payload.state)
  ) {
    return { state: payload.state, metadata: payload.metadata };
  }
  return {
    state: payload,
    metadata: {
      schemaVersion: "metric-baseline/v1",
      reportingMode: "legacy",
      effectiveFrom: null,
      reason: "Legacy baseline without versioned metadata",
      scopeHash: null,
      formulaVersion: "legacy",
      sourceBaselineId: null,
      immutable: false,
    },
  };
};

const mapPlanBaselineRecordRow = (row, resolvedProjectId) => {
  const payload = parseCriticalJsonField(row.payload, null, {
    table: "plan_baselines",
    field: "payload",
    projectId: resolvedProjectId,
    rowId: row.id,
  });
  const parsed = parsePlanBaselinePayload(payload);
  return {
    id: row.id,
    name: row.name,
    createdAt: row.created_at,
    state: parsed.state,
    metadata: parsed.metadata,
  };
};

const loadPlanBaselineRecord = (id, projectId) => {
  if (!id) return null;
  const resolvedProjectId = resolveProjectId(projectId);
  const row = db
    .prepare("SELECT id, name, created_at, payload FROM plan_baselines WHERE project_id = ? AND id = ?")
    .get(resolvedProjectId, id);
  return row ? mapPlanBaselineRecordRow(row, resolvedProjectId) : null;
};

const loadWorkspacePlanBaselines = (projectId) => {
  const resolvedProjectId = resolveProjectId(projectId);
  return db.prepare(`
    SELECT id, name, created_at, payload
    FROM plan_baselines
    WHERE project_id = ?
    ORDER BY created_at DESC
  `).all(resolvedProjectId).map((row) => mapPlanBaselineRecordRow(row, resolvedProjectId));
};

const listPlanBaselines = (projectId) => {
  return loadWorkspacePlanBaselines(projectId).map((record) => {
      return {
        id: record.id,
        name: record.name,
        createdAt: record.createdAt,
        ...record.metadata,
      };
    });
};

const createPlanBaseline = (name, state, projectId, metadataInput = {}) => {
  if (!name || !state) {
    throw new Error("Missing name or state payload.");
  }
  assertProjectWritable(projectId);
  touchProjectUpdatedAt(projectId);
  const id = `plan-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const createdAt = new Date().toISOString();
  const metadata = normalizePlanBaselineMetadata(state, createdAt, metadataInput);
  const resolvedProjectId = resolveProjectId(projectId);
  db.prepare(`
    INSERT INTO plan_baselines (id, project_id, name, created_at, payload)
    VALUES (?, ?, ?, ?, ?)
  `).run(
    id,
    resolvedProjectId,
    String(name),
    createdAt,
    toJson({ schemaVersion: PLAN_BASELINE_V2_SCHEMA, metadata, state }, {})
  );
  return { id, name: String(name), createdAt, ...metadata };
};

const loadPlanBaseline = (id, projectId) => {
  return loadPlanBaselineRecord(id, projectId)?.state ?? null;
};

const deletePlanBaseline = (id, projectId) => {
  if (!id) return false;
  assertProjectWritable(projectId);
  const record = loadPlanBaselineRecord(id, projectId);
  if (record?.metadata?.immutable === true) {
    throw new Error("Plan baseline v2 is immutable.");
  }
  touchProjectUpdatedAt(projectId);
  const resolvedProjectId = resolveProjectId(projectId);
  const result = db
    .prepare("DELETE FROM plan_baselines WHERE project_id = ? AND id = ?")
    .run(resolvedProjectId, id);
  return result.changes > 0;
};

const PM_PLAN_SCOPE_KINDS = new Set(["project", "day", "week", "cycle", "quarter", "custom"]);

const normalizePmPlanScope = (scopeKind, scopeKey) => {
  const normalizedKind = String(scopeKind || "").trim().toLowerCase();
  if (!PM_PLAN_SCOPE_KINDS.has(normalizedKind)) {
    throw new Error("Invalid PM plan scope kind.");
  }
  const normalizedKey = normalizedKind === "project"
    ? "project"
    : String(scopeKey || "").trim();
  if (!normalizedKey) {
    throw new Error("Missing PM plan scope key.");
  }
  return { scopeKind: normalizedKind, scopeKey: normalizedKey };
};

const mapPmPlanVersionRow = (row) => ({
  id: row.id,
  scopeKind: row.scope_kind,
  scopeKey: row.scope_key,
  name: row.name,
  status: row.status,
  baselineId: row.baseline_id,
  rangeStart: row.range_start ?? null,
  rangeEnd: row.range_end ?? null,
  manifest: parseCriticalJsonField(row.manifest_json, {}, {
    table: "pm_plan_versions",
    field: "manifest_json",
    projectId: row.project_id,
    rowId: row.id,
  }),
  reason: row.reason,
  effectiveFrom: row.effective_from ?? null,
  formulaVersion: row.formula_version,
  createdAt: row.created_at,
  approvedAt: row.approved_at ?? null,
  archivedAt: row.archived_at ?? null,
  isCorrect: Boolean(row.is_correct),
  isReferenced: Boolean(row.is_referenced),
});

const PM_PLAN_VERSION_SELECT = `
  SELECT v.*,
    EXISTS(
      SELECT 1 FROM pm_plan_correct_assignments active
      WHERE active.project_id = v.project_id
        AND active.version_id = v.id
        AND active.replaced_at IS NULL
    ) AS is_correct,
    EXISTS(
      SELECT 1 FROM pm_plan_correct_assignments history
      WHERE history.project_id = v.project_id
        AND history.version_id = v.id
    ) AS is_referenced
  FROM pm_plan_versions v
`;

const listPmPlanVersions = (projectId, scopeKind, scopeKey) => {
  const resolvedProjectId = resolveProjectId(projectId);
  const scope = normalizePmPlanScope(scopeKind, scopeKey);
  return db.prepare(`${PM_PLAN_VERSION_SELECT}
    WHERE v.project_id = ? AND v.scope_kind = ? AND v.scope_key = ?
    ORDER BY v.created_at DESC, v.id DESC
  `).all(resolvedProjectId, scope.scopeKind, scope.scopeKey).map(mapPmPlanVersionRow);
};

const loadPmPlanVersion = (id, projectId) => {
  if (!id) return null;
  const resolvedProjectId = resolveProjectId(projectId);
  const row = db.prepare(`${PM_PLAN_VERSION_SELECT}
    WHERE v.project_id = ? AND v.id = ?
  `).get(resolvedProjectId, id);
  return row ? mapPmPlanVersionRow(row) : null;
};

const createPmPlanDraft = (input, projectId) => {
  const resolvedProjectId = resolveProjectId(projectId);
  assertProjectWritable(resolvedProjectId);
  const scope = normalizePmPlanScope(input?.scopeKind, input?.scopeKey);
  if (!isProjectSnapshotPayload(input?.snapshot)) {
    throw new Error("Invalid PM plan snapshot.");
  }
  const name = String(input?.name || "").trim();
  if (!name) throw new Error("Missing PM plan name.");

  const createdAt = new Date().toISOString();
  const versionId = `pm-plan-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const baselineId = `plan-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const baselineMetadata = normalizePlanBaselineMetadata(input.snapshot, createdAt, {
    reportingMode: "as-reported",
    effectiveFrom: input.effectiveFrom || createdAt,
    reason: String(input.reason || "Черновик плана"),
  });

  const transaction = db.transaction(() => {
    db.prepare(`
      INSERT INTO plan_baselines (id, project_id, name, created_at, payload)
      VALUES (?, ?, ?, ?, ?)
    `).run(
      baselineId,
      resolvedProjectId,
      name,
      createdAt,
      toJson({
        schemaVersion: PLAN_BASELINE_V2_SCHEMA,
        metadata: baselineMetadata,
        state: input.snapshot,
      }, {})
    );
    db.prepare(`
      INSERT INTO pm_plan_versions (
        id, project_id, scope_kind, scope_key, name, status, baseline_id,
        range_start, range_end, manifest_json, reason, effective_from,
        formula_version, created_at, approved_at, archived_at
      ) VALUES (?, ?, ?, ?, ?, 'draft', ?, ?, ?, ?, ?, ?, 'pm-kpi/v1', ?, NULL, NULL)
    `).run(
      versionId,
      resolvedProjectId,
      scope.scopeKind,
      scope.scopeKey,
      name,
      baselineId,
      normalizeDateString(input.rangeStart),
      normalizeDateString(input.rangeEnd),
      toJson(input.manifest || {}, {}),
      String(input.reason || "Черновик плана"),
      normalizeDateString(input.effectiveFrom) || createdAt,
      createdAt
    );
  });
  transaction();
  touchProjectUpdatedAt(resolvedProjectId);
  return loadPmPlanVersion(versionId, resolvedProjectId);
};

const approvePmPlanVersion = (id, input, projectId) => {
  const resolvedProjectId = resolveProjectId(projectId);
  assertProjectWritable(resolvedProjectId);
  const existing = loadPmPlanVersion(id, resolvedProjectId);
  if (!existing) return null;
  if (existing.status !== "draft") {
    throw new Error("Only a draft PM plan can be approved.");
  }
  const now = new Date().toISOString();
  const reason = String(input?.reason || "").trim();
  if (!reason) throw new Error("Approval reason is required.");
  const effectiveFrom = normalizeDateString(input?.effectiveFrom) || now;
  db.prepare(`
    UPDATE pm_plan_versions
    SET status = 'approved', approved_at = ?, effective_from = ?, reason = ?
    WHERE project_id = ? AND id = ? AND status = 'draft'
  `).run(now, effectiveFrom, reason, resolvedProjectId, id);
  touchProjectUpdatedAt(resolvedProjectId);
  return loadPmPlanVersion(id, resolvedProjectId);
};

const assignCorrectPmPlanVersion = (id, input, projectId) => {
  const resolvedProjectId = resolveProjectId(projectId);
  assertProjectWritable(resolvedProjectId);
  const existing = loadPmPlanVersion(id, resolvedProjectId);
  if (!existing) return null;
  if (existing.status !== "approved") {
    throw new Error("Only an approved PM plan can be selected as correct.");
  }
  const reason = String(input?.reason || "").trim();
  if (!reason) throw new Error("Correct-plan reason is required.");
  const selectedAt = new Date().toISOString();
  const effectiveFrom = normalizeDateString(input?.effectiveFrom) || selectedAt;
  const assignmentId = `pm-correct-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  const transaction = db.transaction(() => {
    db.prepare(`
      UPDATE pm_plan_correct_assignments
      SET replaced_at = ?
      WHERE project_id = ? AND scope_kind = ? AND scope_key = ? AND replaced_at IS NULL
    `).run(selectedAt, resolvedProjectId, existing.scopeKind, existing.scopeKey);
    db.prepare(`
      INSERT INTO pm_plan_correct_assignments (
        id, project_id, scope_kind, scope_key, version_id, reason,
        effective_from, selected_at, replaced_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)
    `).run(
      assignmentId,
      resolvedProjectId,
      existing.scopeKind,
      existing.scopeKey,
      existing.id,
      reason,
      effectiveFrom,
      selectedAt
    );
  });
  transaction();
  touchProjectUpdatedAt(resolvedProjectId);
  return loadPmPlanVersion(id, resolvedProjectId);
};

const resolveCorrectPmPlanVersion = (projectId, scopeKind, scopeKey, asOf) => {
  const resolvedProjectId = resolveProjectId(projectId);
  const scope = normalizePmPlanScope(scopeKind, scopeKey);
  const normalizedAsOf = normalizeDateString(asOf);
  const assignment = normalizedAsOf
    ? db.prepare(`
        SELECT * FROM pm_plan_correct_assignments
        WHERE project_id = ?
          AND scope_kind = ?
          AND scope_key = ?
          AND effective_from <= ?
          AND selected_at <= ?
          AND (replaced_at IS NULL OR replaced_at > ?)
        ORDER BY selected_at DESC, effective_from DESC LIMIT 1
      `).get(
        resolvedProjectId,
        scope.scopeKind,
        scope.scopeKey,
        normalizedAsOf,
        normalizedAsOf,
        normalizedAsOf
      )
    : db.prepare(`
        SELECT * FROM pm_plan_correct_assignments
        WHERE project_id = ? AND scope_kind = ? AND scope_key = ? AND replaced_at IS NULL
        ORDER BY selected_at DESC LIMIT 1
      `).get(resolvedProjectId, scope.scopeKind, scope.scopeKey);
  if (!assignment) return null;
  const version = loadPmPlanVersion(assignment.version_id, resolvedProjectId);
  return version ? {
    ...version,
    correctAssignment: {
      id: assignment.id,
      reason: assignment.reason,
      effectiveFrom: assignment.effective_from,
      selectedAt: assignment.selected_at,
      replacedAt: assignment.replaced_at ?? null,
    },
  } : null;
};

const normalizePeriodApprovalInput = (input) => {
  const periodKind = normalizePeriodPlanVersionKind(input?.periodKind);
  const rangeId = String(input?.rangeId || "").trim();
  if (!rangeId) throw new Error("Missing period plan range id.");
  const startDate = normalizeDateString(input?.startDate);
  const endDate = normalizeDateString(input?.endDate);
  if (!startDate || !endDate || Number.isNaN(Date.parse(startDate)) || Number.isNaN(Date.parse(endDate))) {
    throw new Error("Period plan comparison requires valid dates.");
  }
  return {
    scope: normalizePmPlanScope(periodKind, rangeId),
    range: {
      id: rangeId,
      kind: periodKind,
      label: String(input?.periodLabel || rangeId),
      startDate,
      endDate,
    },
  };
};

const PERIOD_REPLAN_OWNED_PROJECT_STATE_FIELDS = Object.freeze([
  "tasksData",
  "assignments",
  "resourceCalendars",
  "planningPolicy",
]);

const materializePeriodReplanProjectState = (savedProjectState, candidateProjectState) => {
  const materializedState = { ...savedProjectState };
  PERIOD_REPLAN_OWNED_PROJECT_STATE_FIELDS.forEach((field) => {
    if (!Object.prototype.hasOwnProperty.call(candidateProjectState, field)) {
      const error = new Error(`Period replan candidate is missing ${field}.`);
      error.code = "PERIOD_REPLAN_INVALID_CANDIDATE";
      throw error;
    }
    materializedState[field] = candidateProjectState[field];
  });
  return materializedState;
};

const buildPeriodPlanCandidateComparisonContext = (input, projectId) => {
  if (!isProjectSnapshotPayload(input?.beforeSnapshot) || !isProjectSnapshotPayload(input?.afterProjectState)) {
    throw new Error("Invalid period plan comparison snapshot payload.");
  }
  const resolvedProjectId = resolveProjectId(projectId);
  assertProjectWritable(resolvedProjectId);
  const projectMetadata = getProjectStateMetadata(resolvedProjectId);
  if (!projectMetadata.exists) throw new Error("Project was not found.");
  const expectedProjectRevision = Number(input?.expectedProjectRevision);
  if (!Number.isInteger(expectedProjectRevision) || expectedProjectRevision < 0) {
    throw new Error("Period planning comparison requires a project revision.");
  }
  if (expectedProjectRevision !== projectMetadata.projectRevision) {
    throw new Error("Period planning source is stale. Save or reload the project and build preview again.");
  }
  const savedProjectState = loadProjectState(resolvedProjectId);
  if (!isProjectSnapshotPayload(savedProjectState)) throw new Error("Project was not found.");
  const sourceStateHash = buildPeriodPlanningStateHash(savedProjectState);
  const candidateProjectState = materializePeriodReplanProjectState(savedProjectState, input.afterProjectState);
  const { scope, range } = normalizePeriodApprovalInput(input);
  const correctVersion = resolveCorrectPmPlanVersion(
    resolvedProjectId,
    scope.scopeKind,
    scope.scopeKey
  );
  const baselineRecord = correctVersion
    ? loadPlanBaselineRecord(correctVersion.baselineId, resolvedProjectId)
    : null;
  if (correctVersion && !baselineRecord?.state) {
    throw new Error("Correct PM plan source snapshot is unavailable.");
  }
  const baselineSnapshot = baselineRecord?.state || savedProjectState;
  const comparison = buildPeriodPlanSnapshotComparison({
    baselineSnapshot,
    candidateSnapshot: candidateProjectState,
    range,
  });
  const baseline = correctVersion
    ? {
        source: "correct_version",
        versionId: correctVersion.id,
        versionName: correctVersion.name,
        baselineId: correctVersion.baselineId,
        assignmentId: correctVersion.correctAssignment?.id || null,
        approvedAt: correctVersion.approvedAt,
        effectiveFrom: correctVersion.effectiveFrom,
      }
    : {
        source: "current_gantt",
        versionId: null,
        versionName: null,
        baselineId: null,
        assignmentId: null,
        approvedAt: null,
        effectiveFrom: null,
      };
  const candidateStateHash = buildPeriodPlanningStateHash(candidateProjectState);
  const comparisonHash = buildCanonicalHash({
    formulaVersion: comparison.formulaVersion,
    previewHash: String(input.previewHash || ""),
    sourceProjectRevision: expectedProjectRevision,
    baseline,
    sourceStateHash,
    candidateStateHash,
    comparison,
  });
  return {
    candidateProjectState,
    comparisonResult: {
      formulaVersion: comparison.formulaVersion,
      previewHash: String(input.previewHash || ""),
      sourceProjectRevision: expectedProjectRevision,
      baseline,
      sourceStateHash,
      candidateStateHash,
      comparisonHash,
      comparison,
    },
  };
};

const comparePeriodPlanCandidate = (input, projectId) =>
  buildPeriodPlanCandidateComparisonContext(input, projectId).comparisonResult;

const insertApprovedCorrectPmPlanVersion = ({
  versionId,
  projectId,
  scopeKind,
  scopeKey,
  name,
  baselineId,
  rangeStart,
  rangeEnd,
  manifest,
  reason,
  createdAt,
}) => {
  const assignmentId = `${versionId}-correct`;
  db.prepare(`
    INSERT INTO pm_plan_versions (
      id, project_id, scope_kind, scope_key, name, status, baseline_id,
      range_start, range_end, manifest_json, reason, effective_from,
      formula_version, created_at, approved_at, archived_at
    ) VALUES (?, ?, ?, ?, ?, 'approved', ?, ?, ?, ?, ?, ?, 'pm-kpi/v1', ?, ?, NULL)
  `).run(
    versionId,
    projectId,
    scopeKind,
    scopeKey,
    name,
    baselineId,
    normalizeDateString(rangeStart),
    normalizeDateString(rangeEnd),
    toJson(manifest, {}),
    reason,
    createdAt,
    createdAt,
    createdAt
  );
  db.prepare(`
    UPDATE pm_plan_correct_assignments
    SET replaced_at = ?
    WHERE project_id = ? AND scope_kind = ? AND scope_key = ? AND replaced_at IS NULL
  `).run(createdAt, projectId, scopeKind, scopeKey);
  db.prepare(`
    INSERT INTO pm_plan_correct_assignments (
      id, project_id, scope_kind, scope_key, version_id, reason,
      effective_from, selected_at, replaced_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)
  `).run(
    assignmentId,
    projectId,
    scopeKind,
    scopeKey,
    versionId,
    reason,
    createdAt,
    createdAt
  );
  return { versionId, baselineId, assignmentId, name, reason };
};

const insertApprovedCorrectPeriodPmPlan = ({
  id,
  projectId,
  snapshot,
  input,
  comparisonResult,
  createdAt,
  manifestInput = null,
  sourceBaselineId = undefined,
}) => {
  const approval = input.approval;
  const { scope, range } = normalizePeriodApprovalInput(input);
  const name = String(approval?.name || "").trim();
  const reason = String(approval?.reason || "").trim();
  if (!name) throw new Error("Period plan version name is required.");
  if (!reason) throw new Error("Period plan approval reason is required.");
  const versionId = `${id}-pm-plan`;
  const baselineId = `${versionId}-baseline`;
  const previousBaselineId = sourceBaselineId === undefined
    ? comparisonResult?.baseline?.baselineId || null
    : sourceBaselineId;
  const baselineMetadata = normalizePlanBaselineMetadata(snapshot, createdAt, {
    reportingMode: "as-reported",
    effectiveFrom: createdAt,
    reason,
    sourceBaselineId: previousBaselineId,
  });
  const manifest = manifestInput || buildPmPlanManifest({
    snapshot,
    scopeKind: scope.scopeKind,
    scopeKey: scope.scopeKey,
    rangeStart: range.startDate,
    rangeEnd: range.endDate,
  });

  db.prepare(`
    INSERT INTO plan_baselines (id, project_id, name, created_at, payload)
    VALUES (?, ?, ?, ?, ?)
  `).run(
    baselineId,
    projectId,
    name,
    createdAt,
    toJson({
      schemaVersion: PLAN_BASELINE_V2_SCHEMA,
      metadata: baselineMetadata,
      state: snapshot,
    }, {})
  );

  return insertApprovedCorrectPmPlanVersion({
    versionId,
    projectId,
    scopeKind: scope.scopeKind,
    scopeKey: scope.scopeKey,
    name,
    baselineId,
    rangeStart: range.startDate,
    rangeEnd: range.endDate,
    manifest,
    reason,
    createdAt,
  });
};

const createManualPmPlanError = (code, message) => {
  const error = new Error(message);
  error.code = code;
  return error;
};

const toPublicManualPmPlanReview = (review) => {
  const publicReview = { ...review };
  delete publicReview.manifest;
  return publicReview;
};

const buildStoredManualPmPlanReview = (version) => {
  const capture = version?.manifest?.manualCapture;
  if (!capture?.validationHash || !capture?.range || !capture?.constraints) return null;
  return {
    formulaVersion: capture.formulaVersion,
    sourceProjectRevision: capture.sourceProjectRevision,
    validationHash: capture.validationHash,
    ready: true,
    range: capture.range,
    constraints: capture.constraints,
    summary: capture.summary,
    employees: capture.employees,
    blockers: [],
    warnings: capture.warnings || [],
  };
};

const previewManualPmPlan = (input, projectId) => {
  const resolvedProjectId = resolveProjectId(projectId);
  assertProjectWritable(resolvedProjectId);
  const metadata = getProjectStateMetadata(resolvedProjectId);
  const expectedProjectRevision = Number(input?.expectedProjectRevision);
  if (!Number.isInteger(expectedProjectRevision) || expectedProjectRevision < 0) {
    throw createManualPmPlanError(
      "MANUAL_PM_PLAN_INVALID_REVISION",
      "Manual PM plan requires a project revision."
    );
  }
  if (!metadata.exists) {
    throw createManualPmPlanError("PROJECT_NOT_FOUND", "Project was not found.");
  }
  if (metadata.projectRevision !== expectedProjectRevision) {
    throw createManualPmPlanError(
      "MANUAL_PM_PLAN_STALE_SOURCE",
      "Manual PM plan source is stale. Save or reload the project and check the plan again."
    );
  }
  const snapshot = loadProjectState(resolvedProjectId);
  if (!isProjectSnapshotPayload(snapshot)) {
    throw createManualPmPlanError("PROJECT_NOT_FOUND", "Project was not found.");
  }
  const existingProjectCorrect = resolveCorrectPmPlanVersion(
    resolvedProjectId,
    "project",
    "project"
  );
  return toPublicManualPmPlanReview(buildManualPmPlanReview({
    snapshot,
    input,
    sourceProjectRevision: metadata.projectRevision,
    projectPlanManifest: existingProjectCorrect?.manifest || null,
  }));
};

const commitManualPmPlan = (input, projectId) => {
  const resolvedProjectId = resolveProjectId(projectId);
  assertProjectWritable(resolvedProjectId);
  const idempotencyKey = String(input?.idempotencyKey || "").trim();
  if (!idempotencyKey || idempotencyKey.length > 160) {
    throw createManualPmPlanError(
      "MANUAL_PM_PLAN_INVALID_IDEMPOTENCY_KEY",
      "Manual PM plan approval requires a valid idempotency key."
    );
  }
  const operationId = `manual-pm-plan-${buildCanonicalHash(`${resolvedProjectId}:${idempotencyKey}`).slice(0, 24)}`;
  const versionId = `${operationId}-pm-plan`;
  const transaction = db.transaction(() => {
    const existing = loadPmPlanVersion(versionId, resolvedProjectId);
    if (existing) {
      const storedReview = buildStoredManualPmPlanReview(existing);
      if (!input?.validationHash || storedReview?.validationHash !== String(input.validationHash)) {
        throw createManualPmPlanError(
          "MANUAL_PM_PLAN_IDEMPOTENCY_CONFLICT",
          "Manual PM plan idempotency key is already used by another check."
        );
      }
      return { item: existing, review: storedReview, replayed: true };
    }

    const metadata = getProjectStateMetadata(resolvedProjectId);
    const expectedProjectRevision = Number(input?.expectedProjectRevision);
    if (!Number.isInteger(expectedProjectRevision) || metadata.projectRevision !== expectedProjectRevision) {
      throw createManualPmPlanError(
        "MANUAL_PM_PLAN_STALE_SOURCE",
        "Manual PM plan source is stale. Save or reload the project and check the plan again."
      );
    }
    const snapshot = loadProjectState(resolvedProjectId);
    if (!isProjectSnapshotPayload(snapshot)) {
      throw createManualPmPlanError("PROJECT_NOT_FOUND", "Project was not found.");
    }
    const existingProjectCorrect = resolveCorrectPmPlanVersion(
      resolvedProjectId,
      "project",
      "project"
    );
    const review = buildManualPmPlanReview({
      snapshot,
      input,
      sourceProjectRevision: metadata.projectRevision,
      projectPlanManifest: existingProjectCorrect?.manifest || null,
    });
    if (!input?.validationHash || String(input.validationHash) !== review.validationHash) {
      throw createManualPmPlanError(
        "MANUAL_PM_PLAN_STALE_REVIEW",
        "Manual PM plan check is stale. Check the plan again before approval."
      );
    }
    if (!review.ready) {
      throw createManualPmPlanError(
        "MANUAL_PM_PLAN_BLOCKED",
        "Manual PM plan has blockers and cannot be approved."
      );
    }

    const previousCorrect = resolveCorrectPmPlanVersion(
      resolvedProjectId,
      review.range.kind,
      review.range.id
    );
    const createdAt = new Date().toISOString();
    const name = `Ручной план · ${review.range.label} · ${review.range.startDate}—${review.range.endDate}`;
    const reason = "Ручная фиксация сохранённого Gantt после проверки ограничений";
    const periodPlan = insertApprovedCorrectPeriodPmPlan({
      id: operationId,
      projectId: resolvedProjectId,
      snapshot,
      input: {
        periodKind: review.range.kind,
        rangeId: review.range.id,
        periodLabel: review.range.label,
        startDate: review.range.startDate,
        endDate: review.range.endDate,
        approval: { name, reason },
      },
      comparisonResult: null,
      createdAt,
      manifestInput: review.manifest,
      sourceBaselineId: previousCorrect?.baselineId || null,
    });
    if (!existingProjectCorrect) {
      insertApprovedCorrectPmPlanVersion({
        versionId: `${operationId}-project-pm-plan`,
        projectId: resolvedProjectId,
        scopeKind: "project",
        scopeKey: "project",
        name: `Ручная основа проекта · ${String(snapshot.projectName || "Проект").trim() || "Проект"}`,
        baselineId: periodPlan.baselineId,
        rangeStart: null,
        rangeEnd: null,
        manifest: {
          ...buildPmPlanManifest({
            snapshot,
            scopeKind: "project",
            scopeKey: "project",
            rangeStart: null,
            rangeEnd: null,
          }),
          manualCapture: {
            sourceProjectRevision: review.sourceProjectRevision,
          },
        },
        reason,
        createdAt,
      });
    }
    return {
      item: loadPmPlanVersion(versionId, resolvedProjectId),
      review: toPublicManualPmPlanReview(review),
      replayed: false,
    };
  });

  return transaction();
};

const deleteOrArchivePmPlanVersion = (id, input, projectId) => {
  const resolvedProjectId = resolveProjectId(projectId);
  assertProjectWritable(resolvedProjectId);
  const existing = loadPmPlanVersion(id, resolvedProjectId);
  if (!existing) return null;
  if (input?.confirmed !== true || String(input?.confirmationName || "") !== existing.name) {
    throw new Error("PM plan deletion confirmation does not match.");
  }
  if (existing.isCorrect) {
    throw new Error("Correct PM plan requires a replacement before deletion.");
  }

  const baseline = loadPlanBaselineRecord(existing.baselineId, resolvedProjectId);
  const now = new Date().toISOString();
  const action = existing.isReferenced ? "archived" : "deleted";
  const backupId = `pm-delete-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const transaction = db.transaction(() => {
    db.prepare(`
      INSERT INTO pm_plan_deletion_backups (
        id, project_id, version_id, action, payload_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      backupId,
      resolvedProjectId,
      existing.id,
      action,
      toJson({ version: existing, baseline }, {}),
      now
    );
    if (action === "archived") {
      db.prepare(`
        UPDATE pm_plan_versions SET status = 'archived', archived_at = ?
        WHERE project_id = ? AND id = ?
      `).run(now, resolvedProjectId, existing.id);
      return;
    }
    db.prepare("DELETE FROM pm_plan_versions WHERE project_id = ? AND id = ?")
      .run(resolvedProjectId, existing.id);
    const otherPmReference = db.prepare(
      "SELECT 1 FROM pm_plan_versions WHERE project_id = ? AND baseline_id = ? LIMIT 1"
    ).get(resolvedProjectId, existing.baselineId);
    const periodReference = db.prepare(
      "SELECT 1 FROM period_plan_versions WHERE project_id = ? AND baseline_id = ? LIMIT 1"
    ).get(resolvedProjectId, existing.baselineId);
    if (!otherPmReference && !periodReference) {
      db.prepare("DELETE FROM plan_baselines WHERE project_id = ? AND id = ?")
        .run(resolvedProjectId, existing.baselineId);
    }
  });
  transaction();
  touchProjectUpdatedAt(resolvedProjectId);
  return { action, backupId, item: action === "archived" ? loadPmPlanVersion(id, resolvedProjectId) : null };
};

const appendTaskCompletionTransition = ({ projectId, task, previous, source, changeId, now }) => {
  const wasComplete = previous ? isTaskComplete({
    status: previous.status,
    progress: previous.progress,
  }) : false;
  const isComplete = isTaskComplete(task);
  if (wasComplete === isComplete) return;
  const eventType = isComplete ? "completed" : "reopened";
  const occurredAt = isComplete
    ? normalizeDateString(task.actualFinish) || now
    : now;
  const eventId = `task-event-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  db.prepare(`
    INSERT OR IGNORE INTO task_completion_events (
      id, project_id, task_id, is_countable, event_type, occurred_at, source, change_id, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    eventId,
    projectId,
    task.id,
    task?.isParent === true ? 0 : 1,
    eventType,
    occurredAt,
    String(source || "state_save"),
    changeId || null,
    now
  );
};

const listTaskCompletionEvents = (projectId, { taskId, startDate, endDate } = {}) => {
  const resolvedProjectId = resolveProjectId(projectId);
  const conditions = ["project_id = ?"];
  const params = [resolvedProjectId];
  if (taskId) {
    conditions.push("task_id = ?");
    params.push(String(taskId));
  }
  if (startDate) {
    conditions.push("occurred_at >= ?");
    params.push(normalizeDateString(startDate));
  }
  if (endDate) {
    conditions.push("occurred_at <= ?");
    params.push(normalizeDateString(endDate));
  }
  return db.prepare(`
    SELECT id, task_id, is_countable, event_type, occurred_at, source, change_id, created_at
    FROM task_completion_events
    WHERE ${conditions.join(" AND ")}
    ORDER BY created_at ASC, rowid ASC
  `).all(...params).map((row) => ({
    id: row.id,
    taskId: row.task_id,
    isCountable: row.is_countable !== 0,
    eventType: row.event_type,
    occurredAt: row.occurred_at,
    source: row.source,
    changeId: row.change_id ?? null,
    createdAt: row.created_at,
  }));
};

const mapPeriodPlanVersionRow = (row) => ({
  id: row.id,
  kind: row.kind,
  rangeId: row.range_id,
  label: row.label,
  status: row.status,
  baselineId: row.baseline_id,
  source: row.source,
  startDate: row.start_date,
  endDate: row.end_date,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  publishedAt: row.published_at ?? null,
});

const listPeriodPlanVersions = (projectId, kind) => {
  const resolvedProjectId = resolveProjectId(projectId);
  const query = kind
    ? "SELECT * FROM period_plan_versions WHERE project_id = ? AND kind = ? ORDER BY created_at DESC, id DESC"
    : "SELECT * FROM period_plan_versions WHERE project_id = ? ORDER BY created_at DESC, id DESC";
  const params = kind ? [resolvedProjectId, kind] : [resolvedProjectId];
  return db.prepare(query).all(...params).map(mapPeriodPlanVersionRow);
};

const createPeriodPlanVersion = (input, projectId) => {
  if (!input || typeof input !== "object") {
    throw new Error("Missing period plan payload.");
  }
  assertProjectWritable(projectId);
  touchProjectUpdatedAt(projectId);
  const resolvedProjectId = resolveProjectId(projectId);
  const id = `period-plan-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const timestamp = new Date().toISOString();
  const status = input.status || "draft";
  db.prepare(`
    INSERT INTO period_plan_versions (
      id, project_id, kind, range_id, label, status, baseline_id, source,
      start_date, end_date, payload, markdown, created_at, updated_at, published_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    resolvedProjectId,
    String(input.kind),
    String(input.rangeId),
    String(input.label),
    String(status),
    String(input.baselineId),
    String(input.source || "generated"),
    normalizeDateString(input.startDate),
    normalizeDateString(input.endDate),
    toJson(input.payload, {}),
    String(input.markdown || ""),
    timestamp,
    timestamp,
    status === "published" ? timestamp : null
  );
  return loadPeriodPlanVersion(id, projectId);
};

const normalizePeriodPlanVersionKind = (value) => {
  const normalized = String(value || "").trim();
  return ["day", "week", "cycle", "quarter", "custom"].includes(normalized) ? normalized : "custom";
};

const createPeriodReplanVersion = ({
  id,
  projectId,
  snapshot,
  input,
  source,
  versionKind,
  baselineVersionId,
  createdAt,
}) => {
  const kind = normalizePeriodPlanVersionKind(input.periodKind);
  const startDate = normalizeDateString(input.startDate);
  const endDate = normalizeDateString(input.endDate);
  const range = {
    id: String(input.rangeId || `${kind}:${startDate}:${endDate}`),
    kind,
    label: String(input.periodLabel || "Period plan"),
    startDate,
    endDate,
  };
  const payload = {
    ...buildPeriodPlanPayload({ snapshot, range, generatedAt: new Date(createdAt) }),
    snapshot,
    versionKind,
    baselineVersionId: baselineVersionId || null,
    manifest: isPlainObject(input.manifest) ? input.manifest : null,
  };
  db.prepare(`
    INSERT INTO period_plan_versions (
      id, project_id, kind, range_id, label, status, baseline_id, source,
      start_date, end_date, payload, markdown, created_at, updated_at, published_at
    )
    VALUES (?, ?, ?, ?, ?, 'published', ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    projectId,
    kind,
    range.id,
    range.label,
    baselineVersionId || id,
    source,
    normalizeDateString(payload.range.startDate),
    normalizeDateString(payload.range.endDate),
    toJson(payload, {}),
    String(payload.markdown || ""),
    createdAt,
    createdAt,
    createdAt
  );
};

const loadPeriodPlanVersion = (id, projectId) => {
  if (!id) return null;
  const resolvedProjectId = resolveProjectId(projectId);
  const row = db
    .prepare("SELECT * FROM period_plan_versions WHERE project_id = ? AND id = ?")
    .get(resolvedProjectId, id);
  return row ? mapPeriodPlanVersionDetailRow(row, resolvedProjectId) : null;
};

const mapPeriodPlanVersionDetailRow = (row, resolvedProjectId) => {
  return {
    ...mapPeriodPlanVersionRow(row),
    payload: parseCriticalJsonField(row.payload, {}, {
      table: "period_plan_versions",
      field: "payload",
      projectId: resolvedProjectId,
      rowId: row.id,
    }),
    markdown: row.markdown || "",
  };
};

const loadWorkspacePeriodPlanVersions = (projectId) => {
  const resolvedProjectId = resolveProjectId(projectId);
  return db.prepare(`
    SELECT *
    FROM period_plan_versions
    WHERE project_id = ?
    ORDER BY created_at DESC, id DESC
  `).all(resolvedProjectId).map((row) => mapPeriodPlanVersionDetailRow(row, resolvedProjectId));
};

const publishPeriodPlanVersion = (id, projectId) => {
  if (!id) {
    throw new Error("Missing period plan id.");
  }
  assertProjectWritable(projectId);
  touchProjectUpdatedAt(projectId);
  const resolvedProjectId = resolveProjectId(projectId);
  const existing = loadPeriodPlanVersion(id, projectId);
  if (!existing) {
    throw new Error("Period plan not found.");
  }
  if (existing.status !== "draft") {
    throw new Error("Only draft period plans can be published.");
  }
  const timestamp = new Date().toISOString();
  db.prepare(`
    UPDATE period_plan_versions
    SET status = 'published', published_at = ?, updated_at = ?
    WHERE project_id = ? AND id = ?
  `).run(timestamp, timestamp, resolvedProjectId, id);
  return loadPeriodPlanVersion(id, projectId);
};

const deletePeriodPlanVersion = (id, projectId) => {
  if (!id) return false;
  assertProjectWritable(projectId);
  touchProjectUpdatedAt(projectId);
  const existing = loadPeriodPlanVersion(id, projectId);
  if (!existing) {
    return false;
  }
  if (existing.status === "published") {
    throw new Error("Published period plan cannot be deleted.");
  }
  const resolvedProjectId = resolveProjectId(projectId);
  const result = db
    .prepare("DELETE FROM period_plan_versions WHERE project_id = ? AND id = ?")
    .run(resolvedProjectId, id);
  return result.changes > 0;
};

const mapPeriodReplanRow = (row, projectId) => ({
  id: row.id,
  projectId,
  createdAt: row.created_at,
  appliedBy: row.applied_by ?? null,
  periodKind: row.period_kind,
  periodLabel: row.period_label,
  startDate: row.start_date,
  endDate: row.end_date,
  freezeMode: row.freeze_mode,
  freezeBoundary: row.freeze_boundary ?? null,
  budgetTotal: row.budget_total,
  oldDeadline: row.old_deadline ?? null,
  newDeadline: row.new_deadline ?? null,
  previewHash: row.preview_hash ?? null,
  warnings: parseCriticalJsonField(row.warnings_json, [], {
    table: "period_replans",
    field: "warnings_json",
    projectId,
    rowId: row.id,
  }),
  summary: parseCriticalJsonField(row.summary_json, {}, {
    table: "period_replans",
    field: "summary_json",
    projectId,
    rowId: row.id,
  }),
  status: row.status,
  rolledBackAt: row.rolled_back_at ?? null,
});

const listPeriodReplans = (projectId, { summaryOnly = false } = {}) => {
  const resolvedProjectId = resolveProjectId(projectId);
  const columns = summaryOnly
    ? `id, created_at, applied_by, period_kind, period_label, start_date, end_date,
       freeze_mode, freeze_boundary, budget_total, old_deadline, new_deadline, preview_hash,
       '[]' AS warnings_json, '{}' AS summary_json, status, rolled_back_at`
    : "*";
  return db
    .prepare(`SELECT ${columns} FROM period_replans WHERE project_id = ? ORDER BY created_at DESC, id DESC`)
    .all(resolvedProjectId)
    .map((row) => mapPeriodReplanRow(row, resolvedProjectId));
};

const loadPeriodReplan = (id, projectId) => {
  if (!id) return null;
  const resolvedProjectId = resolveProjectId(projectId);
  const row = db
    .prepare("SELECT * FROM period_replans WHERE project_id = ? AND id = ?")
    .get(resolvedProjectId, id);
  return row ? mapPeriodReplanRow(row, resolvedProjectId) : null;
};

const getLatestActivePeriodReplanId = (projectId) => {
  const resolvedProjectId = resolveProjectId(projectId);
  const row = db
    .prepare(
      "SELECT id FROM period_replans WHERE project_id = ? AND status = 'applied' ORDER BY created_at DESC, id DESC LIMIT 1"
    )
    .get(resolvedProjectId);
  return row?.id ?? null;
};

const assertPeriodReplanManifestIsApplicable = (input) => {
  if (!isPlainObject(input.manifest)) return;
  if (input.previewHash && input.manifest.previewHash && String(input.previewHash) !== String(input.manifest.previewHash)) {
    throw new Error("Period replan preview hash does not match manifest.");
  }
  const budgetConstraints = Array.isArray(input.manifest.budgetConstraints)
    ? input.manifest.budgetConstraints
    : [];
  const exceededBudget = budgetConstraints.find((constraint) => {
    if (!isPlainObject(constraint)) return false;
    const remainingBudget = Number(constraint.remainingBudget);
    if (Number.isFinite(remainingBudget)) return remainingBudget < -0.005;
    const budgetLimit = Number(constraint.budgetLimit);
    const totalCost = Number(constraint.totalCost);
    return Number.isFinite(budgetLimit) && Number.isFinite(totalCost) && totalCost - budgetLimit > 0.005;
  });
  if (exceededBudget) {
    const label = String(exceededBudget.label || exceededBudget.id || "period");
    throw new Error(`Period budget constraint exceeded for ${label}.`);
  }
};

const assertPlanningOptimizationReceiptIsApplicable = (receipt, projectId) => {
  if (!isPlainObject(receipt) || !isPlainObject(receipt.checkpoint)) {
    throw new Error("Period plan approval requires a planning optimization receipt.");
  }
  const resolvedProjectId = resolveProjectId(projectId);
  const projectRevision = Number(receipt.projectRevision);
  const checkpointRevision = Number(receipt.checkpoint.projectRevision);
  const hasUsableCheckedResult =
    ["partial_valid", "complete_valid"].includes(receipt.validity) &&
    ["partial_valid", "complete_valid"].includes(receipt.checkpoint.validity) &&
    receipt.executionState !== "stale" && receipt.checkpoint.executionState !== "stale" &&
    Array.isArray(receipt.checkpoint.evaluations) &&
    receipt.checkpoint.evaluations.some(item => item.valid && !item.needsContinuation);
  const identitiesMatch =
    String(receipt.projectId || "") === resolvedProjectId &&
    String(receipt.checkpoint.projectId || "") === resolvedProjectId &&
    String(receipt.runId || "") !== "" &&
    String(receipt.checkpoint.runId || "") === String(receipt.runId) &&
    Number.isInteger(projectRevision) &&
    checkpointRevision === projectRevision &&
    String(receipt.inputFingerprint || "") !== "" &&
    String(receipt.checkpoint.inputFingerprint || "") === String(receipt.inputFingerprint) &&
    String(receipt.semanticResultHash || "") !== "";
  if (!hasUsableCheckedResult || !identitiesMatch) {
    throw new Error("Period planning optimization result is incomplete or invalid.");
  }
  const currentProjectRevision = getProjectStateMetadata(resolvedProjectId).projectRevision;
  if (currentProjectRevision !== projectRevision) {
    throw new Error("Period planning source is stale. Recalculate the plan before approval.");
  }
  return receipt;
};

const applyPeriodReplan = (input, projectId) => {
  if (!input || typeof input !== "object") {
    throw new Error("Missing period replan payload.");
  }
  if (!isProjectSnapshotPayload(input.beforeSnapshot) || !isProjectSnapshotPayload(input.afterProjectState)) {
    throw new Error("Invalid period replan snapshot payload.");
  }
  assertPeriodReplanManifestIsApplicable(input);
  const resolvedProjectId = resolveProjectId(projectId);
  const approval = isPlainObject(input.approval) ? input.approval : null;
  const idempotencyKey = approval ? String(approval.idempotencyKey || "").trim() : "";
  if (approval && (!idempotencyKey || idempotencyKey.length > 160)) {
    throw new Error("Period plan approval requires a valid idempotency key.");
  }
  const id = approval
    ? `period-replan-approval-${buildCanonicalHash(idempotencyKey).slice(0, 24)}`
    : input.id || `period-replan-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const requestHash = buildCanonicalHash(input);
  const existingApproval = loadPeriodReplan(id, resolvedProjectId);
  if (existingApproval) {
    const receipt = existingApproval.summary?.applyReceipt;
    if (receipt?.version === "period-operation-v1" && receipt.requestHash === requestHash) {
      return {
        ...existingApproval,
        terminalReceipt: receipt,
        projectRevision: receipt.resultingProjectRevision,
        currentProjectRevision: getProjectStateMetadata(resolvedProjectId).projectRevision,
        replayed: true,
      };
    }
    const error = new Error("Period plan operation key is already used by another request or an unverified legacy operation.");
    error.code = "PERIOD_REPLAN_IDEMPOTENCY_CONFLICT";
    throw error;
  }
  assertProjectWritable(resolvedProjectId);
  const optimizationReceipt = assertPlanningOptimizationReceiptIsApplicable(input.optimizationReceipt, resolvedProjectId);
  const comparisonContext = approval
    ? buildPeriodPlanCandidateComparisonContext(input, resolvedProjectId)
    : null;
  const comparisonResult = comparisonContext?.comparisonResult ?? null;
  const sourceProjectState = loadProjectState(resolvedProjectId);
  if (!isProjectSnapshotPayload(sourceProjectState)) {
    throw new Error("Project was not found.");
  }
  if (
    comparisonResult &&
    buildPeriodPlanningStateHash(sourceProjectState) !== comparisonResult.sourceStateHash
  ) {
    throw new Error("Period planning source is stale. Save or reload the project and build preview again.");
  }
  const candidateProjectState = comparisonContext?.candidateProjectState ??
    materializePeriodReplanProjectState(sourceProjectState, input.afterProjectState);
  const sourceRevision = getProjectStateMetadata(resolvedProjectId).projectRevision;
  const certificate = assertPeriodPlanCertificate({ source: sourceProjectState, candidate: candidateProjectState,
    request: input.manifest?.request, certificate: input.manifest?.certificate,
    activeBlockLimitPerResource: candidateProjectState.planningPolicy?.activeBlockLimitPerResource,
    projectRevision: sourceRevision });
  if (input.startDate !== input.manifest.request.range.startDate || input.endDate !== input.manifest.request.range.endDate
    || input.freezeMode !== input.manifest.request.freezeMode || input.freezeBoundary !== input.manifest.request.freezeBoundary) {
    const error = new Error("Period plan request does not match its certificate.");
    error.code = "PERIOD_REPLAN_CERTIFICATE_MISMATCH";
    throw error;
  }
  const candidateEvidence = assertPeriodCandidateEvidence({ source: sourceProjectState, candidate: candidateProjectState,
    request: input.manifest.request, receipt: optimizationReceipt,
    candidateId: input.manifest.candidateEvidence?.candidateId, evidence: input.manifest.candidateEvidence });
  if (approval) {
    const requestedComparisonHash = String(approval.comparisonHash || "").trim();
    if (!requestedComparisonHash || requestedComparisonHash !== comparisonResult.comparisonHash) {
      throw new Error("Period plan comparison is stale. Build preview again before approval.");
    }
    if (String(input.previewHash || "") !== comparisonResult.previewHash) {
      throw new Error("Period plan preview hash does not match comparison.");
    }
  }
  const createdAt = new Date().toISOString();
  const budgetTotal = Number.isFinite(input.budgetTotal) ? input.budgetTotal : 0;
  const beforeVersionId = `${id}-before`;
  const afterVersionId = `${id}-after`;
  const baselineVersionId = typeof input.baselineVersionId === "string" && input.baselineVersionId.trim()
    ? input.baselineVersionId.trim()
    : comparisonResult?.baseline?.versionId || beforeVersionId;
  const summary = {
    ...(isPlainObject(input.summary) ? input.summary : {}),
    beforeVersionId,
    afterVersionId,
    baselineVersionId,
    manifest: isPlainObject(input.manifest) ? input.manifest : null,
    certificate,
    rawSourceHash: buildCanonicalHash(sourceProjectState),
    candidateEvidence,
    optimizationReceipt,
    comparison: comparisonResult || (isPlainObject(input.summary?.comparison) ? input.summary.comparison : null),
  };
  const transaction = db.transaction(() => {
    if (getProjectStateMetadata(resolvedProjectId).projectRevision !== sourceRevision) {
      const error = new Error("Period planning source is stale. Recalculate the plan.");
      error.code = "PERIOD_REPLAN_STALE";
      throw error;
    }
    createPeriodReplanVersion({
      id: beforeVersionId,
      projectId: resolvedProjectId,
      snapshot: sourceProjectState,
      input,
      source: "period_replan_before",
      versionKind: "before_replan",
      baselineVersionId,
      createdAt,
    });
    createPeriodReplanVersion({
      id: afterVersionId,
      projectId: resolvedProjectId,
      snapshot: candidateProjectState,
      input,
      source: "period_replan_after",
      versionKind: "after_replan",
      baselineVersionId,
      createdAt,
    });
    db.prepare(`
      INSERT INTO period_replans (
        id, project_id, created_at, applied_by, period_kind, period_label,
        start_date, end_date, freeze_mode, freeze_boundary, budget_total,
        old_deadline, new_deadline, preview_hash, warnings_json, summary_json,
        before_snapshot_json, status, rolled_back_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'applied', NULL)
    `).run(
      id,
      resolvedProjectId,
      createdAt,
      input.appliedBy ?? null,
      String(input.periodKind || ""),
      String(input.periodLabel || ""),
      normalizeDateString(input.startDate),
      normalizeDateString(input.endDate),
      String(input.freezeMode || ""),
      normalizeDateString(input.freezeBoundary),
      budgetTotal,
      normalizeDateString(input.oldDeadline),
      normalizeDateString(input.newDeadline),
      input.previewHash ? String(input.previewHash) : null,
      toJson(Array.isArray(input.warnings) ? input.warnings : [], []),
      toJson(summary, {}),
      toJson(sourceProjectState, {})
    );
    const saveResult = saveProjectState(candidateProjectState, resolvedProjectId);
    const readBack = loadProjectState(resolvedProjectId);
    if (periodCertificateSnapshotHash(readBack) !== certificate.candidateHash) {
      const error = new Error("Saved period plan differs from the certified preview.");
      error.code = "PERIOD_REPLAN_READBACK_MISMATCH";
      const expected = periodCertificateSnapshotIdentity(candidateProjectState);
      const actual = periodCertificateSnapshotIdentity(readBack);
      error.violations = Object.keys(expected).filter((field) => buildCanonicalHash(expected[field]) !== buildCanonicalHash(actual[field]))
        .map((field) => ({ code: "readback_field_mismatch", taskId: null, field }));
      throw error;
    }
    summary.appliedProjectRevision = saveResult.projectRevision;
    if (approval) {
      summary.approval = {
        ...insertApprovedCorrectPeriodPmPlan({
          id,
          projectId: resolvedProjectId,
          snapshot: candidateProjectState,
          input,
          comparisonResult,
          createdAt,
        }),
        idempotencyKey,
      };
    }
    summary.applyReceipt = { version: "period-operation-v1", operation: "apply", operationId: id,
      idempotencyKey: idempotencyKey || id, requestHash, completedAt: createdAt,
      resultingProjectRevision: saveResult.projectRevision, resultingSnapshotHash: certificate.candidateHash,
      versionId: afterVersionId, assignmentId: summary.approval?.assignmentId ?? null };
    db.prepare(`
      UPDATE period_replans SET summary_json = ? WHERE project_id = ? AND id = ?
    `).run(toJson(summary, {}), resolvedProjectId, id);
  });
  transaction();
  return {
    ...loadPeriodReplan(id, resolvedProjectId),
    projectRevision: getProjectStateMetadata(resolvedProjectId).projectRevision,
    currentProjectRevision: getProjectStateMetadata(resolvedProjectId).projectRevision,
    terminalReceipt: summary.applyReceipt,
    replayed: false,
  };
};

const periodRollbackError = (code, message) => Object.assign(new Error(message), { code });

const getPeriodReplanRollbackContext = (id, projectId) => {
  const resolvedProjectId = resolveProjectId(projectId);
  const row = db.prepare("SELECT * FROM period_replans WHERE project_id = ? AND id = ?").get(resolvedProjectId, id);
  if (!row) throw periodRollbackError("PERIOD_REPLAN_NOT_FOUND", "Period replan not found.");
  const beforeSnapshot = parseCriticalJsonField(row.before_snapshot_json, null, {
    table: "period_replans", field: "before_snapshot_json", projectId: resolvedProjectId, rowId: id });
  const summary = parseCriticalJsonField(row.summary_json, {}, {
    table: "period_replans", field: "summary_json", projectId: resolvedProjectId, rowId: id });
  if (!isProjectSnapshotPayload(beforeSnapshot) || !isPlainObject(summary)) {
    throw periodRollbackError("PERIOD_REPLAN_ROLLBACK_SNAPSHOT_INVALID", "Invalid period replan rollback snapshot.");
  }
  const beforeSnapshotHash = buildCanonicalHash(beforeSnapshot);
  if (!summary.rawSourceHash || summary.rawSourceHash !== beforeSnapshotHash || summary.applyReceipt?.version !== "period-operation-v1") {
    throw periodRollbackError("PERIOD_REPLAN_ROLLBACK_UNVERIFIED", "Rollback source is missing or differs from its recorded hash.");
  }
  const beforeVersion = loadPeriodPlanVersion(summary.beforeVersionId, resolvedProjectId);
  if (!isProjectSnapshotPayload(beforeVersion?.payload?.snapshot) ||
    periodCertificateSnapshotHash(beforeVersion.payload.snapshot) !== periodCertificateSnapshotHash(beforeSnapshot)) {
    throw periodRollbackError("PERIOD_REPLAN_ROLLBACK_VERSION_MISSING", "Previous period plan version is unavailable or differs from the rollback snapshot.");
  }
  assertProjectWritable(resolvedProjectId);
  if (row.status !== "applied" || getLatestActivePeriodReplanId(resolvedProjectId) !== id) {
    throw periodRollbackError("PERIOD_REPLAN_ROLLBACK_NOT_LATEST", "Only latest active period replan can be rolled back.");
  }
  const projectRevision = getProjectStateMetadata(resolvedProjectId).projectRevision;
  if (!Number.isInteger(summary.appliedProjectRevision) || projectRevision !== summary.appliedProjectRevision ||
    periodCertificateSnapshotHash(loadProjectState(resolvedProjectId)) !== summary.applyReceipt.resultingSnapshotHash) {
    throw periodRollbackError("PERIOD_REPLAN_ROLLBACK_STALE", "Project changed after period replan. Reload before rollback.");
  }
  const approval = isPlainObject(summary.approval) ? summary.approval : null;
  const comparisonBaseline = isPlainObject(summary.comparison?.baseline) ? summary.comparison.baseline : null;
  let currentAssignmentId = null;
  if (approval?.assignmentId) {
    const version = loadPmPlanVersion(approval.versionId, resolvedProjectId);
    if (!version) throw periodRollbackError("PERIOD_REPLAN_ROLLBACK_VERSION_MISSING", "Approved period plan version is unavailable for rollback.");
    const active = db.prepare(`SELECT id FROM pm_plan_correct_assignments
      WHERE project_id = ? AND scope_kind = ? AND scope_key = ? AND replaced_at IS NULL`)
      .get(resolvedProjectId, version.scopeKind, version.scopeKey);
    currentAssignmentId = active?.id ?? null;
    if (currentAssignmentId !== approval.assignmentId) {
      throw periodRollbackError("PERIOD_REPLAN_ROLLBACK_STALE", "Correct period plan changed after approval. Reload before rollback.");
    }
    if (comparisonBaseline?.assignmentId) {
      const prior = db.prepare(`SELECT * FROM pm_plan_correct_assignments
        WHERE project_id = ? AND id = ? AND scope_kind = ? AND scope_key = ?`)
        .get(resolvedProjectId, comparisonBaseline.assignmentId, version.scopeKind, version.scopeKey);
      if (!prior || !loadPmPlanVersion(prior.version_id, resolvedProjectId)) {
        throw periodRollbackError("PERIOD_REPLAN_ROLLBACK_VERSION_MISSING", "Previous correct period plan assignment or version is unavailable for rollback.");
      }
    }
  }
  return { row, beforeSnapshot, beforeSnapshotHash, summary, projectRevision, currentAssignmentId };
};

const getPeriodReplanRollbackAvailability = (id, projectId) => {
  const resolvedProjectId = resolveProjectId(projectId);
  try {
    const context = getPeriodReplanRollbackContext(id, resolvedProjectId);
    return { projectId: resolvedProjectId, replanId: id, canRollback: true, reason: null, reasonCode: null,
      expectedProjectRevision: context.projectRevision, currentAssignmentId: context.currentAssignmentId,
      beforeSnapshotHash: context.beforeSnapshotHash,
      previousAssignmentId: context.summary.comparison?.baseline?.assignmentId ?? null,
      previousDeadline: context.row.old_deadline, appliedAt: context.row.created_at };
  } catch (error) {
    return { projectId: resolvedProjectId, replanId: id, canRollback: false,
      reason: error.message, reasonCode: error.code || "PERIOD_REPLAN_ROLLBACK_UNAVAILABLE",
      expectedProjectRevision: getProjectStateMetadata(resolvedProjectId).projectRevision,
      currentAssignmentId: null, beforeSnapshotHash: null, previousAssignmentId: null, previousDeadline: null, appliedAt: null };
  }
};

const rollbackPeriodReplan = (id, projectId, input) => {
  if (!id) {
    throw new Error("Missing period replan id.");
  }
  const resolvedProjectId = resolveProjectId(projectId);
  const idempotencyKey = String(input?.idempotencyKey || "").trim();
  if (!isPlainObject(input) || !idempotencyKey || idempotencyKey.length > 160 ||
    !Number.isInteger(input.expectedProjectRevision) || typeof input.beforeSnapshotHash !== "string" || !input.beforeSnapshotHash) {
    throw periodRollbackError("PERIOD_REPLAN_ROLLBACK_REQUEST_REQUIRED", "Rollback requires an operation key, expected revision and source snapshot hash.");
  }
  const requestHash = buildCanonicalHash(input);
  const existing = loadPeriodReplan(id, resolvedProjectId);
  const terminal = existing?.summary?.rollbackReceipt;
  if (terminal) {
    if (terminal.version !== "period-operation-v1" || terminal.requestHash !== requestHash) {
      throw periodRollbackError("PERIOD_REPLAN_IDEMPOTENCY_CONFLICT", "Rollback operation was already completed with another request.");
    }
    return { ...existing, terminalReceipt: terminal, projectRevision: terminal.resultingProjectRevision,
      currentProjectRevision: getProjectStateMetadata(resolvedProjectId).projectRevision, replayed: true };
  }
  const context = getPeriodReplanRollbackContext(id, resolvedProjectId);
  const assertIntentMatches = (checked) => {
    if (checked.projectRevision !== input.expectedProjectRevision || checked.beforeSnapshotHash !== input.beforeSnapshotHash ||
      (Object.hasOwn(input, "expectedAssignmentId") && (input.expectedAssignmentId ?? null) !== checked.currentAssignmentId)) {
      throw periodRollbackError("PERIOD_REPLAN_ROLLBACK_STALE", "Rollback confirmation no longer matches the current operation.");
    }
  };
  assertIntentMatches(context);
  const { beforeSnapshot, summary } = context;
  const rolledBackAt = new Date().toISOString();
  const approval = isPlainObject(summary.approval) ? summary.approval : null;
  const comparisonBaseline = isPlainObject(summary.comparison?.baseline)
    ? summary.comparison.baseline
    : null;
  const transaction = db.transaction(() => {
    assertIntentMatches(getPeriodReplanRollbackContext(id, resolvedProjectId));
    if (approval?.assignmentId) {
      const approvedVersion = loadPmPlanVersion(approval.versionId, resolvedProjectId);
      if (!approvedVersion) {
        throw new Error("Approved period plan version is unavailable for rollback.");
      }
      const activeAssignment = db.prepare(`
        SELECT id FROM pm_plan_correct_assignments
        WHERE project_id = ? AND scope_kind = ? AND scope_key = ? AND replaced_at IS NULL
      `).get(
        resolvedProjectId,
        approvedVersion.scopeKind,
        approvedVersion.scopeKey
      );
      if (activeAssignment?.id !== approval.assignmentId) {
        throw new Error("Correct period plan changed after approval. Reload before rollback.");
      }
      db.prepare(`
        UPDATE pm_plan_correct_assignments SET replaced_at = ?
        WHERE project_id = ? AND id = ? AND replaced_at IS NULL
      `).run(rolledBackAt, resolvedProjectId, approval.assignmentId);
      if (comparisonBaseline?.assignmentId) {
        const restored = db.prepare(`
          UPDATE pm_plan_correct_assignments SET replaced_at = NULL
          WHERE project_id = ? AND id = ? AND scope_kind = ? AND scope_key = ?
        `).run(
          resolvedProjectId,
          comparisonBaseline.assignmentId,
          approvedVersion.scopeKind,
          approvedVersion.scopeKey
        );
        if (restored.changes !== 1) {
          throw new Error("Previous correct period plan assignment is unavailable for rollback.");
        }
      }
    }
    const saved = saveProjectState(beforeSnapshot, resolvedProjectId);
    const resultingSnapshotHash = periodCertificateSnapshotHash(loadProjectState(resolvedProjectId));
    if (resultingSnapshotHash !== periodCertificateSnapshotHash(beforeSnapshot)) {
      throw periodRollbackError("PERIOD_REPLAN_READBACK_MISMATCH", "Restored period plan differs from the recorded source snapshot.");
    }
    summary.rollbackReceipt = { version: "period-operation-v1", operation: "rollback", operationId: id,
      idempotencyKey, requestHash, completedAt: rolledBackAt, resultingProjectRevision: saved.projectRevision,
      resultingSnapshotHash, beforeSnapshotHash: context.beforeSnapshotHash,
      versionId: summary.beforeVersionId, assignmentId: comparisonBaseline?.assignmentId ?? null };
    db.prepare(`
      UPDATE period_replans
      SET status = 'rolled_back', rolled_back_at = ?, summary_json = ?
      WHERE project_id = ? AND id = ?
    `).run(rolledBackAt, toJson(summary, {}), resolvedProjectId, id);
  });
  transaction();
  return { ...loadPeriodReplan(id, resolvedProjectId), terminalReceipt: summary.rollbackReceipt,
    projectRevision: summary.rollbackReceipt.resultingProjectRevision,
    currentProjectRevision: getProjectStateMetadata(resolvedProjectId).projectRevision, replayed: false };
};

const getPeriodReplanOperationResult = (id, operation, projectId) => {
  const resolvedProjectId = resolveProjectId(projectId);
  if (operation !== "apply" && operation !== "rollback") {
    throw periodRollbackError("PERIOD_REPLAN_OPERATION_INVALID", "Unknown period plan operation.");
  }
  const item = loadPeriodReplan(id, resolvedProjectId);
  const receipt = item?.summary?.[operation === "apply" ? "applyReceipt" : "rollbackReceipt"];
  if (!receipt || receipt.version !== "period-operation-v1") {
    throw periodRollbackError("PERIOD_REPLAN_OPERATION_UNVERIFIED", "A verified terminal receipt is not available.");
  }
  const currentProjectRevision = getProjectStateMetadata(resolvedProjectId).projectRevision;
  const historical = currentProjectRevision !== receipt.resultingProjectRevision;
  const snapshot = historical ? loadPeriodPlanVersion(receipt.versionId, resolvedProjectId)?.payload?.snapshot
    : loadProjectState(resolvedProjectId);
  if (!isProjectSnapshotPayload(snapshot) || periodCertificateSnapshotHash(snapshot) !== receipt.resultingSnapshotHash) {
    throw periodRollbackError("PERIOD_REPLAN_READBACK_MISMATCH", "The recorded period operation result is unavailable or has changed.");
  }
  return { projectId: resolvedProjectId, replanId: id, terminalReceipt: receipt, snapshot,
    projectRevision: receipt.resultingProjectRevision, currentProjectRevision, historical };
};

const clearProjectData = (projectId) => {
  const tables = [
    "groups",
    "roles",
    "task_types",
    "work_norms",
    "resources",
    "resource_rates",
    "resource_loads",
    "resource_payments",
    "project_import_rollbacks",
    "project_import_history",
    "service_expenses",
    "assignments",
    "resource_calendars",
    "reporting_periods",
    "epic_templates",
    "tasks",
  ];
  tables.forEach((table) => {
    db.prepare(`DELETE FROM ${table} WHERE project_id = ?`).run(projectId);
  });
};

const saveProjectState = (state, projectId, principal) => {
  if (!state || typeof state !== "object") {
    throw new Error("Invalid state payload.");
  }
  assertProjectWritable(projectId);

  const resolvedProjectId = resolveProjectId(projectId);
  const principalKey = normalizeProjectViewPrincipal(principal);
  const statePayload = isProjectSnapshotPayload(state.state) ? state.state : state;
  if (!isProjectSnapshotPayload(statePayload)) {
    throw new Error("Invalid state payload.");
  }

  const hasExplicitViewState =
    isPlainObject(state) &&
    "state" in state &&
    Object.prototype.hasOwnProperty.call(state, "viewState");
  const viewState = hasExplicitViewState
    ? (isPlainObject(state.viewState) ? state.viewState : null)
    : loadProjectViewState(resolvedProjectId, principal);
  const projectName = String(statePayload.projectName || "Untitled project");
  const projectStartDate = normalizeDateString(statePayload.projectStartDate);
  const reportingTimezone = normalizeProjectReportingTimezone(statePayload.reportingTimezone);
  const planningPolicy = normalizeProjectPlanningPolicy(statePayload.planningPolicy);

  let tasks = Array.isArray(statePayload.tasksData) ? statePayload.tasksData : [];
  tasks.forEach(assertTaskWorkMetadata);
  const groups = Array.isArray(statePayload.groups) ? statePayload.groups : [];
  const roles = Array.isArray(statePayload.roles) ? statePayload.roles : [];
  const taskTypes = Array.isArray(statePayload.taskTypes) ? statePayload.taskTypes : [];
  const workNorms = Array.isArray(statePayload.workNorms) ? statePayload.workNorms : [];
  const resources = Array.isArray(statePayload.resources) ? statePayload.resources : [];
  const resourceRates = Array.isArray(statePayload.resourceRates) ? statePayload.resourceRates : [];
  assertResourceRatesUniqueByCalendarDay(resourceRates, {
    getResourceName: buildResourceNameResolver(resources),
  });
  const resourceLoads = Array.isArray(statePayload.resourceLoads) ? statePayload.resourceLoads : [];
  const administrativeWorkloadNorms = Array.isArray(statePayload.administrativeWorkloadNorms)
    ? statePayload.administrativeWorkloadNorms
    : [];
  const administrativeWorkloadFacts = Array.isArray(statePayload.administrativeWorkloadFacts)
    ? statePayload.administrativeWorkloadFacts
    : [];
  const resourcePayments = Array.isArray(statePayload.resourcePayments) ? statePayload.resourcePayments : [];
  const importHistory = Array.isArray(statePayload.importHistory) ? statePayload.importHistory : [];
  const serviceExpenses = Array.isArray(statePayload.serviceExpenses) ? statePayload.serviceExpenses : [];
  const assignments = Array.isArray(statePayload.assignments) ? statePayload.assignments : [];
  assertAssignmentActualProvenanceUnique(assignments);
  const calendars = Array.isArray(statePayload.resourceCalendars) ? statePayload.resourceCalendars : [];
  const reportingPeriods = Array.isArray(statePayload.reportingPeriods) ? statePayload.reportingPeriods : [];
  const epicTemplates = Array.isArray(statePayload.epicTemplates) ? statePayload.epicTemplates : [];
  const weeklyProfile =
    statePayload.weeklyProfile && typeof statePayload.weeklyProfile === "object" ? statePayload.weeklyProfile : null;
  const weeklyReportHistory = Array.isArray(statePayload.weeklyReportHistory) ? statePayload.weeklyReportHistory : [];
  const weeklyReportLineConfig = Array.isArray(statePayload.weeklyReportLineConfig)
    ? statePayload.weeklyReportLineConfig
    : [];
  const previousCompletionRows = db.prepare(`
    SELECT id, status, progress, actual_finish, manual_start_day, planning_history
    FROM tasks WHERE project_id = ?
  `).all(resolvedProjectId);
  const previousCompletionByTaskId = new Map(previousCompletionRows.map((row) => [row.id, row]));
  const previousFacts = new Map(db.prepare(`SELECT task_id, resource_id, actual_hours, actual_daily
    FROM assignments WHERE project_id = ?`).all(resolvedProjectId)
    .map(row => [JSON.stringify([row.task_id, row.resource_id]), row]));
  const changedPositiveFactIds = new Set(assignments.filter(row => {
    const previous = previousFacts.get(JSON.stringify([row.taskId, row.resourceId]));
    return hasActualWork(row) && (!previous || previous.actual_hours !== (row.actualHours ?? null)
      || !isDeepStrictEqual(JSON.parse(previous.actual_daily || '{}'), row.actualDaily || {}));
  }).map(row => row.taskId));
  tasks = tasks.map(task => startTaskWithActual(preserveManualStartDay(task, previousCompletionByTaskId.get(task.id)), changedPositiveFactIds.has(task.id)));
  const completionEventSource = String(state?.write?.source || "state_save");
  const completionChangeId = typeof state?.write?.changeId === "string" ? state.write.changeId : null;
  const completionTimestamp = new Date().toISOString();
  const personalizedViewState = hasExplicitViewState
    ? applyCollapsePreferences(viewState, {}, { groups, tasksData: tasks })
    : viewState;
  const beforeViewMetadata = getProjectStateMetadata(resolvedProjectId, principal);
  const expectedProjectRevision = state?.write?.baseProjectRevision;
  if (
    Number.isInteger(expectedProjectRevision) &&
    expectedProjectRevision >= 0 &&
    expectedProjectRevision !== beforeViewMetadata.projectRevision
  ) {
    const error = new Error(
      `Project revision conflict. Expected ${expectedProjectRevision}, current ${beforeViewMetadata.projectRevision}.`
    );
    error.code = "PROJECT_REVISION_CONFLICT";
    throw error;
  }
  const beforeViewState = beforeViewMetadata.exists
    ? loadProjectViewState(resolvedProjectId, principal)
    : null;
  const serializedPersonalizedViewState = toJson(personalizedViewState, null);
  const shouldWritePersonalizedView =
    hasExplicitViewState && toJson(beforeViewState, null) !== serializedPersonalizedViewState;
  const nextPersonalViewRevision =
    beforeViewMetadata.viewRevision + (shouldWritePersonalizedView ? 1 : 0);

  const transaction = db.transaction(() => {
    const preservedRollbackRows = db.prepare(`
      SELECT rollback.*, history.kind
      FROM project_import_rollbacks AS rollback
      INNER JOIN project_import_history AS history
        ON history.project_id = rollback.project_id AND history.id = rollback.import_id
      WHERE rollback.project_id = ?
    `).all(resolvedProjectId);
    if (preservedRollbackRows.length > 0) {
      const existingImportHistory = loadProtectedProjectImportHistory(resolvedProjectId);
      if (
        stableStringify(normalizeImportHistoryForComparison(importHistory)) !==
        stableStringify(normalizeImportHistoryForComparison(existingImportHistory))
      ) {
        throw createImportRollbackError(
          "IMPORT_HISTORY_PROTECTED",
          "Reversible import history cannot be changed by a full project save."
        );
      }
    }
    const preservedRollbackByImportId = new Map(
      preservedRollbackRows.map((row) => [row.import_id, row])
    );

    db.prepare(`
      INSERT INTO projects (
        id,
        name,
        start_date,
        view_state,
        weekly_profile,
        weekly_report_history,
        weekly_report_line_config,
        administrative_workload_norms,
        administrative_workload_facts,
        reporting_timezone,
        planning_policy,
        saved_state_retention_enabled_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        start_date = excluded.start_date,
        weekly_profile = excluded.weekly_profile,
        weekly_report_history = excluded.weekly_report_history,
        weekly_report_line_config = excluded.weekly_report_line_config,
        administrative_workload_norms = excluded.administrative_workload_norms,
        administrative_workload_facts = excluded.administrative_workload_facts,
        reporting_timezone = excluded.reporting_timezone,
        planning_policy = excluded.planning_policy
    `).run(
      resolvedProjectId,
      projectName,
      projectStartDate,
      serializedPersonalizedViewState,
      toJson(weeklyProfile, null),
      toJson(weeklyReportHistory, []),
      toJson(weeklyReportLineConfig, []),
      toJson(administrativeWorkloadNorms, []),
      toJson(administrativeWorkloadFacts, []),
      reportingTimezone,
      toJson(planningPolicy, null),
      new Date().toISOString()
    );

    if (hasExplicitViewState) {
      const viewTimestamp = new Date().toISOString();
      db.prepare(`
        INSERT INTO project_user_views (
          project_id, principal_key, view_state, view_revision, updated_at
        ) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(project_id, principal_key) DO UPDATE SET
          view_state = excluded.view_state,
          view_revision = excluded.view_revision,
          updated_at = CASE
            WHEN project_user_views.view_state = excluded.view_state THEN project_user_views.updated_at
            ELSE excluded.updated_at
          END
      `).run(
        resolvedProjectId,
        principalKey,
        serializedPersonalizedViewState,
        nextPersonalViewRevision,
        shouldWritePersonalizedView ? viewTimestamp : beforeViewMetadata.viewUpdatedAt
      );
    }

    clearProjectData(resolvedProjectId);

    const insertGroup = db.prepare(`
      INSERT INTO groups (project_id, id, name, color, is_collapsed, order_index)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    groups.forEach((group) => {
      insertGroup.run(
        resolvedProjectId,
        group.id,
        group.name,
        group.color,
        0,
        group.order
      );
    });

    const insertRole = db.prepare(`
      INSERT INTO roles (project_id, id, name, color, sort_order)
      VALUES (?, ?, ?, ?, ?)
    `);
    roles.forEach((role, index) => {
      insertRole.run(
        resolvedProjectId,
        role.id,
        role.name,
        role.color,
        index
      );
    });

    const insertTaskType = db.prepare(`
      INSERT INTO task_types (project_id, id, name, preferred_role_ids, default_units)
      VALUES (?, ?, ?, ?, ?)
    `);
    taskTypes.forEach((type) => {
      insertTaskType.run(
        resolvedProjectId,
        type.id,
        type.name,
        toJson(type.preferredRoleIds, []),
        type.defaultUnits ?? null
      );
    });

    const insertWorkNorm = db.prepare(`
      INSERT INTO work_norms (
        project_id,
        id,
        task_type_id,
        unit_label,
        unit_count,
        unit_name,
        minutes_per_unit
      )
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    workNorms.forEach((norm) => {
      const { unitCount, unitName, unitLabel } = prepareWorkNormUnitsForSave(norm);
      insertWorkNorm.run(
        resolvedProjectId,
        norm.id,
        norm.taskTypeId,
        unitLabel,
        unitCount,
        unitName,
        norm.minutesPerUnit
      );
    });

    const insertResource = db.prepare(`
      INSERT INTO resources (
        project_id,
        id,
        first_name,
        last_name,
        nickname,
        aliases,
        telegram_tag,
        role_id,
        color,
        max_units,
        hourly_rate,
        is_active
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    resources.forEach((resource) => {
      insertResource.run(
        resolvedProjectId,
        resource.id,
        resource.firstName,
        resource.lastName,
        resource.nickname ?? null,
        toJson(Array.isArray(resource.aliases) ? resource.aliases : [], []),
        resource.telegramTag ?? null,
        resource.roleId ?? null,
        resource.color,
        resource.maxUnits,
        resource.hourlyRate ?? 0,
        resource.isActive === false ? 0 : 1
      );
    });

    const insertResourceRate = db.prepare(`
      INSERT INTO resource_rates (
        project_id,
        id,
        resource_id,
        effective_date,
        hourly_rate
      )
      VALUES (?, ?, ?, ?, ?)
    `);
    resourceRates.forEach((entry) => {
      insertResourceRate.run(
        resolvedProjectId,
        entry.id,
        entry.resourceId,
        normalizeDateString(entry.effectiveDate),
        entry.hourlyRate ?? 0
      );
    });

    const insertResourceLoad = db.prepare(`
      INSERT INTO resource_loads (
        project_id,
        id,
        resource_id,
        effective_date,
        max_units
      )
      VALUES (?, ?, ?, ?, ?)
    `);
    resourceLoads.forEach((entry) => {
      insertResourceLoad.run(
        resolvedProjectId,
        entry.id,
        entry.resourceId,
        normalizeDateString(entry.effectiveDate),
        entry.maxUnits ?? 0
      );
    });

    const insertResourcePayment = db.prepare(`
      INSERT INTO resource_payments (
        project_id,
        id,
        resource_id,
        payment_date,
        amount,
        note
      )
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    resourcePayments.forEach((payment) => {
      insertResourcePayment.run(
        resolvedProjectId,
        payment.id,
        payment.resourceId,
        normalizeDateString(payment.date),
        payment.amount ?? 0,
        payment.note ?? null
      );
    });

    const insertImportHistory = db.prepare(`
      INSERT INTO project_import_history (
        project_id, id, kind, imported_at, source_hash, source_file_name,
        preview_hours, actual_hours, preview_accrued_amount, actual_accrued_amount,
        preview_paid_amount, actual_paid_amount, applied_revision, receipt_json, receipt_summary_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    importHistory.forEach((entry) => {
      const preservedRollback = preservedRollbackByImportId.get(entry.id);
      insertImportHistory.run(
        resolvedProjectId,
        entry.id,
        entry.kind,
        normalizeImportTimestamp(entry.importedAt),
        entry.sourceHash ?? null,
        entry.sourceFileName ?? null,
        entry.previewHours ?? null,
        entry.actualHours ?? null,
        entry.previewAccruedAmount ?? null,
        entry.actualAccruedAmount ?? null,
        entry.previewPaidAmount ?? null,
        entry.actualPaidAmount ?? null,
        preservedRollback?.applied_revision ?? null,
        toJson(entry.rowReceipts ?? null, null),
        toJson(entry.receiptSummary ?? null, null)
      );
    });
    const restoreImportRollback = db.prepare(`
      INSERT INTO project_import_rollbacks (
        project_id, import_id, applied_revision, schema_version,
        manifest_json, checksum, size_bytes, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    preservedRollbackRows.forEach((row) => {
      restoreImportRollback.run(
        resolvedProjectId,
        row.import_id,
        row.applied_revision,
        row.schema_version,
        row.manifest_json,
        row.checksum,
        row.size_bytes,
        row.created_at
      );
    });

    const insertServiceExpense = db.prepare(`
      INSERT INTO service_expenses (
        project_id,
        id,
        name,
        expense_date,
        amount,
        kind,
        note
      )
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    serviceExpenses.forEach((expense) => {
      insertServiceExpense.run(
        resolvedProjectId,
        expense.id,
        expense.name,
        normalizeDateString(expense.date),
        expense.amount ?? 0,
        expense.kind || "actual",
        expense.note ?? null
      );
    });

    const insertAssignment = db.prepare(`
      INSERT INTO assignments (project_id, task_id, resource_id, units, actual_hours, actual_daily, actual_provenance)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    assignments.forEach((assignment) => {
      insertAssignment.run(
        resolvedProjectId,
        assignment.taskId,
        assignment.resourceId,
        assignment.units,
        assignment.actualHours ?? 0,
        toJson(assignment.actualDaily ?? null, null),
        toJson(assignment.actualProvenance ?? null, null)
      );
    });

    const insertCalendar = db.prepare(`
      INSERT INTO resource_calendars (
        project_id,
        resource_id,
        working_days,
        working_hours_per_day,
        exceptions
      )
      VALUES (?, ?, ?, ?, ?)
    `);
    calendars.forEach((calendar) => {
      insertCalendar.run(
        resolvedProjectId,
        calendar.resourceId,
        toJson(calendar.workingDays, []),
        calendar.workingHoursPerDay,
        toJson(calendar.exceptions, [])
      );
    });

    const insertReportingPeriod = db.prepare(`
      INSERT INTO reporting_periods (
        project_id,
        id,
        kind,
        label,
        start_date,
        end_date,
        order_index,
        parent_id
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    reportingPeriods.forEach((period) => {
      insertReportingPeriod.run(
        resolvedProjectId,
        period.id,
        period.kind,
        period.label,
        normalizeDateString(period.startDate),
        normalizeDateString(period.endDate),
        period.order ?? 0,
        period.parentId ?? null
      );
    });

    const insertEpicTemplate = db.prepare(`
      INSERT INTO epic_templates (project_id, id, name, tasks)
      VALUES (?, ?, ?, ?)
    `);
    epicTemplates.forEach((template) => {
      insertEpicTemplate.run(
        resolvedProjectId,
        template.id,
        template.name,
        toJson(template.tasks, [])
      );
    });

    const insertTask = db.prepare(`
      INSERT INTO tasks (
        project_id,
        id,
        name,
        start_date,
        duration,
        dependencies,
        status,
        group_id,
        parent_id,
        is_parent,
        is_milestone,
        is_collapsed,
        level,
        order_index,
        task_type_id,
        work_units,
        work,
        work_plan,
        planning_history,
        constraint_metadata,
        manual_start_day,
        remaining_hours,
        remaining_units,
        assigned_resources,
        constraint_type,
        constraint_date,
        progress,
        actual_start,
        actual_finish,
        break_dates,
        manual_working_dates,
        planned_daily_hours,
        segments,
        early_start,
        early_finish,
        late_start,
        late_finish,
        float,
        is_critical
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    tasks.forEach((task) => {
      const normalizedPlannedDailyHours = normalizePlannedDailyHoursPayload(task.plannedDailyHours);
      const normalizedSegments = normalizeSegmentsPayload(task);
      insertTask.run(
        resolvedProjectId,
        task.id,
        task.name,
        normalizeDateString(task.startDate),
        task.duration,
        toJson(task.dependencies, []),
        task.status,
        task.groupId,
        task.parentId ?? null,
        task.isParent ? 1 : 0,
        task.isMilestone ? 1 : 0,
        task.isParent && task.level === 0 ? 0 : task.isCollapsed ? 1 : 0,
        task.level,
        task.order,
        task.taskTypeId ?? null,
        task.workUnits ?? null,
        task.work ?? null,
        toJson(task.workPlan ?? null, null),
        toJson(task.planningHistory ?? null, null),
    toJson(task.constraintMetadata ?? null, null),
    task.manualStartDay ?? null,
        task.remainingHours ?? null,
        task.remainingUnits ?? null,
        toJson(task.assignedResources ?? [], []),
        task.constraintType ?? null,
        normalizeDateString(task.constraintDate),
        task.progress ?? 0,
        normalizeDateString(task.actualStart),
        normalizeDateString(task.actualFinish),
        toJson(task.breakDates ?? [], []),
        toJson(task.manualWorkingDates ?? [], []),
        toJson(normalizedPlannedDailyHours ?? {}, {}),
        toJson(normalizedSegments, []),
        normalizeDateString(task.earlyStart),
        normalizeDateString(task.earlyFinish),
        normalizeDateString(task.lateStart),
        normalizeDateString(task.lateFinish),
        task.float ?? null,
        task.isCritical ? 1 : 0
      );
      appendTaskCompletionTransition({
        projectId: resolvedProjectId,
        task,
        previous: previousCompletionByTaskId.get(task.id) || null,
        source: completionEventSource,
        changeId: completionChangeId,
        now: completionTimestamp,
      });
    });

  });

  transaction();
  touchProjectUpdatedAt(projectId);
  return getProjectStateMetadata(projectId, principal);
};

const PROJECT_PATCH_LOOKUP_CHUNK_SIZE = 400;

const selectProjectRowsByIds = (tableName, columns, projectId, ids) => {
  const rows = [];
  for (let index = 0; index < ids.length; index += PROJECT_PATCH_LOOKUP_CHUNK_SIZE) {
    const chunk = ids.slice(index, index + PROJECT_PATCH_LOOKUP_CHUNK_SIZE);
    const placeholders = chunk.map(() => "?").join(", ");
    rows.push(
      ...db
        .prepare(
          `SELECT id, ${columns.join(", ")} FROM ${tableName} WHERE project_id = ? AND id IN (${placeholders})`
        )
        .all(projectId, ...chunk)
    );
  }
  return rows;
};

const getPersistenceDiffIndexes = (row, columns, nextValues) => {
  if (columns.length !== nextValues.length) {
    throw new Error(
      `Persistence projection mismatch: ${columns.length} columns, ${nextValues.length} values.`
    );
  }
  const diffIndexes = [];
  columns.forEach((column, index) => {
    if (row[column] !== nextValues[index]) {
      diffIndexes.push(index);
    }
  });
  return diffIndexes;
};

const classifyCollapseEntityPatch = ({
  patch,
  tableName,
  columns,
  collapseColumnIndex,
  projectId,
  buildPersistenceValues,
  isViewEntity,
}) => {
  const emptyClassification = {
    hasEntityChanges: false,
    hasBusinessEntityChanges: false,
    hasViewEntityChanges: false,
  };
  if (!hasEntityPatchOperations(patch)) {
    return emptyClassification;
  }

  const deletes = Array.isArray(patch.delete) ? patch.delete : [];
  const upserts = Array.isArray(patch.upsert) ? patch.upsert : [];
  const classification = { ...emptyClassification };
  if (deletes.length > 0) {
    classification.hasEntityChanges = true;
    classification.hasBusinessEntityChanges = true;
  }
  const deletedIds = new Set(
    deletes.filter((id) => typeof id === "string" && id.length > 0)
  );

  const finalUpsertsById = new Map();
  upserts.forEach((entity) => {
    if (!isPlainObject(entity) || typeof entity.id !== "string" || entity.id.length === 0) {
      classification.hasEntityChanges = true;
      classification.hasBusinessEntityChanges = true;
      return;
    }
    finalUpsertsById.set(entity.id, entity);
  });

  const ids = Array.from(finalUpsertsById.keys());
  const rowsById = new Map(
    selectProjectRowsByIds(tableName, columns, projectId, ids).map((row) => [row.id, row])
  );
  finalUpsertsById.forEach((entity, id) => {
    if (deletedIds.has(id)) {
      classification.hasEntityChanges = true;
      classification.hasBusinessEntityChanges = true;
      return;
    }

    const row = rowsById.get(id);
    if (!row) {
      classification.hasEntityChanges = true;
      classification.hasBusinessEntityChanges = true;
      return;
    }

    const nextValues = buildPersistenceValues(preserveManualStartDay(entity, row));
    if (collapseColumnIndex < 0 || collapseColumnIndex >= columns.length) {
      throw new Error("Persistence projection is missing the collapse column.");
    }
    const diffIndexes = getPersistenceDiffIndexes(row, columns, nextValues);
    if (diffIndexes.length === 0) {
      return;
    }

    classification.hasEntityChanges = true;
    const collapseChanged = diffIndexes.includes(collapseColumnIndex);
    const businessFieldChanged = diffIndexes.some((index) => index !== collapseColumnIndex);
    const viewEntity = isViewEntity(row, entity);
    if (collapseChanged && viewEntity) {
      classification.hasViewEntityChanges = true;
    }
    if (businessFieldChanged || (collapseChanged && !viewEntity)) {
      classification.hasBusinessEntityChanges = true;
    }
  });

  return classification;
};

const classifyProjectPatchOperations = (changes, projectId) => {
  const classification = {
    hasEntityChanges: false,
    hasBusinessEntityChanges: false,
    hasViewEntityChanges: false,
  };
  if (!isPlainObject(changes)) {
    return classification;
  }

  Object.entries(changes).forEach(([key, patch]) => {
    if (!hasEntityPatchOperations(patch)) {
      return;
    }

    let patchClassification;
    if (key === "groups") {
      patchClassification = classifyCollapseEntityPatch({
        patch,
        tableName: "groups",
        columns: GROUP_PERSISTENCE_COLUMNS,
        collapseColumnIndex: GROUP_COLLAPSE_COLUMN_INDEX,
        projectId,
        buildPersistenceValues: buildGroupPersistenceValues,
        isViewEntity: (_row, group) => typeof group.isCollapsed === "boolean",
      });
    } else if (key === "tasks") {
      patchClassification = classifyCollapseEntityPatch({
        patch,
        tableName: "tasks",
        columns: TASK_PERSISTENCE_COLUMNS,
        collapseColumnIndex: TASK_COLLAPSE_COLUMN_INDEX,
        projectId,
        buildPersistenceValues: buildTaskPersistenceValues,
        isViewEntity: (row, task) =>
          typeof task.isCollapsed === "boolean" &&
          task.isParent === true &&
          task.level === 0 &&
          row.is_parent === 1 &&
          row.level === 0,
      });
    } else {
      patchClassification = {
        hasEntityChanges: true,
        hasBusinessEntityChanges: true,
        hasViewEntityChanges: false,
      };
    }

    classification.hasEntityChanges ||= patchClassification.hasEntityChanges;
    classification.hasBusinessEntityChanges ||= patchClassification.hasBusinessEntityChanges;
    classification.hasViewEntityChanges ||= patchClassification.hasViewEntityChanges;
  });

  return classification;
};

const normalizeViewIdSet = (value) =>
  new Set(
    (Array.isArray(value) ? value : [])
      .filter((item) => typeof item === "string")
      .map((item) => item.trim())
      .filter(Boolean)
  );

const applyCollapsePreferences = (viewState, changes, snapshot = null) => {
  const nextViewState = isPlainObject(viewState) ? { ...viewState } : {};
  const hadGroupPreference = Object.prototype.hasOwnProperty.call(
    nextViewState,
    "collapsedGroupIds"
  );
  const hadTaskPreference = Object.prototype.hasOwnProperty.call(
    nextViewState,
    "collapsedTopLevelEpicIds"
  );
  const collapsedGroupIds = normalizeViewIdSet(nextViewState.collapsedGroupIds);
  const collapsedTopLevelEpicIds = normalizeViewIdSet(nextViewState.collapsedTopLevelEpicIds);

  const groups = Array.isArray(snapshot?.groups)
    ? snapshot.groups
    : Array.isArray(changes?.groups?.upsert)
      ? changes.groups.upsert
      : [];
  const tasks = Array.isArray(snapshot?.tasksData)
    ? snapshot.tasksData
    : Array.isArray(changes?.tasks?.upsert)
      ? changes.tasks.upsert
      : [];

  if (snapshot && !hadGroupPreference) {
    collapsedGroupIds.clear();
  }
  if (snapshot && !hadTaskPreference) {
    collapsedTopLevelEpicIds.clear();
  }

  groups.forEach((group) => {
    if (snapshot && hadGroupPreference) return;
    if (!group || typeof group.id !== "string" || typeof group.isCollapsed !== "boolean") return;
    if (group.isCollapsed) collapsedGroupIds.add(group.id);
    else collapsedGroupIds.delete(group.id);
  });
  tasks.forEach((task) => {
    if (snapshot && hadTaskPreference) return;
    if (task && typeof task.id === "string" && (task.isParent !== true || task.level !== 0)) {
      collapsedTopLevelEpicIds.delete(task.id);
      return;
    }
    if (
      !task ||
      typeof task.id !== "string" ||
      typeof task.isCollapsed !== "boolean" ||
      task.isParent !== true ||
      task.level !== 0
    ) {
      return;
    }
    if (task.isCollapsed) collapsedTopLevelEpicIds.add(task.id);
    else collapsedTopLevelEpicIds.delete(task.id);
  });

  (Array.isArray(changes?.groups?.delete) ? changes.groups.delete : []).forEach((id) => {
    if (typeof id === "string") collapsedGroupIds.delete(id);
  });
  (Array.isArray(changes?.tasks?.delete) ? changes.tasks.delete : []).forEach((id) => {
    if (typeof id === "string") collapsedTopLevelEpicIds.delete(id);
  });

  if (hadGroupPreference || collapsedGroupIds.size > 0) {
    nextViewState.collapsedGroupIds = Array.from(collapsedGroupIds).sort();
  }
  if (hadTaskPreference || collapsedTopLevelEpicIds.size > 0) {
    nextViewState.collapsedTopLevelEpicIds = Array.from(collapsedTopLevelEpicIds).sort();
  }
  return nextViewState;
};

const applyLegacyCollapseFallback = (projectId, viewState) => {
  const nextViewState = isPlainObject(viewState) ? { ...viewState } : {};
  if (!Object.prototype.hasOwnProperty.call(nextViewState, "collapsedGroupIds")) {
    nextViewState.collapsedGroupIds = db
      .prepare("SELECT id FROM groups WHERE project_id = ? AND is_collapsed = 1 ORDER BY id")
      .all(projectId)
      .map((row) => row.id);
  }
  if (!Object.prototype.hasOwnProperty.call(nextViewState, "collapsedTopLevelEpicIds")) {
    nextViewState.collapsedTopLevelEpicIds = db
      .prepare(
        `SELECT id FROM tasks
         WHERE project_id = ? AND is_parent = 1 AND level = 0 AND is_collapsed = 1
         ORDER BY id`
      )
      .all(projectId)
      .map((row) => row.id);
  }
  return nextViewState;
};

const reconcileOtherProjectUserCollapsePreferences = (
  projectId,
  excludedPrincipalKey,
  timestamp
) => {
  const validGroupIds = new Set(
    db.prepare("SELECT id FROM groups WHERE project_id = ?").all(projectId).map((row) => row.id)
  );
  const validTopLevelEpicIds = new Set(
    db
      .prepare(
        `SELECT id FROM tasks
         WHERE project_id = ? AND is_parent = 1 AND level = 0`
      )
      .all(projectId)
      .map((row) => row.id)
  );
  const reconcileViewState = (viewState) => {
    if (!isPlainObject(viewState)) return viewState;
    const nextViewState = { ...viewState };
    let changed = false;
    if (Array.isArray(viewState.collapsedGroupIds)) {
      const nextIds = Array.from(normalizeViewIdSet(viewState.collapsedGroupIds))
        .filter((id) => validGroupIds.has(id))
        .sort();
      changed ||= toJson(nextIds, []) !== toJson(viewState.collapsedGroupIds, []);
      nextViewState.collapsedGroupIds = nextIds;
    }
    if (Array.isArray(viewState.collapsedTopLevelEpicIds)) {
      const nextIds = Array.from(normalizeViewIdSet(viewState.collapsedTopLevelEpicIds))
        .filter((id) => validTopLevelEpicIds.has(id))
        .sort();
      changed ||= toJson(nextIds, []) !== toJson(viewState.collapsedTopLevelEpicIds, []);
      nextViewState.collapsedTopLevelEpicIds = nextIds;
    }
    return changed ? nextViewState : viewState;
  };

  const rows = db
    .prepare(
      `SELECT principal_key, view_state
       FROM project_user_views
       WHERE project_id = ? AND principal_key <> ?`
    )
    .all(projectId, excludedPrincipalKey);
  const updateUserView = db.prepare(
    `UPDATE project_user_views
     SET view_state = ?, view_revision = view_revision + 1, updated_at = ?
     WHERE project_id = ? AND principal_key = ?`
  );
  rows.forEach((row) => {
    const currentViewState = parseCriticalJsonField(row.view_state, null, {
      table: "project_user_views",
      field: "view_state",
      projectId,
      rowId: `${projectId}:${row.principal_key}`,
    });
    const nextViewState = reconcileViewState(currentViewState);
    if (nextViewState !== currentViewState) {
      updateUserView.run(toJson(nextViewState, null), timestamp, projectId, row.principal_key);
    }
  });

  const legacyRow = db.prepare("SELECT view_state FROM projects WHERE id = ?").get(projectId);
  if (legacyRow) {
    const currentLegacyViewState = parseCriticalJsonField(legacyRow.view_state, null, {
      table: "projects",
      field: "view_state",
      projectId,
      rowId: projectId,
    });
    const nextLegacyViewState = reconcileViewState(currentLegacyViewState);
    if (nextLegacyViewState !== currentLegacyViewState) {
      db.prepare(
        `UPDATE projects
         SET view_state = ?, view_revision = view_revision + 1, view_updated_at = ?
         WHERE id = ?`
      ).run(toJson(nextLegacyViewState, null), timestamp, projectId);
    }
  }
};

const applyProjectChanges = (payload, projectId, principal) => {
  if (!payload || typeof payload !== "object") {
    throw new Error("Invalid changes payload.");
  }
  assertProjectWritable(projectId);
  const { project, write } = payload;
  const requestedChanges = payload.changes;
  const importOperation = isPlainObject(payload.importOperation) ? payload.importOperation : null;
  const resourceOperation = isPlainObject(payload.resourceOperation) ? payload.resourceOperation : null;
  let changes = requestedChanges;
  if (!project || typeof project !== "object") {
    throw new Error("Missing project payload.");
  }
  if (!requestedChanges || typeof requestedChanges !== "object") {
    throw new Error("Missing changes payload.");
  }

  const resolvedProjectId = resolveProjectId(projectId);
  const principalKey = normalizeProjectViewPrincipal(principal);
  const changeId = typeof write?.changeId === "string" ? write.changeId.trim() : "";
  if (changeId.length > 128) {
    throw new Error("Invalid change id.");
  }
  if (changeId) {
    const receipt = db
      .prepare(
        `SELECT business_revision, view_revision, applied
         FROM project_write_receipts
         WHERE project_id = ? AND principal_key = ? AND change_id = ?`
      )
      .get(resolvedProjectId, principalKey, changeId);
    if (receipt) {
      return {
        ok: true,
        changeId,
        applied: Boolean(receipt.applied),
        projectRevision: Number(receipt.business_revision),
        viewRevision: Number(receipt.view_revision),
        replayed: true,
      };
    }
  }
  let projectName = String(project.name || "Untitled project");
  let projectStartDate = normalizeDateString(project.startDate);
  const existingProjectRow = db
    .prepare(
      `SELECT name, start_date, view_state, weekly_profile, weekly_report_history,
              weekly_report_line_config, administrative_workload_norms, administrative_workload_facts,
              reporting_timezone, planning_policy, business_revision, view_revision
       FROM projects WHERE id = ?`
    )
    .get(resolvedProjectId);
  const currentPlanningPolicy = existingProjectRow
    ? normalizeProjectPlanningPolicy(parseCriticalJsonField(existingProjectRow.planning_policy, null, {
        table: "projects",
        field: "planning_policy",
        projectId: resolvedProjectId,
        rowId: resolvedProjectId,
      }))
    : normalizeProjectPlanningPolicy(null);
  const planningPolicy = Object.prototype.hasOwnProperty.call(project, "planningPolicy")
    ? normalizeProjectPlanningPolicy(project.planningPolicy)
    : currentPlanningPolicy;
  const currentPlanningPolicyJson = toJson(currentPlanningPolicy, null);
  const planningPolicyJson = toJson(planningPolicy, null);
  const existingUserViewRow = existingProjectRow
    ? getProjectUserViewRow(resolvedProjectId, principal)
    : null;
  const currentProjectRevision = Number(existingProjectRow?.business_revision ?? 0);
  if (
    (importOperation || resourceOperation) && Number.isInteger(write?.baseProjectRevision)
    && write.baseProjectRevision >= 0 && write.baseProjectRevision !== currentProjectRevision
  ) {
    throw createImportRollbackError("PROJECT_REVISION_CONFLICT", "Project changed after the guarded operation preview.");
  }
  const operationTimestamp = new Date().toISOString();
  let pendingImportApply = null;
  let pendingImportRollback = null;

  if ((importOperation || resourceOperation) && existingProjectRow) {
    const requestedReportingTimezone = Object.prototype.hasOwnProperty.call(project, "reportingTimezone")
      ? normalizeProjectReportingTimezone(project.reportingTimezone)
      : existingProjectRow.reporting_timezone;
    if (
      projectName !== existingProjectRow.name ||
      !areProjectStartDatesEquivalent(projectStartDate, existingProjectRow.start_date) ||
      requestedReportingTimezone !== existingProjectRow.reporting_timezone ||
      planningPolicyJson !== currentPlanningPolicyJson
    ) {
      throw createImportRollbackError(
        resourceOperation ? "RESOURCE_OPERATION_INVALID" : "IMPORT_OPERATION_INVALID",
        "Guarded resource/import operations cannot change project metadata."
      );
    }
    projectName = existingProjectRow.name;
    projectStartDate = existingProjectRow.start_date;
  }

  if (
    (importOperation || resourceOperation) &&
    (!Number.isInteger(write?.baseProjectRevision) || Number(write.baseProjectRevision) < 0)
  ) {
    throw createImportRollbackError(
      resourceOperation ? "RESOURCE_OPERATION_INVALID" : "IMPORT_OPERATION_INVALID",
      "Guarded resource/import operations require a project revision."
    );
  }

  if (resourceOperation) {
    if (importOperation || Object.values(requestedChanges).some(hasEntityPatchOperations)) {
      const error = new Error("Resource operations cannot be combined with other project changes.");
      error.code = "RESOURCE_OPERATION_INVALID";
      throw error;
    }
    const currentState = loadProjectState(resolvedProjectId);
    const plan = currentState ? buildResourceOperationPlan(currentState, resourceOperation) : null;
    if (!plan?.canApply) {
      const error = new Error(
        plan?.code === "RESOURCE_DELETE_BLOCKED"
          ? "Resource deletion is blocked by linked project data."
          : plan?.code === "RESOURCE_MERGE_BLOCKED"
            ? "Resource merge is blocked by unresolved conflicts."
            : "Invalid resource operation."
      );
      error.code = plan?.code || "RESOURCE_OPERATION_INVALID";
      error.details = plan ? { ...plan, changes: undefined } : undefined;
      throw error;
    }
    changes = plan.changes;
  }

  if (!importOperation && hasEntityPatchOperations(requestedChanges.importHistory)) {
    throw createImportRollbackError(
      "IMPORT_HISTORY_PROTECTED",
      "Import history can only be changed through an import transaction."
    );
  }

  if (importOperation?.type === "apply") {
    const entry = importOperation.entry;
    if (
      !isPlainObject(entry) ||
      typeof entry.id !== "string" ||
      entry.id.trim().length === 0 ||
      entry.kind !== importOperation.kind
    ) {
      throw createImportRollbackError("IMPORT_OPERATION_INVALID", "Invalid import history entry.");
    }
    if (hasEntityPatchOperations(requestedChanges.importHistory)) {
      throw createImportRollbackError(
        "IMPORT_OPERATION_INVALID",
        "Import history is managed by the import transaction."
      );
    }
    const existingEntry = db.prepare(
      "SELECT id FROM project_import_history WHERE project_id = ? AND id = ?"
    ).get(resolvedProjectId, entry.id.trim());
    if (existingEntry) {
      throw createImportRollbackError("IMPORT_OPERATION_INVALID", "Import id already exists.");
    }
    assertImportChangesAllowed(importOperation.kind, requestedChanges);
    const beforeState = loadProjectState(resolvedProjectId);
    if (!beforeState) {
      throw createImportRollbackError("IMPORT_OPERATION_INVALID", "Project state is unavailable.");
    }
    const serverEntry = {
      ...entry,
      id: entry.id.trim(),
      kind: importOperation.kind,
      importedAt: operationTimestamp,
      appliedRevision: currentProjectRevision + 1,
      rowReceipts: Array.isArray(importOperation.rowReceipts)
        ? importOperation.rowReceipts
        : entry.rowReceipts,
    };
    changes = {
      ...requestedChanges,
      importHistory: { upsert: [serverEntry] },
    };
    pendingImportApply = {
      beforeState,
      entry: serverEntry,
      kind: importOperation.kind,
      changes: requestedChanges,
    };
  } else if (importOperation?.type === "rollback") {
    const importId = typeof importOperation.importId === "string"
      ? importOperation.importId.trim()
      : "";
    if (!importId || Object.values(requestedChanges).some(hasEntityPatchOperations)) {
      throw createImportRollbackError("IMPORT_OPERATION_INVALID", "Invalid import rollback request.");
    }
    const latestEntry = db.prepare(
      `SELECT id, kind, applied_revision
       FROM project_import_history
       WHERE project_id = ?
       ORDER BY (applied_revision IS NOT NULL) DESC,
                applied_revision DESC,
                imported_at DESC,
                id DESC
       LIMIT 1`
    ).get(resolvedProjectId);
    if (!latestEntry || latestEntry.id !== importId) {
      throw createImportRollbackError(
        "IMPORT_NOT_LATEST",
        "Only the latest project import can be rolled back."
      );
    }
    const rollbackRow = db.prepare(
      `SELECT manifest_json, checksum, schema_version, applied_revision, size_bytes
       FROM project_import_rollbacks
       WHERE project_id = ? AND import_id = ?`
    ).get(resolvedProjectId, importId);
    if (!rollbackRow) {
      throw createImportRollbackError(
        "IMPORT_ROLLBACK_UNAVAILABLE",
        "Rollback data is not available for this import."
      );
    }
    if (Number(rollbackRow.applied_revision) !== Number(latestEntry.applied_revision)) {
      throw createImportRollbackError("IMPORT_ROLLBACK_CORRUPT", "Import rollback order is invalid.");
    }
    if (
      Number(rollbackRow.schema_version) !== IMPORT_ROLLBACK_SCHEMA_VERSION ||
      Number(rollbackRow.size_bytes) !== Buffer.byteLength(rollbackRow.manifest_json)
    ) {
      throw createImportRollbackError("IMPORT_ROLLBACK_CORRUPT", "Import rollback metadata is invalid.");
    }
    const manifest = parseAndVerifyImportRollbackManifest(
      rollbackRow.manifest_json,
      rollbackRow.checksum
    );
    if (manifest.kind !== latestEntry.kind) {
      throw createImportRollbackError("IMPORT_ROLLBACK_CORRUPT", "Import rollback kind mismatch.");
    }
    const currentState = loadProjectState(resolvedProjectId);
    if (!currentState) {
      throw createImportRollbackError("IMPORT_ROLLBACK_UNAVAILABLE", "Project state is unavailable.");
    }
    changes = {
      ...buildImportRollbackChanges({ currentState, manifest }),
      importHistory: { delete: [importId] },
    };
    pendingImportRollback = { importId };
    if (existingProjectRow) {
      projectName = existingProjectRow.name;
      projectStartDate = existingProjectRow.start_date;
    }
  } else if (importOperation) {
    throw createImportRollbackError("IMPORT_OPERATION_INVALID", "Unsupported import operation.");
  }
  assertAssignmentActualProvenanceUnique(changes.assignments?.upsert);
  assertAssignmentActualFactContract(resolvedProjectId, changes.assignments || {});
  if (hasEntityPatchOperations(changes.resourceRates)) {
    const resourceRatesPatch = prepareProjectResourceRatePatch(resolvedProjectId, changes.resourceRates);
    changes = { ...changes, resourceRates: resourceRatesPatch };
    if (pendingImportApply) {
      pendingImportApply.changes = { ...pendingImportApply.changes, resourceRates: resourceRatesPatch };
    }
  }
  const reportingTimezone = normalizeProjectReportingTimezone(
    project.reportingTimezone ?? existingProjectRow?.reporting_timezone
  );

  const currentViewStateRow = existingUserViewRow ?? existingProjectRow;
  const parsedCurrentViewState = currentViewStateRow
    ? parseCriticalJsonField(currentViewStateRow.view_state, null, {
        table: existingUserViewRow ? "project_user_views" : "projects",
        field: "view_state",
        projectId: resolvedProjectId,
        rowId: existingUserViewRow ? `${resolvedProjectId}:${principalKey}` : resolvedProjectId,
      })
    : null;
  const currentViewState = existingUserViewRow
    ? parsedCurrentViewState
    : applyLegacyCollapseFallback(resolvedProjectId, parsedCurrentViewState);

  if (
    (importOperation || resourceOperation) &&
    Object.prototype.hasOwnProperty.call(project, "viewState") &&
    toJson(project.viewState ?? null, null) !== toJson(currentViewState, null)
  ) {
    throw createImportRollbackError(
      resourceOperation ? "RESOURCE_OPERATION_INVALID" : "IMPORT_OPERATION_INVALID",
      "Guarded resource/import operations cannot change project view state."
    );
  }

  const currentWeeklyProfile = existingProjectRow
    ? parseCriticalJsonField(existingProjectRow.weekly_profile, null, {
        table: "projects",
        field: "weekly_profile",
        projectId: resolvedProjectId,
        rowId: resolvedProjectId,
      })
    : null;
  const currentWeeklyReportHistory = existingProjectRow
    ? parseCriticalJsonField(existingProjectRow.weekly_report_history, [], {
        table: "projects",
        field: "weekly_report_history",
        projectId: resolvedProjectId,
        rowId: resolvedProjectId,
      })
    : [];
  const currentWeeklyReportLineConfig = existingProjectRow
    ? parseCriticalJsonField(existingProjectRow.weekly_report_line_config, [], {
        table: "projects",
        field: "weekly_report_line_config",
        projectId: resolvedProjectId,
        rowId: resolvedProjectId,
      })
    : [];
  const currentAdministrativeWorkloadNorms = existingProjectRow
    ? parseCriticalJsonField(existingProjectRow.administrative_workload_norms, [], {
        table: "projects",
        field: "administrative_workload_norms",
        projectId: resolvedProjectId,
        rowId: resolvedProjectId,
      })
    : [];
  const currentAdministrativeWorkloadFacts = existingProjectRow
    ? parseCriticalJsonField(existingProjectRow.administrative_workload_facts, [], {
        table: "projects",
        field: "administrative_workload_facts",
        projectId: resolvedProjectId,
        rowId: resolvedProjectId,
      })
    : [];

  const weeklyProfilePatch = changes.weeklyProfile || {};
  let nextWeeklyProfile = currentWeeklyProfile;
  (Array.isArray(weeklyProfilePatch.delete) ? weeklyProfilePatch.delete : []).forEach((id) => {
    if (nextWeeklyProfile && nextWeeklyProfile.id === id) {
      nextWeeklyProfile = null;
    }
  });
  (Array.isArray(weeklyProfilePatch.upsert) ? weeklyProfilePatch.upsert : []).forEach((profileItem) => {
    nextWeeklyProfile = profileItem;
  });

  const nextWeeklyReportHistory = applyEntityPatchToList(
    currentWeeklyReportHistory,
    changes.weeklyReportHistory,
    (item) => item.id
  );
  const nextWeeklyReportLineConfig = applyEntityPatchToList(
    currentWeeklyReportLineConfig,
    changes.weeklyReportLineConfig,
    (item) => item.id
  );
  const nextAdministrativeWorkloadNorms = applyEntityPatchToList(
    currentAdministrativeWorkloadNorms,
    changes.administrativeWorkloadNorms,
    (item) => item.id
  );
  const nextAdministrativeWorkloadFacts = applyEntityPatchToList(
    currentAdministrativeWorkloadFacts,
    changes.administrativeWorkloadFacts,
    (item) => item.id
  );

  const entityChangeClassification = classifyProjectPatchOperations(changes, resolvedProjectId);
  const requestedViewState =
    Object.prototype.hasOwnProperty.call(project, "viewState") && isPlainObject(project.viewState)
      ? project.viewState
      : project.viewState === null
        ? null
        : currentViewState;
  const requestedViewStateWithCollapseFallback = isPlainObject(requestedViewState)
    ? {
        ...requestedViewState,
        ...(!Object.prototype.hasOwnProperty.call(requestedViewState, "collapsedGroupIds") &&
        isPlainObject(currentViewState) &&
        Object.prototype.hasOwnProperty.call(currentViewState, "collapsedGroupIds")
          ? { collapsedGroupIds: currentViewState.collapsedGroupIds }
          : {}),
        ...(!Object.prototype.hasOwnProperty.call(requestedViewState, "collapsedTopLevelEpicIds") &&
        isPlainObject(currentViewState) &&
        Object.prototype.hasOwnProperty.call(currentViewState, "collapsedTopLevelEpicIds")
          ? { collapsedTopLevelEpicIds: currentViewState.collapsedTopLevelEpicIds }
          : {}),
      }
    : requestedViewState;
  const nextViewState = pendingImportRollback
    ? currentViewState
    : applyCollapsePreferences(requestedViewStateWithCollapseFallback, changes);
  const serializedCurrentViewState = toJson(currentViewState, null);
  const serializedNextViewState = toJson(nextViewState, null);
  const hasViewChanges =
    !existingProjectRow ||
    serializedCurrentViewState !== serializedNextViewState;
  const hasBusinessMetaChanges =
    !existingProjectRow ||
    existingProjectRow.name !== projectName ||
    !areProjectStartDatesEquivalent(existingProjectRow.start_date, projectStartDate) ||
    existingProjectRow.weekly_profile !== toJson(nextWeeklyProfile, null) ||
    existingProjectRow.weekly_report_history !== toJson(nextWeeklyReportHistory, []) ||
    existingProjectRow.weekly_report_line_config !== toJson(nextWeeklyReportLineConfig, []) ||
    existingProjectRow.administrative_workload_norms !== toJson(nextAdministrativeWorkloadNorms, []) ||
    existingProjectRow.administrative_workload_facts !== toJson(nextAdministrativeWorkloadFacts, []) ||
    existingProjectRow.reporting_timezone !== reportingTimezone ||
    currentPlanningPolicyJson !== planningPolicyJson;
  const hasBusinessChanges =
    entityChangeClassification.hasBusinessEntityChanges || hasBusinessMetaChanges;
  const hasBusinessIntent = write?.businessTouched === true
    || hasEntityPatchOperations(requestedChanges.resourceRates);
  const currentViewRevision = Number(
    existingUserViewRow?.view_revision ?? existingProjectRow?.view_revision ?? 0
  );
  const expectedProjectRevision = Number(write?.baseProjectRevision);

  if (
    (hasBusinessChanges || hasBusinessIntent) &&
    Number.isInteger(expectedProjectRevision) &&
    expectedProjectRevision >= 0 &&
    expectedProjectRevision !== currentProjectRevision
  ) {
    const error = new Error(
      `Project revision conflict. Expected ${expectedProjectRevision}, current ${currentProjectRevision}.`
    );
    error.code = "PROJECT_REVISION_CONFLICT";
    throw error;
  }
  const isNoOpProjectPatch =
    existingProjectRow &&
    !entityChangeClassification.hasBusinessEntityChanges &&
    existingProjectRow.name === projectName &&
    areProjectStartDatesEquivalent(existingProjectRow.start_date, projectStartDate) &&
    !hasViewChanges &&
    existingProjectRow.weekly_profile === toJson(nextWeeklyProfile, null) &&
    existingProjectRow.weekly_report_history === toJson(nextWeeklyReportHistory, []) &&
    existingProjectRow.weekly_report_line_config === toJson(nextWeeklyReportLineConfig, []) &&
    existingProjectRow.administrative_workload_norms === toJson(nextAdministrativeWorkloadNorms, []) &&
    existingProjectRow.administrative_workload_facts === toJson(nextAdministrativeWorkloadFacts, []) &&
    existingProjectRow.reporting_timezone === reportingTimezone &&
    currentPlanningPolicyJson === planningPolicyJson;

  if (isNoOpProjectPatch) {
    const ack = {
      ok: true,
      changeId,
      applied: false,
      projectRevision: currentProjectRevision,
      viewRevision: currentViewRevision,
      replayed: false,
    };
    if (changeId) {
      db.prepare(
        `INSERT INTO project_write_receipts (
          project_id, principal_key, change_id, business_revision, view_revision, applied, created_at
        ) VALUES (?, ?, ?, ?, ?, 0, ?)`
      ).run(
        resolvedProjectId,
        principalKey,
        changeId,
        ack.projectRevision,
        ack.viewRevision,
        new Date().toISOString()
      );
    }
    return ack;
  }

  const nextProjectRevision = currentProjectRevision + (hasBusinessChanges ? 1 : 0);
  const nextViewRevision = currentViewRevision + (hasViewChanges ? 1 : 0);
  const writeTimestamp = operationTimestamp;

  const transaction = db.transaction(() => {
    db.prepare(`
      INSERT INTO projects (
        id,
        name,
        start_date,
        view_state,
        weekly_profile,
        weekly_report_history,
        weekly_report_line_config,
        administrative_workload_norms,
        administrative_workload_facts,
        reporting_timezone,
        planning_policy,
        saved_state_retention_enabled_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        start_date = excluded.start_date,
        weekly_profile = excluded.weekly_profile,
        weekly_report_history = excluded.weekly_report_history,
        weekly_report_line_config = excluded.weekly_report_line_config,
        administrative_workload_norms = excluded.administrative_workload_norms,
        administrative_workload_facts = excluded.administrative_workload_facts,
        reporting_timezone = excluded.reporting_timezone,
        planning_policy = excluded.planning_policy
    `).run(
      resolvedProjectId,
      projectName,
      projectStartDate,
      toJson(nextViewState, null),
      toJson(nextWeeklyProfile, null),
      toJson(nextWeeklyReportHistory, []),
      toJson(nextWeeklyReportLineConfig, []),
      toJson(nextAdministrativeWorkloadNorms, []),
      toJson(nextAdministrativeWorkloadFacts, []),
      reportingTimezone,
      planningPolicyJson,
      writeTimestamp
    );

    if (hasViewChanges) {
      db.prepare(`
        INSERT INTO project_user_views (
          project_id, principal_key, view_state, view_revision, updated_at
        ) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(project_id, principal_key) DO UPDATE SET
          view_state = excluded.view_state,
          view_revision = excluded.view_revision,
          updated_at = excluded.updated_at
      `).run(
        resolvedProjectId,
        principalKey,
        serializedNextViewState,
        nextViewRevision,
        writeTimestamp
      );
    }

    const groupsPatch = changes.groups || {};
    const deleteGroup = db.prepare("DELETE FROM groups WHERE project_id = ? AND id = ?");
    const upsertGroup = db.prepare(`
      INSERT INTO groups (project_id, id, name, color, is_collapsed, order_index)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(project_id, id) DO UPDATE SET
        name = excluded.name,
        color = excluded.color,
        order_index = excluded.order_index
    `);
    (Array.isArray(groupsPatch.delete) ? groupsPatch.delete : []).forEach((id) => {
      deleteGroup.run(resolvedProjectId, id);
    });
    (Array.isArray(groupsPatch.upsert) ? groupsPatch.upsert : []).forEach((group) => {
      const persistenceValues = buildGroupPersistenceValues(group);
      persistenceValues[GROUP_COLLAPSE_COLUMN_INDEX] = 0;
      upsertGroup.run(
        resolvedProjectId,
        group.id,
        ...persistenceValues
      );
    });

    const rolesPatch = changes.roles || {};
    const deleteRole = db.prepare("DELETE FROM roles WHERE project_id = ? AND id = ?");
    const upsertRole = db.prepare(`
      INSERT INTO roles (project_id, id, name, color, sort_order)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(project_id, id) DO UPDATE SET
        name = excluded.name,
        color = excluded.color,
        sort_order = excluded.sort_order
    `);
    (Array.isArray(rolesPatch.delete) ? rolesPatch.delete : []).forEach((id) => {
      deleteRole.run(resolvedProjectId, id);
    });
    (Array.isArray(rolesPatch.upsert) ? rolesPatch.upsert : []).forEach((role) => {
      upsertRole.run(
        resolvedProjectId,
        role.id,
        role.name,
        role.color,
        role.sortOrder ?? 0
      );
    });

    const taskTypesPatch = changes.taskTypes || {};
    const deleteTaskType = db.prepare("DELETE FROM task_types WHERE project_id = ? AND id = ?");
    const upsertTaskType = db.prepare(`
      INSERT INTO task_types (project_id, id, name, preferred_role_ids, default_units)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(project_id, id) DO UPDATE SET
        name = excluded.name,
        preferred_role_ids = excluded.preferred_role_ids,
        default_units = excluded.default_units
    `);
    (Array.isArray(taskTypesPatch.delete) ? taskTypesPatch.delete : []).forEach((id) => {
      deleteTaskType.run(resolvedProjectId, id);
    });
    (Array.isArray(taskTypesPatch.upsert) ? taskTypesPatch.upsert : []).forEach((type) => {
      upsertTaskType.run(
        resolvedProjectId,
        type.id,
        type.name,
        toJson(type.preferredRoleIds, []),
        type.defaultUnits ?? null
      );
    });

    const workNormsPatch = changes.workNorms || {};
    const deleteWorkNorm = db.prepare("DELETE FROM work_norms WHERE project_id = ? AND id = ?");
    const upsertWorkNorm = db.prepare(`
      INSERT INTO work_norms (project_id, id, task_type_id, unit_label, unit_count, unit_name, minutes_per_unit)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(project_id, id) DO UPDATE SET
        task_type_id = excluded.task_type_id,
        unit_label = excluded.unit_label,
        unit_count = excluded.unit_count,
        unit_name = excluded.unit_name,
        minutes_per_unit = excluded.minutes_per_unit
    `);
    (Array.isArray(workNormsPatch.delete) ? workNormsPatch.delete : []).forEach((id) => {
      deleteWorkNorm.run(resolvedProjectId, id);
    });
    (Array.isArray(workNormsPatch.upsert) ? workNormsPatch.upsert : []).forEach((norm) => {
      const { unitCount, unitName, unitLabel } = prepareWorkNormUnitsForSave(norm);
      upsertWorkNorm.run(
        resolvedProjectId,
        norm.id,
        norm.taskTypeId,
        unitLabel,
        unitCount,
        unitName,
        norm.minutesPerUnit
      );
    });

    const resourcesPatch = changes.resources || {};
    const deleteResource = db.prepare("DELETE FROM resources WHERE project_id = ? AND id = ?");
    const upsertResource = db.prepare(`
      INSERT INTO resources (
        project_id,
        id,
        first_name,
        last_name,
        nickname,
        aliases,
        telegram_tag,
        role_id,
        color,
        max_units,
        hourly_rate,
        is_active
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(project_id, id) DO UPDATE SET
        first_name = excluded.first_name,
        last_name = excluded.last_name,
        nickname = excluded.nickname,
        aliases = excluded.aliases,
        telegram_tag = excluded.telegram_tag,
        role_id = excluded.role_id,
        color = excluded.color,
        max_units = excluded.max_units,
        hourly_rate = excluded.hourly_rate,
        is_active = excluded.is_active
    `);
    (Array.isArray(resourcesPatch.delete) ? resourcesPatch.delete : []).forEach((id) => {
      deleteResource.run(resolvedProjectId, id);
    });
    (Array.isArray(resourcesPatch.upsert) ? resourcesPatch.upsert : []).forEach((resource) => {
      upsertResource.run(
        resolvedProjectId,
        resource.id,
        resource.firstName,
        resource.lastName,
        resource.nickname ?? null,
        toJson(Array.isArray(resource.aliases) ? resource.aliases : [], []),
        resource.telegramTag ?? null,
        resource.roleId ?? null,
        resource.color,
        resource.maxUnits,
        resource.hourlyRate ?? 0,
        resource.isActive === false ? 0 : 1
      );
    });

    const resourceRatesPatch = changes.resourceRates || {};
    const deleteResourceRate = db.prepare("DELETE FROM resource_rates WHERE project_id = ? AND id = ?");
    const upsertResourceRate = db.prepare(`
      INSERT INTO resource_rates (
        project_id,
        id,
        resource_id,
        effective_date,
        hourly_rate
      )
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(project_id, id) DO UPDATE SET
        resource_id = excluded.resource_id,
        effective_date = excluded.effective_date,
        hourly_rate = excluded.hourly_rate
    `);
    (Array.isArray(resourceRatesPatch.delete) ? resourceRatesPatch.delete : []).forEach((id) => {
      deleteResourceRate.run(resolvedProjectId, id);
    });
    (Array.isArray(resourceRatesPatch.upsert) ? resourceRatesPatch.upsert : []).forEach((entry) => {
      upsertResourceRate.run(
        resolvedProjectId,
        entry.id,
        entry.resourceId,
        normalizeDateString(entry.effectiveDate),
        entry.hourlyRate ?? 0
      );
    });

    const resourceLoadsPatch = changes.resourceLoads || {};
    const deleteResourceLoad = db.prepare("DELETE FROM resource_loads WHERE project_id = ? AND id = ?");
    const upsertResourceLoad = db.prepare(`
      INSERT INTO resource_loads (
        project_id,
        id,
        resource_id,
        effective_date,
        max_units
      )
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(project_id, id) DO UPDATE SET
        resource_id = excluded.resource_id,
        effective_date = excluded.effective_date,
        max_units = excluded.max_units
    `);
    (Array.isArray(resourceLoadsPatch.delete) ? resourceLoadsPatch.delete : []).forEach((id) => {
      deleteResourceLoad.run(resolvedProjectId, id);
    });
    (Array.isArray(resourceLoadsPatch.upsert) ? resourceLoadsPatch.upsert : []).forEach((entry) => {
      upsertResourceLoad.run(
        resolvedProjectId,
        entry.id,
        entry.resourceId,
        normalizeDateString(entry.effectiveDate),
        entry.maxUnits ?? 0
      );
    });

    const resourcePaymentsPatch = changes.resourcePayments || {};
    const deleteResourcePayment = db.prepare("DELETE FROM resource_payments WHERE project_id = ? AND id = ?");
    const upsertResourcePayment = db.prepare(`
      INSERT INTO resource_payments (
        project_id,
        id,
        resource_id,
        payment_date,
        amount,
        note
      )
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(project_id, id) DO UPDATE SET
        resource_id = excluded.resource_id,
        payment_date = excluded.payment_date,
        amount = excluded.amount,
        note = excluded.note
    `);
    (Array.isArray(resourcePaymentsPatch.delete) ? resourcePaymentsPatch.delete : []).forEach((id) => {
      deleteResourcePayment.run(resolvedProjectId, id);
    });
    (Array.isArray(resourcePaymentsPatch.upsert) ? resourcePaymentsPatch.upsert : []).forEach((payment) => {
      upsertResourcePayment.run(
        resolvedProjectId,
        payment.id,
        payment.resourceId,
        normalizeDateString(payment.date),
        payment.amount ?? 0,
        payment.note ?? null
      );
    });

    const importHistoryPatch = changes.importHistory || {};
    const deleteImportHistory = db.prepare(
      "DELETE FROM project_import_history WHERE project_id = ? AND id = ?"
    );
    const upsertImportHistory = db.prepare(`
      INSERT INTO project_import_history (
        project_id, id, kind, imported_at, source_hash, source_file_name,
        preview_hours, actual_hours, preview_accrued_amount, actual_accrued_amount,
        preview_paid_amount, actual_paid_amount, applied_revision, receipt_json, receipt_summary_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(project_id, id) DO UPDATE SET
        kind = excluded.kind,
        imported_at = excluded.imported_at,
        source_hash = excluded.source_hash,
        source_file_name = excluded.source_file_name,
        preview_hours = excluded.preview_hours,
        actual_hours = excluded.actual_hours,
        preview_accrued_amount = excluded.preview_accrued_amount,
        actual_accrued_amount = excluded.actual_accrued_amount,
        preview_paid_amount = excluded.preview_paid_amount,
        actual_paid_amount = excluded.actual_paid_amount,
        applied_revision = excluded.applied_revision,
        receipt_json = excluded.receipt_json,
        receipt_summary_json = excluded.receipt_summary_json
    `);
    (Array.isArray(importHistoryPatch.delete) ? importHistoryPatch.delete : []).forEach((id) => {
      deleteImportHistory.run(resolvedProjectId, id);
    });
    (Array.isArray(importHistoryPatch.upsert) ? importHistoryPatch.upsert : []).forEach((entry) => {
      upsertImportHistory.run(
        resolvedProjectId,
        entry.id,
        entry.kind,
        normalizeImportTimestamp(entry.importedAt),
        entry.sourceHash ?? null,
        entry.sourceFileName ?? null,
        entry.previewHours ?? null,
        entry.actualHours ?? null,
        entry.previewAccruedAmount ?? null,
        entry.actualAccruedAmount ?? null,
        entry.previewPaidAmount ?? null,
        entry.actualPaidAmount ?? null,
        entry.appliedRevision ?? null,
        toJson(entry.rowReceipts ?? null, null),
        toJson(entry.receiptSummary ?? null, null)
      );
    });

    const serviceExpensesPatch = changes.serviceExpenses || {};
    const deleteServiceExpense = db.prepare("DELETE FROM service_expenses WHERE project_id = ? AND id = ?");
    const upsertServiceExpense = db.prepare(`
      INSERT INTO service_expenses (
        project_id,
        id,
        name,
        expense_date,
        amount,
        kind,
        note
      )
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(project_id, id) DO UPDATE SET
        name = excluded.name,
        expense_date = excluded.expense_date,
        amount = excluded.amount,
        kind = excluded.kind,
        note = excluded.note
    `);
    (Array.isArray(serviceExpensesPatch.delete) ? serviceExpensesPatch.delete : []).forEach((id) => {
      deleteServiceExpense.run(resolvedProjectId, id);
    });
    (Array.isArray(serviceExpensesPatch.upsert) ? serviceExpensesPatch.upsert : []).forEach((expense) => {
      upsertServiceExpense.run(
        resolvedProjectId,
        expense.id,
        expense.name,
        normalizeDateString(expense.date),
        expense.amount ?? 0,
        expense.kind || "actual",
        expense.note ?? null
      );
    });

  const assignmentsPatch = changes.assignments || {};
  assertAssignmentActualProvenanceUnique(assignmentsPatch.upsert);
    const deleteAssignment = db.prepare(
      "DELETE FROM assignments WHERE project_id = ? AND task_id = ? AND resource_id = ?"
    );
    const upsertAssignment = db.prepare(`
      INSERT INTO assignments (project_id, task_id, resource_id, units, actual_hours, actual_daily, actual_provenance)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(project_id, task_id, resource_id) DO UPDATE SET
        units = excluded.units,
        actual_hours = excluded.actual_hours,
        actual_daily = excluded.actual_daily,
        actual_provenance = excluded.actual_provenance
    `);
    (Array.isArray(assignmentsPatch.delete) ? assignmentsPatch.delete : []).forEach((assignment) => {
      if (!assignment || typeof assignment !== "object") return;
      deleteAssignment.run(resolvedProjectId, assignment.taskId, assignment.resourceId);
    });
    (Array.isArray(assignmentsPatch.upsert) ? assignmentsPatch.upsert : []).forEach((assignment) => {
      upsertAssignment.run(
        resolvedProjectId,
        assignment.taskId,
        assignment.resourceId,
        assignment.units,
        assignment.actualHours ?? 0,
        toJson(assignment.actualDaily ?? null, null),
        toJson(assignment.actualProvenance ?? null, null)
      );
    });

    const calendarsPatch = changes.resourceCalendars || {};
    const deleteCalendar = db.prepare(
      "DELETE FROM resource_calendars WHERE project_id = ? AND resource_id = ?"
    );
    const upsertCalendar = db.prepare(`
      INSERT INTO resource_calendars (
        project_id,
        resource_id,
        working_days,
        working_hours_per_day,
        exceptions
      )
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(project_id, resource_id) DO UPDATE SET
        working_days = excluded.working_days,
        working_hours_per_day = excluded.working_hours_per_day,
        exceptions = excluded.exceptions
    `);
    (Array.isArray(calendarsPatch.delete) ? calendarsPatch.delete : []).forEach((resourceId) => {
      deleteCalendar.run(resolvedProjectId, resourceId);
    });
    (Array.isArray(calendarsPatch.upsert) ? calendarsPatch.upsert : []).forEach((calendar) => {
      upsertCalendar.run(
        resolvedProjectId,
        calendar.resourceId,
        toJson(calendar.workingDays, []),
        calendar.workingHoursPerDay,
        toJson(calendar.exceptions, [])
      );
    });

    const reportingPatch = changes.reportingPeriods || {};
    const deleteReportingPeriod = db.prepare(
      "DELETE FROM reporting_periods WHERE project_id = ? AND id = ?"
    );
    const upsertReportingPeriod = db.prepare(`
      INSERT INTO reporting_periods (
        project_id,
        id,
        kind,
        label,
        start_date,
        end_date,
        order_index,
        parent_id
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(project_id, id) DO UPDATE SET
        kind = excluded.kind,
        label = excluded.label,
        start_date = excluded.start_date,
        end_date = excluded.end_date,
        order_index = excluded.order_index,
        parent_id = excluded.parent_id
    `);
    (Array.isArray(reportingPatch.delete) ? reportingPatch.delete : []).forEach((id) => {
      deleteReportingPeriod.run(resolvedProjectId, id);
    });
    (Array.isArray(reportingPatch.upsert) ? reportingPatch.upsert : []).forEach((period) => {
      upsertReportingPeriod.run(
        resolvedProjectId,
        period.id,
        period.kind,
        period.label,
        normalizeDateString(period.startDate),
        normalizeDateString(period.endDate),
        period.order ?? 0,
        period.parentId ?? null
      );
    });

    const epicTemplatesPatch = changes.epicTemplates || {};
    const deleteEpicTemplate = db.prepare("DELETE FROM epic_templates WHERE project_id = ? AND id = ?");
    const upsertEpicTemplate = db.prepare(`
      INSERT INTO epic_templates (project_id, id, name, tasks)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(project_id, id) DO UPDATE SET
        name = excluded.name,
        tasks = excluded.tasks
    `);
    (Array.isArray(epicTemplatesPatch.delete) ? epicTemplatesPatch.delete : []).forEach((id) => {
      deleteEpicTemplate.run(resolvedProjectId, id);
    });
    (Array.isArray(epicTemplatesPatch.upsert) ? epicTemplatesPatch.upsert : []).forEach((template) => {
      upsertEpicTemplate.run(
        resolvedProjectId,
        template.id,
        template.name,
        toJson(template.tasks, [])
      );
    });

    const tasksPatch = changes.tasks || {};
    const taskUpserts = Array.isArray(tasksPatch.upsert) ? tasksPatch.upsert : [];
    const previousTaskCompletionRows = taskUpserts.length > 0
      ? selectProjectRowsByIds(
          "tasks",
          ["status", "progress", "actual_finish", "manual_start_day", "planning_history"],
          resolvedProjectId,
          taskUpserts.map((task) => task.id)
        )
      : [];
    const previousTaskCompletionById = new Map(previousTaskCompletionRows.map((row) => [row.id, row]));
    const deleteTask = db.prepare("DELETE FROM tasks WHERE project_id = ? AND id = ?");
    const upsertTask = db.prepare(`
      INSERT INTO tasks (
        project_id,
        id,
        name,
        start_date,
        duration,
        dependencies,
        status,
        group_id,
        parent_id,
        is_parent,
        is_milestone,
        is_collapsed,
        level,
        order_index,
        task_type_id,
        work_units,
        work,
        work_plan,
        planning_history,
        constraint_metadata,
        manual_start_day,
        remaining_hours,
        remaining_units,
        assigned_resources,
        constraint_type,
        constraint_date,
        progress,
        actual_start,
        actual_finish,
        break_dates,
        manual_working_dates,
        planned_daily_hours,
        segments,
        early_start,
        early_finish,
        late_start,
        late_finish,
        float,
        is_critical
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(project_id, id) DO UPDATE SET
        name = excluded.name,
        start_date = excluded.start_date,
        duration = excluded.duration,
        dependencies = excluded.dependencies,
        status = excluded.status,
        group_id = excluded.group_id,
        parent_id = excluded.parent_id,
        is_parent = excluded.is_parent,
        is_milestone = excluded.is_milestone,
        is_collapsed = CASE
          WHEN excluded.is_parent = 1 AND excluded.level = 0 THEN 0
          ELSE excluded.is_collapsed
        END,
        level = excluded.level,
        order_index = excluded.order_index,
        task_type_id = excluded.task_type_id,
        work_units = excluded.work_units,
        work = excluded.work,
        work_plan = excluded.work_plan,
        planning_history = excluded.planning_history,
        constraint_metadata = excluded.constraint_metadata,
        manual_start_day = excluded.manual_start_day,
        remaining_hours = excluded.remaining_hours,
        remaining_units = excluded.remaining_units,
        assigned_resources = excluded.assigned_resources,
        constraint_type = excluded.constraint_type,
        constraint_date = excluded.constraint_date,
        progress = excluded.progress,
        actual_start = excluded.actual_start,
        actual_finish = excluded.actual_finish,
        break_dates = excluded.break_dates,
        manual_working_dates = excluded.manual_working_dates,
        planned_daily_hours = excluded.planned_daily_hours,
        segments = excluded.segments,
        early_start = excluded.early_start,
        early_finish = excluded.early_finish,
        late_start = excluded.late_start,
        late_finish = excluded.late_finish,
        float = excluded.float,
        is_critical = excluded.is_critical
    `);
    (Array.isArray(tasksPatch.delete) ? tasksPatch.delete : []).forEach((id) => {
      deleteTask.run(resolvedProjectId, id);
    });
    taskUpserts.forEach((task) => {
      const persistenceValues = buildTaskPersistenceValues(preserveManualStartDay(task, previousTaskCompletionById.get(task.id)));
      if (task.isParent === true && task.level === 0) {
        persistenceValues[TASK_COLLAPSE_COLUMN_INDEX] = 0;
      }
      upsertTask.run(
        resolvedProjectId,
        task.id,
        ...persistenceValues
      );
      appendTaskCompletionTransition({
        projectId: resolvedProjectId,
        task,
        previous: previousTaskCompletionById.get(task.id) || null,
        source: write?.source || "state_patch",
        changeId,
        now: writeTimestamp,
      });
    });

    if (
      hasEntityPatchOperations(groupsPatch) ||
      hasEntityPatchOperations(tasksPatch)
    ) {
      reconcileOtherProjectUserCollapsePreferences(
        resolvedProjectId,
        principalKey,
        writeTimestamp
      );
    }

    // Reconcile only explicit task/fact writes, never GET or unrelated view saves.
    const actualStatusTaskIds = new Set([
      ...taskUpserts.filter(task => previousTaskCompletionById.get(task.id)?.status !== task.status).map(task => task.id),
      ...(assignmentsPatch.upsert || []).filter(hasActualWork).map(row => row.taskId),
    ]);
    const startWrittenTask = db.prepare(`UPDATE tasks SET status = 'in-progress'
      WHERE project_id = ? AND id = ? AND status = 'todo' AND is_parent = 0`);
    const readTaskFacts = db.prepare(`SELECT actual_hours AS actualHours, actual_daily AS actualDaily
      FROM assignments WHERE project_id = ? AND task_id = ?`);
    const implicitlyStartedTaskIds = new Set();
    for (const taskId of actualStatusTaskIds) {
      const hasFact = readTaskFacts.all(resolvedProjectId, taskId).some(row => hasActualWork({
        actualHours: row.actualHours, actualDaily: JSON.parse(row.actualDaily || '{}'),
      }));
      if (hasFact && startWrittenTask.run(resolvedProjectId, taskId).changes > 0) implicitlyStartedTaskIds.add(taskId);
    }

    if (pendingImportApply) {
      const afterState = loadProjectState(resolvedProjectId);
      if (pendingImportApply.kind === "time-doctor") {
        assertTimeTrackerFactsPreserved({ beforeState: pendingImportApply.beforeState, afterState });
        validateTimeDoctorImportReceipts({
          entry: pendingImportApply.entry,
          afterState,
        });
      } else if (pendingImportApply.kind === "time-tracker") {
        validateTimeTrackerImportTransition({ entry: pendingImportApply.entry, beforeState: pendingImportApply.beforeState, afterState });
      }
      let rollbackChanges = pendingImportApply.changes;
      if (implicitlyStartedTaskIds.size > 0) {
        const patch = rollbackChanges.tasks || {};
        const explicitIds = new Set([...(patch.upsert || []).map(task => task.id), ...(patch.delete || [])]);
        const implicitTasks = afterState.tasksData.filter(task => implicitlyStartedTaskIds.has(task.id) && !explicitIds.has(task.id));
        rollbackChanges = { ...rollbackChanges, tasks: { ...patch, upsert: [...(patch.upsert || []), ...implicitTasks] } };
      }
      const rollback = createImportRollbackManifest({
        kind: pendingImportApply.kind,
        beforeState: pendingImportApply.beforeState,
        afterState,
        changes: rollbackChanges,
      });
      db.prepare(`
        INSERT INTO project_import_rollbacks (
          project_id, import_id, applied_revision, schema_version,
          manifest_json, checksum, size_bytes, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        resolvedProjectId,
        pendingImportApply.entry.id,
        nextProjectRevision,
        rollback.manifest.schemaVersion,
        rollback.manifestJson,
        rollback.checksum,
        rollback.sizeBytes,
        writeTimestamp
      );
    }

    if (pendingImportRollback) {
      db.prepare(
        "DELETE FROM project_import_rollbacks WHERE project_id = ? AND import_id = ?"
      ).run(resolvedProjectId, pendingImportRollback.importId);
    }

    db.prepare(
      `UPDATE projects
       SET business_revision = ?,
           updated_at = CASE WHEN ? = 1 THEN ? ELSE updated_at END
       WHERE id = ?`
    ).run(
      nextProjectRevision,
      hasBusinessChanges ? 1 : 0,
      writeTimestamp,
      resolvedProjectId
    );

    if (changeId) {
      db.prepare(
        `INSERT INTO project_write_receipts (
          project_id, principal_key, change_id, business_revision, view_revision, applied, created_at
        ) VALUES (?, ?, ?, ?, ?, 1, ?)`
      ).run(
        resolvedProjectId,
        principalKey,
        changeId,
        nextProjectRevision,
        nextViewRevision,
        writeTimestamp
      );
    }
  });

  transaction();
  return {
    ok: true,
    changeId,
    applied: true,
    projectRevision: nextProjectRevision,
    viewRevision: nextViewRevision,
    replayed: false,
  };
};

const isManualMoveId = value => typeof value === "string" && /^manual-move-[0-9a-f-]{36}$/u.test(value);

const manualMoveReceipt = (projectId, principal, id) => {
  if (!isManualMoveId(id)) throw createImportRollbackError("MANUAL_MOVE_INVALID", "Неверный номер попытки.");
  const project = resolveProjectId(projectId), user = normalizeProjectViewPrincipal(principal);
  const own = db.prepare("SELECT applied FROM project_write_receipts WHERE project_id=? AND principal_key=? AND change_id=?")
    .get(project, user, id);
  if (!own && db.prepare("SELECT 1 FROM project_write_receipts WHERE change_id=? LIMIT 1").get(id))
    throw createImportRollbackError("MANUAL_MOVE_FORBIDDEN", "Нет доступа к этой попытке.");
  return own;
};
const readManualMoveOutcome = (projectId, principal, id) => {
  const receipt = manualMoveReceipt(projectId, principal, id);
  if (!receipt) return "unknown";
  if (receipt.applied === -2) return "closed";
  return receipt.applied < 0 ? "rejected" : "saved";
};
const markManualMove = (projectId, principal, id, applied) => {
  const meta = getProjectStateMetadata(projectId, principal);
  db.prepare(`INSERT INTO project_write_receipts
    (project_id, principal_key, change_id, business_revision, view_revision, applied, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(project_id, principal_key, change_id)
    DO UPDATE SET applied=excluded.applied WHERE project_write_receipts.applied < 0`)
    .run(resolveProjectId(projectId),normalizeProjectViewPrincipal(principal),id,meta.projectRevision,meta.viewRevision,applied,new Date().toISOString());
};
const closeManualMove = (projectId, principal, id) => db.transaction(() => {
  assertProjectWritable(projectId);
  const outcome = readManualMoveOutcome(projectId, principal, id);
  if (outcome === "saved" || outcome === "closed") return outcome;
  markManualMove(projectId, principal, id, -2);
  return "closed";
}).immediate();

const personalHoursDrafts = (projectId, principal, key, action, draft) => {
  const scope = [resolveProjectId(projectId), normalizeProjectViewPrincipal(principal)];
  if (action === "list") return db.prepare(`SELECT report_key as id, file_name as name, updated_at as saved
    FROM project_hours_drafts WHERE project_id=? AND principal_key=? ORDER BY updated_at DESC`).all(...scope);
  if (!/^(time-tracker|time-doctor)-[a-f0-9]{64}$/.test(key)) throw new Error("Invalid report");
  const where = "WHERE project_id=? AND principal_key=? AND report_key=?";
  if (action === "get") {
    const row = db.prepare("SELECT content FROM project_hours_drafts " + where).get(...scope, key);
    return row ? JSON.parse(row.content) : null;
  }
  if (action === "clear") {
    db.prepare("DELETE FROM project_hours_drafts " + where).run(...scope, key);
    return { ok: true };
  }
  if (action !== "save" || draft?.version !== 1 || typeof draft.fileName !== "string" ||
    !Array.isArray(draft.decisions) || draft.id !== key || !key.endsWith("-" + draft.sourceHash) ||
    !!draft.report !== key.startsWith("time-tracker-")) throw new Error("Invalid draft");
  const previous = db.prepare("SELECT content FROM project_hours_drafts " + where).get(...scope, key);
  const pending = previous && JSON.parse(previous.content).pending;
  if (pending && pending.entryId !== draft.rejectedEntryId) throw new Error("Review requires readback");
  if (draft.pending && (typeof draft.pending.entryId !== "string" || !draft.pending.entryId ||
      !Number.isSafeInteger(draft.pending.revision) || !/^[a-f0-9]{64}$/.test(draft.pending.signature))) throw new Error("Invalid pending review");
  const content = JSON.stringify(draft);
  if (/"(?:token|apiKey|accessToken|password|authorization|secret)"\s*:/i.test(content)) throw new Error("Invalid data");
  db.prepare(`INSERT INTO project_hours_drafts(project_id,principal_key,report_key,file_name,content,updated_at)
    VALUES (?,?,?,?,?,?) ON CONFLICT (project_id,principal_key,report_key) DO UPDATE SET
    file_name=excluded.file_name,content=excluded.content,updated_at=excluded.updated_at`)
    .run(...scope, key, draft.fileName, content, Date.now());
  return { ok: true };
};

// Take the write lock before reading the pending-review guard. With a long
// reader, fail fast here instead of blocking every HTTP request in SQLite.
const commitHoursDraft = db.transaction(personalHoursDrafts).exclusive;
const tryHoursDraftWrite = (...args) => {
  const timeout = db.pragma("busy_timeout", { simple: true });
  db.pragma("busy_timeout = 0");
  try {
    return commitHoursDraft(...args);
  } finally {
    // The connection is shared. Never await with its timeout changed.
    db.pragma(`busy_timeout = ${timeout}`);
  }
};

const draftWrites = new Map();
const writePersonalHoursDraft = async (projectId, principal, key, action, draft, disconnected) => {
  const scope = JSON.stringify([resolveProjectId(projectId), normalizeProjectViewPrincipal(principal), key]);
  const deadline = performance.now() + 45_000;
  // A delayed save must not overtake a later edit or resurrect a cleared draft.
  const previous = draftWrites.get(scope);
  const write = async () => {
    let delay = 50;
    while (!disconnected()) {
      try {
        return tryHoursDraftWrite(projectId, principal, key, action, draft);
      } catch (error) {
        if (error.code !== "SQLITE_BUSY" || db.inTransaction || performance.now() + delay > deadline) throw error;
        await new Promise(resolve => setTimeout(resolve, delay));
        delay = Math.min(delay * 2, 1000);
      }
    }
  };
  const pending = previous ? previous.then(write, write) : write();
  draftWrites.set(scope, pending);
  try {
    return await pending;
  } finally {
    if (draftWrites.get(scope) === pending) draftWrites.delete(scope);
  }
};

// A preview runs the same validation, normalization and history writes inside a
// savepoint. No changes, including the idempotency receipt, survive the probe.
const reviewedImport = (payload, projectId, principal, preview) => {
  const op = payload?.importOperation;
  if (op?.type !== "apply" || !["time-tracker", "time-doctor"].includes(op.kind) ||
      !Number.isSafeInteger(payload.write?.baseProjectRevision) || !payload.write?.changeId ||
      payload.resourceOperation || isManualMoveId(payload.write.changeId)) {
    throw createImportRollbackError("IMPORT_OPERATION_INVALID", "Нужен отчёт и версия проекта.");
  }
  const rollback = new Error("Preview complete");
  let result;
  try {
    return db.transaction(() => {
      const before = preview ? loadProjectState(projectId) : null;
      const ack = applyProjectChanges(payload, projectId, principal);
      if (ack.replayed) {
        if (preview) throw createImportRollbackError("IMPORT_OPERATION_INVALID", "Эта попытка уже сохранена. Проверьте историю.");
        return ack;
      }
      const after = loadProjectState(projectId);
      // Only the server's recording time is assigned at commit. Source timestamps are part of the result.
      const history = after.importHistory.map(entry => entry.id === op.entry.id ? { ...entry, importedAt: null } : entry);
      const digest = createHash("sha256").update(JSON.stringify([projectId, ack.projectRevision, { ...after, importHistory: history }])).digest("hex");
      if (!preview) {
        if (op.reviewDigest !== digest) throw createImportRollbackError("IMPORT_REVIEW_CHANGED", "Результат отличается от утверждённого. Запись отменена.");
        return ack;
      }
      result = { before, after, digest, revision: ack.projectRevision };
      throw rollback;
    }).immediate();
  } catch (error) {
    if (error !== rollback) throw error;
    return result;
  }
};

const applyRevisionCheckedChanges = (payload, projectId, principal) => {
  const id = payload?.write?.changeId;
  if (payload?.importOperation?.reviewDigest !== undefined || (typeof id === "string" && id.startsWith("reviewed-"))) {
    return reviewedImport(payload, projectId, principal, false);
  }
  if (!isManualMoveId(id)) return applyProjectChanges(payload, projectId, principal);
  const result = db.transaction(() => {
    const existing = readManualMoveOutcome(projectId, principal, id);
    if (existing === "closed") throw createImportRollbackError("MANUAL_MOVE_CLOSED", "Эта попытка переноса закрыта.");
    if (existing === "unknown" && payload.write.replacesManualMoveId !== undefined) {
      const previous = payload.write.replacesManualMoveId;
      if (previous === id || manualMoveReceipt(projectId,principal,previous)?.applied !== -3)
        throw createImportRollbackError("MANUAL_MOVE_CLOSED", "Предыдущую попытку уже завершили.");
      markManualMove(projectId,principal,previous,-2);
    }
    if (existing === "rejected") return { rejected: true };
    const metadata = getProjectStateMetadata(projectId, principal);
    const reject = error => {
      markManualMove(projectId,principal,id,error ? -1 : -3);
      return { rejected: true, error };
    };
    if (existing !== "saved" && payload.write.baseProjectRevision !== metadata.projectRevision) return reject(null);
    try {
      return db.transaction(() => applyProjectChanges(payload, projectId, principal))();
    } catch (error) {
      if (error.code === "TASK_WORK_INVALID") return reject(error);
      throw error;
    }
  }).immediate();
  if (result.rejected) {
    throw result.error ?? createImportRollbackError("PROJECT_REVISION_CONFLICT", "Проект изменился до сохранения переноса.");
  }
  return result;
};

const loadProjectViewState = (projectId, principal, options = {}) => {
  const resolvedProjectId = resolveProjectId(projectId);
  const principalKey = normalizeProjectViewPrincipal(principal);
  const userView = measureProjectStatePhase(options.timing, "sqlite", () =>
    getProjectUserViewRow(resolvedProjectId, principal)
  );
  const project = measureProjectStatePhase(options.timing, "sqlite", () =>
    db.prepare("SELECT view_state FROM projects WHERE id = ?").get(resolvedProjectId)
  );

  if (!project) {
    return null;
  }

  const source = userView ?? project;
  const parsed = measureProjectStatePhase(options.timing, "normalize", () =>
    parseCriticalJsonField(source.view_state, null, {
      table: userView ? "project_user_views" : "projects",
      field: "view_state",
      projectId: resolvedProjectId,
      rowId: userView ? `${resolvedProjectId}:${principalKey}` : resolvedProjectId,
    })
  );
  if (userView) return parsed;
  if (options.collapseSnapshot) {
    return measureProjectStatePhase(options.timing, "normalize", () =>
      applyCollapsePreferences(parsed, {}, options.collapseSnapshot)
    );
  }
  if (options.applyLegacyCollapseFallback === false) return parsed;
  return measureProjectStatePhase(options.timing, "normalize", () =>
    applyLegacyCollapseFallback(resolvedProjectId, parsed)
  );
};

const PROJECT_STATE_SECTION_NAMES = Object.freeze([
  "shell",
  "schedule",
  "catalog",
  "budget",
  "reporting",
]);

const PROJECT_STATE_PROJECT_COLUMNS = Object.freeze({
  shell: ["name", "start_date", "reporting_timezone", "planning_policy"],
  schedule: ["administrative_workload_norms", "administrative_workload_facts"],
  catalog: [],
  budget: [],
  reporting: ["weekly_profile", "weekly_report_history", "weekly_report_line_config"],
});

const measureProjectStatePhase = (timing, phase, callback) => {
  const startedAt = performance.now();
  try {
    return callback();
  } finally {
    if (timing) timing[phase] = (timing[phase] ?? 0) + (performance.now() - startedAt);
  }
};

const loadProjectShellSection = (context) => {
  const { project, resolvedProjectId } = context;
  return measureProjectStatePhase(context.timing, "normalize", () => ({
    planningPolicy: normalizeProjectPlanningPolicy(
      parseCriticalJsonField(project.planning_policy, null, {
        table: "projects",
        field: "planning_policy",
        projectId: resolvedProjectId,
        rowId: resolvedProjectId,
      })
    ),
    projectStartDate: project.start_date,
    projectName: project.name,
    reportingTimezone: normalizeProjectReportingTimezone(project.reporting_timezone),
  }));
};

const loadProjectScheduleSection = (context) => {
  const { project, resolvedProjectId } = context;
  const groupsRows = measureProjectStatePhase(context.timing, "sqlite", () =>
    db.prepare("SELECT * FROM groups WHERE project_id = ? ORDER BY order_index").all(resolvedProjectId)
  );
  const workNormRows = measureProjectStatePhase(context.timing, "sqlite", () =>
    db.prepare("SELECT * FROM work_norms WHERE project_id = ?").all(resolvedProjectId)
  );
  const resourceRows = measureProjectStatePhase(context.timing, "sqlite", () =>
    db.prepare("SELECT * FROM resources WHERE project_id = ?").all(resolvedProjectId)
  );
  const resourceLoadRows = measureProjectStatePhase(context.timing, "sqlite", () =>
    db.prepare("SELECT * FROM resource_loads WHERE project_id = ?").all(resolvedProjectId)
  );
  const assignmentRows = measureProjectStatePhase(context.timing, "sqlite", () =>
    db.prepare("SELECT * FROM assignments WHERE project_id = ?").all(resolvedProjectId)
  );
  const resourceCalendarRows = measureProjectStatePhase(context.timing, "sqlite", () =>
    db.prepare("SELECT * FROM resource_calendars WHERE project_id = ?").all(resolvedProjectId)
  );
  const taskRows = measureProjectStatePhase(context.timing, "sqlite", () =>
    db.prepare("SELECT * FROM tasks WHERE project_id = ? ORDER BY order_index").all(resolvedProjectId)
  );

  return measureProjectStatePhase(context.timing, "normalize", () => {
    const administrativeWorkloadNorms = parseCriticalJsonField(
      project.administrative_workload_norms,
      [],
      {
        table: "projects",
        field: "administrative_workload_norms",
        projectId: resolvedProjectId,
        rowId: resolvedProjectId,
      }
    );
    const administrativeWorkloadFacts = parseCriticalJsonField(
      project.administrative_workload_facts,
      [],
      {
        table: "projects",
        field: "administrative_workload_facts",
        projectId: resolvedProjectId,
        rowId: resolvedProjectId,
      }
    );
    const groups = groupsRows.map((row) => ({
      id: row.id,
      name: row.name,
      color: row.color,
      isCollapsed: row.is_collapsed === 1,
      order: row.order_index,
    }));
    const workNorms = workNormRows.map((row) => ({
      ...resolveWorkNormUnits(row),
      id: row.id,
      taskTypeId: row.task_type_id,
      minutesPerUnit: row.minutes_per_unit,
    }));
    const resources = resourceRows.map((row) => ({
      id: row.id,
      firstName: row.first_name,
      lastName: row.last_name,
      nickname: row.nickname ?? undefined,
      aliases: parseCriticalJsonField(row.aliases, [], {
        table: "resources",
        field: "aliases",
        projectId: resolvedProjectId,
        rowId: row.id,
      }),
      telegramTag: row.telegram_tag ?? undefined,
      roleId: row.role_id ?? null,
      color: row.color,
      maxUnits: row.max_units,
      hourlyRate: row.hourly_rate ?? 0,
      isActive: row.is_active === 1,
    }));
    const resourceLoads = resourceLoadRows.map((row) => ({
      id: row.id,
      resourceId: row.resource_id,
      effectiveDate: row.effective_date,
      maxUnits: row.max_units ?? 0,
    }));
    const assignments = assignmentRows.map((row) => ({
      taskId: row.task_id,
      resourceId: row.resource_id,
      units: row.units,
      actualHours: row.actual_hours ?? 0,
      actualDaily: parseCriticalJsonField(row.actual_daily, null, {
        table: "assignments",
        field: "actual_daily",
        projectId: resolvedProjectId,
        rowId: `${row.task_id}::${row.resource_id}`,
      }) ?? undefined,
      actualProvenance: parseCriticalJsonField(row.actual_provenance, null, {
        table: "assignments",
        field: "actual_provenance",
        projectId: resolvedProjectId,
        rowId: `${row.task_id}::${row.resource_id}`,
      }) ?? undefined,
    }));
    const resourceCalendars = resourceCalendarRows.map((row) => ({
      resourceId: row.resource_id,
      workingDays: parseCriticalJsonField(row.working_days, [], {
        table: "resource_calendars",
        field: "working_days",
        projectId: resolvedProjectId,
        rowId: row.resource_id,
      }),
      workingHoursPerDay: row.working_hours_per_day,
      exceptions: parseCriticalJsonField(row.exceptions, [], {
        table: "resource_calendars",
        field: "exceptions",
        projectId: resolvedProjectId,
        rowId: row.resource_id,
      }),
    }));
    const tasksData = taskRows.map((row) => {
      const breakDates = parseCriticalJsonField(row.break_dates, [], {
        table: "tasks",
        field: "break_dates",
        projectId: resolvedProjectId,
        rowId: row.id,
      });
      const manualWorkingDates = parseCriticalJsonField(row.manual_working_dates, [], {
        table: "tasks",
        field: "manual_working_dates",
        projectId: resolvedProjectId,
        rowId: row.id,
      });
      const plannedDailyHours = normalizePlannedDailyHoursPayload(
        parseCriticalJsonField(row.planned_daily_hours, {}, {
          table: "tasks",
          field: "planned_daily_hours",
          projectId: resolvedProjectId,
          rowId: row.id,
        })
      );
      const rawSegments = normalizeSegmentsPayload({
        id: row.id,
        startDate: row.start_date,
        duration: row.duration,
        progress: row.progress,
        breakDates,
        manualWorkingDates,
        segments: parseCriticalJsonField(row.segments, [], {
          table: "tasks",
          field: "segments",
          projectId: resolvedProjectId,
          rowId: row.id,
        }),
        work: row.work,
        workUnits: row.work_units,
      });
      const segments = rawSegments;
      return {
        id: row.id,
        name: row.name,
        startDate: row.start_date,
        duration: row.duration,
        dependencies: parseCriticalJsonField(row.dependencies, [], {
          table: "tasks",
          field: "dependencies",
          projectId: resolvedProjectId,
          rowId: row.id,
        }),
        status: row.status,
        groupId: row.group_id,
        parentId: row.parent_id ?? null,
        isParent: row.is_parent === 1,
        isMilestone: row.is_milestone === 1,
        isCollapsed: row.is_collapsed === 1,
        level: row.level,
        order: row.order_index,
        taskTypeId: row.task_type_id ?? null,
        workUnits: row.work_units ?? undefined,
        work: row.work ?? undefined,
        workPlan: parseCriticalJsonField(row.work_plan, null, {
          table: "tasks", field: "work_plan", projectId: resolvedProjectId, rowId: row.id,
        }) ?? undefined,
        planningHistory: parseCriticalJsonField(row.planning_history, null, {
          table: "tasks", field: "planning_history", projectId: resolvedProjectId, rowId: row.id,
        }) ?? undefined,
        remainingHours: row.remaining_hours ?? undefined,
        remainingUnits: row.remaining_units ?? undefined,
        assignedResources: parseCriticalJsonField(row.assigned_resources, [], {
          table: "tasks",
          field: "assigned_resources",
          projectId: resolvedProjectId,
          rowId: row.id,
        }),
        constraintMetadata: parseCriticalJsonField(row.constraint_metadata, null, {
          table: "tasks", field: "constraint_metadata", projectId: resolvedProjectId, rowId: row.id,
        }) ?? undefined,
        constraintType: row.constraint_type ?? undefined,
        constraintDate: row.constraint_date ?? null,
        manualStartDay: row.manual_start_day ?? null,
        progress: row.progress ?? 0,
        actualStart: row.actual_start ?? null,
        actualFinish: row.actual_finish ?? null,
        breakDates,
        manualWorkingDates,
        plannedDailyHours,
        segments,
        earlyStart: row.early_start ?? undefined,
        earlyFinish: row.early_finish ?? undefined,
        lateStart: row.late_start ?? undefined,
        lateFinish: row.late_finish ?? undefined,
        float: row.float ?? undefined,
        isCritical: row.is_critical === 1,
      };
    });

    return {
      tasksData,
      groups,
      workNorms,
      resources,
      resourceLoads,
      administrativeWorkloadNorms,
      administrativeWorkloadFacts,
      assignments,
      resourceCalendars,
    };
  });
};

const loadProjectCatalogSection = (context) => {
  const { resolvedProjectId } = context;
  const roleRows = measureProjectStatePhase(context.timing, "sqlite", () =>
    db.prepare("SELECT * FROM roles WHERE project_id = ? ORDER BY name").all(resolvedProjectId)
  );
  const taskTypeRows = measureProjectStatePhase(context.timing, "sqlite", () =>
    db.prepare("SELECT * FROM task_types WHERE project_id = ?").all(resolvedProjectId)
  );
  const epicTemplateRows = measureProjectStatePhase(context.timing, "sqlite", () =>
    db.prepare("SELECT * FROM epic_templates WHERE project_id = ?").all(resolvedProjectId)
  );
  const resourceRateRows = measureProjectStatePhase(context.timing, "sqlite", () =>
    db.prepare("SELECT * FROM resource_rates WHERE project_id = ?").all(resolvedProjectId)
  );

  return measureProjectStatePhase(context.timing, "normalize", () => ({
    roles: roleRows.map((row) => ({ id: row.id, name: row.name, color: row.color })),
    taskTypes: taskTypeRows.map((row) => ({
      id: row.id,
      name: row.name,
      preferredRoleIds: parseCriticalJsonField(row.preferred_role_ids, [], {
        table: "task_types",
        field: "preferred_role_ids",
        projectId: resolvedProjectId,
        rowId: row.id,
      }),
      defaultUnits: row.default_units ?? undefined,
    })),
    epicTemplates: epicTemplateRows.map((row) => ({
      id: row.id,
      name: row.name,
      tasks: parseCriticalJsonField(row.tasks, [], {
        table: "epic_templates",
        field: "tasks",
        projectId: resolvedProjectId,
        rowId: row.id,
      }),
    })),
    resourceRates: resourceRateRows.map((row) => ({
      id: row.id,
      resourceId: row.resource_id,
      effectiveDate: row.effective_date,
      hourlyRate: row.hourly_rate ?? 0,
    })),
  }));
};

const loadProjectBudgetSection = (context) => {
  const { resolvedProjectId } = context;
  const resourcePaymentRows = measureProjectStatePhase(context.timing, "sqlite", () =>
    db.prepare("SELECT * FROM resource_payments WHERE project_id = ?").all(resolvedProjectId)
  );
  const importHistoryRows = measureProjectStatePhase(context.timing, "sqlite", () =>
    db.prepare(
      `SELECT history.*,
              CASE WHEN rollback.import_id IS NULL THEN 0 ELSE 1 END AS rollback_available
       FROM project_import_history AS history
       LEFT JOIN project_import_rollbacks AS rollback
         ON rollback.project_id = history.project_id AND rollback.import_id = history.id
       WHERE history.project_id = ?
       ORDER BY (history.applied_revision IS NOT NULL) DESC,
                history.applied_revision DESC,
                history.imported_at DESC,
                history.id DESC`
    ).all(resolvedProjectId)
  );
  const serviceExpenseRows = measureProjectStatePhase(context.timing, "sqlite", () =>
    db.prepare("SELECT * FROM service_expenses WHERE project_id = ?").all(resolvedProjectId)
  );

  return measureProjectStatePhase(context.timing, "normalize", () => ({
    resourcePayments: resourcePaymentRows.map((row) => ({
      id: row.id,
      resourceId: row.resource_id,
      date: row.payment_date,
      amount: row.amount ?? 0,
      note: row.note ?? undefined,
    })),
    importHistory: importHistoryRows.map((row) => ({
      id: row.id,
      kind: row.kind,
      importedAt: row.imported_at,
      sourceHash: row.source_hash ?? null,
      sourceFileName: row.source_file_name ?? null,
      previewHours: row.preview_hours ?? null,
      actualHours: row.actual_hours ?? null,
      previewAccruedAmount: row.preview_accrued_amount ?? null,
      actualAccruedAmount: row.actual_accrued_amount ?? null,
      previewPaidAmount: row.preview_paid_amount ?? null,
      actualPaidAmount: row.actual_paid_amount ?? null,
      appliedRevision: Number.isInteger(row.applied_revision) ? row.applied_revision : null,
      rollbackAvailable: row.rollback_available === 1,
      ...(row.receipt_json ? { rowReceipts: parseCriticalJsonField(row.receipt_json, [], {
        table: "project_import_history",
        field: "receipt_json",
        projectId: resolvedProjectId,
        rowId: row.id,
      }) } : {}),
      ...(row.receipt_summary_json ? { receiptSummary: parseCriticalJsonField(
        row.receipt_summary_json,
        null,
        {
          table: "project_import_history",
          field: "receipt_summary_json",
          projectId: resolvedProjectId,
          rowId: row.id,
        }
      ) } : {}),
    })),
    serviceExpenses: serviceExpenseRows.map((row) => ({
      id: row.id,
      name: row.name,
      date: row.expense_date,
      amount: row.amount ?? 0,
      kind: row.kind || "actual",
      note: row.note ?? undefined,
    })),
  }));
};

const loadProjectReportingSection = (context) => {
  const { project, resolvedProjectId } = context;
  const reportingPeriodRows = measureProjectStatePhase(context.timing, "sqlite", () =>
    db.prepare("SELECT * FROM reporting_periods WHERE project_id = ? ORDER BY order_index").all(resolvedProjectId)
  );

  return measureProjectStatePhase(context.timing, "normalize", () => ({
    reportingPeriods: reportingPeriodRows.map((row) => ({
      id: row.id,
      kind: row.kind,
      label: row.label,
      startDate: row.start_date,
      endDate: row.end_date,
      order: row.order_index,
      parentId: row.parent_id ?? null,
    })),
    weeklyProfile: parseCriticalJsonField(project.weekly_profile, null, {
      table: "projects",
      field: "weekly_profile",
      projectId: resolvedProjectId,
      rowId: resolvedProjectId,
    }),
    weeklyReportHistory: parseCriticalJsonField(project.weekly_report_history, [], {
      table: "projects",
      field: "weekly_report_history",
      projectId: resolvedProjectId,
      rowId: resolvedProjectId,
    }),
    weeklyReportLineConfig: parseCriticalJsonField(project.weekly_report_line_config, [], {
      table: "projects",
      field: "weekly_report_line_config",
      projectId: resolvedProjectId,
      rowId: resolvedProjectId,
    }),
  }));
};

const PROJECT_STATE_SECTION_LOADERS = Object.freeze({
  shell: loadProjectShellSection,
  schedule: loadProjectScheduleSection,
  catalog: loadProjectCatalogSection,
  budget: loadProjectBudgetSection,
  reporting: loadProjectReportingSection,
});

const loadProjectStateSections = (projectId, requestedSections, options = {}) => {
  const resolvedProjectId = resolveProjectId(projectId);
  const requested = Array.isArray(requestedSections) ? requestedSections : PROJECT_STATE_SECTION_NAMES;
  const sections = [...new Set(requested)].filter((section) => PROJECT_STATE_SECTION_NAMES.includes(section));
  if (sections.length === 0) return null;

  const projectColumns = new Set(["id"]);
  sections.forEach((section) => {
    PROJECT_STATE_PROJECT_COLUMNS[section].forEach((column) => projectColumns.add(column));
  });
  const project = measureProjectStatePhase(options.timing, "sqlite", () =>
    db.prepare(`SELECT ${[...projectColumns].join(", ")} FROM projects WHERE id = ?`).get(resolvedProjectId)
  );
  if (!project) return null;

  const context = { project, resolvedProjectId, timing: options.timing ?? null };
  const loadedSections = {};
  sections.forEach((section) => {
    const startedAt = performance.now();
    loadedSections[section] = PROJECT_STATE_SECTION_LOADERS[section](context);
    if (options.timing) {
      options.timing.sections ??= {};
      options.timing.sections[section] = performance.now() - startedAt;
    }
  });
  return loadedSections;
};

const loadProjectState = (projectId) => {
  const sections = loadProjectStateSections(projectId, PROJECT_STATE_SECTION_NAMES);
  if (!sections) return null;
  return Object.assign({}, ...PROJECT_STATE_SECTION_NAMES.map((section) => sections[section]));
};

const getResourceSafetyPreflight = (projectId, resourceId, targetResourceId = null) => {
  const state = loadProjectState(projectId);
  if (!state) return null;
  const plan = buildResourceOperationPlan(
    state,
    targetResourceId
      ? { type: "merge", sourceResourceId: resourceId, targetResourceId }
      : { type: "delete", resourceId }
  );
  const preflight = { ...plan };
  delete preflight.changes;
  return preflight;
};

const exportProjectWorkspace = (projectId, overrides = {}, principal) => {
  const state = isProjectSnapshotPayload(overrides.state) ? overrides.state : loadProjectState(projectId);
  if (!state) return null;

  const hasViewStateOverride = Object.prototype.hasOwnProperty.call(overrides, "viewState");
  const viewState = hasViewStateOverride
    ? (isPlainObject(overrides.viewState) ? overrides.viewState : null)
    : loadProjectViewState(projectId, principal);

  const scenarios = loadWorkspaceScenarios(projectId);
  const planBaselines = loadWorkspacePlanBaselines(projectId);
  const periodPlanVersions = loadWorkspacePeriodPlanVersions(projectId);

  const resolvedProjectId = resolveProjectId(projectId);
  const pmPlanVersions = db.prepare(`${PM_PLAN_VERSION_SELECT}
    WHERE v.project_id = ?
    ORDER BY v.created_at ASC, v.id ASC
  `).all(resolvedProjectId).map(mapPmPlanVersionRow);
  const pmPlanCorrectAssignments = db.prepare(`
    SELECT id, scope_kind, scope_key, version_id, reason,
      effective_from, selected_at, replaced_at
    FROM pm_plan_correct_assignments
    WHERE project_id = ?
    ORDER BY selected_at ASC, id ASC
  `).all(resolvedProjectId).map((row) => ({
    id: row.id,
    scopeKind: row.scope_kind,
    scopeKey: row.scope_key,
    versionId: row.version_id,
    reason: row.reason,
    effectiveFrom: row.effective_from,
    selectedAt: row.selected_at,
    replacedAt: row.replaced_at ?? null,
  }));
  const pmPlanDeletionBackups = db.prepare(`
    SELECT id, version_id, action, payload_json, created_at
    FROM pm_plan_deletion_backups
    WHERE project_id = ?
    ORDER BY created_at ASC, id ASC
  `).all(resolvedProjectId).map((row) => ({
    id: row.id,
    versionId: row.version_id,
    action: row.action,
    payload: parseCriticalJsonField(row.payload_json, {}, {
      table: "pm_plan_deletion_backups",
      field: "payload_json",
      projectId: resolvedProjectId,
      rowId: row.id,
    }),
    createdAt: row.created_at,
  }));
  const taskCompletionEvents = listTaskCompletionEvents(resolvedProjectId);

  return {
    version: 3,
    state,
    viewState,
    scenarios,
    planBaselines,
    periodPlanVersions,
    pmPlanVersions,
    pmPlanCorrectAssignments,
    pmPlanDeletionBackups,
    taskCompletionEvents,
  };
};

const reconcileWorkspaceViewReferences = (viewState, scenarios, planBaselines) => {
  if (!isPlainObject(viewState)) return null;
  const scenarioIds = new Set(scenarios.map(item => String(item?.id || "").trim()).filter(Boolean));
  const planBaselineIds = new Set(planBaselines.map(item => String(item?.id || "").trim()).filter(Boolean));
  const selectedScenarioIds = Array.isArray(viewState.selectedScenarioIds)
    ? viewState.selectedScenarioIds.filter(id => typeof id === "string" && scenarioIds.has(id))
    : [];
  const comparisonExpandedRoleRows = isPlainObject(viewState.comparisonExpandedRoleRows)
    ? Object.fromEntries(
        Object.entries(viewState.comparisonExpandedRoleRows).filter(([scenarioId]) => scenarioIds.has(scenarioId))
      )
    : {};

  return {
    ...viewState,
    selectedPlanBaselineId:
      typeof viewState.selectedPlanBaselineId === "string" && planBaselineIds.has(viewState.selectedPlanBaselineId)
        ? viewState.selectedPlanBaselineId
        : "",
    selectedScenarioIds,
    comparisonBaselineScenarioId:
      typeof viewState.comparisonBaselineScenarioId === "string" &&
      scenarioIds.has(viewState.comparisonBaselineScenarioId)
        ? viewState.comparisonBaselineScenarioId
        : "",
    comparisonExpandedRoleRows,
  };
};

const normalizeWorkspaceRestorePayloadBase = (payload) => {
  if (!isPlainObject(payload)) {
    throw new Error("Invalid workspace payload.");
  }

  if (payload.version === 3) {
    if (!isProjectSnapshotPayload(payload.state)) {
      throw new Error("Invalid workspace state payload.");
    }
    if (
      !Array.isArray(payload.scenarios) ||
      !Array.isArray(payload.planBaselines) ||
      !Array.isArray(payload.periodPlanVersions) ||
      !Array.isArray(payload.pmPlanVersions) ||
      !Array.isArray(payload.pmPlanCorrectAssignments) ||
      !Array.isArray(payload.pmPlanDeletionBackups) ||
      !Array.isArray(payload.taskCompletionEvents)
    ) {
      throw new Error("Invalid workspace artifacts payload.");
    }
    return {
      state: payload.state,
      viewState: reconcileWorkspaceViewReferences(payload.viewState, payload.scenarios, payload.planBaselines),
      scenarios: payload.scenarios,
      planBaselines: payload.planBaselines,
      periodPlanVersions: payload.periodPlanVersions,
      pmPlanVersions: payload.pmPlanVersions,
      pmPlanCorrectAssignments: payload.pmPlanCorrectAssignments,
      pmPlanDeletionBackups: payload.pmPlanDeletionBackups,
      taskCompletionEvents: payload.taskCompletionEvents,
      replaceArtifacts: true,
      replacePmArtifacts: true,
    };
  }

  if (payload.version === 2) {
    if (!isProjectSnapshotPayload(payload.state)) {
      throw new Error("Invalid workspace state payload.");
    }
    if (!Array.isArray(payload.scenarios) || !Array.isArray(payload.planBaselines) || !Array.isArray(payload.periodPlanVersions)) {
      throw new Error("Invalid workspace artifacts payload.");
    }
    return {
      state: payload.state,
      viewState: reconcileWorkspaceViewReferences(payload.viewState, payload.scenarios, payload.planBaselines),
      scenarios: payload.scenarios,
      planBaselines: payload.planBaselines,
      periodPlanVersions: payload.periodPlanVersions,
      pmPlanVersions: null,
      pmPlanCorrectAssignments: null,
      pmPlanDeletionBackups: null,
      taskCompletionEvents: null,
      replaceArtifacts: true,
      replacePmArtifacts: false,
    };
  }

  if (isProjectSnapshotPayload(payload.state)) {
    return {
      state: payload.state,
      viewState: isPlainObject(payload.viewState) ? payload.viewState : null,
      scenarios: null,
      planBaselines: null,
      periodPlanVersions: null,
      pmPlanVersions: null,
      pmPlanCorrectAssignments: null,
      pmPlanDeletionBackups: null,
      taskCompletionEvents: null,
      replaceArtifacts: false,
      replacePmArtifacts: false,
    };
  }

  if (isProjectSnapshotPayload(payload)) {
    return {
      state: payload,
      viewState: null,
      scenarios: null,
      planBaselines: null,
      periodPlanVersions: null,
      pmPlanVersions: null,
      pmPlanCorrectAssignments: null,
      pmPlanDeletionBackups: null,
      taskCompletionEvents: null,
      replaceArtifacts: false,
      replacePmArtifacts: false,
    };
  }

  throw new Error("Invalid workspace payload.");
};

const getWorkspaceResourceName = (resources, resourceId) => {
  const resource = (Array.isArray(resources) ? resources : []).find(item => item?.id === resourceId);
  if (!resource) return resourceId;
  const fullName = `${typeof resource.firstName === "string" ? resource.firstName : ""} ${
    typeof resource.lastName === "string" ? resource.lastName : ""
  }`.trim();
  const nickname = typeof resource.nickname === "string" ? resource.nickname.trim() : "";
  return fullName || nickname || resourceId;
};

const normalizeWorkspaceRestorePayload = (payload) => {
  const normalized = normalizeWorkspaceRestorePayloadBase(payload);
  const rateNormalization = normalizeResourceRatesByCalendarDay(normalized.state.resourceRates, {
    getResourceName: resourceId => getWorkspaceResourceName(normalized.state.resources, resourceId),
  });
  return {
    ...normalized,
    state: {
      ...normalized.state,
      resourceRates: rateNormalization.entries,
    },
    rateNormalizations: rateNormalization.notices.map(notice => ({
      ...notice,
      resourceName: getWorkspaceResourceName(normalized.state.resources, notice.resourceId),
    })),
  };
};

const validateProjectWorkspacePayload = (payload) => {
  const normalized = normalizeWorkspaceRestorePayload(payload);
  assertAssignmentActualProvenanceUnique(normalized.state.assignments);
  if (normalized.replaceArtifacts) {
    normalized.scenarios.forEach((scenario) => {
      if (!isPlainObject(scenario) || typeof scenario.id !== "string") {
        throw new Error("Invalid scenario payload.");
      }
    });
    normalized.planBaselines.forEach((baseline) => {
      if (
        !isPlainObject(baseline) ||
        typeof baseline.id !== "string" ||
        typeof baseline.name !== "string" ||
        typeof baseline.createdAt !== "string" ||
        !isProjectSnapshotPayload(baseline.state)
      ) {
        throw new Error("Invalid plan baseline payload.");
      }
    });
    normalized.periodPlanVersions.forEach((version) => {
      if (!isPlainObject(version) || typeof version.id !== "string" || !isPlainObject(version.payload)) {
        throw new Error("Invalid period plan version payload.");
      }
    });
  }
  if (normalized.replacePmArtifacts) {
    const baselineIds = new Set(normalized.planBaselines.map((baseline) => baseline.id));
    const versionById = new Map();
    normalized.pmPlanVersions.forEach((version) => {
      if (
        !isPlainObject(version) ||
        typeof version.id !== "string" ||
        typeof version.scopeKind !== "string" ||
        typeof version.scopeKey !== "string" ||
        typeof version.name !== "string" ||
        typeof version.baselineId !== "string" ||
        !isPlainObject(version.manifest) ||
        !baselineIds.has(version.baselineId)
      ) {
        throw new Error("Invalid PM plan version payload.");
      }
      versionById.set(version.id, version);
    });
    normalized.pmPlanCorrectAssignments.forEach((assignment) => {
      const referencedVersion = isPlainObject(assignment)
        ? versionById.get(assignment.versionId)
        : null;
      if (
        !isPlainObject(assignment) ||
        typeof assignment.id !== "string" ||
        typeof assignment.versionId !== "string" ||
        !referencedVersion ||
        referencedVersion.scopeKind !== assignment.scopeKind ||
        referencedVersion.scopeKey !== assignment.scopeKey ||
        typeof assignment.selectedAt !== "string" ||
        typeof assignment.effectiveFrom !== "string"
      ) {
        throw new Error("Invalid PM correct assignment payload.");
      }
    });
    normalized.pmPlanDeletionBackups.forEach((backup) => {
      if (
        !isPlainObject(backup) ||
        typeof backup.id !== "string" ||
        typeof backup.versionId !== "string" ||
        typeof backup.action !== "string" ||
        !isPlainObject(backup.payload) ||
        typeof backup.createdAt !== "string"
      ) {
        throw new Error("Invalid PM plan deletion backup payload.");
      }
    });
    normalized.taskCompletionEvents.forEach((event) => {
      if (
        !isPlainObject(event) ||
        typeof event.id !== "string" ||
        typeof event.taskId !== "string" ||
        !["completed", "reopened"].includes(event.eventType) ||
        typeof event.occurredAt !== "string" ||
        typeof event.source !== "string" ||
        typeof event.createdAt !== "string"
      ) {
        throw new Error("Invalid task completion event payload.");
      }
    });
  }
  return {
    version: payload.version === 3 ? 3 : payload.version === 2 ? 2 : 1,
    projectName: normalized.state.projectName,
    taskCount: normalized.state.tasksData.length,
    groupCount: normalized.state.groups.length,
    resourceCount: Array.isArray(normalized.state.resources) ? normalized.state.resources.length : 0,
    assignmentCount: Array.isArray(normalized.state.assignments) ? normalized.state.assignments.length : 0,
    scenarioCount: normalized.scenarios?.length ?? 0,
    planBaselineCount: normalized.planBaselines?.length ?? 0,
    periodPlanVersionCount: normalized.periodPlanVersions?.length ?? 0,
    pmPlanVersionCount: normalized.pmPlanVersions?.length ?? 0,
    taskCompletionEventCount: normalized.taskCompletionEvents?.length ?? 0,
    rateNormalizations: normalized.rateNormalizations,
  };
};

const restoreProjectWorkspace = (payload, projectId, principal) => {
  assertProjectWritable(projectId);
  const resolvedProjectId = resolveProjectId(projectId);
  validateProjectWorkspacePayload(payload);
  const normalized = normalizeWorkspaceRestorePayload(payload);
  const targetProject = db.prepare("SELECT name FROM projects WHERE id = ?").get(resolvedProjectId);
  const targetProjectName =
    typeof targetProject?.name === "string" && targetProject.name.trim().length > 0
      ? targetProject.name
      : normalized.state.projectName;
  const protectedImportHistory = loadProtectedProjectImportHistory(resolvedProjectId);
  const restoredState = {
    ...normalized.state,
    projectName: targetProjectName,
    ...(protectedImportHistory ? { importHistory: protectedImportHistory } : {}),
  };

  const insertScenario = db.prepare(`
    INSERT INTO scenarios (id, project_id, name, start_date, catalog, lines, created_at, calculated_schedule, planning_constraint)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertPlanBaseline = db.prepare(`
    INSERT INTO plan_baselines (id, project_id, name, created_at, payload)
    VALUES (?, ?, ?, ?, ?)
  `);
  const insertPeriodPlanVersion = db.prepare(`
    INSERT INTO period_plan_versions (
      id, project_id, kind, range_id, label, status, baseline_id, source,
      start_date, end_date, payload, markdown, created_at, updated_at, published_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertPmPlanVersion = db.prepare(`
    INSERT INTO pm_plan_versions (
      id, project_id, scope_kind, scope_key, name, status, baseline_id,
      range_start, range_end, manifest_json, reason, effective_from,
      formula_version, created_at, approved_at, archived_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertPmPlanCorrectAssignment = db.prepare(`
    INSERT INTO pm_plan_correct_assignments (
      id, project_id, scope_kind, scope_key, version_id, reason,
      effective_from, selected_at, replaced_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertPmPlanDeletionBackup = db.prepare(`
    INSERT INTO pm_plan_deletion_backups (
      id, project_id, version_id, action, payload_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?)
  `);
  const insertTaskCompletionEvent = db.prepare(`
    INSERT INTO task_completion_events (
      id, project_id, task_id, is_countable, event_type,
      occurred_at, source, change_id, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const transaction = db.transaction(() => {
    saveProjectState({ state: restoredState, viewState: normalized.viewState }, projectId, principal);

    if (!normalized.replaceArtifacts) {
      return;
    }

    db.prepare("DELETE FROM scenarios WHERE project_id = ?").run(resolvedProjectId);
    db.prepare("DELETE FROM plan_baselines WHERE project_id = ?").run(resolvedProjectId);
    db.prepare("DELETE FROM period_plan_versions WHERE project_id = ?").run(resolvedProjectId);
    if (normalized.replacePmArtifacts) {
      db.prepare("DELETE FROM pm_plan_correct_assignments WHERE project_id = ?").run(resolvedProjectId);
      db.prepare("DELETE FROM pm_plan_deletion_backups WHERE project_id = ?").run(resolvedProjectId);
      db.prepare("DELETE FROM task_completion_events WHERE project_id = ?").run(resolvedProjectId);
      db.prepare("DELETE FROM pm_plan_versions WHERE project_id = ?").run(resolvedProjectId);
    }

    // Defensive: remove baselines/scenarios/versions whose IDs collide with
    // incoming data but belong to a different project.  This can happen when
    // the DB still uses a legacy single-column PRIMARY KEY (id) instead of the
    // composite (project_id, id) key — the project-scoped DELETE above won't
    // clear rows owned by other projects, and the INSERT would fail with
    // "UNIQUE constraint failed: plan_baselines.id".
    const deleteBaselineById = db.prepare("DELETE FROM plan_baselines WHERE id = ?");
    const deleteScenarioById = db.prepare("DELETE FROM scenarios WHERE id = ?");
    const deletePeriodPlanVersionById = db.prepare("DELETE FROM period_plan_versions WHERE id = ?");

    normalized.scenarios.forEach((scenario) => {
      if (!isPlainObject(scenario) || typeof scenario.id !== "string") {
        throw new Error("Invalid scenario payload.");
      }
      validateScenarioTrialHours(scenario.planningConstraint);
      deleteScenarioById.run(scenario.id);
      insertScenario.run(
        scenario.id,
        resolvedProjectId,
        String(scenario.name || "Untitled scenario"),
        normalizeDateString(scenario.startDate),
        toJson(null, null),
        toJson(Array.isArray(scenario.lines) ? scenario.lines : [], []),
        typeof scenario.createdAt === "string" ? scenario.createdAt : new Date().toISOString(),
        toJson(scenario.calculatedSchedule ?? null, null),
        toJson(scenario.planningConstraint ?? null, null)
      );
    });

    normalized.planBaselines.forEach((baseline) => {
      if (
        !isPlainObject(baseline) ||
        typeof baseline.id !== "string" ||
        typeof baseline.name !== "string" ||
        typeof baseline.createdAt !== "string" ||
        !isProjectSnapshotPayload(baseline.state)
      ) {
        throw new Error("Invalid plan baseline payload.");
      }
      deleteBaselineById.run(baseline.id);
      insertPlanBaseline.run(
        baseline.id,
        resolvedProjectId,
        baseline.name,
        baseline.createdAt,
        baseline.metadata?.schemaVersion === PLAN_BASELINE_V2_SCHEMA
          ? toJson(
              {
                schemaVersion: PLAN_BASELINE_V2_SCHEMA,
                metadata: baseline.metadata,
                state: baseline.state,
              },
              {}
            )
          : toJson(baseline.state, {})
      );
    });

    normalized.periodPlanVersions.forEach((version) => {
      if (
        !isPlainObject(version) ||
        typeof version.id !== "string" ||
        !isPlainObject(version.payload)
      ) {
        throw new Error("Invalid period plan version payload.");
      }
      deletePeriodPlanVersionById.run(version.id);
      insertPeriodPlanVersion.run(
        version.id,
        resolvedProjectId,
        String(version.kind || ""),
        String(version.rangeId || ""),
        String(version.label || ""),
        String(version.status || "draft"),
        String(version.baselineId || ""),
        String(version.source || "generated"),
        normalizeDateString(version.startDate),
        normalizeDateString(version.endDate),
        toJson(version.payload, {}),
        String(version.markdown || ""),
        typeof version.createdAt === "string" ? version.createdAt : new Date().toISOString(),
        typeof version.updatedAt === "string" ? version.updatedAt : new Date().toISOString(),
        normalizeDateString(version.publishedAt)
      );
    });

    if (!normalized.replacePmArtifacts) {
      return;
    }

    normalized.pmPlanVersions.forEach((version) => {
      insertPmPlanVersion.run(
        version.id,
        resolvedProjectId,
        String(version.scopeKind || ""),
        String(version.scopeKey || ""),
        version.name,
        String(version.status || "draft"),
        version.baselineId,
        normalizeDateString(version.rangeStart),
        normalizeDateString(version.rangeEnd),
        toJson(version.manifest, {}),
        String(version.reason || ""),
        normalizeDateString(version.effectiveFrom),
        String(version.formulaVersion || "pm-kpi/v1"),
        normalizeDateString(version.createdAt) || new Date().toISOString(),
        normalizeDateString(version.approvedAt),
        normalizeDateString(version.archivedAt)
      );
    });

    normalized.pmPlanCorrectAssignments.forEach((assignment) => {
      insertPmPlanCorrectAssignment.run(
        assignment.id,
        resolvedProjectId,
        String(assignment.scopeKind || ""),
        String(assignment.scopeKey || ""),
        assignment.versionId,
        String(assignment.reason || ""),
        normalizeDateString(assignment.effectiveFrom),
        normalizeDateString(assignment.selectedAt),
        normalizeDateString(assignment.replacedAt)
      );
    });

    normalized.pmPlanDeletionBackups.forEach((backup) => {
      insertPmPlanDeletionBackup.run(
        backup.id,
        resolvedProjectId,
        backup.versionId,
        backup.action,
        toJson(backup.payload, {}),
        normalizeDateString(backup.createdAt) || new Date().toISOString()
      );
    });

    normalized.taskCompletionEvents.forEach((event) => {
      insertTaskCompletionEvent.run(
        event.id,
        resolvedProjectId,
        event.taskId,
        event.isCountable === false ? 0 : 1,
        event.eventType,
        normalizeDateString(event.occurredAt),
        event.source,
        event.changeId || null,
        normalizeDateString(event.createdAt) || new Date().toISOString()
      );
    });
  });

  transaction();
  return { ok: true, rateNormalizations: normalized.rateNormalizations };
};

const createSavedStatePolicyError = (code, message, details = {}) => {
  const error = new Error(message);
  error.code = code;
  error.details = details;
  return error;
};

const mapSavedStateSummary = (row) => row ? ({
  id: row.id,
  name: row.name,
  createdAt: row.created_at,
  isPinned: Number(row.is_pinned) === 1,
  pinnedAt: row.pinned_at ?? null,
}) : null;

const getSavedStateCounts = (resolvedProjectId) => {
  const row = db.prepare(`
    SELECT
      COUNT(*) AS total_count,
      SUM(CASE WHEN is_pinned = 1 THEN 1 ELSE 0 END) AS pinned_count,
      SUM(CASE WHEN is_pinned = 0 THEN 1 ELSE 0 END) AS ordinary_count
    FROM saved_states
    WHERE project_id = ?
  `).get(resolvedProjectId);
  return {
    totalCount: Number(row?.total_count ?? 0),
    pinnedCount: Number(row?.pinned_count ?? 0),
    ordinaryCount: Number(row?.ordinary_count ?? 0),
  };
};

const getSavedStatePolicy = (projectId) => {
  const resolvedProjectId = resolveProjectId(projectId);
  const project = db.prepare(`
    SELECT saved_state_retention_enabled_at
    FROM projects
    WHERE id = ?
  `).get(resolvedProjectId);
  const counts = getSavedStateCounts(resolvedProjectId);
  return {
    status: project?.saved_state_retention_enabled_at ? "active" : "retention_pending",
    enabledAt: project?.saved_state_retention_enabled_at ?? null,
    ordinaryLimit: SAVED_STATE_ORDINARY_LIMIT,
    pinnedLimit: SAVED_STATE_PINNED_LIMIT,
    ...counts,
  };
};

const getSavedStateCatalog = (projectId) => {
  const resolvedProjectId = resolveProjectId(projectId);
  const items = db
    .prepare(`
      SELECT id, name, created_at, is_pinned, pinned_at
      FROM saved_states
      WHERE project_id = ?
      ORDER BY created_at DESC, id DESC
    `)
    .all(resolvedProjectId)
    .map(mapSavedStateSummary);
  return { items, policy: getSavedStatePolicy(resolvedProjectId) };
};

const listSavedStates = (projectId) => getSavedStateCatalog(projectId).items;

const getOldestSavedState = (resolvedProjectId, isPinned, excludeId = null) => {
  const exclusionSql = excludeId ? " AND id <> ?" : "";
  const params = excludeId
    ? [resolvedProjectId, isPinned ? 1 : 0, excludeId]
    : [resolvedProjectId, isPinned ? 1 : 0];
  return db.prepare(`
    SELECT id, name, created_at, is_pinned, pinned_at
    FROM saved_states
    WHERE project_id = ? AND is_pinned = ?${exclusionSql}
    ORDER BY created_at ASC, id ASC
    LIMIT 1
  `).get(...params);
};

const assertActiveSavedStatePolicyInvariant = (resolvedProjectId) => {
  const policy = getSavedStatePolicy(resolvedProjectId);
  if (
    policy.status === "active" &&
    (policy.ordinaryCount > SAVED_STATE_ORDINARY_LIMIT ||
      policy.pinnedCount > SAVED_STATE_PINNED_LIMIT ||
      policy.totalCount > SAVED_STATE_ORDINARY_LIMIT + SAVED_STATE_PINNED_LIMIT)
  ) {
    throw createSavedStatePolicyError(
      "SAVED_STATE_RETENTION_INVARIANT",
      "Лимит сохранений нарушен. Автоматическое удаление остановлено.",
      { policy }
    );
  }
  return policy;
};

const insertSavedStateWithRetention = ({
  id,
  name,
  createdAt,
  payload,
  resolvedProjectId,
}) => {
  const policyBefore = assertActiveSavedStatePolicyInvariant(resolvedProjectId);
  db.prepare(`
    INSERT INTO saved_states (
      id, project_id, name, created_at, payload, is_pinned, pinned_at
    ) VALUES (?, ?, ?, ?, ?, 0, NULL)
  `).run(id, resolvedProjectId, name, createdAt, payload);

  let replacedItem = null;
  if (
    policyBefore.status === "active" &&
    policyBefore.ordinaryCount === SAVED_STATE_ORDINARY_LIMIT
  ) {
    const oldestOrdinary = getOldestSavedState(resolvedProjectId, false, id);
    if (!oldestOrdinary) {
      throw createSavedStatePolicyError(
        "SAVED_STATE_RETENTION_INVARIANT",
        "Не удалось определить старейшее обычное сохранение. Операция отменена."
      );
    }
    const deleted = db.prepare(
      "DELETE FROM saved_states WHERE project_id = ? AND id = ? AND is_pinned = 0"
    ).run(resolvedProjectId, oldestOrdinary.id);
    if (deleted.changes !== 1) {
      throw createSavedStatePolicyError(
        "SAVED_STATE_RETENTION_CONFLICT",
        "Список сохранений изменился. Операция отменена."
      );
    }
    replacedItem = mapSavedStateSummary(oldestOrdinary);
  }

  return {
    item: { id, name, createdAt, isPinned: false, pinnedAt: null },
    replacedItem,
    policy: assertActiveSavedStatePolicyInvariant(resolvedProjectId),
  };
};

const saveNamedState = (name, state, projectId, principal) => {
  if (!name) {
    throw new Error("Missing name or state payload.");
  }
  const id = `save-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const createdAt = new Date().toISOString();
  const resolvedProjectId = resolveProjectId(projectId);
  const exportOverrides = {};
  if (isProjectSnapshotPayload(state?.state)) {
    exportOverrides.state = state.state;
  } else if (isProjectSnapshotPayload(state)) {
    exportOverrides.state = state;
  }
  if (Object.prototype.hasOwnProperty.call(state || {}, "viewState")) {
    exportOverrides.viewState = state.viewState;
  }
  const workspace = exportProjectWorkspace(projectId, exportOverrides, principal);
  if (!workspace) {
    throw new Error("Missing name or state payload.");
  }
  const payload = toJson(workspace, {});

  const transaction = db.transaction(() => {
    const project = db.prepare(`
      SELECT archived_at
      FROM projects
      WHERE id = ?
    `).get(resolvedProjectId);
    if (!project) {
      throw createSavedStatePolicyError(
        "SAVED_STATE_PROJECT_NOT_FOUND",
        "Project not found."
      );
    }
    if (project.archived_at !== null) {
      throw createSavedStatePolicyError(
        "SAVED_STATE_PROJECT_ARCHIVED",
        "Project is archived."
      );
    }
    return insertSavedStateWithRetention({
      id,
      name: String(name),
      createdAt,
      payload,
      resolvedProjectId,
    });
  });

  const result = transaction();
  return { ...result.item, replacedItem: result.replacedItem, policy: result.policy };
};

const SAVED_STATE_CAPTURE_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const captureNamedStateAtRevision = ({
  name,
  projectId,
  principal,
  captureId,
  expectedProjectRevision,
}) => {
  const normalizedName = typeof name === "string" ? name.trim() : "";
  if (
    !normalizedName ||
    typeof captureId !== "string" ||
    !SAVED_STATE_CAPTURE_ID_PATTERN.test(captureId) ||
    !Number.isInteger(expectedProjectRevision) ||
    expectedProjectRevision < 0
  ) {
    throw createSavedStatePolicyError(
      "SAVED_STATE_CAPTURE_INVALID",
      "Missing or invalid saved-state capture intent."
    );
  }

  const resolvedProjectId = resolveProjectId(projectId);
  const principalKey = normalizeProjectViewPrincipal(principal);
  const id = `save-${createHash("sha256")
    .update(resolvedProjectId)
    .update("\0")
    .update(principalKey)
    .update("\0")
    .update(captureId)
    .digest("hex")
    .slice(0, 32)}`;

  const transaction = db.transaction(() => {
    const existing = db.prepare(`
      SELECT id, name, created_at, payload, is_pinned, pinned_at
      FROM saved_states
      WHERE project_id = ? AND id = ?
    `).get(resolvedProjectId, id);
    if (existing) {
      let existingCapture = null;
      try {
        existingCapture = JSON.parse(existing.payload)?.capture ?? null;
      } catch {
        existingCapture = null;
      }
      if (
        existing.name !== normalizedName ||
        existingCapture?.id !== captureId ||
        existingCapture?.projectRevision !== expectedProjectRevision
      ) {
        throw createSavedStatePolicyError(
          "SAVED_STATE_IDEMPOTENCY_CONFLICT",
          "Capture id is already associated with another saved-state intent."
        );
      }
      return {
        item: mapSavedStateSummary(existing),
        replacedItem: null,
        policy: assertActiveSavedStatePolicyInvariant(resolvedProjectId),
        capture: {
          id: captureId,
          projectRevision: existingCapture.projectRevision,
          viewRevision: Number(existingCapture.viewRevision ?? 0),
          capturedAt: existingCapture.capturedAt,
          replayed: true,
        },
      };
    }

    const project = db.prepare(`
      SELECT archived_at, business_revision
      FROM projects
      WHERE id = ?
    `).get(resolvedProjectId);
    if (!project) {
      throw createSavedStatePolicyError(
        "SAVED_STATE_PROJECT_NOT_FOUND",
        "Project not found."
      );
    }
    if (project.archived_at !== null) {
      throw createSavedStatePolicyError(
        "SAVED_STATE_PROJECT_ARCHIVED",
        "Project is archived."
      );
    }

    const currentProjectRevision = Number(project.business_revision ?? 0);
    if (currentProjectRevision !== expectedProjectRevision) {
      throw createSavedStatePolicyError(
        "PROJECT_REVISION_CONFLICT",
        `Project revision conflict. Expected ${expectedProjectRevision}, current ${currentProjectRevision}.`,
        { expectedProjectRevision, currentProjectRevision }
      );
    }

    const metadata = getProjectStateMetadata(resolvedProjectId, principal);
    const capturedAt = new Date().toISOString();
    const workspace = exportProjectWorkspace(resolvedProjectId, {}, principal);
    if (!workspace) {
      throw createSavedStatePolicyError(
        "SAVED_STATE_PROJECT_NOT_FOUND",
        "Project not found."
      );
    }
    const capture = {
      id: captureId,
      projectRevision: currentProjectRevision,
      viewRevision: metadata.viewRevision,
      capturedAt,
    };
    const payload = toJson({ ...workspace, capture }, {});
    const inserted = insertSavedStateWithRetention({
      id,
      name: normalizedName,
      createdAt: capturedAt,
      payload,
      resolvedProjectId,
    });
    return {
      ...inserted,
      capture: { ...capture, replayed: false },
    };
  });

  return transaction.immediate();
};

const setSavedStatePinned = (id, pinned, projectId, options = {}) => {
  if (!id || typeof pinned !== "boolean") {
    throw createSavedStatePolicyError(
      "SAVED_STATE_INVALID_PIN_REQUEST",
      "Нужно указать сохранение и новое состояние закрепления."
    );
  }
  const resolvedProjectId = resolveProjectId(projectId);
  const transaction = db.transaction(() => {
    const target = db.prepare(`
      SELECT id, name, created_at, is_pinned, pinned_at
      FROM saved_states
      WHERE project_id = ? AND id = ?
    `).get(resolvedProjectId, id);
    if (!target) {
      throw createSavedStatePolicyError(
        "SAVED_STATE_NOT_FOUND",
        "Saved state not found."
      );
    }
    if ((Number(target.is_pinned) === 1) === pinned) {
      return {
        item: mapSavedStateSummary(target),
        displacedItem: null,
        deletedItem: null,
        policy: getSavedStatePolicy(resolvedProjectId),
      };
    }

    const policyBefore = assertActiveSavedStatePolicyInvariant(resolvedProjectId);
    let displacedItem = null;
    let deletedItem = null;

    if (pinned) {
      if (policyBefore.pinnedCount >= SAVED_STATE_PINNED_LIMIT) {
        const oldestPinned = getOldestSavedState(resolvedProjectId, true);
        if (!options.replaceOldestPinned) {
          throw createSavedStatePolicyError(
            "SAVED_STATE_PIN_LIMIT",
            "Уже закреплено 10 сохранений.",
            { oldestPinned: mapSavedStateSummary(oldestPinned), policy: policyBefore }
          );
        }
        if (!oldestPinned || options.expectedOldestPinnedId !== oldestPinned.id) {
          throw createSavedStatePolicyError(
            "SAVED_STATE_RETENTION_CONFLICT",
            "Список закреплённых сохранений изменился. Повторите действие.",
            { oldestPinned: mapSavedStateSummary(oldestPinned), policy: policyBefore }
          );
        }
        db.prepare(`
          UPDATE saved_states
          SET is_pinned = 0, pinned_at = NULL
          WHERE project_id = ? AND id = ? AND is_pinned = 1
        `).run(resolvedProjectId, oldestPinned.id);
        displacedItem = { ...mapSavedStateSummary(oldestPinned), isPinned: false, pinnedAt: null };
      }
      const pinnedAt = new Date().toISOString();
      const updated = db.prepare(`
        UPDATE saved_states
        SET is_pinned = 1, pinned_at = ?
        WHERE project_id = ? AND id = ? AND is_pinned = 0
      `).run(pinnedAt, resolvedProjectId, id);
      if (updated.changes !== 1) {
        throw createSavedStatePolicyError(
          "SAVED_STATE_RETENTION_CONFLICT",
          "Сохранение изменилось. Повторите действие."
        );
      }
    } else {
      if (
        policyBefore.status === "active" &&
        policyBefore.ordinaryCount >= SAVED_STATE_ORDINARY_LIMIT
      ) {
        const oldestOrdinary = getOldestSavedState(resolvedProjectId, false);
        if (!options.deleteOldestOrdinary) {
          throw createSavedStatePolicyError(
            "SAVED_STATE_UNPIN_REQUIRES_DELETE",
            "Снятие закрепления превысит лимит обычных сохранений.",
            { oldestOrdinary: mapSavedStateSummary(oldestOrdinary), policy: policyBefore }
          );
        }
        if (!oldestOrdinary || options.expectedDeleteId !== oldestOrdinary.id) {
          throw createSavedStatePolicyError(
            "SAVED_STATE_RETENTION_CONFLICT",
            "Список обычных сохранений изменился. Повторите действие.",
            { oldestOrdinary: mapSavedStateSummary(oldestOrdinary), policy: policyBefore }
          );
        }
        const deleted = db.prepare(
          "DELETE FROM saved_states WHERE project_id = ? AND id = ? AND is_pinned = 0"
        ).run(resolvedProjectId, oldestOrdinary.id);
        if (deleted.changes !== 1) {
          throw createSavedStatePolicyError(
            "SAVED_STATE_RETENTION_CONFLICT",
            "Список обычных сохранений изменился. Повторите действие."
          );
        }
        deletedItem = mapSavedStateSummary(oldestOrdinary);
      }
      const updated = db.prepare(`
        UPDATE saved_states
        SET is_pinned = 0, pinned_at = NULL
        WHERE project_id = ? AND id = ? AND is_pinned = 1
      `).run(resolvedProjectId, id);
      if (updated.changes !== 1) {
        throw createSavedStatePolicyError(
          "SAVED_STATE_RETENTION_CONFLICT",
          "Сохранение изменилось. Повторите действие."
        );
      }
    }

    const item = db.prepare(`
      SELECT id, name, created_at, is_pinned, pinned_at
      FROM saved_states
      WHERE project_id = ? AND id = ?
    `).get(resolvedProjectId, id);
    return {
      item: mapSavedStateSummary(item),
      displacedItem,
      deletedItem,
      policy: assertActiveSavedStatePolicyInvariant(resolvedProjectId),
    };
  });
  return transaction();
};

const deleteSavedState = (id, projectId) => {
  if (!id) {
    throw createSavedStatePolicyError("SAVED_STATE_NOT_FOUND", "Saved state not found.");
  }
  const resolvedProjectId = resolveProjectId(projectId);
  const transaction = db.transaction(() => {
    const target = db.prepare(`
      SELECT id, name, created_at, is_pinned, pinned_at
      FROM saved_states
      WHERE project_id = ? AND id = ?
    `).get(resolvedProjectId, id);
    if (!target) {
      throw createSavedStatePolicyError("SAVED_STATE_NOT_FOUND", "Saved state not found.");
    }
    const deleted = db.prepare(
      "DELETE FROM saved_states WHERE project_id = ? AND id = ?"
    ).run(resolvedProjectId, id);
    if (deleted.changes !== 1) {
      throw createSavedStatePolicyError(
        "SAVED_STATE_RETENTION_CONFLICT",
        "Сохранение изменилось. Повторите действие."
      );
    }
    return {
      deletedItem: mapSavedStateSummary(target),
      policy: assertActiveSavedStatePolicyInvariant(resolvedProjectId),
    };
  });
  return transaction();
};

const loadSavedState = (id, projectId) => {
  if (!id) return null;
  const resolvedProjectId = resolveProjectId(projectId);
  const row = db
    .prepare("SELECT payload FROM saved_states WHERE project_id = ? AND id = ?")
    .get(resolvedProjectId, id);
  if (!row) return null;
  return parseCriticalJsonField(row.payload, null, {
    table: "saved_states",
    field: "payload",
    projectId: resolvedProjectId,
    rowId: id,
  });
};

const loadSavedStatePayloadText = (id, projectId) => {
  if (!id) return null;
  const resolvedProjectId = resolveProjectId(projectId);
  const row = db.prepare(`
    SELECT id, name, created_at, payload, json_valid(payload) AS is_valid_json,
           CASE WHEN json_valid(payload) THEN json_type(payload) ELSE NULL END AS payload_type
    FROM saved_states
    WHERE project_id = ? AND id = ?
  `).get(resolvedProjectId, id);
  if (!row) return null;
  if (
    Number(row.is_valid_json) !== 1 ||
    row.payload_type !== "object" ||
    typeof row.payload !== "string"
  ) {
    const error = new Error("Сохранение повреждено и не может быть загружено.");
    error.code = "SAVED_STATE_PAYLOAD_INVALID";
    throw error;
  }
  return {
    id: row.id,
    name: row.name,
    createdAt: row.created_at,
    payloadText: row.payload,
  };
};

const inspectSavedStatePayload = (id, projectId) => {
  if (!id) return null;
  const resolvedProjectId = resolveProjectId(projectId);
  const row = db.prepare(`
    SELECT id, name, created_at, json_valid(payload) AS is_valid_json,
           CASE WHEN json_valid(payload) THEN json_type(payload) ELSE NULL END AS payload_type
    FROM saved_states
    WHERE project_id = ? AND id = ?
  `).get(resolvedProjectId, id);
  if (!row) return null;
  if (Number(row.is_valid_json) !== 1 || row.payload_type !== "object") {
    const error = new Error("Сохранение повреждено и не может быть загружено.");
    error.code = "SAVED_STATE_PAYLOAD_INVALID";
    throw error;
  }
  return {
    id: row.id,
    name: row.name,
    createdAt: row.created_at,
  };
};


// ============ Scenario Estimation Module ============

const listScenarios = (projectId) => {
  const resolvedProjectId = resolveProjectId(projectId);
  return db
    .prepare(
      'SELECT id, name, created_at FROM scenarios WHERE project_id = ? ORDER BY created_at DESC'
    )
    .all(resolvedProjectId)
    .map((row) => ({
      id: row.id,
      name: row.name,
      createdAt: row.created_at,
    }));
};

const mapScenarioRow = (row, resolvedProjectId, includeSchedule = true) => ({
  id: row.id,
  name: row.name,
  startDate: row.start_date ?? null,
  catalog: parseOptionalJsonField(row.catalog, null, {
    table: "scenarios",
    field: "catalog",
    projectId: resolvedProjectId,
    rowId: row.id,
  }),
  lines: parseCriticalJsonField(row.lines, [], {
    table: "scenarios",
    field: "lines",
    projectId: resolvedProjectId,
    rowId: row.id,
  }),
  createdAt: row.created_at,
  calculatedSchedule: includeSchedule
    ? parseOptionalJsonField(row.calculated_schedule, null, {
        table: "scenarios",
        field: "calculated_schedule",
        projectId: resolvedProjectId,
        rowId: row.id,
      })
    : null,
  planningConstraint: parseOptionalJsonField(row.planning_constraint, null, {
    table: "scenarios",
    field: "planning_constraint",
    projectId: resolvedProjectId,
    rowId: row.id,
  }),
});

const loadWorkspaceScenarios = (projectId) => {
  const resolvedProjectId = resolveProjectId(projectId);
  return db.prepare(`
    SELECT id, name, start_date, catalog, lines, created_at, calculated_schedule, planning_constraint
    FROM scenarios
    WHERE project_id = ?
    ORDER BY created_at DESC
  `).all(resolvedProjectId).map((row) => mapScenarioRow(row, resolvedProjectId));
};

const getScenario = (id, projectId, options = {}) => {
  if (!id) return null;
  const resolvedProjectId = resolveProjectId(projectId);
  const includeSchedule = options?.includeSchedule !== false;
  const selectedFields = includeSchedule
    ? 'id, name, start_date, catalog, lines, created_at, calculated_schedule, planning_constraint'
    : 'id, name, start_date, catalog, lines, created_at, planning_constraint';
  const row = db
    .prepare(`SELECT ${selectedFields} FROM scenarios WHERE project_id = ? AND id = ?`)
    .get(resolvedProjectId, id);
  if (!row) return null;
  return mapScenarioRow(row, resolvedProjectId, includeSchedule);
};

// catalog больше не сохраняется - сценарии используют каталог проекта
const validateScenarioTrialHours = (constraint) => {
  if (!constraint || !Object.hasOwn(constraint, "trialWeeklyHours")) return;
  const trial = constraint.trialWeeklyHours;
  if (!isPlainObject(trial) || Object.entries(trial).some(([id, hours]) => !id.trim() || !Number.isFinite(hours) || hours < 0)) {
    throw new Error("Invalid scenario trial weekly hours.");
  }
};

const createScenarioWithRevision = (
  name,
  lines,
  startDate,
  _catalog,
  projectId,
  calculatedSchedule,
  planningConstraint,
  expectedProjectRevision,
) => {
  validateScenarioTrialHours(planningConstraint);
  if (!name) {
    throw new Error('Missing scenario name.');
  }
  const resolvedProjectId = resolveProjectId(projectId);
  const hasExpectedRevision = expectedProjectRevision !== undefined;
  const normalizedExpectedRevision = hasExpectedRevision ? expectedProjectRevision : null;
  if (
    hasExpectedRevision &&
    (typeof normalizedExpectedRevision !== "number" ||
      !Number.isInteger(normalizedExpectedRevision) ||
      normalizedExpectedRevision < 0)
  ) {
    const error = new Error("Scenario creation requires a valid project revision.");
    error.code = "INVALID_PROJECT_REVISION";
    throw error;
  }

  const transaction = db.transaction(() => {
    assertProjectWritable(resolvedProjectId);
    const id = `scenario-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const createdAt = new Date().toISOString();
    if (normalizedExpectedRevision === null) {
      touchProjectUpdatedAt(resolvedProjectId);
    } else {
      const updated = db.prepare(`
        UPDATE projects
        SET updated_at = ?, business_revision = business_revision + 1
        WHERE id = ? AND business_revision = ? AND archived_at IS NULL
      `).run(createdAt, resolvedProjectId, normalizedExpectedRevision);
      if (updated.changes !== 1) {
        const current = db.prepare(
          "SELECT business_revision FROM projects WHERE id = ?"
        ).get(resolvedProjectId);
        const error = new Error(
          "Project changed after optimization. Recalculate before creating a scenario."
        );
        error.code = "PROJECT_REVISION_CONFLICT";
        error.currentProjectRevision = current
          ? Number(current.business_revision ?? 0)
          : null;
        throw error;
      }
    }
    db.prepare(`
      INSERT INTO scenarios (id, project_id, name, start_date, catalog, lines, created_at, calculated_schedule, planning_constraint)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      resolvedProjectId,
      String(name),
      normalizeDateString(startDate),
      toJson(null, null), // catalog не сохраняется
      toJson(lines || [], []),
      createdAt,
      toJson(calculatedSchedule ?? null, null),
      toJson(planningConstraint ?? null, null)
    );
    const revisionRow = db.prepare(
      "SELECT business_revision FROM projects WHERE id = ?"
    ).get(resolvedProjectId);
    return {
      scenario: {
        id,
        name: String(name),
        startDate: normalizeDateString(startDate),
        catalog: null,
        lines: lines || [],
        createdAt,
        calculatedSchedule: calculatedSchedule ?? null,
        planningConstraint: planningConstraint ?? null,
      },
      projectRevision: Number(revisionRow?.business_revision ?? 0),
    };
  });
  return transaction();
};

const createScenario = (...args) => createScenarioWithRevision(...args).scenario;

// catalog больше не сохраняется - сценарии используют каталог проекта
const updateScenario = (id, name, lines, startDate, _catalog, projectId, calculatedSchedule, planningConstraint) => {
  if (!id) {
    throw new Error('Missing scenario id.');
  }
  assertProjectWritable(projectId);
  touchProjectUpdatedAt(projectId);
  const resolvedProjectId = resolveProjectId(projectId);
  const existing = getScenario(id, projectId);
  if (!existing) {
    throw new Error('Scenario not found.');
  }
  validateScenarioTrialHours(planningConstraint);
  let nextConstraint = planningConstraint === undefined ? existing.planningConstraint : planningConstraint;
  if (existing.planningConstraint?.trialWeeklyHours && !Object.hasOwn(nextConstraint ?? {}, "trialWeeklyHours")) {
    nextConstraint = { ...(nextConstraint ?? { mode: "none" }), trialWeeklyHours: existing.planningConstraint.trialWeeklyHours };
  }
  db.prepare(`
    UPDATE scenarios SET name = ?, start_date = ?, catalog = ?, lines = ?, calculated_schedule = ?, planning_constraint = ?
    WHERE project_id = ? AND id = ?
  `).run(
    String(name || existing.name),
    normalizeDateString(startDate ?? existing.startDate),
    toJson(null, null), // catalog не сохраняется
    toJson(lines || existing.lines, []),
    toJson(calculatedSchedule !== undefined ? calculatedSchedule : existing.calculatedSchedule, null),
    toJson(nextConstraint, null),
    resolvedProjectId,
    id
  );
  return getScenario(id, projectId);
};

const updateScenarioWithRevision = (id, name, lines, startDate, catalog, projectId, calculatedSchedule, planningConstraint, expectedProjectRevision) => {
  if (expectedProjectRevision !== undefined && (!Number.isInteger(expectedProjectRevision) || expectedProjectRevision < 0)) {
    const error = new Error("Scenario update requires a valid project revision.");
    error.code = "INVALID_PROJECT_REVISION";
    throw error;
  }
  return db.transaction(() => {
    const resolvedProjectId = resolveProjectId(projectId);
    assertProjectWritable(resolvedProjectId);
    const before = db.prepare("SELECT business_revision FROM projects WHERE id = ?").get(resolvedProjectId);
    if (expectedProjectRevision !== undefined && Number(before?.business_revision ?? 0) !== expectedProjectRevision) {
      const error = new Error("Project changed before saving the scenario. Reload the project before saving.");
      error.code = "PROJECT_REVISION_CONFLICT";
      throw error;
    }
    if (!getScenario(id, resolvedProjectId, { includeSchedule: false })) throw new Error("Scenario not found.");
    const scenario = updateScenario(id, name, lines, startDate, catalog, resolvedProjectId, calculatedSchedule, planningConstraint);
    const after = db.prepare("SELECT business_revision FROM projects WHERE id = ?").get(resolvedProjectId);
    return { scenario, projectRevision: Number(after.business_revision) };
  }).immediate();
};

const updateScenarioSchedule = (id, calculatedSchedule, projectId) => {
  if (!id) {
    throw new Error('Missing scenario id.');
  }
  assertProjectWritable(projectId);
  touchProjectUpdatedAt(projectId);
  const resolvedProjectId = resolveProjectId(projectId);
  const existing = getScenario(id, projectId);
  if (!existing) {
    throw new Error('Scenario not found.');
  }
  db.prepare(`
    UPDATE scenarios SET calculated_schedule = ?
    WHERE project_id = ? AND id = ?
  `).run(
    toJson(calculatedSchedule, null),
    resolvedProjectId,
    id
  );
  return getScenario(id, projectId);
};

const deleteScenario = (id, projectId) => {
  if (!id) return false;
  assertProjectWritable(projectId);
  touchProjectUpdatedAt(projectId);
  const resolvedProjectId = resolveProjectId(projectId);
  const result = db
    .prepare('DELETE FROM scenarios WHERE project_id = ? AND id = ?')
    .run(resolvedProjectId, id);
  return result.changes > 0;
};

const cloneScenario = (id, newName, projectId) => {
  assertProjectWritable(projectId);
  touchProjectUpdatedAt(projectId);
  const existing = getScenario(id, projectId);
  if (!existing) {
    throw new Error('Scenario not found.');
  }
  return createScenario(
    newName || `${existing.name} (копия)`,
    existing.lines,
    existing.startDate ?? null,
    null, // catalog не копируется - сценарии используют каталог проекта
    projectId,
    existing.calculatedSchedule ?? null,
    existing.planningConstraint ?? null
  );
};

// ============ Planning optimization runs ============

const mapPlanningOptimizationRun = (row) => {
  if (!row) return null;
  return {
    projectId: row.project_id,
    runId: row.run_id,
    inputFingerprint: row.input_fingerprint,
    projectRevision: Number(row.project_revision),
    methodologyVersion: row.methodology_version,
    registryVersion: row.registry_version,
    policyVersion: row.policy_version,
    checkpointRevision: Number(row.checkpoint_revision),
    writerId: row.writer_id ?? null,
    writerLeaseUntil: row.writer_lease_until ?? null,
    executionState: row.execution_state,
    validity: row.validity,
    completeness: row.completeness,
    checkpoint: parseCriticalJsonField(row.checkpoint_json, null, {
      table: "planning_optimization_runs",
      field: "checkpoint_json",
      rowId: `${row.project_id}:${row.run_id}`,
    }),
    receipt: parseCriticalJsonField(row.receipt_json, null, {
      table: "planning_optimization_runs",
      field: "receipt_json",
      rowId: `${row.project_id}:${row.run_id}`,
    }),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
};

const getPlanningOptimizationRun = (runId, projectId) => {
  const resolvedProjectId = resolveProjectId(projectId);
  const normalizedRunId = typeof runId === "string" ? runId.trim() : "";
  if (!normalizedRunId) return null;
  const row = db.prepare(`
    SELECT * FROM planning_optimization_runs
    WHERE project_id = ? AND run_id = ?
  `).get(resolvedProjectId, normalizedRunId);
  return mapPlanningOptimizationRun(row);
};

const savePlanningOptimizationCheckpoint = (input, projectId) => {
  const resolvedProjectId = resolveProjectId(projectId);
  const runId = typeof input?.runId === "string" ? input.runId.trim() : "";
  const writerId = typeof input?.writerId === "string" ? input.writerId.trim() : "";
  const expectedCheckpointRevision = Number(input?.expectedCheckpointRevision);
  const projectRevision = Number(input?.projectRevision);
  const checkpoint = input?.checkpoint;
  if (
    !runId || !writerId ||
    !Number.isInteger(expectedCheckpointRevision) || expectedCheckpointRevision < 0 ||
    !Number.isInteger(projectRevision) || projectRevision < 0 ||
    !checkpoint || typeof checkpoint !== "object" ||
    checkpoint.runId !== runId || checkpoint.projectId !== resolvedProjectId
  ) {
    const error = new Error("Invalid planning optimization checkpoint payload.");
    error.code = "OPTIMIZATION_INVALID";
    throw error;
  }
  const requiredText = [
    "inputFingerprint", "methodologyVersion", "registryVersion", "policyVersion",
    "executionState", "validity", "completeness",
  ];
  if (requiredText.some((field) => typeof input[field] !== "string" || !input[field].trim())) {
    const error = new Error("Planning optimization checkpoint metadata is incomplete.");
    error.code = "OPTIMIZATION_INVALID";
    throw error;
  }
  if (
    Number(checkpoint.projectRevision) !== projectRevision ||
    checkpoint.inputFingerprint !== input.inputFingerprint ||
    checkpoint.methodologyVersion !== input.methodologyVersion ||
    checkpoint.registryVersion !== input.registryVersion ||
    checkpoint.policyVersion !== input.policyVersion ||
    checkpoint.executionState !== input.executionState ||
    checkpoint.validity !== input.validity ||
    checkpoint.completeness !== input.completeness
  ) {
    const error = new Error("Planning optimization checkpoint metadata does not match its payload.");
    error.code = "OPTIMIZATION_INVALID";
    throw error;
  }
  if (input.completeness === "complete") {
    const receipt = input.receipt;
    if (
      !receipt || typeof receipt !== "object" ||
      receipt.runId !== runId ||
      receipt.projectId !== resolvedProjectId ||
      Number(receipt.projectRevision) !== projectRevision ||
      receipt.inputFingerprint !== input.inputFingerprint ||
      receipt.executionState !== "complete" ||
      receipt.executionState !== input.executionState ||
      !["complete_valid", "invalid"].includes(receipt.validity) ||
      receipt.validity !== input.validity ||
      receipt.completeness !== "complete" ||
      typeof receipt.semanticResultHash !== "string" || !receipt.semanticResultHash
    ) {
      const error = new Error("Planning optimization final receipt is invalid.");
      error.code = "OPTIMIZATION_INVALID";
      throw error;
    }
  }

  const transaction = db.transaction(() => {
    const metadata = getProjectStateMetadata(resolvedProjectId);
    if (!metadata.exists) {
      const error = new Error("Project not found.");
      error.code = "PROJECT_NOT_FOUND";
      throw error;
    }
    if (metadata.projectRevision !== projectRevision) {
      const error = new Error("Planning optimization source is stale.");
      error.code = "OPTIMIZATION_STALE";
      error.currentProjectRevision = metadata.projectRevision;
      throw error;
    }

    const existing = db.prepare(`
      SELECT checkpoint_revision, writer_id, writer_lease_until
      FROM planning_optimization_runs
      WHERE project_id = ? AND run_id = ?
    `).get(resolvedProjectId, runId);
    const currentCheckpointRevision = Number(existing?.checkpoint_revision ?? 0);
    if (currentCheckpointRevision !== expectedCheckpointRevision) {
      const error = new Error("Planning optimization checkpoint revision conflict.");
      error.code = "OPTIMIZATION_REVISION_CONFLICT";
      error.currentCheckpointRevision = currentCheckpointRevision;
      throw error;
    }
    const now = new Date();
    const existingLeaseTime = existing?.writer_lease_until
      ? Date.parse(existing.writer_lease_until)
      : Number.NaN;
    if (
      existing?.writer_id && existing.writer_id !== writerId &&
      Number.isFinite(existingLeaseTime) && existingLeaseTime > now.getTime()
    ) {
      const error = new Error("Planning optimization run is active on another device.");
      error.code = "OPTIMIZATION_WRITER_CONFLICT";
      error.writerLeaseUntil = existing.writer_lease_until;
      throw error;
    }

    const checkpointRevision = currentCheckpointRevision + 1;
    const leaseSeconds = Number.isFinite(Number(input.writerLeaseSeconds))
      ? Math.max(5, Math.min(120, Math.floor(Number(input.writerLeaseSeconds))))
      : 30;
    const writerLeaseUntil = new Date(now.getTime() + leaseSeconds * 1000).toISOString();
    const timestamp = now.toISOString();
    const receipt = input.receipt && typeof input.receipt === "object" ? input.receipt : null;
    db.prepare(`
      INSERT INTO planning_optimization_runs (
        project_id, run_id, input_fingerprint, project_revision,
        methodology_version, registry_version, policy_version,
        checkpoint_revision, writer_id, writer_lease_until,
        execution_state, validity, completeness,
        checkpoint_json, receipt_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(project_id, run_id) DO UPDATE SET
        input_fingerprint = excluded.input_fingerprint,
        project_revision = excluded.project_revision,
        methodology_version = excluded.methodology_version,
        registry_version = excluded.registry_version,
        policy_version = excluded.policy_version,
        checkpoint_revision = excluded.checkpoint_revision,
        writer_id = excluded.writer_id,
        writer_lease_until = excluded.writer_lease_until,
        execution_state = excluded.execution_state,
        validity = excluded.validity,
        completeness = excluded.completeness,
        checkpoint_json = excluded.checkpoint_json,
        receipt_json = COALESCE(excluded.receipt_json, planning_optimization_runs.receipt_json),
        updated_at = excluded.updated_at
    `).run(
      resolvedProjectId, runId, input.inputFingerprint, projectRevision,
      input.methodologyVersion, input.registryVersion, input.policyVersion,
      checkpointRevision, writerId, writerLeaseUntil,
      input.executionState, input.validity, input.completeness,
      toJson({ ...checkpoint, checkpointRevision, writerId, writerLeaseUntil }),
      receipt ? toJson(receipt) : null,
      timestamp, timestamp,
    );
    return getPlanningOptimizationRun(runId, resolvedProjectId);
  });
  return transaction();
};

const releasePlanningOptimizationWriter = (runId, writerId, projectId) => {
  const resolvedProjectId = resolveProjectId(projectId);
  const transaction = db.transaction(() => {
    const existing = db.prepare(`
      SELECT writer_id
      FROM planning_optimization_runs
      WHERE project_id = ? AND run_id = ?
    `).get(resolvedProjectId, runId);
    if (!existing) return null;
    if (existing.writer_id === null) return getPlanningOptimizationRun(runId, resolvedProjectId);
    if (existing.writer_id !== writerId) return null;
    db.prepare(`
      UPDATE planning_optimization_runs
      SET writer_id = NULL, writer_lease_until = NULL, updated_at = ?
      WHERE project_id = ? AND run_id = ? AND writer_id = ?
    `).run(new Date().toISOString(), resolvedProjectId, runId, writerId);
    return getPlanningOptimizationRun(runId, resolvedProjectId);
  });
  return transaction();
};

const commitScenarioTransferPlan = (input, projectId, principal) => {
  if (
    !input ||
    typeof input !== "object" ||
    !input.snapshot ||
    typeof input.snapshot !== "object" ||
    !Array.isArray(input.snapshot.tasksData) ||
    !Array.isArray(input.snapshot.groups) ||
    !Array.isArray(input.snapshot.assignments) ||
    !Object.prototype.hasOwnProperty.call(input.snapshot, "planningPolicy")
  ) {
    throw new Error("Missing scenario transfer payload.");
  }
  if (!input.periodPlan || typeof input.periodPlan !== "object" || !input.baselineName) {
    throw new Error("Missing scenario transfer plan artifacts.");
  }
  const write = input.write;
  if (
    typeof write?.changeId !== "string" ||
    !write.changeId.trim() ||
    !Number.isInteger(write.baseProjectRevision) ||
    write.baseProjectRevision < 0
  ) {
    throw new Error("Missing scenario transfer revision.");
  }

  const resolvedProjectId = resolveProjectId(projectId);
  const transaction = db.transaction(() => {
    const currentState = loadProjectState(resolvedProjectId);
    if (!currentState) {
      const error = new Error("Project not found.");
      error.code = "PROJECT_NOT_FOUND";
      throw error;
    }

    const transferState = {
      ...currentState,
      tasksData: input.snapshot.tasksData,
      groups: input.snapshot.groups,
      assignments: input.snapshot.assignments,
      planningPolicy: input.snapshot.planningPolicy ?? null,
      projectStartDate: input.snapshot.projectStartDate ?? currentState.projectStartDate,
    };
    saveProjectState({ state: transferState, write }, resolvedProjectId, principal);
    const item = createPeriodPlanVersion(input.periodPlan, resolvedProjectId);
    const baseline = createPlanBaseline(
      String(input.baselineName),
      input.snapshot,
      resolvedProjectId
    );
    const metadata = getProjectStateMetadata(resolvedProjectId, principal);
    return {
      acknowledgment: {
        ok: true,
        applied: true,
        changeId: write.changeId.trim(),
        projectRevision: metadata.projectRevision,
        viewRevision: metadata.viewRevision,
      },
      item,
      baseline,
    };
  });

  return transaction();
};

module.exports = {
  projectObjectExists,
  DB_PATH,
  STORAGE_WARNING_INTERVAL_MS,
  STORAGE_WARNING_DISPLAY_GRACE_MS,
  isStorageWarningClaimToken,
  normalizeStorageWarningPrincipal,
  isStorageWarningEligible,
  claimStorageWarning,
  releaseStorageWarning,
  initDb,
  getMigrationStatus,
  getMigrationStatusForPath,
  applyPendingMigrations,
  runIntegrityCheck,
  getTimeDoctorConnection,
  upsertTimeDoctorConnection,
  deleteTimeDoctorConnection,
  markTimeDoctorConnectionReconnectRequired,
  getTimeTrackerConnection,
  upsertTimeTrackerConnection,
  deleteTimeTrackerConnection,
  markTimeTrackerConnectionReconnectRequired,
  loadProjectState,
  loadProjectStateSections,
  PROJECT_STATE_SECTION_NAMES,
  getResourceSafetyPreflight,
  loadProjectViewState,
  applyProjectChanges: applyRevisionCheckedChanges,
  personalHoursDrafts,
  writePersonalHoursDraft,
  previewHoursImport: (payload, projectId, principal) => reviewedImport(payload, projectId, principal, true),
  readManualMoveOutcome,
  closeManualMove,
  saveProjectState,
  exportProjectWorkspace,
  validateProjectWorkspacePayload,
  restoreProjectWorkspace,
  listSavedStates,
  getSavedStateCatalog,
  getSavedStatePolicy,
  saveNamedState,
  captureNamedStateAtRevision,
  setSavedStatePinned,
  deleteSavedState,
  loadSavedState,
  loadSavedStatePayloadText,
  inspectSavedStatePayload,
  listScenarios,
  getScenario,
  createScenario,
  createScenarioWithRevision,
  updateScenario,
  updateScenarioWithRevision,
  updateScenarioSchedule,
  deleteScenario,
  cloneScenario,
  commitScenarioTransferPlan,
  getPlanningOptimizationRun,
  savePlanningOptimizationCheckpoint,
  releasePlanningOptimizationWriter,
  // Project management
  listProjects,
  getProjectStateMetadata,
  createProject,
  setProjectArchived,
  deleteProject,
  // Plan baselines
  listPlanBaselines,
  createPlanBaseline,
  loadPlanBaseline,
  loadPlanBaselineRecord,
  deletePlanBaseline,
  // PM plan governance and historical task facts
  listPmPlanVersions,
  loadPmPlanVersion,
  createPmPlanDraft,
  approvePmPlanVersion,
  assignCorrectPmPlanVersion,
  resolveCorrectPmPlanVersion,
  previewManualPmPlan,
  commitManualPmPlan,
  deleteOrArchivePmPlanVersion,
  listTaskCompletionEvents,
  // Period plan versions
  listPeriodPlanVersions,
  createPeriodPlanVersion,
  loadPeriodPlanVersion,
  publishPeriodPlanVersion,
  deletePeriodPlanVersion,
  // Period replans
  listPeriodReplans,
  comparePeriodPlanCandidate,
  applyPeriodReplan,
  rollbackPeriodReplan,
  getPeriodReplanRollbackAvailability,
  getPeriodReplanOperationResult,
};
