import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const RELEASE_SCHEMA_VERSION = "gantt-bb-release/v1";
const RELEASE_ID_PATTERN = /^\d{8}T\d{6}Z-[0-9a-f]{12}$/;
const FULL_SHA_PATTERN = /^[0-9a-f]{40}$/;
const SHA256_PATTERN = /^[0-9a-f]{64}$/;
const IMAGE_ID_PATTERN = /^sha256:[0-9a-f]{64}$/;
const DEFAULT_MINIMUM_FREE_AFTER_BYTES = 2 * 1024 ** 3;

const ALLOWED_RETENTION_CLASSES = new Set([
  "successful",
  "prepared",
  "failed_recovered",
  "quarantine",
  "hold",
]);

const ALLOWED_TRANSITIONS = new Map([
  ["prepared", new Set(["migration_required", "migration_ready", "backend_active", "rollback_previewed", "failed_recovered", "changed_unverified", "pruned"])],
  ["migration_required", new Set(["migration_ready", "failed_recovered", "changed_unverified", "pruned"])],
  ["migration_ready", new Set(["backend_active", "failed_recovered", "changed_unverified"])],
  ["backend_active", new Set(["frontend_active", "failed_recovered", "changed_unverified"])],
  ["frontend_active", new Set(["active_observing", "failed_recovered", "changed_unverified"])],
  ["active_observing", new Set(["stable", "failed_recovered", "changed_unverified", "rollback_previewed"])],
  ["stable", new Set(["rollback_previewed", "pruned"])],
  ["failed_recovered", new Set(["rollback_previewed", "pruned"])],
  ["changed_unverified", new Set(["rollback_previewed"])],
  ["rollback_previewed", new Set(["rollback_in_progress", "changed_unverified"])],
  ["rollback_in_progress", new Set(["stable", "rolled_back", "rollback_failed"])],
  ["rolled_back", new Set(["stable", "rollback_previewed", "pruned"])],
  ["rollback_failed", new Set(["rollback_previewed"])],
]);

const SENSITIVE_KEY_PATTERN = /(?:password|token|secret|credential|private.?key|connection.?string|ssh.?key|env.?contents?)/i;

const redactSensitiveText = (value) => String(value ?? "")
  .replace(
    /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/gi,
    "[REDACTED_PRIVATE_KEY]",
  )
  .replace(/:\/\/([^:\s/]+):([^@\s/]+)@/g, "://$1:[REDACTED]@")
  .replace(/\bauthorization\s*:\s*(?:bearer|basic)\s+[^\s,;]+/gi, "authorization: [REDACTED]")
  .replace(/\bgh[pousr]_[A-Za-z0-9_]{20,}\b/g, "[REDACTED_GITHUB_TOKEN]")
  .replace(
    /\b(password|passwd|token|api[_-]?key|auth[_-]?secret|session[_-]?secret|connection[_-]?string)\b\s*[:=]\s*([^\s,;]+)/gi,
    "$1=[REDACTED]",
  );

const isPlainObject = (value) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
};

const canonicalize = (value) => {
  if (value === null || typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("Canonical JSON does not allow non-finite numbers.");
    return value;
  }
  if (Array.isArray(value)) return value.map((entry) => canonicalize(entry));
  if (isPlainObject(value)) {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => {
          const entry = value[key];
          if (entry === undefined) throw new Error(`Canonical JSON does not allow undefined at ${key}.`);
          return [key, canonicalize(entry)];
        }),
    );
  }
  throw new Error(`Canonical JSON does not support value type ${typeof value}.`);
};

const canonicalJson = (value) => JSON.stringify(canonicalize(value));

const sha256Text = (value) => crypto.createHash("sha256").update(String(value), "utf8").digest("hex");
const sha256Value = (value) => sha256Text(canonicalJson(value));

const assertIsoDate = (value, field) => {
  if (typeof value !== "string" || !value || Number.isNaN(Date.parse(value))) {
    throw new Error(`${field} must be an ISO-8601 timestamp.`);
  }
  return value;
};

const assertFullSha = (value, field) => {
  if (typeof value !== "string" || !FULL_SHA_PATTERN.test(value)) {
    throw new Error(`${field} must be a lowercase 40-character Git SHA.`);
  }
  return value;
};

const assertSha256 = (value, field) => {
  if (typeof value !== "string" || !SHA256_PATTERN.test(value)) {
    throw new Error(`${field} must be a lowercase SHA-256 digest.`);
  }
  return value;
};

const assertSafeSlug = (value, field) => {
  if (typeof value !== "string" || !/^[0-9A-Za-z._-]+$/.test(value)) {
    throw new Error(`${field} must contain only safe slug characters.`);
  }
  return value;
};

const assertReleaseId = (value) => {
  if (typeof value !== "string" || !RELEASE_ID_PATTERN.test(value)) {
    throw new Error("releaseId must match YYYYMMDDTHHMMSSZ-<target-sha12>.");
  }
  return value;
};

const createReleaseId = ({ now = new Date(), targetSha }) => {
  const sha = assertFullSha(String(targetSha ?? "").toLowerCase(), "targetSha");
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) {
    throw new Error("now must be a valid Date.");
  }
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  return `${stamp}-${sha.slice(0, 12)}`;
};

const assertManagedRelativePath = (value) => {
  if (
    typeof value !== "string"
    || value.length === 0
    || value.includes("\\")
    || value.includes("\0")
    || value.includes("//")
    || path.posix.isAbsolute(value)
  ) {
    throw new Error("Managed relative path is invalid.");
  }
  const normalized = path.posix.normalize(value);
  if (normalized !== value || normalized === "." || normalized === ".." || normalized.startsWith("../")) {
    throw new Error("Managed relative path must stay inside its managed root.");
  }
  return value;
};

