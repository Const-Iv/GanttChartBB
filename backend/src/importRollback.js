const { createHash } = require("crypto");

const IMPORT_ROLLBACK_SCHEMA_VERSION = 1;
const IMPORT_ROLLBACK_MAX_BYTES = 32 * 1024 * 1024;

const SECTION_CONFIG = {
  tasks: {
    stateKey: "tasksData",
    getKey: (item) => item?.id,
    toDelete: (item) => item?.id,
  },
  groups: {
    stateKey: "groups",
    getKey: (item) => item?.id,
    toDelete: (item) => item?.id,
  },
  resources: {
    stateKey: "resources",
    getKey: (item) => item?.id,
    toDelete: (item) => item?.id,
  },
  resourceRates: {
    stateKey: "resourceRates",
    getKey: (item) => item?.id,
    toDelete: (item) => item?.id,
  },
  resourceLoads: {
    stateKey: "resourceLoads",
    getKey: (item) => item?.id,
    toDelete: (item) => item?.id,
  },
  administrativeWorkloadNorms: {
    stateKey: "administrativeWorkloadNorms",
    getKey: (item) => item?.id,
    toDelete: (item) => item?.id,
  },
  administrativeWorkloadFacts: {
    stateKey: "administrativeWorkloadFacts",
    getKey: (item) => item?.id,
    toDelete: (item) => item?.id,
  },
  resourcePayments: {
    stateKey: "resourcePayments",
    getKey: (item) => item?.id,
    toDelete: (item) => item?.id,
  },
  assignments: {
    stateKey: "assignments",
    getKey: (item) => `${item?.taskId || ""}\u0000${item?.resourceId || ""}`,
    toDelete: (item) => ({ taskId: item?.taskId, resourceId: item?.resourceId }),
  },
  resourceCalendars: {
    stateKey: "resourceCalendars",
    getKey: (item) => item?.resourceId,
    toDelete: (item) => item?.resourceId,
  },
};

const ALLOWED_SECTIONS_BY_KIND = {
  "time-doctor": new Set([
    "tasks",
    "groups",
    "resources",
    "resourceRates",
    "resourceLoads",
    "administrativeWorkloadFacts",
    "assignments",
    "resourceCalendars",
  ]),
  "payment-csv": new Set(["resourcePayments"]),
  "time-tracker": new Set(["tasks", "groups", "resources", "resourceRates", "resourceLoads", "administrativeWorkloadFacts", "assignments", "resourceCalendars"]),
};

const normalizeStableValue = (value) => {
  if (Array.isArray(value)) {
    return value.map(normalizeStableValue);
  }
  if (value && typeof value === "object") {
    return Object.keys(value)
      .sort()
      .reduce((result, key) => {
        if (value[key] !== undefined) {
          result[key] = normalizeStableValue(value[key]);
        }
        return result;
      }, {});
  }
  return value;
};

const stableStringify = (value) => JSON.stringify(normalizeStableValue(value));

const createImportRollbackError = (code, message) => {
  const error = new Error(message);
  error.code = code;
  return error;
};

const hasPatchOperations = (patch) =>
  Boolean(
    patch &&
      typeof patch === "object" &&
      ((Array.isArray(patch.upsert) && patch.upsert.length > 0) ||
        (Array.isArray(patch.delete) && patch.delete.length > 0))
  );

const assertImportChangesAllowed = (kind, changes) => {
  const allowedSections = ALLOWED_SECTIONS_BY_KIND[kind];
  if (!allowedSections) {
    throw createImportRollbackError("IMPORT_OPERATION_INVALID", "Unsupported import kind.");
  }

  Object.entries(changes || {}).forEach(([section, patch]) => {
    if (!hasPatchOperations(patch)) return;
    if (!allowedSections.has(section)) {
      throw createImportRollbackError(
        "IMPORT_OPERATION_INVALID",
        `Section ${section} is not allowed for ${kind} import.`
      );
    }
  });
};

const indexStateSection = (state, config) =>
  new Map(
    (Array.isArray(state?.[config.stateKey]) ? state[config.stateKey] : []).map((item) => [
      config.getKey(item),
      item,
    ])
  );