const resolveManagedPath = ({ root, relativePath, requireExisting = false }) => {
  const safeRelativePath = assertManagedRelativePath(relativePath);
  const resolvedRoot = path.resolve(root);
  const resolvedPath = path.resolve(resolvedRoot, ...safeRelativePath.split("/"));
  if (resolvedPath === resolvedRoot || !resolvedPath.startsWith(`${resolvedRoot}${path.sep}`)) {
    throw new Error("Managed relative path escaped its root.");
  }

  let cursor = resolvedRoot;
  if (fs.existsSync(cursor) && fs.lstatSync(cursor).isSymbolicLink()) {
    throw new Error("Managed root must not be a symlink.");
  }
  for (const segment of safeRelativePath.split("/")) {
    cursor = path.join(cursor, segment);
    if (!fs.existsSync(cursor)) break;
    if (fs.lstatSync(cursor).isSymbolicLink()) {
      throw new Error(`Managed path must not traverse a symlink: ${safeRelativePath}`);
    }
  }
  if (requireExisting && !fs.existsSync(resolvedPath)) {
    throw new Error(`Managed path does not exist: ${safeRelativePath}`);
  }
  return resolvedPath;
};

const assertSafeEvidence = (value, field = "evidence") => {
  if (Array.isArray(value)) {
    value.forEach((entry, index) => assertSafeEvidence(entry, `${field}[${index}]`));
    return value;
  }
  if (!isPlainObject(value)) return value;
  for (const [key, entry] of Object.entries(value)) {
    if (SENSITIVE_KEY_PATTERN.test(key) && !/(?:sha256|digest)$/i.test(key)) {
      throw new Error(`${field}.${key} is a forbidden sensitive evidence field.`);
    }
    assertSafeEvidence(entry, `${field}.${key}`);
  }
  return value;
};

const validateReleaseManifest = (manifest) => {
  if (!isPlainObject(manifest)) throw new Error("Release manifest must be an object.");
  if (manifest.schemaVersion !== RELEASE_SCHEMA_VERSION || manifest.managedBy !== RELEASE_SCHEMA_VERSION) {
    throw new Error(`Release manifest must use ${RELEASE_SCHEMA_VERSION}.`);
  }
  assertReleaseId(manifest.releaseId);
  assertIsoDate(manifest.createdAt, "createdAt");
  assertIsoDate(manifest.capturedAt, "capturedAt");

  if (!isPlainObject(manifest.target)) throw new Error("target must be an object.");
  const targetSha = assertFullSha(manifest.target.gitSha, "target.gitSha");
  if (
    typeof manifest.target.backendImageRef !== "string"
    || !manifest.target.backendImageRef.endsWith(`:${targetSha}`)
  ) {
    throw new Error("target.backendImageRef must use the exact full target Git SHA tag.");
  }
  assertSha256(manifest.target.backendArchiveSha256, "target.backendArchiveSha256");
  if (
    manifest.target.backendImageId !== undefined
    && (typeof manifest.target.backendImageId !== "string" || !IMAGE_ID_PATTERN.test(manifest.target.backendImageId))
  ) {
    throw new Error("target.backendImageId must be a content-addressed image ID when present.");
  }
  assertSha256(manifest.target.frontendTreeSha256, "target.frontendTreeSha256");
  if (manifest.target.frontendSourceTreeSha256 !== undefined) {
    assertSha256(manifest.target.frontendSourceTreeSha256, "target.frontendSourceTreeSha256");
    assertSha256(
      manifest.target.frontendCompatibilityPlanSha256,
      "target.frontendCompatibilityPlanSha256",
    );
  } else if (manifest.target.frontendCompatibilityPlanSha256 !== undefined) {
    throw new Error("target.frontendCompatibilityPlanSha256 requires frontendSourceTreeSha256.");
  }

  if (!isPlainObject(manifest.previous)) throw new Error("previous must be an object.");
  assertSafeSlug(manifest.previous.releaseId, "previous.releaseId");
  const previousSha = assertFullSha(manifest.previous.gitSha, "previous.gitSha");
  if (
    typeof manifest.previous.backendImageRef !== "string"
    || !manifest.previous.backendImageRef.endsWith(`:${previousSha}`)
  ) {
    throw new Error("previous.backendImageRef must use an immutable full Git SHA tag.");
  }
  if (typeof manifest.previous.backendImageId !== "string" || !IMAGE_ID_PATTERN.test(manifest.previous.backendImageId)) {
    throw new Error("previous.backendImageId must be a content-addressed image ID.");
  }
  assertFullSha(manifest.previous.backendRevision, "previous.backendRevision");
  assertManagedRelativePath(manifest.previous.frontendPath);
  if (manifest.previous.frontendPath !== `frontend/${manifest.previous.releaseId}`) {
    throw new Error("previous.frontendPath must identify the exact previous release directory.");
  }
  assertSha256(manifest.previous.frontendTreeSha256, "previous.frontendTreeSha256");

  if (!isPlainObject(manifest.database)) throw new Error("database must be an object.");
  assertManagedRelativePath(manifest.database.backupPath);
  if (!Number.isSafeInteger(manifest.database.sizeBytes) || manifest.database.sizeBytes < 0) {
    throw new Error("database.sizeBytes must be a non-negative safe integer.");
  }
  assertSha256(manifest.database.sha256, "database.sha256");
  if (manifest.database.integrity !== "ok") throw new Error("database.integrity must be ok.");
  assertSha256(manifest.database.logicalManifestSha256, "database.logicalManifestSha256");
  assertSha256(manifest.database.appliedMigrationsSha256, "database.appliedMigrationsSha256");
  if (!Array.isArray(manifest.database.pendingBefore) || !Array.isArray(manifest.database.sidecars)) {
    throw new Error("database.pendingBefore and database.sidecars must be arrays.");
  }
  for (const [index, sidecar] of manifest.database.sidecars.entries()) {
    if (!isPlainObject(sidecar)) throw new Error(`database.sidecars[${index}] must be an object.`);
    assertManagedRelativePath(sidecar.path);
    assertSha256(sidecar.sha256, `database.sidecars[${index}].sha256`);
  }

  if (!isPlainObject(manifest.runtime)) throw new Error("runtime must be an object.");
  assertSafeSlug(manifest.runtime.composeProject, "runtime.composeProject");
  assertSafeSlug(manifest.runtime.dataVolume, "runtime.dataVolume");
  assertSha256(manifest.runtime.composeFileSha256, "runtime.composeFileSha256");
  if (manifest.runtime.publicBuildEnvSha256 !== null) {
    assertSha256(manifest.runtime.publicBuildEnvSha256, "runtime.publicBuildEnvSha256");
  }

  if (!isPlainObject(manifest.retention)) throw new Error("retention must be an object.");
  if (!ALLOWED_RETENTION_CLASSES.has(manifest.retention.class)) {
    throw new Error("retention.class is invalid.");
  }
  if (manifest.retention.protectedUntil !== null) {
    assertIsoDate(manifest.retention.protectedUntil, "retention.protectedUntil");
  }
  if (typeof manifest.retention.manualHold !== "boolean") {
    throw new Error("retention.manualHold must be boolean.");
  }

  assertSafeEvidence(manifest);
  return manifest;
};

const ensurePrivateDirectory = (directoryPath) => {
  fs.mkdirSync(directoryPath, { recursive: true, mode: 0o700 });
  fs.chmodSync(directoryPath, 0o700);
};

const writeExclusiveFile = (filePath, contents) => {
  const handle = fs.openSync(filePath, fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_WRONLY, 0o600);
  try {
    fs.writeFileSync(handle, contents, "utf8");
    fs.fsyncSync(handle);
  } finally {
    fs.closeSync(handle);
  }
  fs.chmodSync(filePath, 0o600);
};

const writeAtomicJson = (filePath, value) => {
  assertSafeEvidence(value);
  const directoryPath = path.dirname(filePath);
  ensurePrivateDirectory(directoryPath);
  const tempPath = path.join(
    directoryPath,
    `.${path.basename(filePath)}.${process.pid}.${crypto.randomBytes(6).toString("hex")}.tmp`,
  );
  writeExclusiveFile(tempPath, `${canonicalJson(value)}\n`);
  try {
    fs.renameSync(tempPath, filePath);
  } catch (error) {
    fs.rmSync(tempPath, { force: true });
    throw error;
  }
};

const appendReleaseEvent = ({ bundleDir, event }) => {
  assertSafeEvidence(event);
  const eventPath = path.join(bundleDir, "events.ndjson");
  fs.appendFileSync(eventPath, `${canonicalJson(event)}\n`, { encoding: "utf8", mode: 0o600, flag: "a" });
  fs.chmodSync(eventPath, 0o600);
  return eventPath;
};

const sealReleaseBundle = ({ rollbackRoot, manifest }) => {
  const validatedManifest = validateReleaseManifest(manifest);
  ensurePrivateDirectory(rollbackRoot);
  const releasesRoot = path.join(rollbackRoot, "releases");
  ensurePrivateDirectory(releasesRoot);
  const bundleDir = path.join(releasesRoot, validatedManifest.releaseId);
  if (fs.existsSync(bundleDir)) {
    throw new Error(`Release bundle already exists: ${validatedManifest.releaseId}`);
  }
  fs.mkdirSync(bundleDir, { mode: 0o700 });

  const manifestDigest = sha256Value(validatedManifest);
  const preparedAt = validatedManifest.capturedAt;
  try {
    writeExclusiveFile(path.join(bundleDir, "manifest.json"), `${canonicalJson(validatedManifest)}\n`);
    writeExclusiveFile(path.join(bundleDir, "manifest.sha256"), `${manifestDigest}\n`);
    writeAtomicJson(path.join(bundleDir, "state.json"), {
      releaseId: validatedManifest.releaseId,
      status: "prepared",
      updatedAt: preparedAt,
      manifestSha256: manifestDigest,
    });
    appendReleaseEvent({
      bundleDir,
      event: {
        type: "STATE_TRANSITION",
        releaseId: validatedManifest.releaseId,
        from: "preparing",
        to: "prepared",
        at: preparedAt,
        manifestSha256: manifestDigest,
      },
    });
  } catch (error) {
    fs.rmSync(bundleDir, { recursive: true, force: true });
    throw error;
  }

  return { bundleDir, manifestSha256: manifestDigest };
};

const transitionReleaseState = ({ bundleDir, expectedFrom, to, at = new Date().toISOString(), evidence = {} }) => {
  assertIsoDate(at, "transition.at");
  assertSafeEvidence(evidence);
  const statePath = path.join(bundleDir, "state.json");
  const state = JSON.parse(fs.readFileSync(statePath, "utf8"));
  if (state.status !== expectedFrom) {
    throw new Error(`Release state drift: expected ${expectedFrom}, got ${state.status}.`);
  }
  if (!ALLOWED_TRANSITIONS.get(expectedFrom)?.has(to)) {
    throw new Error(`Invalid release state transition: ${expectedFrom} -> ${to}.`);
  }
  const nextState = {
    ...state,
    status: to,
    updatedAt: at,
    lastEvidenceSha256: sha256Value(evidence),
  };
  writeAtomicJson(statePath, nextState);
  appendReleaseEvent({
    bundleDir,
    event: {
      type: "STATE_TRANSITION",
      releaseId: state.releaseId,
      from: expectedFrom,
      to,
      at,
      evidence,
      stateSha256: sha256Value(nextState),
    },
  });
  return nextState;
};