const collectTouchedKeys = (patch, config) => {
  const keys = new Set();
  (Array.isArray(patch?.delete) ? patch.delete : []).forEach((item) => {
    const key = typeof item === "object" ? config.getKey(item) : item;
    if (typeof key !== "string" || key.length === 0) {
      throw createImportRollbackError("IMPORT_OPERATION_INVALID", "Invalid import delete key.");
    }
    keys.add(key);
  });
  (Array.isArray(patch?.upsert) ? patch.upsert : []).forEach((item) => {
    const key = config.getKey(item);
    if (typeof key !== "string" || key.length === 0 || key === "\u0000") {
      throw createImportRollbackError("IMPORT_OPERATION_INVALID", "Invalid import upsert key.");
    }
    keys.add(key);
  });
  return Array.from(keys).sort();
};

const createImportRollbackManifest = ({ kind, beforeState, afterState, changes }) => {
  assertImportChangesAllowed(kind, changes);
  const sections = {};

  Object.entries(SECTION_CONFIG).forEach(([section, config]) => {
    const patch = changes?.[section];
    if (!hasPatchOperations(patch)) return;
    const beforeByKey = indexStateSection(beforeState, config);
    const afterByKey = indexStateSection(afterState, config);
    const records = collectTouchedKeys(patch, config)
      .map((key) => ({
        key,
        before: beforeByKey.get(key) ?? null,
        after: afterByKey.get(key) ?? null,
      }))
      .filter((record) => stableStringify(record.before) !== stableStringify(record.after));
    if (records.length > 0) {
      sections[section] = records;
    }
  });

  const manifest = {
    schemaVersion: IMPORT_ROLLBACK_SCHEMA_VERSION,
    kind,
    sections,
  };
  const manifestJson = stableStringify(manifest);
  const sizeBytes = Buffer.byteLength(manifestJson);
  if (sizeBytes > IMPORT_ROLLBACK_MAX_BYTES) {
    throw createImportRollbackError(
      "IMPORT_ROLLBACK_TOO_LARGE",
      "Import rollback data is too large; import was not applied."
    );
  }
  return {
    manifest,
    manifestJson,
    checksum: createHash("sha256").update(manifestJson).digest("hex"),
    sizeBytes,
  };
};

const parseAndVerifyImportRollbackManifest = (manifestJson, expectedChecksum) => {
  let manifest;
  try {
    manifest = JSON.parse(manifestJson);
  } catch {
    throw createImportRollbackError("IMPORT_ROLLBACK_CORRUPT", "Import rollback data is corrupted.");
  }
  if (
    manifest?.schemaVersion !== IMPORT_ROLLBACK_SCHEMA_VERSION ||
    !ALLOWED_SECTIONS_BY_KIND[manifest?.kind] ||
    !manifest?.sections ||
    typeof manifest.sections !== "object"
  ) {
    throw createImportRollbackError("IMPORT_ROLLBACK_CORRUPT", "Import rollback data is invalid.");
  }
  const canonicalJson = stableStringify(manifest);
  const checksum = createHash("sha256").update(canonicalJson).digest("hex");
  if (checksum !== expectedChecksum || canonicalJson !== manifestJson) {
    throw createImportRollbackError("IMPORT_ROLLBACK_CORRUPT", "Import rollback checksum mismatch.");
  }
  assertImportChangesAllowed(
    manifest.kind,
    Object.fromEntries(Object.keys(manifest.sections).map((section) => [section, { upsert: [{}] }]))
  );
  return manifest;
};