const assertReleaseTransition = (from, to) => {
  if (!ALLOWED_TRANSITIONS.get(from)?.has(to)) {
    throw new Error(`Invalid release state transition: ${from} -> ${to}.`);
  }
  return { from, to };
};

const hashFileStreaming = (filePath) => {
  const hash = crypto.createHash("sha256");
  const handle = fs.openSync(filePath, "r");
  const buffer = Buffer.allocUnsafe(1024 * 1024);
  try {
    while (true) {
      const bytesRead = fs.readSync(handle, buffer, 0, buffer.length, null);
      if (bytesRead === 0) break;
      hash.update(buffer.subarray(0, bytesRead));
    }
  } finally {
    fs.closeSync(handle);
  }
  return hash.digest("hex");
};

const compareUtf8Bytes = (left, right) => Buffer.compare(
  Buffer.from(left, "utf8"),
  Buffer.from(right, "utf8"),
);

const buildFrontendTreeManifest = (rootPath) => {
  const resolvedRoot = path.resolve(rootPath);
  const rootStat = fs.lstatSync(resolvedRoot);
  if (rootStat.isSymbolicLink()) throw new Error("Frontend tree root must not be a symlink.");
  if (!rootStat.isDirectory()) throw new Error("Frontend tree root must be a directory.");

  const files = [];
  const visit = (directoryPath, relativeDirectory) => {
    const entries = fs.readdirSync(directoryPath, { withFileTypes: true }).sort((left, right) =>
      left.name < right.name ? -1 : left.name > right.name ? 1 : 0,
    );
    for (const entry of entries) {
      const absolutePath = path.join(directoryPath, entry.name);
      const relativePath = relativeDirectory
        ? `${relativeDirectory}/${entry.name}`
        : entry.name;
      const stat = fs.lstatSync(absolutePath);
      if (stat.isSymbolicLink()) throw new Error(`Frontend tree contains a symlink: ${relativePath}`);
      if (stat.isDirectory()) {
        visit(absolutePath, relativePath);
        continue;
      }
      if (!stat.isFile()) throw new Error(`Frontend tree contains a non-file entry: ${relativePath}`);
      files.push({
        path: assertManagedRelativePath(relativePath),
        sizeBytes: stat.size,
        sha256: hashFileStreaming(absolutePath),
      });
    }
  };
  visit(resolvedRoot, "");
  files.sort((left, right) => compareUtf8Bytes(left.path, right.path));
  const treeSha256 = sha256Value(files);
  return { schemaVersion: "gantt-bb-frontend-tree/v1", files, treeSha256 };
};

const validateFrontendTreeManifest = (manifest, field = "frontendManifest") => {
  if (!isPlainObject(manifest) || manifest.schemaVersion !== "gantt-bb-frontend-tree/v1") {
    throw new Error(`${field} must use gantt-bb-frontend-tree/v1.`);
  }
  if (!Array.isArray(manifest.files)) throw new Error(`${field}.files must be an array.`);
  const files = manifest.files.map((file, index) => {
    if (!isPlainObject(file)) throw new Error(`${field}.files[${index}] must be an object.`);
    const relativePath = assertManagedRelativePath(file.path);
    if (!Number.isSafeInteger(file.sizeBytes) || file.sizeBytes < 0) {
      throw new Error(`${field}.files[${index}].sizeBytes must be a non-negative safe integer.`);
    }
    return {
      path: relativePath,
      sizeBytes: file.sizeBytes,
      sha256: assertSha256(file.sha256, `${field}.files[${index}].sha256`),
    };
  });
  const sorted = [...files].sort((left, right) => compareUtf8Bytes(left.path, right.path));
  if (canonicalJson(files) !== canonicalJson(sorted)) {
    throw new Error(`${field}.files must use canonical bytewise path order.`);
  }
  if (new Set(files.map((file) => file.path)).size !== files.length) {
    throw new Error(`${field}.files contains duplicate paths.`);
  }
  const filePaths = new Set(files.map((file) => file.path));
  for (const file of files) {
    let separator = file.path.lastIndexOf("/");
    while (separator > 0) {
      const ancestor = file.path.slice(0, separator);
      if (filePaths.has(ancestor)) {
        throw new Error(`${field}.files contains a file/directory path conflict: ${ancestor}.`);
      }
      separator = ancestor.lastIndexOf("/");
    }
  }
  const treeSha256 = assertSha256(manifest.treeSha256, `${field}.treeSha256`);
  if (sha256Value(files) !== treeSha256) throw new Error(`${field} tree digest drifted.`);
  return { schemaVersion: "gantt-bb-frontend-tree/v1", files, treeSha256 };
};

const buildFrontendCompatibilityPlan = ({ sourceManifest, previousSourceManifest }) => {
  const source = validateFrontendTreeManifest(sourceManifest, "sourceManifest");
  const previous = validateFrontendTreeManifest(previousSourceManifest, "previousSourceManifest");
  const sourcePaths = new Set(source.files.map((file) => file.path));
  const compatibilityFiles = previous.files.filter(
    (file) => file.path.startsWith("_next/static/") && !sourcePaths.has(file.path),
  );
  const finalFiles = [...source.files, ...compatibilityFiles].sort(
    (left, right) => compareUtf8Bytes(left.path, right.path),
  );
  const finalManifest = validateFrontendTreeManifest({
    schemaVersion: "gantt-bb-frontend-tree/v1",
    files: finalFiles,
    treeSha256: sha256Value(finalFiles),
  }, "frontendCompatibilityPlan.finalManifest");
  const plan = {
    schemaVersion: "gantt-bb-frontend-compatibility/v1",
    sourceTreeSha256: source.treeSha256,
    previousSourceTreeSha256: previous.treeSha256,
    compatibilityFiles,
    finalManifest,
  };
  return { ...plan, planSha256: sha256Value(plan) };
};

const validateFrontendCompatibilityPlan = (plan) => {
  if (!isPlainObject(plan) || plan.schemaVersion !== "gantt-bb-frontend-compatibility/v1") {
    throw new Error("Frontend compatibility plan must use gantt-bb-frontend-compatibility/v1.");
  }
  const planSha256 = assertSha256(plan.planSha256, "frontendCompatibilityPlan.planSha256");
  const planBody = { ...plan };
  delete planBody.planSha256;
  if (sha256Value(planBody) !== planSha256) throw new Error("Frontend compatibility plan digest drifted.");
  const sourceTreeSha256 = assertSha256(
    plan.sourceTreeSha256,
    "frontendCompatibilityPlan.sourceTreeSha256",
  );
  const previousSourceTreeSha256 = assertSha256(
    plan.previousSourceTreeSha256,
    "frontendCompatibilityPlan.previousSourceTreeSha256",
  );
  if (!Array.isArray(plan.compatibilityFiles)) {
    throw new Error("Frontend compatibility plan files must be an array.");
  }
  const finalManifest = validateFrontendTreeManifest(plan.finalManifest, "frontendCompatibilityPlan.finalManifest");
  const finalByPath = new Map(finalManifest.files.map((file) => [file.path, file]));
  const compatibilityFiles = plan.compatibilityFiles.map((file, index) => {
    const entryManifest = validateFrontendTreeManifest({
      schemaVersion: "gantt-bb-frontend-tree/v1",
      files: [file],
      treeSha256: sha256Value([file]),
    }, `frontendCompatibilityPlan.compatibilityFiles[${index}]`);
    const entry = entryManifest.files[0];
    if (!entry.path.startsWith("_next/static/")) {
      throw new Error("Frontend compatibility files must stay under _next/static/.");
    }
    if (canonicalJson(finalByPath.get(entry.path)) !== canonicalJson(entry)) {
      throw new Error("Frontend compatibility file drifted from the final manifest.");
    }
    return entry;
  });
  const compatibilityPaths = new Set(compatibilityFiles.map((file) => file.path));
  if (compatibilityPaths.size !== compatibilityFiles.length) {
    throw new Error("Frontend compatibility plan contains duplicate paths.");
  }
  const sourceFiles = finalManifest.files.filter((file) => !compatibilityPaths.has(file.path));
  if (sha256Value(sourceFiles) !== sourceTreeSha256) {
    throw new Error("Frontend compatibility source tree digest drifted.");
  }
  return {
    schemaVersion: "gantt-bb-frontend-compatibility/v1",
    sourceTreeSha256,
    previousSourceTreeSha256,
    compatibilityFiles,
    finalManifest,
    planSha256,
  };
};

const copyFrontendTree = (sourcePath, targetPath) => {
  const sourceStat = fs.lstatSync(sourcePath);
  if (sourceStat.isSymbolicLink()) throw new Error(`Frontend tree contains a symlink: ${sourcePath}`);
  if (sourceStat.isDirectory()) {
    fs.mkdirSync(targetPath, { mode: sourceStat.mode & 0o777 });
    for (const entry of fs.readdirSync(sourcePath).sort((left, right) => left < right ? -1 : left > right ? 1 : 0)) {
      copyFrontendTree(path.join(sourcePath, entry), path.join(targetPath, entry));
    }
    return;
  }
  if (!sourceStat.isFile()) throw new Error(`Frontend tree contains a non-file entry: ${sourcePath}`);
  fs.copyFileSync(sourcePath, targetPath, fs.constants.COPYFILE_EXCL);
  fs.chmodSync(targetPath, sourceStat.mode & 0o777);
};