const buildImportRollbackChanges = ({ currentState, manifest }) => {
  const touchedKeysBySection = new Map(
    Object.entries(manifest.sections).map(([section, records]) => [
      section,
      new Set(records.map((record) => record?.key).filter((key) => typeof key === "string")),
    ])
  );
  const createdKeysBySection = new Map(
    Object.entries(manifest.sections).map(([section, records]) => [
      section,
      new Set(
        records
          .filter((record) => record?.before === null && record?.after !== null)
          .map((record) => record.key)
      ),
    ])
  );
  const touched = (section, key) => touchedKeysBySection.get(section)?.has(key) === true;
  const created = (section, key) => createdKeysBySection.get(section)?.has(key) === true;
  const conflict = () => {
    throw createImportRollbackError(
      "IMPORT_ROLLBACK_CONFLICT",
      "Imported data is referenced by later changes. Rollback was not applied."
    );
  };

  (Array.isArray(currentState?.tasksData) ? currentState.tasksData : []).forEach((task) => {
    if (touched("tasks", task.id)) return;
    if (created("groups", task.groupId)) conflict();
    if (created("tasks", task.parentId)) conflict();
    if ((Array.isArray(task.dependencies) ? task.dependencies : []).some((id) => created("tasks", id))) {
      conflict();
    }
    if ((Array.isArray(task.assignedResources) ? task.assignedResources : []).some((id) => created("resources", id))) {
      conflict();
    }
  });
  (Array.isArray(currentState?.assignments) ? currentState.assignments : []).forEach((assignment) => {
    const key = SECTION_CONFIG.assignments.getKey(assignment);
    if (touched("assignments", key)) return;
    if (created("tasks", assignment.taskId) || created("resources", assignment.resourceId)) conflict();
  });
  [
    ["resourceRates", "resourceRates"],
    ["resourceLoads", "resourceLoads"],
    ["resourcePayments", "resourcePayments"],
  ].forEach(([section, stateKey]) => {
    (Array.isArray(currentState?.[stateKey]) ? currentState[stateKey] : []).forEach((record) => {
      if (!touched(section, record.id) && created("resources", record.resourceId)) conflict();
    });
  });
  (Array.isArray(currentState?.resourceCalendars) ? currentState.resourceCalendars : []).forEach((calendar) => {
    if (!touched("resourceCalendars", calendar.resourceId) && created("resources", calendar.resourceId)) {
      conflict();
    }
  });
  [
    ["administrativeWorkloadNorms", "administrativeWorkloadNorms"],
    ["administrativeWorkloadFacts", "administrativeWorkloadFacts"],
  ].forEach(([section, stateKey]) => {
    (Array.isArray(currentState?.[stateKey]) ? currentState[stateKey] : []).forEach((record) => {
      if (!touched(section, record.id) && created("resources", record.resourceId)) conflict();
    });
  });

  const changes = {};

  Object.entries(manifest.sections).forEach(([section, records]) => {
    const config = SECTION_CONFIG[section];
    if (!config || !Array.isArray(records)) {
      throw createImportRollbackError("IMPORT_ROLLBACK_CORRUPT", "Import rollback section is invalid.");
    }
    const currentByKey = indexStateSection(currentState, config);
    const upsert = [];
    const remove = [];

    records.forEach((record) => {
      if (!record || typeof record.key !== "string") {
        throw createImportRollbackError("IMPORT_ROLLBACK_CORRUPT", "Import rollback record is invalid.");
      }
      const current = currentByKey.get(record.key) ?? null;
      if (stableStringify(current) !== stableStringify(record.after ?? null)) {
        throw createImportRollbackError(
          "IMPORT_ROLLBACK_CONFLICT",
          "Imported data changed after the import. Rollback was not applied."
        );
      }
      if (record.before === null || record.before === undefined) {
        if (record.after !== null && record.after !== undefined) {
          remove.push(config.toDelete(record.after));
        }
      } else {
        upsert.push(record.before);
      }
    });

    if (upsert.length > 0 || remove.length > 0) {
      changes[section] = {
        ...(upsert.length > 0 ? { upsert } : {}),
        ...(remove.length > 0 ? { delete: remove } : {}),
      };
    }
  });

  return changes;
};

module.exports = {
  ALLOWED_SECTIONS_BY_KIND,
  IMPORT_ROLLBACK_MAX_BYTES,
  IMPORT_ROLLBACK_SCHEMA_VERSION,
  assertImportChangesAllowed,
  buildImportRollbackChanges,
  createImportRollbackError,
  createImportRollbackManifest,
  parseAndVerifyImportRollbackManifest,
  stableStringify,
};