const stageFrontendRelease = ({
  sourcePath,
  releasesRoot,
  releaseId,
  expectedTreeSha256,
  compatibilitySourcePath = /** @type {string | null} */ (null),
  compatibilityPlan = /** @type {ReturnType<typeof buildFrontendCompatibilityPlan> | null} */ (null),
  renameFile = fs.renameSync,
}) => {
  assertReleaseId(releaseId);
  assertSha256(expectedTreeSha256, "expectedTreeSha256");
  const resolvedSourcePath = path.resolve(sourcePath);
  const resolvedReleasesRoot = path.resolve(releasesRoot);
  buildFrontendTreeManifest(resolvedSourcePath);
  fs.mkdirSync(resolvedReleasesRoot, { recursive: true, mode: 0o755 });
  if (fs.lstatSync(resolvedReleasesRoot).isSymbolicLink()) {
    throw new Error("Frontend releases root must not be a symlink.");
  }
  const releasePath = path.join(resolvedReleasesRoot, releaseId);
  const stagingPath = `${releasePath}.staging`;
  if (fs.existsSync(releasePath)) throw new Error(`Frontend release already exists: ${releasePath}`);
  if (fs.existsSync(stagingPath)) throw new Error(`Frontend staging path already exists: ${stagingPath}`);

  try {
    copyFrontendTree(resolvedSourcePath, stagingPath);
    if ((compatibilitySourcePath === null) !== (compatibilityPlan === null)) {
      throw new Error("Frontend compatibility staging requires both source path and plan.");
    }
    if (compatibilityPlan !== null) {
      const plan = validateFrontendCompatibilityPlan(compatibilityPlan);
      const sourceManifest = buildFrontendTreeManifest(resolvedSourcePath);
      if (
        sourceManifest.treeSha256 !== plan.sourceTreeSha256
        || plan.finalManifest.treeSha256 !== expectedTreeSha256
      ) {
        throw new Error("Frontend compatibility source/final digest drifted before staging.");
      }
      const compatibilityRoot = path.resolve(compatibilitySourcePath);
      for (const file of plan.compatibilityFiles) {
        const sourceFile = path.resolve(compatibilityRoot, file.path);
        if (!sourceFile.startsWith(`${compatibilityRoot}${path.sep}`)) {
          throw new Error("Frontend compatibility source path escaped its release root.");
        }
        const sourceStat = fs.lstatSync(sourceFile);
        if (!sourceStat.isFile() || sourceStat.isSymbolicLink()) {
          throw new Error(`Frontend compatibility source is not a regular file: ${file.path}`);
        }
        if (sourceStat.size !== file.sizeBytes || hashFileStreaming(sourceFile) !== file.sha256) {
          throw new Error(`Frontend compatibility source digest drifted: ${file.path}`);
        }
        const targetFile = path.resolve(stagingPath, file.path);
        if (!targetFile.startsWith(`${stagingPath}${path.sep}`) || fs.existsSync(targetFile)) {
          throw new Error(`Frontend compatibility target path is unsafe or already exists: ${file.path}`);
        }
        fs.mkdirSync(path.dirname(targetFile), { recursive: true, mode: 0o755 });
        fs.copyFileSync(sourceFile, targetFile, fs.constants.COPYFILE_EXCL);
        fs.chmodSync(targetFile, sourceStat.mode & 0o777);
      }
    }
    const stagedManifest = buildFrontendTreeManifest(stagingPath);
    if (stagedManifest.treeSha256 !== expectedTreeSha256) {
      throw new Error(
        `Frontend tree digest mismatch: expected=${expectedTreeSha256}, actual=${stagedManifest.treeSha256}.`,
      );
    }
    renameFile(stagingPath, releasePath);
    const finalManifest = buildFrontendTreeManifest(releasePath);
    if (finalManifest.treeSha256 !== expectedTreeSha256) {
      throw new Error("Frontend final release tree changed after staging rename.");
    }
    return {
      releaseId,
      releasePath,
      treeSha256: finalManifest.treeSha256,
      fileCount: finalManifest.files.length,
      manifest: finalManifest,
    };
  } catch (error) {
    if (fs.existsSync(stagingPath)) fs.rmSync(stagingPath, { recursive: true, force: true });
    throw error;
  }
};

const switchFrontendCurrent = ({ currentPath, targetPath, renameFile = fs.renameSync }) => {
  const resolvedCurrentPath = path.resolve(currentPath);
  const resolvedTargetPath = path.resolve(targetPath);
  if (!fs.existsSync(resolvedTargetPath)) {
    throw new Error(`Frontend target release does not exist: ${resolvedTargetPath}`);
  }
  const targetStat = fs.lstatSync(resolvedTargetPath);
  if (!targetStat.isDirectory() || targetStat.isSymbolicLink()) {
    throw new Error("Frontend target release must be a regular directory.");
  }

  let previousTarget = null;
  if (fs.existsSync(resolvedCurrentPath)) {
    const currentStat = fs.lstatSync(resolvedCurrentPath);
    if (!currentStat.isSymbolicLink()) {
      throw new Error("Frontend current path is not a symlink; legacy bootstrap is required.");
    }
    const currentLink = fs.readlinkSync(resolvedCurrentPath);
    previousTarget = path.isAbsolute(currentLink)
      ? currentLink
      : path.resolve(path.dirname(resolvedCurrentPath), currentLink);
  }

  const tempLinkPath = `${resolvedCurrentPath}.next-${process.pid}-${crypto.randomBytes(6).toString("hex")}`;
  fs.symlinkSync(resolvedTargetPath, tempLinkPath, "dir");
  try {
    renameFile(tempLinkPath, resolvedCurrentPath);
  } catch (error) {
    fs.rmSync(tempLinkPath, { force: true });
    throw error;
  }
  if (!fs.lstatSync(resolvedCurrentPath).isSymbolicLink() || fs.readlinkSync(resolvedCurrentPath) !== resolvedTargetPath) {
    throw new Error("Frontend current symlink read-back did not match the target release.");
  }
  return { currentPath: resolvedCurrentPath, targetPath: resolvedTargetPath, previousTarget };
};

const bootstrapLegacyFrontend = ({
  currentPath,
  releasesRoot,
  releaseId,
  renameFile = fs.renameSync,
}) => {
  assertReleaseId(releaseId);
  const resolvedCurrentPath = path.resolve(currentPath);
  const resolvedReleasesRoot = path.resolve(releasesRoot);
  if (!fs.existsSync(resolvedCurrentPath)) throw new Error("Legacy frontend current directory does not exist.");
  const currentStat = fs.lstatSync(resolvedCurrentPath);
  if (!currentStat.isDirectory() || currentStat.isSymbolicLink()) {
    throw new Error("Legacy frontend bootstrap requires a regular active directory.");
  }
  const sourceManifest = buildFrontendTreeManifest(resolvedCurrentPath);
  const staged = stageFrontendRelease({
    sourcePath: resolvedCurrentPath,
    releasesRoot: resolvedReleasesRoot,
    releaseId,
    expectedTreeSha256: sourceManifest.treeSha256,
    renameFile,
  });
  const legacyRollbackPath = path.join(resolvedReleasesRoot, `${releaseId}.legacy-active`);
  if (fs.existsSync(legacyRollbackPath)) {
    throw new Error(`Legacy frontend rollback path already exists: ${legacyRollbackPath}`);
  }
  const tempLinkPath = `${resolvedCurrentPath}.next-${process.pid}-${crypto.randomBytes(6).toString("hex")}`;
  renameFile(resolvedCurrentPath, legacyRollbackPath);
  try {
    fs.symlinkSync(staged.releasePath, tempLinkPath, "dir");
    renameFile(tempLinkPath, resolvedCurrentPath);
  } catch (error) {
    fs.rmSync(tempLinkPath, { force: true });
    if (!fs.existsSync(resolvedCurrentPath) && fs.existsSync(legacyRollbackPath)) {
      renameFile(legacyRollbackPath, resolvedCurrentPath);
    }
    throw error;
  }
  if (!fs.lstatSync(resolvedCurrentPath).isSymbolicLink() || fs.readlinkSync(resolvedCurrentPath) !== staged.releasePath) {
    throw new Error("Legacy frontend bootstrap read-back failed.");
  }
  return {
    ...staged,
    currentPath: resolvedCurrentPath,
    legacyRollbackPath,
  };
};

const assertByteCount = (value, field) => {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error(`${field} must be a non-negative safe integer.`);
  return value;
};

const projectDiskBudget = ({
  freeBytes,
  estimatedBundleBytes,
  minimumFreeAfterBytes = DEFAULT_MINIMUM_FREE_AFTER_BYTES,
}) => {
  assertByteCount(freeBytes, "freeBytes");
  assertByteCount(estimatedBundleBytes, "estimatedBundleBytes");
  assertByteCount(minimumFreeAfterBytes, "minimumFreeAfterBytes");
  if (minimumFreeAfterBytes < DEFAULT_MINIMUM_FREE_AFTER_BYTES) {
    throw new Error("minimumFreeAfterBytes cannot be lower than the default 2 GiB floor.");
  }
  const projectedFreeAfterBytes = freeBytes - estimatedBundleBytes;
  return {
    freeBytes,
    estimatedBundleBytes,
    minimumFreeAfterBytes,
    projectedFreeAfterBytes,
    allowed: projectedFreeAfterBytes >= minimumFreeAfterBytes,
  };
};

const ageHours = (now, timestamp) => (now.getTime() - new Date(timestamp).getTime()) / (60 * 60 * 1000);

const normalizeRetentionBundle = (bundle) => {
  if (!isPlainObject(bundle)) throw new Error("Retention bundle must be an object.");
  const releaseId = assertSafeSlug(bundle.releaseId, "retention.releaseId");
  assertIsoDate(bundle.createdAt, `retention.${releaseId}.createdAt`);
  assertByteCount(bundle.sizeBytes, `retention.${releaseId}.sizeBytes`);
  const exactPaths = Array.isArray(bundle.exactPaths)
    ? bundle.exactPaths.map((entry) => assertManagedRelativePath(entry))
    : [];
  const exactImages = Array.isArray(bundle.exactImages)
    ? bundle.exactImages.map((entry) => {
        if (!isPlainObject(entry)) throw new Error("Retention image evidence must be an object.");
        if (
          typeof entry.imageRef !== "string"
          || !/^[a-z0-9._-]+(?:\/[a-z0-9._-]+)+:[0-9a-f]{40}$/i.test(entry.imageRef)
        ) {
          throw new Error("Retention image ref must use an immutable full Git SHA tag.");
        }
        if (typeof entry.imageId !== "string" || !IMAGE_ID_PATTERN.test(entry.imageId)) {
          throw new Error("Retention image ID must be content-addressed.");
        }
        return { imageRef: entry.imageRef, imageId: entry.imageId };
      })
    : [];
  return { ...bundle, releaseId, exactPaths, exactImages };
};

const buildRetentionPlan = ({ now = new Date(), currentReleaseId, previousReleaseId, bundles }) => {
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) throw new Error("Retention now must be a valid Date.");
  const normalized = bundles.map(normalizeRetentionBundle);
  const stableManaged = normalized.filter(
    (bundle) =>
      bundle.managedBy === RELEASE_SCHEMA_VERSION
      && bundle.manifestDigestValid === true
      && (bundle.retentionClass === "successful" || ["stable", "rolled_back"].includes(bundle.status)),
  );
  const protectedEntries = [];
  const candidates = [];
  const protectedSuccessfulIds = new Set();
  const protect = (bundle, reason) => protectedEntries.push({ ...bundle, reason });
  const candidate = (bundle, reason) => {
    const createdAtMs = Date.parse(bundle.createdAt);
    const hasNewerStable = stableManaged.some((entry) => Date.parse(entry.createdAt) > createdAtMs);
    if (!hasNewerStable) {
      protect(bundle, "no_newer_stable_release");
      return;
    }
    candidates.push({ ...bundle, reason });
  };
  const additionalSuccessful = [];

  for (const bundle of normalized) {
    if (
      bundle.managedBy !== RELEASE_SCHEMA_VERSION
      || bundle.manifestDigestValid !== true
      || bundle.exactPaths.length === 0
    ) {
      protect(bundle, "unmanaged_or_manifest_drift");
      continue;
    }
    if (bundle.releaseId === currentReleaseId) {
      if (bundle.retentionClass === "successful" || ["stable", "rolled_back"].includes(bundle.status)) {
        protectedSuccessfulIds.add(bundle.releaseId);
      }
      protect(bundle, "current");
      continue;
    }
    if (bundle.releaseId === previousReleaseId) {
      if (bundle.retentionClass === "successful" || ["stable", "rolled_back"].includes(bundle.status)) {
        protectedSuccessfulIds.add(bundle.releaseId);
      }
      protect(bundle, "immediate_previous");
      continue;
    }
    if (bundle.manualHold === true) {
      protect(bundle, "manual_hold");
      continue;
    }
    if (["changed_unverified", "rollback_failed"].includes(bundle.status)) {
      protect(bundle, "unresolved_failure");
      continue;
    }
    if (bundle.status === "rolled_back") {
      protectedSuccessfulIds.add(bundle.releaseId);
      protect(bundle, "pending_code_return");
      continue;
    }
    if (["preparing", "backend_active", "frontend_active", "active_observing", "rollback_in_progress"].includes(bundle.status)) {
      protect(bundle, "active_operation");
      continue;
    }
    if (bundle.retentionClass === "successful" || ["stable", "rolled_back"].includes(bundle.status)) {
      additionalSuccessful.push(bundle);
      continue;
    }

    const hours = ageHours(now, bundle.createdAt);
    if (bundle.status === "prepared" && hours > 24) {
      candidate(bundle, "prepared_ttl_24h");
    } else if (bundle.status === "failed_recovered" && hours > 72) {
      candidate(bundle, "failed_recovered_ttl_72h");
    } else if ((bundle.status === "quarantine" || bundle.retentionClass === "quarantine") && hours > 72) {
      candidate(bundle, "quarantine_ttl_72h");
    } else {
      protect(bundle, "ttl_not_expired");
    }
  }

  additionalSuccessful.sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt));
  let keptRecentSuccessful = 0;
  const availableSuccessfulSlots = Math.max(0, 3 - protectedSuccessfulIds.size);
  for (const bundle of additionalSuccessful) {
    const hours = ageHours(now, bundle.createdAt);
    if (hours >= 0 && hours <= 168 && keptRecentSuccessful < availableSuccessfulSlots) {
      keptRecentSuccessful += 1;
      protect(bundle, "recent_successful_slot");
      continue;
    }
    candidate(bundle, hours > 168 ? "successful_ttl_168h" : "successful_count_limit");
  }

  candidates.sort((left, right) => left.releaseId.localeCompare(right.releaseId, "en"));
  protectedEntries.sort((left, right) => left.releaseId.localeCompare(right.releaseId, "en"));
  const protectedPaths = new Set(protectedEntries.flatMap((entry) => entry.exactPaths));
  const protectedImages = new Set(
    protectedEntries.flatMap((entry) => entry.exactImages.map((image) => image.imageRef)),
  );
  const plannedPaths = new Set();
  const plannedImages = new Set();
  const deleteSet = candidates.map(({ releaseId, exactPaths, exactImages, sizeBytes, reason }) => {
    const ownedPaths = exactPaths.filter((entry) => {
      if (protectedPaths.has(entry) || plannedPaths.has(entry)) return false;
      plannedPaths.add(entry);
      return true;
    });
    const ownedImages = exactImages.filter((entry) => {
      if (protectedImages.has(entry.imageRef) || plannedImages.has(entry.imageRef)) return false;
      plannedImages.add(entry.imageRef);
      return true;
    });
    return {
      releaseId,
      exactPaths: ownedPaths,
      exactImages: ownedImages,
      sizeBytes,
      reason,
    };
  });
  const planBody = {
    schemaVersion: "gantt-bb-retention-plan/v1",
    generatedAt: now.toISOString(),
    currentReleaseId,
    previousReleaseId,
    deleteSet,
    protectedSet: protectedEntries.map(({ releaseId, reason }) => ({ releaseId, reason })),
    deleteBytes: candidates.reduce((sum, entry) => sum + entry.sizeBytes, 0),
  };
  const planIdentity = {
    schemaVersion: planBody.schemaVersion,
    currentReleaseId: planBody.currentReleaseId,
    previousReleaseId: planBody.previousReleaseId,
    deleteSet: planBody.deleteSet,
    protectedSet: planBody.protectedSet,
    deleteBytes: planBody.deleteBytes,
  };
  return { ...planBody, planSha256: sha256Value(planIdentity) };
};

const createRollbackConfirmation = (mode, releaseId, previewSha256, direction = "to-previous") => {
  assertReleaseId(releaseId);
  assertSha256(previewSha256, "previewSha256");
  if (direction === "to-target") {
    if (mode !== "code-only") throw new Error("Return to target supports code-only mode only.");
    return `code-return:${releaseId}:${previewSha256}`;
  }
  if (direction !== "to-previous") throw new Error("Rollback direction must be to-previous or to-target.");
  if (mode === "code-only") return `code-rollback:${releaseId}:${previewSha256}`;
  if (mode === "full") return `rollback:${releaseId}:${previewSha256}`;
  throw new Error("Rollback mode must be code-only or full.");
};

const createRetentionConfirmation = (planSha256) => {
  assertSha256(planSha256, "planSha256");
  return `prune:${planSha256}`;
};

export {
  DEFAULT_MINIMUM_FREE_AFTER_BYTES,
  RELEASE_SCHEMA_VERSION,
  appendReleaseEvent,
  assertManagedRelativePath,
  assertReleaseTransition,
  assertReleaseId,
  assertSafeEvidence,
  bootstrapLegacyFrontend,
  buildFrontendCompatibilityPlan,
  buildFrontendTreeManifest,
  buildRetentionPlan,
  canonicalJson,
  compareUtf8Bytes,
  createReleaseId,
  createRollbackConfirmation,
  createRetentionConfirmation,
  projectDiskBudget,
  redactSensitiveText,
  resolveManagedPath,
  sealReleaseBundle,
  sha256Text,
  sha256Value,
  stageFrontendRelease,
  switchFrontendCurrent,
  transitionReleaseState,
  validateFrontendCompatibilityPlan,
  validateFrontendTreeManifest,
  validateReleaseManifest,
};
