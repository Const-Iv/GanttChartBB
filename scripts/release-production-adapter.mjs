import path from "node:path";
import {
  RELEASE_SCHEMA_VERSION,
  assertReleaseId,
  assertReleaseTransition,
  assertManagedRelativePath,
  assertSafeEvidence,
  buildFrontendCompatibilityPlan,
  canonicalJson,
  compareUtf8Bytes,
  sha256Text,
  sha256Value,
  redactSensitiveText,
  validateFrontendCompatibilityPlan,
  validateFrontendTreeManifest,
  validateReleaseManifest,
} from "./release-bundle.mjs";

const FULL_SHA_IMAGE_PATTERN = /^[a-z0-9._-]+(?:\/[a-z0-9._-]+)+:[0-9a-f]{40}$/i;
const SAFE_DOCKER_NAME_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/;
const SAFE_DB_COMMANDS = new Set([
  "backup",
  "evidence",
  "integrity",
  "manifest",
  "prepare-restore",
  "remove-maintenance-file",
  "restore-release",
  "status",
]);

const quoteShellValue = (value) => `'${String(value).replace(/'/g, `'"'"'`)}'`;

const parseJsonLine = (output, field) => {
  const lines = String(output ?? "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    try {
      return JSON.parse(lines[index]);
    } catch {
      continue;
    }
  }
  throw new Error(`${field} did not return JSON evidence.`);
};

const parseSealedReleaseManifestOutput = (output, field = "release manifest") => {
  const lines = String(output ?? "").trim().split(/\r?\n/);
  if (lines.length < 2) throw new Error(`${field} read-back is incomplete.`);
  const digest = lines.pop();
  const manifest = validateReleaseManifest(JSON.parse(lines.join("\n")));
  if (digest !== sha256Value(manifest)) throw new Error(`${field} digest read-back failed.`);
  return manifest;
};

const parseKeyValueOutput = (output, field) => {
  const entries = {};
  for (const line of String(output ?? "").split(/\r?\n/).filter(Boolean)) {
    const separator = line.indexOf("\t");
    if (separator <= 0) throw new Error(`${field} returned an invalid inventory line.`);
    const key = line.slice(0, separator);
    if (Object.hasOwn(entries, key)) throw new Error(`${field} returned duplicate field ${key}.`);
    entries[key] = line.slice(separator + 1);
  }
  return entries;
};

const assertSha256 = (value, field) => {
  if (typeof value !== "string" || !/^[0-9a-f]{64}$/.test(value)) {
    throw new Error(`${field} must be a lowercase SHA-256 digest.`);
  }
  return value;
};

const assertSafeInteger = (value, field) => {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    throw new Error(`${field} must be a non-negative safe integer.`);
  }
  return parsed;
};

const encodeFile = (value) => Buffer.from(String(value), "utf8").toString("base64");

const buildExclusiveBase64Write = ({ filePath, contents, mode = "600" }) => {
  const target = assertAbsoluteManagedPath(filePath, "filePath");
  return `test ! -e ${quoteShellValue(target)} && printf %s ${quoteShellValue(encodeFile(contents))} | ` +
    `base64 --decode > ${quoteShellValue(target)} && chmod ${mode} ${quoteShellValue(target)}`;
};

const assertAbsoluteManagedRoot = (value, field) => {
  const normalizedValue = typeof value === "string" ? value.replace(/\/+$/, "") : value;
  if (
    typeof normalizedValue !== "string"
    || !path.posix.isAbsolute(normalizedValue)
    || normalizedValue === "/"
    || normalizedValue.includes("\0")
    || path.posix.normalize(normalizedValue) !== normalizedValue
  ) {
    throw new Error(`${field} must be a normalized absolute managed path.`);
  }
  return normalizedValue;
};

const assertAbsoluteManagedPath = (value, field) => {
  if (
    typeof value !== "string"
    || !path.posix.isAbsolute(value)
    || value === "/"
    || value.includes("\0")
    || path.posix.normalize(value) !== value
  ) {
    throw new Error(`${field} must be a normalized absolute path.`);
  }
  return value;
};

const assertSafeDockerName = (value, field) => {
  if (typeof value !== "string" || !SAFE_DOCKER_NAME_PATTERN.test(value)) {
    throw new Error(`${field} must be an exact Docker name.`);
  }
  return value;
};

const assertImmutableImageRef = (imageRef) => {
  if (typeof imageRef !== "string" || !FULL_SHA_IMAGE_PATTERN.test(imageRef)) {
    throw new Error("Release DB command requires an immutable image tagged with a full Git SHA.");
  }
  return imageRef;
};

const assertImmutableImageSelector = (imageSelector) => {
  if (typeof imageSelector === "string" && /^sha256:[0-9a-f]{64}$/.test(imageSelector)) {
    return imageSelector;
  }
  return assertImmutableImageRef(imageSelector);
};

const assertLock = (lock) => {
  if (!lock || typeof lock !== "object") throw new Error("Production lock metadata is required.");
  for (const field of ["operationId", "command", "startedAt"]) {
    if (typeof lock[field] !== "string" || lock[field].length === 0) {
      throw new Error(`Production lock ${field} is required.`);
    }
  }
  if (!Number.isSafeInteger(lock.pid) || lock.pid <= 0) {
    throw new Error("Production lock pid must be a positive integer.");
  }
  assertSafeEvidence(lock, "productionLock");
  return lock;
};

const resolveInsideRoot = ({ root, relativePath }) => {
  const safeRoot = assertAbsoluteManagedRoot(root, "managed root");
  const safeRelativePath = assertManagedRelativePath(relativePath);
  const resolved = path.posix.resolve(safeRoot, safeRelativePath);
  if (!resolved.startsWith(`${safeRoot}/`)) {
    throw new Error("Managed relative path escaped its root.");
  }
  return resolved;
};

const buildProductionLockAcquireCommand = ({ rollbackRoot, lock }) => {
  const root = assertAbsoluteManagedRoot(rollbackRoot, "rollbackRoot");
  const validatedLock = assertLock(lock);
  const locksRoot = path.posix.join(root, "locks");
  const lockPath = path.posix.join(locksRoot, "production.lock");
  const metadataPath = path.posix.join(lockPath, "metadata.json");
  const metadata = `${canonicalJson(validatedLock)}\n`;
  const encodedMetadata = Buffer.from(metadata, "utf8").toString("base64");
  return [
    "set -eu",
    "umask 077",
    `mkdir -p ${quoteShellValue(locksRoot)}`,
    `chmod 700 ${quoteShellValue(locksRoot)}`,
    `if ! mkdir ${quoteShellValue(lockPath)}; then ` +
      `test -f ${quoteShellValue(metadataPath)} && sed -n '1p' ${quoteShellValue(metadataPath)} >&2; exit 73; fi`,
    `printf %s ${quoteShellValue(encodedMetadata)} | base64 --decode > ${quoteShellValue(metadataPath)}`,
    `chmod 600 ${quoteShellValue(metadataPath)}`,
  ].join("; ");
};

const buildProductionLockReleaseCommand = ({ rollbackRoot, lock }) => {
  const root = assertAbsoluteManagedRoot(rollbackRoot, "rollbackRoot");
  const validatedLock = assertLock(lock);
  const lockPath = path.posix.join(root, "locks", "production.lock");
  const metadataPath = path.posix.join(lockPath, "metadata.json");
  const expectedDigest = sha256Text(`${canonicalJson(validatedLock)}\n`);
  return [
    "set -eu",
    `test -f ${quoteShellValue(metadataPath)}`,
    `test "$(sha256sum ${quoteShellValue(metadataPath)} | cut -d ' ' -f 1)" = ${quoteShellValue(expectedDigest)}`,
    `rm -f -- ${quoteShellValue(metadataPath)}`,
    `rmdir ${quoteShellValue(lockPath)}`,
  ].join("; ");
};

const buildRemoteDbCliCommand = ({
  imageRef,
  dataVolume,
  command,
  commandArgs = /** @type {string[]} */ ([]),
  binds = /** @type {Array<{hostPath: string, containerPath: string, readOnly?: boolean}>} */ ([]),
  dataReadOnly = false,
  dbPath = "/data/gantt-bb.sqlite",
}) => {
  const immutableImageSelector = assertImmutableImageSelector(imageRef);
  const exactVolume = dataVolume === null || dataVolume === undefined
    ? null
    : assertSafeDockerName(dataVolume, "dataVolume");
  const exactDbPath = assertAbsoluteManagedPath(dbPath, "dbPath");
  if (!SAFE_DB_COMMANDS.has(command)) throw new Error(`Unsupported release DB command: ${command}`);
  if (!Array.isArray(commandArgs) || !Array.isArray(binds)) throw new Error("DB command args and binds must be arrays.");

  const volumeArgs = exactVolume
    ? [`-v ${quoteShellValue(`${exactVolume}:/data:${dataReadOnly ? "ro" : "rw"}`)}`]
    : [];
  const seenContainerPaths = new Set(exactVolume ? ["/data"] : []);
  for (const bind of binds) {
    const hostPath = assertAbsoluteManagedPath(bind?.hostPath, "bind.hostPath");
    const containerPath = assertAbsoluteManagedPath(bind?.containerPath, "bind.containerPath");
    if (seenContainerPaths.has(containerPath)) throw new Error(`Duplicate container mount path: ${containerPath}`);
    seenContainerPaths.add(containerPath);
    volumeArgs.push(
      `-v ${quoteShellValue(`${hostPath}:${containerPath}:${bind.readOnly === false ? "rw" : "ro"}`)}`,
    );
  }

  return [
    "sudo docker run --rm --user 0:0 --entrypoint node",
    "-e NODE_ENV=production",
    `-e DB_PATH=${quoteShellValue(exactDbPath)}`,
    "-e DB_AUTO_MIGRATE=0",
    "-e DB_STRICT_SCHEMA=1",
    ...volumeArgs,
    quoteShellValue(immutableImageSelector),
    "src/db-cli.js",
    quoteShellValue(command),
    ...commandArgs.map((entry) => quoteShellValue(entry)),
    "--json",
  ].join(" ");
};

const buildRemoteFrontendDigestCommand = (frontendPath) => {
  const root = assertAbsoluteManagedPath(frontendPath, "frontendPath");
  const script = [
    "set -eu",
    "export LC_ALL=C",
    `test -d ${quoteShellValue(root)}`,
    `test -z "$(find ${quoteShellValue(root)} -type l -print -quit)"`,
    `cd ${quoteShellValue(root)}`,
    "find . -type f -print0 | sort -z | while IFS= read -r -d '' task_file; do " +
      "task_path=${task_file#./}; task_size=$(stat -c %s -- \"$task_file\"); " +
      "task_sha=$(sha256sum -- \"$task_file\" | cut -d ' ' -f 1); " +
      "printf '%s\\t%s\\t%s\\0' \"$task_sha\" \"$task_size\" \"$task_path\"; done",
  ].join("; ");
  return `bash -c ${quoteShellValue(script)}`;
};

const buildAtomicFrontendSwitchCommand = ({ currentPath, targetPath, tempPath }) => {
  const current = assertAbsoluteManagedPath(currentPath, "currentPath");
  const target = assertAbsoluteManagedPath(targetPath, "targetPath");
  const temporary = assertAbsoluteManagedPath(tempPath, "tempPath");
  if (new Set([current, target, temporary]).size !== 3) {
    throw new Error("Frontend current, target, and temporary paths must be distinct.");
  }
  return [
    "set -eu",
    `test -d ${quoteShellValue(target)}`,
    `test ! -L ${quoteShellValue(target)}`,
    `test -L ${quoteShellValue(current)}`,
    `test ! -e ${quoteShellValue(temporary)}`,
    `ln -s ${quoteShellValue(target)} ${quoteShellValue(temporary)}`,
    `mv -Tf ${quoteShellValue(temporary)} ${quoteShellValue(current)}`,
    `test "$(readlink -f ${quoteShellValue(current)})" = ${quoteShellValue(target)}`,
  ].join("; ");
};

const buildExactManagedDeleteCommand = ({
  rollbackRoot,
  relativePaths,
  exactImages = /** @type {Array<{imageRef: string, imageId: string}>} */ ([]),
}) => {
  const root = assertAbsoluteManagedRoot(rollbackRoot, "rollbackRoot");
  if (!Array.isArray(relativePaths) || relativePaths.length === 0) {
    throw new Error("At least one exact managed relative path is required.");
  }
  const resolvedPaths = relativePaths.map((relativePath) => resolveInsideRoot({ root, relativePath }));
  if (new Set(resolvedPaths).size !== resolvedPaths.length) {
    throw new Error("Exact managed delete paths must be unique.");
  }
  const images = exactImages.map((entry) => {
    if (!/^sha256:[0-9a-f]{64}$/.test(entry?.imageId ?? "")) {
      throw new Error("Exact managed image delete requires a content-addressed image ID.");
    }
    return { imageRef: assertImmutableImageRef(entry?.imageRef), imageId: entry.imageId };
  });
  if (new Set(images.map((entry) => entry.imageRef)).size !== images.length) {
    throw new Error("Exact managed image delete refs must be unique.");
  }
  return [
    "set -eu",
    ...resolvedPaths.map((absolutePath) => `test ! -L ${quoteShellValue(absolutePath)}`),
    ...images.map(
      ({ imageRef, imageId }) =>
        `test "$(sudo docker image inspect --format '{{.Id}}' ${quoteShellValue(imageRef)})" = ${quoteShellValue(imageId)}`,
    ),
    ...images.map(
      ({ imageRef }) =>
        `test -z "$(sudo docker ps -aq --filter ancestor=${quoteShellValue(imageRef)})"`,
    ),
    ...images.map(({ imageRef }) => `sudo docker image rm -- ${quoteShellValue(imageRef)}`),
    ...resolvedPaths.map((absolutePath) => `rm -rf -- ${quoteShellValue(absolutePath)}`),
    ...images.map(
      ({ imageRef }) =>
        `if sudo docker image inspect ${quoteShellValue(imageRef)} >/dev/null 2>&1; then exit 1; fi`,
    ),
    ...resolvedPaths.map((absolutePath) => `test ! -e ${quoteShellValue(absolutePath)}`),
  ].join("; ");
};

const buildExactManagedDeletePreflightCommand = ({ rollbackRoot, entries }) => {
  const root = assertAbsoluteManagedRoot(rollbackRoot, "rollbackRoot");
  if (!Array.isArray(entries) || entries.length === 0) {
    throw new Error("Retention delete preflight requires a non-empty exact set.");
  }
  const resolvedPaths = /** @type {string[]} */ ([]);
  const images = /** @type {Array<{imageRef: string, imageId: string}>} */ ([]);
  for (const entry of entries) {
    if (!Array.isArray(entry?.exactPaths) || entry.exactPaths.length === 0) {
      throw new Error("Retention delete preflight requires exact manifest-owned paths.");
    }
    for (const relativePath of entry.exactPaths) {
      resolvedPaths.push(resolveInsideRoot({ root, relativePath }));
    }
    for (const image of entry.exactImages ?? []) {
      if (!/^sha256:[0-9a-f]{64}$/.test(image?.imageId ?? "")) {
        throw new Error("Retention delete preflight requires a content-addressed image ID.");
      }
      images.push({ imageRef: assertImmutableImageRef(image.imageRef), imageId: image.imageId });
    }
  }
  if (new Set(resolvedPaths).size !== resolvedPaths.length) {
    throw new Error("Retention delete preflight paths must be unique.");
  }
  if (new Set(images.map((entry) => entry.imageRef)).size !== images.length) {
    throw new Error("Retention delete preflight image refs must be unique.");
  }
  return [
    "set -eu",
    ...resolvedPaths.flatMap((absolutePath) => [
      `test -d ${quoteShellValue(absolutePath)}`,
      `test ! -L ${quoteShellValue(absolutePath)}`,
    ]),
    ...images.map(
      ({ imageRef, imageId }) =>
        `test "$(sudo docker image inspect --format '{{.Id}}' ${quoteShellValue(imageRef)})" = ${quoteShellValue(imageId)}`,
    ),
    ...images.map(
      ({ imageRef }) => `test -z "$(sudo docker ps -aq --filter ancestor=${quoteShellValue(imageRef)})"`,
    ),
  ].join("; ");
};

const buildRuntimeInventoryCommand = ({
  rollbackRoot,
  frontendCurrentPath,
  composeFilePath,
  backendContainer = "gantt-bb-backend",
}) => {
  const root = assertAbsoluteManagedRoot(rollbackRoot, "rollbackRoot");
  const frontend = assertAbsoluteManagedPath(frontendCurrentPath, "frontendCurrentPath");
  const composeFile = assertAbsoluteManagedPath(composeFilePath, "composeFilePath");
  const container = assertSafeDockerName(backendContainer, "backendContainer");
  const freeSpacePath = path.posix.dirname(root);
  return [
    "set -eu",
    ": RELEASE_RUNTIME_INVENTORY",
    `task_container=${quoteShellValue(container)}`,
    "task_image_ref=$(sudo docker inspect --format '{{.Config.Image}}' \"$task_container\")",
    "task_image_id=$(sudo docker inspect --format '{{.Image}}' \"$task_container\")",
    "task_revision=$(sudo docker inspect --format '{{ index .Config.Labels \"org.opencontainers.image.revision\" }}' \"$task_container\")",
    "task_compose_project=$(sudo docker inspect --format '{{ index .Config.Labels \"com.docker.compose.project\" }}' \"$task_container\")",
    "task_data_volume=$(sudo docker inspect --format '{{range .Mounts}}{{if eq .Destination \"/data\"}}{{.Name}}{{end}}{{end}}' \"$task_container\")",
    `if test -L ${quoteShellValue(frontend)}; then task_frontend=$(readlink -f ${quoteShellValue(frontend)}); task_legacy=0; ` +
      `elif test -d ${quoteShellValue(frontend)}; then task_frontend=${quoteShellValue(frontend)}; task_legacy=1; else exit 74; fi`,
    `task_compose_sha=$(sha256sum ${quoteShellValue(composeFile)} | cut -d ' ' -f 1)`,
    `task_free=$(df -PB1 ${quoteShellValue(freeSpacePath)} | awk 'NR==2 {print $4}')`,
    "printf 'backendImageRef\\t%s\\n' \"$task_image_ref\"",
    "printf 'backendImageId\\t%s\\n' \"$task_image_id\"",
    "printf 'backendRevision\\t%s\\n' \"$task_revision\"",
    "printf 'composeProject\\t%s\\n' \"$task_compose_project\"",
    "printf 'dataVolume\\t%s\\n' \"$task_data_volume\"",
    "printf 'frontendResolvedPath\\t%s\\n' \"$task_frontend\"",
    "printf 'frontendLegacy\\t%s\\n' \"$task_legacy\"",
    "printf 'composeFileSha256\\t%s\\n' \"$task_compose_sha\"",
    "printf 'freeBytes\\t%s\\n' \"$task_free\"",
  ].join("; ");
};

const buildBundleInventoryCommand = (rollbackRoot) => {
  const root = assertAbsoluteManagedRoot(rollbackRoot, "rollbackRoot");
  const script = [
    "set -euo pipefail",
    "export LC_ALL=C",
    ": RELEASE_BUNDLE_INVENTORY",
    `task_root=${quoteShellValue(root)}`,
    "for task_class in releases quarantine; do",
    "task_dir=\"$task_root/$task_class\"",
    "test -d \"$task_dir\" || continue",
    "find \"$task_dir\" -mindepth 1 -maxdepth 1 -type d -print0 | sort -z | " +
      "while IFS= read -r -d '' task_entry; do",
    "task_name=$(basename \"$task_entry\")",
    "task_size=$(du -sb -- \"$task_entry\" | cut -f 1)",
    "task_manifest='-'",
    "task_state='-'",
    "task_digest='-'",
    "task_preparing='-'",
    "test -f \"$task_entry/manifest.json\" && task_manifest=$(base64 -w0 \"$task_entry/manifest.json\")",
    "test -f \"$task_entry/state.json\" && task_state=$(base64 -w0 \"$task_entry/state.json\")",
    "test -f \"$task_entry/manifest.sha256\" && task_digest=$(tr -d '\\r\\n' < \"$task_entry/manifest.sha256\")",
    "test -f \"$task_entry/preparing.json\" && task_preparing=$(base64 -w0 \"$task_entry/preparing.json\")",
    "printf '%s\\t%s\\t%s\\t%s\\t%s\\t%s\\t%s\\n' \"$task_class\" \"$task_name\" \"$task_size\" \"$task_digest\" \"$task_manifest\" \"$task_state\" \"$task_preparing\"",
    "done",
    "done",
  ].join("\n");
  return `bash -c ${quoteShellValue(script)}`;
};

const decodeInventoryJson = (encoded, field) => {
  if (encoded === "-") return null;
  try {
    return JSON.parse(Buffer.from(encoded, "base64").toString("utf8"));
  } catch {
    throw new Error(`${field} is not valid base64 JSON.`);
  }
};

const parseBundleInventoryOutput = (output) => {
  return String(output ?? "")
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const fields = line.split("\t");
      if (fields.length !== 6 && fields.length !== 7) {
        throw new Error("Bundle inventory returned an invalid record.");
      }
      const [kind, name, sizeBytes, manifestDigest, encodedManifest, encodedState, encodedPreparing = "-"] = fields;
      if (!new Set(["releases", "quarantine"]).has(kind)) {
        throw new Error(`Bundle inventory returned an unknown kind: ${kind}.`);
      }
      if (!/^[0-9A-Za-z._-]+$/.test(name)) throw new Error("Bundle inventory name is unsafe.");
      return {
        kind,
        name,
        sizeBytes: assertSafeInteger(sizeBytes, `bundle.${name}.sizeBytes`),
        manifestDigest: manifestDigest === "-" ? null : manifestDigest,
        manifest: decodeInventoryJson(encodedManifest, `bundle.${name}.manifest`),
        state: decodeInventoryJson(encodedState, `bundle.${name}.state`),
        preparing: decodeInventoryJson(encodedPreparing, `bundle.${name}.preparing`),
      };
    });
};

const parseFrontendDigestOutput = (output) => {
  const files = String(output ?? "")
    .split("\0")
    .filter((record) => record.length > 0)
    .map((record) => {
      const [sha256, sizeBytesRaw, ...pathParts] = record.split("\t");
      const relativePath = pathParts.join("\t");
      return {
        path: assertManagedRelativePath(relativePath),
        sizeBytes: assertSafeInteger(sizeBytesRaw, `frontend.${relativePath}.sizeBytes`),
        sha256: assertSha256(sha256, `frontend.${relativePath}.sha256`),
      };
    });
  for (let index = 1; index < files.length; index += 1) {
    if (compareUtf8Bytes(files[index - 1].path, files[index].path) >= 0) {
      throw new Error("Frontend digest records must be unique and sorted by relative path.");
    }
  }
  return {
    schemaVersion: "gantt-bb-frontend-tree/v1",
    files,
    treeSha256: sha256Value(files),
  };
};

const normalizeProductionConfig = (config) => {
  if (!config || typeof config !== "object") throw new Error("Production release config is required.");
  const rollbackRoot = assertAbsoluteManagedRoot(config.rollbackRoot ?? "/srv/gant/rollback", "rollbackRoot");
  const frontendCurrentPath = assertAbsoluteManagedRoot(config.frontendRoot, "frontendRoot");
  const frontendReleasesRoot = assertAbsoluteManagedRoot(
    config.frontendReleasesRoot ?? "/srv/gant/releases/frontend",
    "frontendReleasesRoot",
  );
  const backendRoot = assertAbsoluteManagedRoot(config.backendRoot, "backendRoot");
  if (typeof config.backendSubdir !== "string" || !/^[a-zA-Z0-9._-]+$/.test(config.backendSubdir)) {
    throw new Error("backendSubdir must be a safe directory name.");
  }
  if (typeof config.backendComposeFile !== "string" || !/^[a-zA-Z0-9._-]+$/.test(config.backendComposeFile)) {
    throw new Error("backendComposeFile must be a safe file name.");
  }
  const backendServicePath = path.posix.join(backendRoot, config.backendSubdir);
  const retentionManagedRoot = path.posix.dirname(rollbackRoot);
  if (!frontendReleasesRoot.startsWith(`${retentionManagedRoot}/`)) {
    throw new Error("Frontend releases and rollback root must share one managed retention root.");
  }
  return {
    ...config,
    rollbackRoot,
    frontendCurrentPath,
    frontendReleasesRoot,
    frontendManagedRoot: path.posix.dirname(frontendReleasesRoot),
    retentionManagedRoot,
    backendServicePath,
    composeFilePath: path.posix.join(backendServicePath, config.backendComposeFile),
    backendContainer: config.backendContainer ?? "gantt-bb-backend",
  };
};

const createProductionReleaseAdapter = ({ runtime, config, now = () => new Date() }) => {
  if (!runtime || typeof runtime.runRemote !== "function") {
    throw new Error("Production release adapter requires runtime.runRemote().");
  }
  const resolved = normalizeProductionConfig(config);
  const inventoryByRelease = new Map();
  const frontendManifestByRelease = new Map();
  const targetFrontendPlanByRelease = new Map();
  const lockByOperation = new Map();
  const rollbackContextByRelease = new Map();
  const maintenanceImageByRelease = new Map();
  const maintenanceMarkers = new Map();

  const runRemote = (remoteCommand, mutating = false, options = {}) =>
    runtime.runRemote({ remoteCommand, mutating, ...options });
  const bundlePreparingPath = (releaseId) =>
    path.posix.join(resolved.rollbackRoot, "releases", `${assertReleaseId(releaseId)}.preparing`);
  const bundlePath = (releaseId) =>
    path.posix.join(resolved.rollbackRoot, "releases", assertReleaseId(releaseId));
  const bundleComposePath = (releaseId, preparing = false) =>
    path.posix.join(
      preparing ? bundlePreparingPath(releaseId) : bundlePath(releaseId),
      "runtime",
      "docker-compose.prod.yml",
    );
  const readOptionalReleaseManifest = (releaseId) => {
    const exactReleaseId = assertReleaseId(releaseId);
    const releasePath = bundlePath(exactReleaseId);
    const missingMarker = "GANTT_BB_RELEASE_MANIFEST_MISSING";
    const manifestPath = path.posix.join(releasePath, "manifest.json");
    const digestPath = path.posix.join(releasePath, "manifest.sha256");
    const result = runRemote(
      [
        "set -eu",
        `task_release=${quoteShellValue(releasePath)}`,
        "if test -L \"$task_release\"; then exit 41; fi",
        `if test ! -e \"$task_release\"; then printf '%s\\n' ${quoteShellValue(missingMarker)}; exit 0; fi`,
        "test -d \"$task_release\"",
        `test -f ${quoteShellValue(manifestPath)}`,
        `test ! -L ${quoteShellValue(manifestPath)}`,
        `test -f ${quoteShellValue(digestPath)}`,
        `test ! -L ${quoteShellValue(digestPath)}`,
        `cat ${quoteShellValue(manifestPath)}`,
        `cat ${quoteShellValue(digestPath)}`,
      ].join("; "),
      false,
    );
    if (result.status !== undefined && result.status !== 0) {
      throw new Error("Previous release manifest read failed.");
    }
    if (String(result.stdout ?? "").trim() === missingMarker) return null;
    const manifest = parseSealedReleaseManifestOutput(result.stdout, "previous release manifest");
    if (manifest.releaseId !== exactReleaseId) {
      throw new Error("Previous release manifest ID drifted from the active release.");
    }
    return manifest;
  };

  const readVerifiedBootstrapReceipt = ({ releaseId, inventory, activeManifest }) => {
    const exactReleaseId = assertReleaseId(releaseId);
    const receiptsRoot = path.posix.join(resolved.rollbackRoot, "bootstrap", "receipts");
    const missingMarker = "GANTT_BB_BOOTSTRAP_RECEIPTS_MISSING";
    const result = runRemote(
      [
        "set -eu",
        `task_receipts=${quoteShellValue(receiptsRoot)}`,
        `if test ! -d "$task_receipts"; then printf '%s\\n' ${quoteShellValue(missingMarker)}; exit 0; fi`,
        "test ! -L \"$task_receipts\"",
        "find \"$task_receipts\" -mindepth 1 -maxdepth 1 -type f -name '*.json' -exec cat {} \\;",
      ].join("; "),
      false,
    );
    if (result.status !== undefined && result.status !== 0) {
      throw new Error("Frontend bootstrap receipt read failed.");
    }
    if (String(result.stdout ?? "").trim() === missingMarker) return null;
    const candidates = [];
    for (const line of String(result.stdout ?? "").split(/\r?\n/).filter(Boolean)) {
      let stored;
      try {
        stored = JSON.parse(line);
      } catch {
        throw new Error("Frontend bootstrap receipt evidence is unreadable.");
      }
      if (stored?.releaseId !== exactReleaseId) continue;
      const { receiptSha256, ...receipt } = stored;
      if (!/^[0-9a-f]{64}$/.test(receiptSha256 ?? "") || sha256Value(receipt) !== receiptSha256) {
        throw new Error("Frontend bootstrap receipt digest drifted.");
      }
      if (
        receipt.schemaVersion === "gantt-bb-frontend-bootstrap-receipt/v1"
        && receipt.result === "bootstrapped"
      ) {
        candidates.push(receipt);
      }
    }
    if (candidates.length === 0) return null;
    if (candidates.length !== 1) {
      throw new Error("Frontend bootstrap receipt is ambiguous for the active release.");
    }
    const receipt = candidates[0];
    const expectedLegacyRollbackPath = path.posix.join(
      resolved.frontendReleasesRoot,
      `${exactReleaseId}.legacy-active`,
    );
    const fields = [
      ["currentReleaseId", "currentReleaseId"],
      ["backendImageRef", "backendImageRef"],
      ["backendImageId", "backendImageId"],
      ["backendRevision", "backendRevision"],
      ["frontendResolvedPath", "frontendResolvedPath"],
      ["frontendTreeSha256", "frontendTreeSha256"],
      ["databaseSha256", "databaseSha256"],
      ["databaseManifestSha256", "databaseManifestSha256"],
      ["appliedMigrationsSha256", "appliedMigrationsSha256"],
    ];
    const drifted = fields.filter(([receiptField, inventoryField]) => (
      receipt.after?.[receiptField] !== inventory[inventoryField]
    ));
    if (
      receipt.after?.frontendLegacy !== false
      || receipt.after?.frontendTreeSha256 !== activeManifest.treeSha256
      || receipt.legacyRollbackPath !== expectedLegacyRollbackPath
      || drifted.length > 0
    ) {
      throw new Error(
        `Frontend bootstrap receipt/runtime drift detected: ${[
          ...(receipt.after?.frontendLegacy === false ? [] : ["frontendLegacy"]),
          ...(receipt.after?.frontendTreeSha256 === activeManifest.treeSha256 ? [] : ["activeManifest"]),
          ...(receipt.legacyRollbackPath === expectedLegacyRollbackPath ? [] : ["legacyRollbackPath"]),
          ...drifted.map(([field]) => field),
        ].join(", ")}.`,
      );
    }
    return receipt;
  };

  const acquireLock = (lockInput) => {
    const lock = { ...lockInput, pid: process.pid };
    runRemote(buildProductionLockAcquireCommand({ rollbackRoot: resolved.rollbackRoot, lock }), true);
    lockByOperation.set(lock.operationId, lock);
    return lock;
  };

  const releaseLock = (lock) => {
    const exactLock = lockByOperation.get(lock?.operationId);
    if (!exactLock || canonicalJson(exactLock) !== canonicalJson(lock)) {
      throw new Error("Production lock release requires the exact acquired metadata.");
    }
    runRemote(buildProductionLockReleaseCommand({ rollbackRoot: resolved.rollbackRoot, lock }), true);
    lockByOperation.delete(lock.operationId);
  };

  const inspectRuntime = ({
    releaseId,
    maintenanceImageRef = null,
    maintenanceImageId = null,
    maintenanceRevision = null,
  }) => {
    assertReleaseId(releaseId);
    const raw = parseKeyValueOutput(
      runRemote(buildRuntimeInventoryCommand(resolved), false).stdout,
      "production runtime inventory",
    );
    const backendImageRef = assertImmutableImageRef(raw.backendImageRef);
    if (!/^sha256:[0-9a-f]{64}$/.test(raw.backendImageId ?? "")) {
      throw new Error("Production runtime image ID must be content-addressed.");
    }
    if (!/^[0-9a-f]{40}$/.test(raw.backendRevision ?? "")) {
      throw new Error("Production runtime revision must be a full Git SHA.");
    }
    if (!backendImageRef.endsWith(`:${raw.backendRevision}`)) {
      throw new Error("Production runtime image ref and OCI revision drifted.");
    }
    const composeProject = assertSafeDockerName(raw.composeProject, "composeProject");
    const dataVolume = assertSafeDockerName(raw.dataVolume, "dataVolume");
    const frontendResolvedPath = assertAbsoluteManagedPath(raw.frontendResolvedPath, "frontendResolvedPath");
    const frontendLegacy = raw.frontendLegacy === "1";
    if (!frontendLegacy && !frontendResolvedPath.startsWith(`${resolved.frontendReleasesRoot}/`)) {
      throw new Error("Active frontend symlink is outside the managed frontend release root.");
    }
    const frontendManifest = parseFrontendDigestOutput(
      runRemote(buildRemoteFrontendDigestCommand(frontendResolvedPath), false).stdout,
    );
    const toolingImageRef = assertImmutableImageRef(
      maintenanceImageRef
        ?? maintenanceImageByRelease.get(releaseId)
        ?? resolved.maintenanceImageRef
        ?? backendImageRef,
    );
    if ((maintenanceImageId === null) !== (maintenanceRevision === null)) {
      throw new Error("Production DB tooling identity requires both image ID and OCI revision.");
    }
    if (maintenanceImageId !== null && maintenanceRevision !== null) {
      if (!/^sha256:[0-9a-f]{64}$/.test(maintenanceImageId) || !/^[0-9a-f]{40}$/.test(maintenanceRevision)) {
        throw new Error("Production DB tooling identity must be content-addressed and revision-bound.");
      }
      const toolingIdentityResult = runRemote(
        [
          "set -eu",
          `task_image=${quoteShellValue(toolingImageRef)}`,
          "printf 'imageId\\t%s\\n' \"$(sudo docker image inspect --format '{{.Id}}' \"$task_image\")\"",
          "printf 'revision\\t%s\\n' \"$(sudo docker image inspect --format '{{ index .Config.Labels \"org.opencontainers.image.revision\" }}' \"$task_image\")\"",
        ].join("; "),
        false,
        { allowFailure: true },
      );
      if (toolingIdentityResult.status !== undefined && toolingIdentityResult.status !== 0) {
        throw new Error("Production DB tooling image is unavailable for sealed identity verification.");
      }
      const toolingIdentity = parseKeyValueOutput(
        toolingIdentityResult.stdout,
        "production DB tooling identity",
      );
      if (
        toolingIdentity.imageId !== maintenanceImageId
        || toolingIdentity.revision !== maintenanceRevision
      ) {
        throw new Error("Production DB tooling image identity drifted from the sealed release target.");
      }
    }
    const databaseEvidence = parseJsonLine(
      runRemote(
        buildRemoteDbCliCommand({
          imageRef: maintenanceImageId ?? toolingImageRef,
          dataVolume,
          command: "evidence",
          dataReadOnly: true,
        }),
        false,
      ).stdout,
      "production DB evidence",
    );
    if (databaseEvidence.integrity !== "ok") throw new Error("Production DB integrity evidence is not ok.");
    const currentReleaseId = frontendLegacy
      ? `legacy-${raw.backendRevision.slice(0, 12)}`
      : path.posix.basename(frontendResolvedPath);
    const frontendPath = frontendLegacy
      ? null
      : assertManagedRelativePath(path.posix.relative(resolved.frontendManagedRoot, frontendResolvedPath));
    const evidenceBase = {
      currentReleaseId,
      gitSha: raw.backendRevision,
      backendImageRef,
      backendImageId: raw.backendImageId,
      backendRevision: raw.backendRevision,
      frontendPath,
      frontendTreeSha256: frontendManifest.treeSha256,
      frontendSizeBytes: frontendManifest.files.reduce((sum, file) => sum + file.sizeBytes, 0),
      databaseSizeBytes: assertSafeInteger(databaseEvidence.sizeBytes, "database.sizeBytes"),
      databaseSha256: assertSha256(databaseEvidence.sha256, "database.sha256"),
      databaseManifestSha256: assertSha256(
        databaseEvidence.logicalManifestSha256,
        "database.logicalManifestSha256",
      ),
      appliedMigrationsSha256: assertSha256(
        databaseEvidence.appliedMigrationsSha256,
        "database.appliedMigrationsSha256",
      ),
      pendingMigrations: Array.isArray(databaseEvidence.pendingMigrations)
        ? databaseEvidence.pendingMigrations
        : [],
      composeProject,
      dataVolume,
      composeFileSha256: assertSha256(raw.composeFileSha256, "composeFileSha256"),
      freeBytes: assertSafeInteger(raw.freeBytes, "freeBytes"),
      frontendLegacy,
      frontendResolvedPath,
      capturedAt: now().toISOString(),
    };
    const inventory = {
      ...evidenceBase,
      healthBaselineSha256: sha256Value(evidenceBase),
    };
    inventoryByRelease.set(releaseId, inventory);
    frontendManifestByRelease.set(releaseId, frontendManifest);
    return inventory;
  };

  const captureDatabase = ({ releaseId, inventory, target }) => {
    const preparingPath = bundlePreparingPath(releaseId);
    if (inventoryByRelease.get(releaseId) !== inventory) {
      throw new Error("Database capture requires the exact inspected runtime inventory.");
    }
    if (
      !target
      || typeof target.backendImageRef !== "string"
      || !/^[0-9a-f]{40}$/.test(target.gitSha ?? "")
      || !/^sha256:[0-9a-f]{64}$/.test(target.backendImageId ?? "")
    ) {
      throw new Error("Database capture requires exact target maintenance image evidence.");
    }
    const maintenanceImageRef = assertImmutableImageRef(target.backendImageRef);
    const targetRevision = target.gitSha;
    const imageEvidence = parseKeyValueOutput(
      runRemote(
        [
          "set -eu",
          `task_image=${quoteShellValue(maintenanceImageRef)}`,
          "printf 'imageId\\t%s\\n' \"$(sudo docker image inspect --format '{{.Id}}' \"$task_image\")\"",
          "printf 'revision\\t%s\\n' \"$(sudo docker image inspect --format '{{ index .Config.Labels \"org.opencontainers.image.revision\" }}' \"$task_image\")\"",
        ].join("; "),
        false,
      ).stdout,
      "release maintenance image",
    );
    if (imageEvidence.imageId !== target.backendImageId || imageEvidence.revision !== targetRevision) {
      throw new Error("Release maintenance image ID or OCI revision drifted.");
    }
    maintenanceImageByRelease.set(releaseId, maintenanceImageRef);
    const preparingMetadata = {
      schemaVersion: "gantt-bb-preparing/v1",
      managedBy: "gantt-bb-release/v1",
      releaseId,
      createdAt: now().toISOString(),
      status: "prepared",
      retentionClass: "prepared",
      targetImage: {
        imageRef: maintenanceImageRef,
        imageId: imageEvidence.imageId,
        revision: imageEvidence.revision,
      },
    };
    const prepareCommand = [
      "set -eu",
      "umask 077",
      `test ! -e ${quoteShellValue(preparingPath)}`,
      `install -d -m 700 ${quoteShellValue(path.posix.dirname(preparingPath))}`,
      `install -d -m 700 ${quoteShellValue(preparingPath)} ${quoteShellValue(path.posix.join(preparingPath, "db"))} ` +
        `${quoteShellValue(path.posix.join(preparingPath, "frontend"))} ${quoteShellValue(path.posix.join(preparingPath, "backend"))} ` +
        `${quoteShellValue(path.posix.join(preparingPath, "receipts"))}`,
      buildExclusiveBase64Write({
        filePath: path.posix.join(preparingPath, "preparing.json"),
        contents: `${canonicalJson(preparingMetadata)}\n`,
      }),
    ].join("; ");
    runRemote(prepareCommand, true);
    const bind = { hostPath: preparingPath, containerPath: "/bundle", readOnly: false };
    runRemote(
      buildRemoteDbCliCommand({
        imageRef: maintenanceImageRef,
        dataVolume: inventory.dataVolume,
        command: "backup",
        commandArgs: ["--out", "/bundle/db/gantt-bb.sqlite"],
        binds: [bind],
      }),
      true,
    );
    const evidence = parseJsonLine(
      runRemote(
        buildRemoteDbCliCommand({
          imageRef: maintenanceImageRef,
          dataVolume: inventory.dataVolume,
          command: "evidence",
          commandArgs: ["--db-path", "/bundle/db/gantt-bb.sqlite"],
          binds: [{ ...bind, readOnly: true }],
        }),
        false,
      ).stdout,
      "captured DB evidence",
    );
    if (evidence.integrity !== "ok") throw new Error("Captured DB integrity evidence is not ok.");
    return {
      backupPath: "db/gantt-bb.sqlite",
      sizeBytes: assertSafeInteger(evidence.sizeBytes, "capturedDatabase.sizeBytes"),
      sha256: assertSha256(evidence.sha256, "capturedDatabase.sha256"),
      integrity: "ok",
      logicalManifestSha256: assertSha256(
        evidence.logicalManifestSha256,
        "capturedDatabase.logicalManifestSha256",
      ),
      appliedMigrationsSha256: assertSha256(
        evidence.appliedMigrationsSha256,
        "capturedDatabase.appliedMigrationsSha256",
      ),
      pendingBefore: Array.isArray(evidence.pendingMigrations) ? evidence.pendingMigrations : [],
      sidecars: [],
      capturedAt: now().toISOString(),
    };
  };

  const captureFrontend = ({ releaseId, inventory }) => {
    if (inventoryByRelease.get(releaseId) !== inventory) {
      throw new Error("Frontend capture requires the exact inspected runtime inventory.");
    }
    if (inventory.frontendLegacy || !inventory.frontendPath) {
      throw new Error(
        "Legacy frontend bootstrap is required before deploy; request an explicit bootstrap preview and confirmation.",
      );
    }
    const frontendManifest = frontendManifestByRelease.get(releaseId);
    if (!frontendManifest || frontendManifest.treeSha256 !== inventory.frontendTreeSha256) {
      throw new Error("Frontend inventory manifest drifted before capture.");
    }
    const targetContext = targetFrontendPlanByRelease.get(releaseId) ?? null;
    if (targetContext && targetContext.previousReleaseId !== inventory.currentReleaseId) {
      throw new Error("Frontend compatibility plan drifted from the captured active release.");
    }
    const frontendDir = path.posix.join(bundlePreparingPath(releaseId), "frontend");
    const writes = [
      buildExclusiveBase64Write({
        filePath: path.posix.join(frontendDir, "tree-manifest.json"),
        contents: `${canonicalJson(frontendManifest)}\n`,
      }),
      ...(targetContext
        ? [
            buildExclusiveBase64Write({
              filePath: path.posix.join(frontendDir, "target-source-tree-manifest.json"),
              contents: `${canonicalJson(targetContext.sourceManifest)}\n`,
            }),
            buildExclusiveBase64Write({
              filePath: path.posix.join(frontendDir, "target-compatibility-plan.json"),
              contents: `${canonicalJson(targetContext.plan)}\n`,
            }),
          ]
        : []),
    ];
    runRemote(
      [
        "set -eu",
        "umask 077",
        ...writes,
      ].join("; "),
      true,
    );
    return {
      releaseId: inventory.currentReleaseId,
      frontendPath: inventory.frontendPath,
      frontendTreeSha256: inventory.frontendTreeSha256,
    };
  };

  const prepareTargetFrontendPlan = ({ releaseId, inventory, sourceManifest }) => {
    assertReleaseId(releaseId);
    if (inventoryByRelease.get(releaseId) !== inventory) {
      throw new Error("Frontend compatibility planning requires the exact inspected runtime inventory.");
    }
    const source = validateFrontendTreeManifest(sourceManifest, "sourceManifest");
    const activeManifest = frontendManifestByRelease.get(releaseId);
    if (!activeManifest || activeManifest.treeSha256 !== inventory.frontendTreeSha256) {
      throw new Error("Active frontend manifest drifted before compatibility planning.");
    }
    const previousManifest = readOptionalReleaseManifest(inventory.currentReleaseId);
    let previousSource;
    if (!previousManifest) {
      const bootstrapReceipt = readVerifiedBootstrapReceipt({
        releaseId: inventory.currentReleaseId,
        inventory,
        activeManifest,
      });
      if (!bootstrapReceipt) {
        throw new Error(
          "A sealed previous release manifest or exact successful bootstrap receipt is required " +
            "for frontend compatibility planning.",
        );
      }
      previousSource = activeManifest;
    } else {
      if (previousManifest.target.frontendTreeSha256 !== activeManifest.treeSha256) {
        throw new Error("Active frontend tree drifted from the sealed previous release.");
      }
      const previousSourcePath = path.posix.join(
        bundlePath(inventory.currentReleaseId),
        "frontend",
        "target-source-tree-manifest.json",
      );
      const missingMarker = "GANTT_BB_SOURCE_MANIFEST_MISSING";
      const previousSourceRead = runRemote(
        [
          "set -eu",
          `task_source=${quoteShellValue(previousSourcePath)}`,
          "if test -L \"$task_source\"; then exit 41; fi",
          `if test ! -e \"$task_source\"; then printf '%s\\n' ${quoteShellValue(missingMarker)}; exit 0; fi`,
          "test -f \"$task_source\"",
          "cat \"$task_source\"",
        ].join("; "),
        false,
      );
      if (previousSourceRead.status !== undefined && previousSourceRead.status !== 0) {
        throw new Error("Previous frontend source manifest read failed.");
      }
      const sourceMissing = String(previousSourceRead.stdout ?? "").trim() === missingMarker;
      if (sourceMissing) {
        if (previousManifest.target.frontendSourceTreeSha256) {
          throw new Error("Sealed previous frontend source manifest is missing.");
        }
        previousSource = activeManifest;
      } else {
        if (!previousManifest.target.frontendSourceTreeSha256) {
          throw new Error("Previous frontend source manifest is not bound to a sealed release.");
        }
        previousSource = validateFrontendTreeManifest(
          parseJsonLine(previousSourceRead.stdout, "previous frontend source manifest"),
          "previousSourceManifest",
        );
        if (previousSource.treeSha256 !== previousManifest.target.frontendSourceTreeSha256) {
          throw new Error("Previous frontend source manifest drifted from the sealed release.");
        }
      }
    }
    const plan = buildFrontendCompatibilityPlan({
      sourceManifest: source,
      previousSourceManifest: previousSource,
    });
    targetFrontendPlanByRelease.set(releaseId, {
      plan,
      previousReleaseId: inventory.currentReleaseId,
      sourceManifest: source,
    });
    return plan;
  };

  const getFrontendBootstrapPlan = ({ releaseId, inventory }) => {
    assertReleaseId(releaseId);
    if (!inventory || inventory.frontendLegacy !== true) {
      throw new Error("Frontend bootstrap plan requires exact legacy runtime inventory.");
    }
    if (inventory.frontendResolvedPath !== resolved.frontendCurrentPath) {
      throw new Error("Legacy frontend resolved path drifted from the configured active path.");
    }
    return {
      schemaVersion: "gantt-bb-frontend-bootstrap-plan/v1",
      releaseId,
      currentPath: resolved.frontendCurrentPath,
      stagingPath: path.posix.join(resolved.frontendReleasesRoot, `${releaseId}.staging`),
      targetPath: path.posix.join(resolved.frontendReleasesRoot, releaseId),
      temporaryLinkPath: `${resolved.frontendCurrentPath}.next-${releaseId}`,
      legacyRollbackPath: path.posix.join(resolved.frontendReleasesRoot, `${releaseId}.legacy-active`),
      frontendTreeSha256: inventory.frontendTreeSha256,
      frontendSizeBytes: inventory.frontendSizeBytes,
    };
  };

  const bootstrapFrontend = ({ preview, before }) => {
    const plan = getFrontendBootstrapPlan({ releaseId: preview.releaseId, inventory: before });
    if (sha256Value(plan) !== sha256Value(preview.frontendPlan)) {
      throw new Error("Frontend bootstrap plan drifted before filesystem mutation.");
    }
    const paths = [
      plan.currentPath,
      plan.stagingPath,
      plan.targetPath,
      plan.temporaryLinkPath,
      plan.legacyRollbackPath,
    ];
    if (new Set(paths).size !== paths.length) {
      throw new Error("Frontend bootstrap paths must be distinct.");
    }
    runRemote(
      [
        "set -eu",
        `test -d ${quoteShellValue(plan.currentPath)}`,
        `test ! -L ${quoteShellValue(plan.currentPath)}`,
        `test ! -e ${quoteShellValue(plan.stagingPath)}`,
        `test ! -e ${quoteShellValue(plan.targetPath)}`,
        `test ! -e ${quoteShellValue(plan.temporaryLinkPath)}`,
        `test ! -e ${quoteShellValue(plan.legacyRollbackPath)}`,
        `install -d ${quoteShellValue(resolved.frontendReleasesRoot)}`,
        `cp -a -- ${quoteShellValue(plan.currentPath)} ${quoteShellValue(plan.stagingPath)}`,
      ].join("; "),
      true,
    );
    let stagedTree;
    try {
      stagedTree = parseFrontendDigestOutput(
        runRemote(buildRemoteFrontendDigestCommand(plan.stagingPath), false).stdout,
      );
      if (stagedTree.treeSha256 !== plan.frontendTreeSha256) {
        throw new Error("Legacy frontend staging tree digest mismatch.");
      }
    } catch (error) {
      runRemote(`rm -rf -- ${quoteShellValue(plan.stagingPath)}`, true);
      throw error;
    }
    runRemote(
      `set -eu; mv ${quoteShellValue(plan.stagingPath)} ${quoteShellValue(plan.targetPath)}; ` +
        `test -d ${quoteShellValue(plan.targetPath)}; test ! -L ${quoteShellValue(plan.targetPath)}`,
      true,
    );
    const finalTree = parseFrontendDigestOutput(
      runRemote(buildRemoteFrontendDigestCommand(plan.targetPath), false).stdout,
    );
    if (finalTree.treeSha256 !== plan.frontendTreeSha256) {
      throw new Error("Legacy frontend final release digest drifted after staging rename.");
    }

    try {
      const activationScript = [
        "set -eu",
        `task_current=${quoteShellValue(plan.currentPath)}`,
        `task_target=${quoteShellValue(plan.targetPath)}`,
        `task_temp=${quoteShellValue(plan.temporaryLinkPath)}`,
        `task_legacy=${quoteShellValue(plan.legacyRollbackPath)}`,
        "task_recover() { rm -f -- \"$task_temp\"; if test ! -e \"$task_current\" && test -d \"$task_legacy\"; then mv \"$task_legacy\" \"$task_current\"; fi; }",
        "trap task_recover EXIT INT TERM",
        "mv \"$task_current\" \"$task_legacy\"",
        "ln -s \"$task_target\" \"$task_temp\"",
        "mv -Tf \"$task_temp\" \"$task_current\"",
        "test \"$(readlink -f \"$task_current\")\" = \"$task_target\"",
        "trap - EXIT INT TERM",
      ].join("; ");
      runRemote(`bash -c ${quoteShellValue(activationScript)}`, true);
      const after = inspectRuntime({ releaseId: preview.releaseId });
      runRemote(`curl -fsSIL --max-time 20 ${quoteShellValue(config.frontendHealthUrl)}`, false);
      return {
        after,
        healthStatus: "ok",
        legacyRollbackPath: plan.legacyRollbackPath,
        frontendTreeSha256: finalTree.treeSha256,
      };
    } catch (error) {
      try {
        runRemote(
          [
            "set -eu",
            `if test -L ${quoteShellValue(plan.currentPath)}; then rm -f -- ${quoteShellValue(plan.currentPath)}; fi`,
            `if test ! -e ${quoteShellValue(plan.currentPath)} && test -d ${quoteShellValue(plan.legacyRollbackPath)}; ` +
              `then mv ${quoteShellValue(plan.legacyRollbackPath)} ${quoteShellValue(plan.currentPath)}; fi`,
            `test -d ${quoteShellValue(plan.currentPath)}`,
            `test ! -L ${quoteShellValue(plan.currentPath)}`,
          ].join("; "),
          true,
        );
        const recoveredTree = parseFrontendDigestOutput(
          runRemote(buildRemoteFrontendDigestCommand(plan.currentPath), false).stdout,
        );
        if (recoveredTree.treeSha256 !== before.frontendTreeSha256) {
          throw new Error("Legacy frontend recovery digest mismatch.");
        }
      } catch (recoveryError) {
        if (error && typeof error === "object") {
          error.bootstrapRecoveryError = redactSensitiveText(
            recoveryError instanceof Error ? recoveryError.message : String(recoveryError),
          );
        }
      }
      throw error;
    }
  };

  const sealBundle = ({ manifest }) => {
    const validated = validateReleaseManifest(manifest);
    const preparingPath = bundlePreparingPath(validated.releaseId);
    const finalPath = bundlePath(validated.releaseId);
    const manifestSha256 = sha256Value(validated);
    const state = {
      releaseId: validated.releaseId,
      status: "prepared",
      updatedAt: validated.capturedAt,
      manifestSha256,
    };
    const event = {
      type: "STATE_TRANSITION",
      releaseId: validated.releaseId,
      from: "preparing",
      to: "prepared",
      at: validated.capturedAt,
      manifestSha256,
    };
    const composeSnapshotPath = bundleComposePath(validated.releaseId, true);
    const command = [
      "set -eu",
      "umask 077",
      `test -d ${quoteShellValue(preparingPath)}`,
      `test ! -L ${quoteShellValue(preparingPath)}`,
      `test ! -e ${quoteShellValue(finalPath)}`,
      `test -f ${quoteShellValue(resolved.composeFilePath)}`,
      `test ! -L ${quoteShellValue(resolved.composeFilePath)}`,
      `install -d -m 700 ${quoteShellValue(path.posix.dirname(composeSnapshotPath))}`,
      `cp -- ${quoteShellValue(resolved.composeFilePath)} ${quoteShellValue(composeSnapshotPath)}`,
      `chmod 600 ${quoteShellValue(composeSnapshotPath)}`,
      `test ! -L ${quoteShellValue(composeSnapshotPath)}`,
      `test "$(sha256sum ${quoteShellValue(composeSnapshotPath)} | cut -d ' ' -f 1)" = ` +
        `${quoteShellValue(validated.runtime.composeFileSha256)}`,
      buildExclusiveBase64Write({
        filePath: path.posix.join(preparingPath, "manifest.json"),
        contents: `${canonicalJson(validated)}\n`,
      }),
      buildExclusiveBase64Write({
        filePath: path.posix.join(preparingPath, "manifest.sha256"),
        contents: `${manifestSha256}\n`,
      }),
      buildExclusiveBase64Write({
        filePath: path.posix.join(preparingPath, "state.json"),
        contents: `${canonicalJson(state)}\n`,
      }),
      buildExclusiveBase64Write({
        filePath: path.posix.join(preparingPath, "events.ndjson"),
        contents: `${canonicalJson(event)}\n`,
      }),
      `mv ${quoteShellValue(preparingPath)} ${quoteShellValue(finalPath)}`,
      `chmod 700 ${quoteShellValue(finalPath)}`,
    ].join("; ");
    runRemote(command, true);
    return { bundleDir: finalPath, manifestSha256 };
  };

  const getManifest = (releaseId) => {
    const releasePath = bundlePath(releaseId);
    const manifestOutput = runRemote(
      `set -eu; test ! -L ${quoteShellValue(releasePath)}; cat ${quoteShellValue(path.posix.join(releasePath, "manifest.json"))}; ` +
        `cat ${quoteShellValue(path.posix.join(releasePath, "manifest.sha256"))}`,
      false,
    ).stdout;
    const manifest = parseSealedReleaseManifestOutput(manifestOutput);
    if (manifest.releaseId !== releaseId) throw new Error("Release manifest ID read-back failed.");
    return manifest;
  };

  const getState = (releaseId) => {
    const statePath = path.posix.join(bundlePath(releaseId), "state.json");
    const state = parseJsonLine(
      runRemote(`set -eu; test ! -L ${quoteShellValue(statePath)}; cat ${quoteShellValue(statePath)}`, false).stdout,
      "release state",
    );
    if (state.releaseId !== releaseId || typeof state.status !== "string") {
      throw new Error("Release state read-back does not match the requested release.");
    }
    return state.status;
  };

  const getReturnEvidence = ({ manifest, current }) => {
    validateReleaseManifest(manifest);
    const receiptsRoot = path.posix.join(bundlePath(manifest.releaseId), "receipts");
    const command = [
      "set -euo pipefail",
      `task_receipts=${quoteShellValue(receiptsRoot)}`,
      "test -d \"$task_receipts\"",
      "task_receipt=$(find \"$task_receipts\" -mindepth 1 -maxdepth 1 -type f -name '*-rolled_back-*.json' " +
        "-printf '%T@ %p\\n' | sort -nr | sed -n '1s/^[^ ]* //p')",
      "test -n \"$task_receipt\"",
      "test ! -L \"$task_receipt\"",
      "cat \"$task_receipt\"",
    ].join("; ");
    const storedReceipt = parseJsonLine(runRemote(command, false).stdout, "code return receipt");
    const { receiptSha256, ...receipt } = storedReceipt;
    if (!/^[0-9a-f]{64}$/.test(receiptSha256 ?? "") || sha256Value(receipt) !== receiptSha256) {
      throw new Error("Code return receipt digest drifted.");
    }
    if (
      receipt.schemaVersion !== "gantt-bb-rollback-receipt/v1"
      || receipt.releaseId !== manifest.releaseId
      || receipt.direction !== "to-previous"
      || receipt.mode !== "code-only"
      || receipt.result !== "rolled_back"
    ) {
      throw new Error("Code return requires an exact successful prior code-only rollback receipt.");
    }
    const fields = [
      ["currentReleaseId", "currentReleaseId"],
      ["backendImageRef", "backendImageRef"],
      ["backendImageId", "backendImageId"],
      ["backendRevision", "backendRevision"],
      ["frontendPath", "frontendPath"],
      ["frontendTreeSha256", "frontendTreeSha256"],
      ["databaseSha256", "databaseSha256"],
      ["databaseManifestSha256", "databaseManifestSha256"],
      ["appliedMigrationsSha256", "appliedMigrationsSha256"],
    ];
    const drifted = fields.filter(([receiptField, currentField]) => receipt.after?.[receiptField] !== current[currentField]);
    if (drifted.length > 0) {
      throw new Error(`Code return receipt/runtime drift detected: ${drifted.map(([field]) => field).join(", ")}.`);
    }
    return {
      schemaVersion: "gantt-bb-code-return-evidence/v1",
      releaseId: manifest.releaseId,
      direction: receipt.direction,
      mode: receipt.mode,
      result: receipt.result,
      receiptSha256,
      databaseSha256: receipt.after.databaseSha256,
      databaseManifestSha256: receipt.after.databaseManifestSha256,
      appliedMigrationsSha256: receipt.after.appliedMigrationsSha256,
    };
  };

  const transitionState = ({ releaseId, expectedFrom, to, evidence = {} }) => {
    assertReleaseId(releaseId);
    assertReleaseTransition(expectedFrom, to);
    assertSafeEvidence(evidence);
    const releasePath = bundlePath(releaseId);
    const statePath = path.posix.join(releasePath, "state.json");
    const currentText = runRemote(`cat ${quoteShellValue(statePath)}`, false).stdout;
    const current = JSON.parse(currentText);
    if (current.releaseId !== releaseId || current.status !== expectedFrom) {
      throw new Error(`Release state drift: expected ${expectedFrom}, got ${current.status ?? "unknown"}.`);
    }
    const at = now().toISOString();
    const next = {
      ...current,
      status: to,
      updatedAt: at,
      lastEvidenceSha256: sha256Value(evidence),
    };
    const event = {
      type: "STATE_TRANSITION",
      releaseId,
      from: expectedFrom,
      to,
      at,
      evidence,
      stateSha256: sha256Value(next),
    };
    const tempStatePath = path.posix.join(releasePath, `.state-${sha256Text(currentText).slice(0, 12)}.tmp`);
    const command = [
      "set -eu",
      `test "$(sha256sum ${quoteShellValue(statePath)} | cut -d ' ' -f 1)" = ${quoteShellValue(sha256Text(currentText))}`,
      buildExclusiveBase64Write({ filePath: tempStatePath, contents: `${canonicalJson(next)}\n` }),
      `mv -f ${quoteShellValue(tempStatePath)} ${quoteShellValue(statePath)}`,
      `printf %s ${quoteShellValue(encodeFile(`${canonicalJson(event)}\n`))} | base64 --decode >> ` +
        `${quoteShellValue(path.posix.join(releasePath, "events.ndjson"))}`,
    ].join("; ");
    runRemote(command, true);
    return next;
  };

  const writeReceipt = (receipt) => {
    assertSafeEvidence(receipt, "receipt");
    const releaseId = assertReleaseId(receipt?.releaseId);
    const digest = sha256Value(receipt);
    const timestamp = String(receipt.completedAt ?? now().toISOString()).replace(/[:.]/g, "-");
    const result = typeof receipt.result === "string" && /^[a-z_]+$/.test(receipt.result)
      ? receipt.result
      : "evidence";
    const receiptPath = path.posix.join(
      bundlePath(releaseId),
      "receipts",
      `${timestamp}-${result}-${digest.slice(0, 12)}.json`,
    );
    runRemote(
      `set -eu; umask 077; ${buildExclusiveBase64Write({
        filePath: receiptPath,
        contents: `${canonicalJson({ ...receipt, receiptSha256: digest })}\n`,
      })}`,
      true,
    );
    return { receiptPath, receiptSha256: digest };
  };

  const markPrepareFailed = ({ releaseId, error }) => {
    const preparingPath = bundlePreparingPath(releaseId);
    const failure = {
      schemaVersion: "gantt-bb-prepare-failure/v1",
      managedBy: "gantt-bb-release/v1",
      releaseId,
      failedAt: now().toISOString(),
      reason: redactSensitiveText(error instanceof Error ? error.message : String(error)),
      retentionClass: "prepared",
    };
    assertSafeEvidence(failure);
    const failurePath = path.posix.join(preparingPath, "failure.json");
    runRemote(
      `set -eu; if test -d ${quoteShellValue(preparingPath)}; then ` +
        `${buildExclusiveBase64Write({ filePath: failurePath, contents: `${canonicalJson(failure)}\n` })}; fi`,
      true,
    );
  };

  const prepareRestoreCandidate = ({ manifest, preview }) => {
    const operationId = `${manifest.releaseId}-${preview.previewSha256.slice(0, 12)}`;
    const candidatePath = `/data/release-maintenance/${operationId}.candidate.sqlite`;
    const rollbackPath = `/data/release-maintenance/${operationId}.pre-rollback.sqlite`;
    const bundleHostPath = bundlePath(manifest.releaseId);
    const result = parseJsonLine(
      runRemote(
        buildRemoteDbCliCommand({
          imageRef: manifest.target.backendImageRef,
          dataVolume: manifest.runtime.dataVolume,
          command: "prepare-restore",
          commandArgs: [
            "--from",
            `/bundle/${manifest.database.backupPath}`,
            "--out",
            candidatePath,
            "--expected-sha256",
            manifest.database.sha256,
            "--expected-manifest-sha256",
            manifest.database.logicalManifestSha256,
          ],
          binds: [{ hostPath: bundleHostPath, containerPath: "/bundle", readOnly: true }],
        }),
        true,
      ).stdout,
      "restore candidate",
    );
    if (
      result.integrity !== "ok"
      || result.sha256 !== manifest.database.sha256
      || result.manifestSha256 !== manifest.database.logicalManifestSha256
    ) {
      throw new Error("Restore candidate authoritative evidence does not match the release manifest.");
    }
    rollbackContextByRelease.set(manifest.releaseId, {
      operationId,
      candidatePath,
      rollbackPath,
      databaseRestored: false,
    });
    return result;
  };

  const createQuarantine = ({ manifest, preview }) => {
    const context = rollbackContextByRelease.get(manifest.releaseId);
    if (!context) throw new Error("Quarantine requires a verified restore candidate first.");
    const quarantineHostPath = path.posix.join(
      resolved.rollbackRoot,
      "quarantine",
      context.operationId,
    );
    const prepareDirectory = [
      "set -eu",
      "umask 077",
      `test ! -e ${quoteShellValue(quarantineHostPath)}`,
      `install -d -m 700 ${quoteShellValue(path.posix.dirname(quarantineHostPath))} ${quoteShellValue(quarantineHostPath)}`,
    ].join("; ");
    runRemote(prepareDirectory, true);
    const bind = { hostPath: quarantineHostPath, containerPath: "/quarantine", readOnly: false };
    runRemote(
      buildRemoteDbCliCommand({
        imageRef: manifest.target.backendImageRef,
        dataVolume: manifest.runtime.dataVolume,
        command: "backup",
        commandArgs: ["--out", "/quarantine/current.sqlite"],
        binds: [bind],
      }),
      true,
    );
    const evidence = parseJsonLine(
      runRemote(
        buildRemoteDbCliCommand({
          imageRef: manifest.target.backendImageRef,
          dataVolume: manifest.runtime.dataVolume,
          command: "evidence",
          commandArgs: ["--db-path", "/quarantine/current.sqlite"],
          binds: [{ ...bind, readOnly: true }],
        }),
        false,
      ).stdout,
      "pre-rollback quarantine",
    );
    if (evidence.integrity !== "ok") throw new Error("Pre-rollback quarantine integrity is not ok.");
    context.quarantineHostPath = quarantineHostPath;
    context.quarantineSha256 = assertSha256(evidence.sha256, "quarantine.sha256");
    context.quarantineManifestSha256 = assertSha256(
      evidence.logicalManifestSha256,
      "quarantine.logicalManifestSha256",
    );
    context.quarantineSizeBytes = assertSafeInteger(evidence.sizeBytes, "quarantine.sizeBytes");
    context.quarantineCapturedAt = now().toISOString();
    const quarantineMetadata = {
      schemaVersion: "gantt-bb-quarantine/v1",
      managedBy: "gantt-bb-release/v1",
      operationId: context.operationId,
      releaseId: manifest.releaseId,
      createdAt: context.quarantineCapturedAt,
      status: "quarantine",
      retentionClass: "quarantine",
      sizeBytes: context.quarantineSizeBytes,
      sha256: context.quarantineSha256,
      logicalManifestSha256: context.quarantineManifestSha256,
      previewSha256: preview.previewSha256,
    };
    const metadataDigest = sha256Value(quarantineMetadata);
    runRemote(
      `set -eu; ${buildExclusiveBase64Write({
        filePath: path.posix.join(quarantineHostPath, "manifest.json"),
        contents: `${canonicalJson(quarantineMetadata)}\n`,
      })}; ${buildExclusiveBase64Write({
        filePath: path.posix.join(quarantineHostPath, "manifest.sha256"),
        contents: `${metadataDigest}\n`,
      })}`,
      true,
    );
    return { ...evidence, quarantineHostPath, previewSha256: preview.previewSha256 };
  };

  const enableMaintenance = ({ manifest, preview }) => {
    const marker = {
      schemaVersion: "gantt-bb-maintenance-gate/v1",
      releaseId: manifest.releaseId,
      previewSha256: preview.previewSha256,
      enabledAt: now().toISOString(),
    };
    const markerPath = path.posix.join(resolved.rollbackRoot, "maintenance", `${manifest.releaseId}.json`);
    const markerDigest = sha256Value(marker);
    runRemote(
      `set -eu; umask 077; install -d -m 700 ${quoteShellValue(path.posix.dirname(markerPath))}; ` +
        buildExclusiveBase64Write({ filePath: markerPath, contents: `${canonicalJson(marker)}\n` }),
      true,
    );
    maintenanceMarkers.set(manifest.releaseId, { markerPath, markerDigest, marker });
    return { markerPath, markerDigest };
  };

  const stopBackend = ({ manifest }) => {
    const imageRef = assertImmutableImageRef(manifest.previous.backendImageRef);
    const project = assertSafeDockerName(manifest.runtime.composeProject, "runtime.composeProject");
    const composeFile = bundleComposePath(manifest.releaseId);
    const composeFileSha256 = assertSha256(
      manifest.runtime.composeFileSha256,
      "runtime.composeFileSha256",
    );
    runRemote(
      [
        "set -eu",
        `test -f ${quoteShellValue(composeFile)}`,
        `test ! -L ${quoteShellValue(composeFile)}`,
        `test "$(sha256sum ${quoteShellValue(composeFile)} | cut -d ' ' -f 1)" = ${quoteShellValue(composeFileSha256)}`,
        `cd ${quoteShellValue(resolved.backendServicePath)}`,
        `sudo env GANTT_BB_BACKEND_IMAGE=${quoteShellValue(imageRef)} docker compose ` +
          `--project-directory ${quoteShellValue(resolved.backendServicePath)} ` +
          `-p ${quoteShellValue(project)} -f ${quoteShellValue(composeFile)} stop gantt-bb-backend`,
      ].join("; "),
      true,
    );
  };

  const assertWriterStopped = ({ manifest }) => {
    const volume = assertSafeDockerName(manifest.runtime.dataVolume, "runtime.dataVolume");
    const result = runRemote(
      `set -eu; test -z "$(sudo docker ps --filter volume=${quoteShellValue(volume)} --format '{{.ID}}')"`,
      false,
    );
    if (result.status !== undefined && result.status !== 0) {
      throw new Error("SQLite writer-stop proof failed.");
    }
    return { writerStopped: true, dataVolume: volume };
  };

  const restoreDatabase = ({ manifest }) => {
    const context = rollbackContextByRelease.get(manifest.releaseId);
    if (!context?.quarantineHostPath) {
      throw new Error("Full restore requires verified pre-rollback quarantine evidence.");
    }
    const result = parseJsonLine(
      runRemote(
        buildRemoteDbCliCommand({
          imageRef: manifest.target.backendImageRef,
          dataVolume: manifest.runtime.dataVolume,
          command: "restore-release",
          commandArgs: [
            "--from",
            context.candidatePath,
            "--rollback",
            context.rollbackPath,
            "--quarantine",
            "/quarantine/current.sqlite",
            "--expected-sha256",
            manifest.database.sha256,
            "--expected-manifest-sha256",
            manifest.database.logicalManifestSha256,
            "--expected-quarantine-sha256",
            context.quarantineSha256,
            "--expected-quarantine-manifest-sha256",
            context.quarantineManifestSha256,
            "--writer-stopped",
          ],
          binds: [{ hostPath: context.quarantineHostPath, containerPath: "/quarantine", readOnly: true }],
        }),
        true,
      ).stdout,
      "full restore",
    );
    if (
      result.integrity !== "ok"
      || result.sha256 !== manifest.database.sha256
      || result.manifestSha256 !== manifest.database.logicalManifestSha256
    ) {
      throw new Error("Full restore authoritative evidence does not match the target DB manifest.");
    }
    context.databaseRestored = true;
    return result;
  };

  const finalizeRestoreStorage = ({ manifest }) => {
    const context = rollbackContextByRelease.get(manifest.releaseId);
    if (!context?.databaseRestored || !context.quarantineSha256) {
      throw new Error("Restore storage cleanup requires successful DB restore and quarantine evidence.");
    }
    const result = parseJsonLine(
      runRemote(
        buildRemoteDbCliCommand({
          imageRef: manifest.target.backendImageRef,
          dataVolume: manifest.runtime.dataVolume,
          command: "remove-maintenance-file",
          commandArgs: [
            "--from",
            context.rollbackPath,
            "--expected-sha256",
            context.quarantineSha256,
          ],
        }),
        true,
      ).stdout,
      "restore storage cleanup",
    );
    if (result.removed !== true || result.filePath !== context.rollbackPath) {
      throw new Error("Restore storage cleanup absence read-back failed.");
    }
    context.rollbackPathRemoved = true;
    return result;
  };

  const activateBackend = ({
    imageRef,
    imageId,
    revision,
    runtime: manifestRuntime,
    releaseId = /** @type {string | null} */ (null),
  }) => {
    const immutableImageRef = assertImmutableImageRef(imageRef);
    if (!/^sha256:[0-9a-f]{64}$/.test(imageId) || !/^[0-9a-f]{40}$/.test(revision)) {
      throw new Error("Backend activation requires exact revision and content-addressed image ID.");
    }
    const project = assertSafeDockerName(manifestRuntime.composeProject, "runtime.composeProject");
    const volume = assertSafeDockerName(manifestRuntime.dataVolume, "runtime.dataVolume");
    const composeFile = releaseId ? bundleComposePath(assertReleaseId(releaseId)) : resolved.composeFilePath;
    const command = [
      "set -eu",
      `test -f ${quoteShellValue(composeFile)}`,
      `test ! -L ${quoteShellValue(composeFile)}`,
      ...(releaseId
        ? [
            `test "$(sha256sum ${quoteShellValue(composeFile)} | cut -d ' ' -f 1)" = ` +
              `${quoteShellValue(assertSha256(manifestRuntime.composeFileSha256, "runtime.composeFileSha256"))}`,
          ]
        : []),
      `cd ${quoteShellValue(resolved.backendServicePath)}`,
      `sudo env GANTT_BB_BACKEND_IMAGE=${quoteShellValue(immutableImageRef)} docker compose ` +
        `--project-directory ${quoteShellValue(resolved.backendServicePath)} ` +
        `-p ${quoteShellValue(project)} -f ${quoteShellValue(composeFile)} up -d --no-build gantt-bb-backend`,
      `test "$(sudo docker inspect --format '{{.Config.Image}}' ${quoteShellValue(resolved.backendContainer)})" = ${quoteShellValue(immutableImageRef)}`,
      `test "$(sudo docker inspect --format '{{.Image}}' ${quoteShellValue(resolved.backendContainer)})" = ${quoteShellValue(imageId)}`,
      `test "$(sudo docker inspect --format '{{ index .Config.Labels \"org.opencontainers.image.revision\" }}' ${quoteShellValue(resolved.backendContainer)})" = ${quoteShellValue(revision)}`,
      `test "$(sudo docker inspect --format '{{range .Mounts}}{{if eq .Destination \"/data\"}}{{.Name}}{{end}}{{end}}' ${quoteShellValue(resolved.backendContainer)})" = ${quoteShellValue(volume)}`,
    ].join("; ");
    runRemote(command, true);
    return { imageRef: immutableImageRef, imageId, revision, dataVolume: volume };
  };

  const switchFrontend = ({ releaseId, frontendPath, frontendTreeSha256 }) => {
    const relativePath = assertManagedRelativePath(frontendPath);
    const targetPath = resolveInsideRoot({ root: resolved.frontendManagedRoot, relativePath });
    if (path.posix.basename(targetPath) !== releaseId) {
      throw new Error("Frontend release id and managed path do not match.");
    }
    const tree = parseFrontendDigestOutput(
      runRemote(buildRemoteFrontendDigestCommand(targetPath), false).stdout,
    );
    if (tree.treeSha256 !== frontendTreeSha256) {
      throw new Error("Target frontend tree digest drifted before atomic switch.");
    }
    const tempPath = `${resolved.frontendCurrentPath}.next-${releaseId}`;
    runRemote(
      buildAtomicFrontendSwitchCommand({
        currentPath: resolved.frontendCurrentPath,
        targetPath,
        tempPath,
      }),
      true,
    );
    return { releaseId, targetPath, frontendTreeSha256 };
  };

  const stageTargetFrontend = ({
    releaseId,
    sourcePath,
    sourceManifest = /** @type {unknown | undefined} */ (undefined),
    expectedTreeSha256,
  }) => {
    assertReleaseId(releaseId);
    assertSha256(expectedTreeSha256, "expectedTreeSha256");
    if (typeof sourcePath !== "string" || !path.isAbsolute(sourcePath)) {
      throw new Error("Frontend sourcePath must be an absolute local path.");
    }
    if (typeof runtime.runLocal !== "function") {
      throw new Error("Frontend staging requires runtime.runLocal().");
    }
    for (const field of ["sshKey", "sshUser", "sshHost"]) {
      if (typeof config[field] !== "string" || config[field].length === 0) {
        throw new Error(`Frontend staging requires config.${field}.`);
      }
    }
    const releasePath = path.posix.join(resolved.frontendReleasesRoot, releaseId);
    const stagingPath = `${releasePath}.staging`;
    let compatibilityContext = null;
    const hasPreparedCompatibilityPlan = targetFrontendPlanByRelease.has(releaseId);
    if (sourceManifest !== undefined || hasPreparedCompatibilityPlan) {
      const manifest = getManifest(releaseId);
      if (manifest.target.frontendSourceTreeSha256) {
        const sourceManifestPath = path.posix.join(
          bundlePath(releaseId),
          "frontend",
          "target-source-tree-manifest.json",
        );
        const planPath = path.posix.join(
          bundlePath(releaseId),
          "frontend",
          "target-compatibility-plan.json",
        );
        const storedSource = validateFrontendTreeManifest(
          parseJsonLine(
            runRemote(
              `test -f ${quoteShellValue(sourceManifestPath)} && test ! -L ${quoteShellValue(sourceManifestPath)} && ` +
                `cat ${quoteShellValue(sourceManifestPath)}`,
              false,
            ).stdout,
            "target frontend source manifest",
          ),
          "storedSourceManifest",
        );
        const storedPlan = validateFrontendCompatibilityPlan(
          parseJsonLine(
            runRemote(
              `test -f ${quoteShellValue(planPath)} && test ! -L ${quoteShellValue(planPath)} && ` +
                `cat ${quoteShellValue(planPath)}`,
              false,
            ).stdout,
            "target frontend compatibility plan",
          ),
        );
        if (
          storedSource.treeSha256 !== manifest.target.frontendSourceTreeSha256
          || storedPlan.planSha256 !== manifest.target.frontendCompatibilityPlanSha256
        ) {
          throw new Error("Frontend source/compatibility evidence drifted from the sealed release.");
        }
        compatibilityContext = {
          plan: storedPlan,
          previousReleaseId: manifest.previous.releaseId,
          storedSource,
        };
      } else if (sourceManifest !== undefined) {
        const source = validateFrontendTreeManifest(sourceManifest, "sourceManifest");
        if (
          source.treeSha256 !== manifest.target.frontendTreeSha256
          || source.treeSha256 !== expectedTreeSha256
        ) {
          throw new Error("Legacy frontend staging source digest drifted from the sealed release.");
        }
      }
    }
    if (compatibilityContext) {
      const source = validateFrontendTreeManifest(sourceManifest, "sourceManifest");
      const plan = validateFrontendCompatibilityPlan(compatibilityContext.plan);
      if (
        source.treeSha256 !== compatibilityContext.storedSource.treeSha256
        || source.treeSha256 !== plan.sourceTreeSha256
        || plan.finalManifest.treeSha256 !== expectedTreeSha256
      ) {
        throw new Error("Frontend staging source/final digest drifted from the compatibility plan.");
      }
      compatibilityContext = { ...compatibilityContext, plan };
    }
    const targetManifestPath = path.posix.join(
      bundlePath(releaseId),
      "frontend",
      "target-tree-manifest.json",
    );
    runRemote(
      [
        "set -eu",
        `test ! -e ${quoteShellValue(releasePath)}`,
        `test ! -e ${quoteShellValue(stagingPath)}`,
        `test ! -e ${quoteShellValue(targetManifestPath)}`,
      ].join("; "),
      false,
    );
    try {
      runRemote(
        [
          "set -eu",
          `install -d -m 755 ${quoteShellValue(resolved.frontendReleasesRoot)}`,
          `install -d -m 755 ${quoteShellValue(stagingPath)}`,
        ].join("; "),
        true,
      );
      const rsyncBinary = runtime.fileExists?.("/opt/homebrew/bin/rsync")
        ? "/opt/homebrew/bin/rsync"
        : "rsync";
      runtime.runLocal({
        command: rsyncBinary,
        commandArgs: [
          "-avz",
          "--delete",
          "-e",
          `ssh -i ${quoteShellValue(config.sshKey)}`,
          `${sourcePath.replace(/\/$/, "")}/`,
          `${config.sshUser}@${config.sshHost}:${stagingPath}/`,
        ],
        mutating: true,
      });
      if (compatibilityContext?.plan.compatibilityFiles.length > 0) {
        const previousReleasePath = path.posix.join(
          resolved.frontendReleasesRoot,
          assertReleaseId(compatibilityContext.previousReleaseId),
        );
        const copyCommands = compatibilityContext.plan.compatibilityFiles.flatMap((file) => {
          const sourceFile = path.posix.join(previousReleasePath, file.path);
          const targetFile = path.posix.join(stagingPath, file.path);
          return [
            `test -f ${quoteShellValue(sourceFile)}`,
            `test ! -L ${quoteShellValue(sourceFile)}`,
            `test ! -e ${quoteShellValue(targetFile)}`,
            `install -d -m 755 ${quoteShellValue(path.posix.dirname(targetFile))}`,
            `cp -p -- ${quoteShellValue(sourceFile)} ${quoteShellValue(targetFile)}`,
          ];
        });
        runRemote(["set -eu", ...copyCommands].join("; "), true);
      }
      const stagedManifest = parseFrontendDigestOutput(
        runRemote(buildRemoteFrontendDigestCommand(stagingPath), false).stdout,
      );
      if (stagedManifest.treeSha256 !== expectedTreeSha256) {
        throw new Error(
          `Frontend staging digest mismatch: expected=${expectedTreeSha256}, actual=${stagedManifest.treeSha256}.`,
        );
      }
      runRemote(
        [
          "set -eu",
          buildExclusiveBase64Write({
            filePath: targetManifestPath,
            contents: `${canonicalJson(stagedManifest)}\n`,
          }),
          `mv ${quoteShellValue(stagingPath)} ${quoteShellValue(releasePath)}`,
          `test -d ${quoteShellValue(releasePath)}`,
        ].join("; "),
        true,
      );
      runRemote(
        buildAtomicFrontendSwitchCommand({
          currentPath: resolved.frontendCurrentPath,
          targetPath: releasePath,
          tempPath: `${resolved.frontendCurrentPath}.next-${releaseId}`,
        }),
        true,
      );
      return {
        releaseId,
        releasePath,
        frontendPath: assertManagedRelativePath(path.posix.relative(resolved.frontendManagedRoot, releasePath)),
        frontendTreeSha256: stagedManifest.treeSha256,
        fileCount: stagedManifest.files.length,
      };
    } catch (error) {
      try {
        runRemote(
          `set -eu; if test ! -e ${quoteShellValue(releasePath)}; then ` +
            `rm -rf -- ${quoteShellValue(stagingPath)}; ` +
            `rm -f -- ${quoteShellValue(targetManifestPath)}; fi`,
          true,
        );
      } catch (cleanupError) {
        if (error && typeof error === "object") {
          error.frontendStagingCleanupError = redactSensitiveText(
            cleanupError instanceof Error ? cleanupError.message : String(cleanupError),
          );
        }
      }
      throw error;
    }
  };

  const readBack = ({ manifest, preview }) => {
    const inventory = inspectRuntime({
      releaseId: manifest.releaseId,
      maintenanceImageRef: manifest.target.backendImageRef,
      maintenanceImageId: manifest.target.backendImageId,
      maintenanceRevision: manifest.target.gitSha,
    });
    const healthCommand = [
      "set -eu",
      `curl -fsS --max-time 20 ${quoteShellValue(config.backendHealthUrl)}`,
      `curl -fsSIL --max-time 20 ${quoteShellValue(config.frontendHealthUrl)}`,
    ].join("; ");
    runRemote(healthCommand, false);
    return { ...inventory, healthStatus: "ok", previewSha256: preview.previewSha256 };
  };

  const resolveCodeSwitchTarget = ({ manifest, preview }) => {
    validateReleaseManifest(manifest);
    const direction = preview?.direction ?? "to-previous";
    const mode = preview?.mode ?? "full";
    if (!new Set(["to-previous", "to-target"]).has(direction)) {
      throw new Error("Rollback target direction is invalid.");
    }
    if (direction === "to-target" && mode !== "code-only") {
      throw new Error("Return to target supports code-only mode only.");
    }
    const target = direction === "to-target"
      ? {
          releaseId: manifest.releaseId,
          backendImageRef: manifest.target.backendImageRef,
          backendImageId: manifest.target.backendImageId,
          backendRevision: manifest.target.gitSha,
          backendArchiveSha256: manifest.target.backendArchiveSha256,
          frontendPath: `frontend/${manifest.releaseId}`,
          frontendTreeSha256: manifest.target.frontendTreeSha256,
        }
      : {
          releaseId: manifest.previous.releaseId,
          backendImageRef: manifest.previous.backendImageRef,
          backendImageId: manifest.previous.backendImageId,
          backendRevision: manifest.previous.backendRevision,
          backendArchiveSha256: null,
          frontendPath: manifest.previous.frontendPath,
          frontendTreeSha256: manifest.previous.frontendTreeSha256,
        };
    if (!/^sha256:[0-9a-f]{64}$/.test(target.backendImageId ?? "")) {
      throw new Error(`Rollback ${direction} requires a sealed content-addressed backend image ID.`);
    }
    if (preview?.target) {
      const fields = [
        "releaseId",
        "backendImageRef",
        "backendImageId",
        "backendRevision",
        "frontendPath",
        "frontendTreeSha256",
      ];
      const drifted = fields.filter((field) => preview.target[field] !== target[field]);
      if (drifted.length > 0) {
        throw new Error(`Rollback preview target drifted from sealed manifest: ${drifted.join(", ")}.`);
      }
    }
    return { direction, mode, target };
  };

  const inspectRollbackTarget = ({ manifest, preview } = {}) => {
    const { mode, target } = resolveCodeSwitchTarget({ manifest, preview });
    const imageResult = runRemote(
      [
        "set -eu",
        `task_image=${quoteShellValue(target.backendImageRef)}`,
        "printf 'backendImageId\\t%s\\n' \"$(sudo docker image inspect --format '{{.Id}}' \"$task_image\")\"",
        "printf 'backendRevision\\t%s\\n' \"$(sudo docker image inspect --format '{{ index .Config.Labels \"org.opencontainers.image.revision\" }}' \"$task_image\")\"",
      ].join("; "),
      false,
      { allowFailure: true },
    );
    let image = null;
    if (imageResult.status === 0) {
      image = parseKeyValueOutput(imageResult.stdout, "rollback target image");
      if (
        image.backendImageId !== target.backendImageId
        || image.backendRevision !== target.backendRevision
      ) {
        throw new Error("Rollback target backend image ID or OCI revision drifted.");
      }
    }
    const frontendPath = resolveInsideRoot({
      root: resolved.frontendManagedRoot,
      relativePath: target.frontendPath,
    });
    const frontend = parseFrontendDigestOutput(
      runRemote(buildRemoteFrontendDigestCommand(frontendPath), false).stdout,
    );
    if (frontend.treeSha256 !== target.frontendTreeSha256) {
      throw new Error("Rollback target frontend tree digest drifted.");
    }
    let database = null;
    if (mode === "full") {
      const backupContainerPath = `/bundle/${manifest.database.backupPath}`;
      const verifierImageRef = assertImmutableImageRef(manifest.target.backendImageRef);
      database = parseJsonLine(
        runRemote(
          buildRemoteDbCliCommand({
            imageRef: verifierImageRef,
            dataVolume: null,
            dbPath: backupContainerPath,
            command: "evidence",
            commandArgs: ["--db-path", backupContainerPath],
            binds: [{
              hostPath: bundlePath(manifest.releaseId),
              containerPath: "/bundle",
              readOnly: true,
            }],
          }),
          false,
        ).stdout,
        "rollback target DB",
      );
      const mismatches = [];
      if (database.integrity !== "ok") mismatches.push("integrity");
      if (database.sha256 !== manifest.database.sha256) mismatches.push("sha256");
      if (database.logicalManifestSha256 !== manifest.database.logicalManifestSha256) {
        mismatches.push("logicalManifestSha256");
      }
      if (database.appliedMigrationsSha256 !== manifest.database.appliedMigrationsSha256) {
        mismatches.push("appliedMigrationsSha256");
      }
      if (mismatches.length > 0) {
        throw new Error(`Rollback target DB evidence drifted: ${mismatches.join(", ")}.`);
      }
    }
    return {
      backend: {
        imageRef: target.backendImageRef,
        imageId: image?.backendImageId ?? target.backendImageId,
        revision: image?.backendRevision ?? target.backendRevision,
        available: image !== null,
        rehydrateRequired: image === null,
      },
      frontend: {
        path: target.frontendPath,
        treeSha256: frontend.treeSha256,
      },
      database: database ? {
        sha256: database.sha256,
        logicalManifestSha256: database.logicalManifestSha256,
        appliedMigrationsSha256: database.appliedMigrationsSha256,
        integrity: database.integrity,
      } : null,
    };
  };

  const ensureRollbackTarget = ({ manifest, preview } = {}) => {
    const { target } = resolveCodeSwitchTarget({ manifest, preview });
    const existing = runRemote(
      `sudo docker image inspect ${quoteShellValue(target.backendImageRef)} >/dev/null`,
      false,
      { allowFailure: true },
    );
    if (existing.status === 0) return inspectRollbackTarget({ manifest, preview });
    if (
      typeof runtime.runLocal !== "function"
      || typeof runtime.makeTempDir !== "function"
      || typeof runtime.removeTempDir !== "function"
      || typeof runtime.fileExists !== "function"
    ) {
      throw new Error("Rollback image is absent and the authenticated local artifact runtime is unavailable.");
    }
    const sha = target.backendRevision;
    const artifactName = `gantt-bb-backend-image-${sha}`;
    const archiveName = `gantt-bb-backend-${sha}.tar.gz`;
    const runsResult = runtime.runLocal({
      command: "gh",
      commandArgs: [
        "run",
        "list",
        "--workflow",
        "Backend Image",
        "--commit",
        sha,
        "--status",
        "success",
        "--limit",
        "1",
        "--json",
        "databaseId,headSha,status,conclusion",
      ],
      mutating: false,
      executeInDryRun: true,
    });
    const runs = parseJsonLine(runsResult.stdout, "rollback image workflow");
    const exactRun = Array.isArray(runs)
      ? runs.find((entry) => entry?.headSha === sha && entry?.conclusion === "success")
      : null;
    if (!Number.isInteger(exactRun?.databaseId)) {
      throw new Error(`No successful Backend Image artifact exists for rollback SHA ${sha}.`);
    }
    const artifactDir = runtime.makeTempDir("gantt-rollback-image-");
    const archivePath = path.join(artifactDir, archiveName);
    const remoteArchivePath = `/tmp/${archiveName}`;
    try {
      runtime.runLocal({
        command: "gh",
        commandArgs: [
          "run",
          "download",
          String(exactRun.databaseId),
          "--name",
          artifactName,
          "--dir",
          artifactDir,
        ],
        mutating: true,
      });
      if (!runtime.fileExists(archivePath)) throw new Error(`Rollback artifact does not contain ${archiveName}.`);
      const archiveSha256 = runtime.runLocal({
        command: "shasum",
        commandArgs: ["-a", "256", archivePath],
        mutating: false,
      }).stdout.trim().split(/\s+/)[0];
      assertSha256(archiveSha256, "rollbackImage.archiveSha256");
      if (target.backendArchiveSha256 && archiveSha256 !== target.backendArchiveSha256) {
        throw new Error("Return target backend archive digest drifted from the sealed release manifest.");
      }
      runtime.runLocal({
        command: "scp",
        commandArgs: [
          "-i",
          config.sshKey,
          archivePath,
          `${config.sshUser}@${config.sshHost}:${remoteArchivePath}`,
        ],
        mutating: true,
      });
      runRemote(
        [
          "set -euo pipefail",
          `task_archive=${quoteShellValue(remoteArchivePath)}`,
          "trap 'rm -f -- \"$task_archive\"' EXIT",
          `test "$(sha256sum \"$task_archive\" | cut -d ' ' -f 1)" = ${quoteShellValue(archiveSha256)}`,
          "sudo docker load --input \"$task_archive\"",
        ].join("; "),
        true,
      );
    } finally {
      runtime.removeTempDir(artifactDir);
    }
    const evidence = inspectRollbackTarget({ manifest, preview });
    if (evidence.backend.available !== true) {
      throw new Error("Rollback image rehydration completed without authoritative image availability proof.");
    }
    return evidence;
  };

  const verifyDeployment = ({ manifest, targetImageId }) => {
    validateReleaseManifest(manifest);
    if (!/^sha256:[0-9a-f]{64}$/.test(targetImageId ?? "")) {
      throw new Error("Deploy verification requires the exact target image ID.");
    }
    if (targetImageId !== manifest.target.backendImageId) {
      throw new Error("Deploy verification target image ID drifted from the sealed release manifest.");
    }
    const inventory = inspectRuntime({ releaseId: manifest.releaseId });
    const mismatches = [];
    if (inventory.currentReleaseId !== manifest.releaseId) mismatches.push("frontendReleaseId");
    if (inventory.backendImageRef !== manifest.target.backendImageRef) mismatches.push("backendImageRef");
    if (inventory.backendImageId !== targetImageId) mismatches.push("backendImageId");
    if (inventory.backendRevision !== manifest.target.gitSha) mismatches.push("backendRevision");
    if (inventory.frontendTreeSha256 !== manifest.target.frontendTreeSha256) {
      mismatches.push("frontendTreeSha256");
    }
    if (inventory.composeProject !== manifest.runtime.composeProject) mismatches.push("composeProject");
    if (inventory.dataVolume !== manifest.runtime.dataVolume) mismatches.push("dataVolume");
    if (inventory.pendingMigrations.length > 0) mismatches.push("pendingMigrations");
    if (mismatches.length > 0) {
      throw new Error(`Deploy authoritative read-back failed: ${mismatches.join(", ")}.`);
    }
    runRemote(
      [
        "set -eu",
        `curl -fsS --max-time 20 ${quoteShellValue(config.backendHealthUrl)}`,
        `curl -fsSIL --max-time 20 ${quoteShellValue(config.frontendHealthUrl)}`,
      ].join("; "),
      false,
    );
    return { ...inventory, healthStatus: "ok" };
  };

  const disableMaintenance = ({ manifest }) => {
    const marker = maintenanceMarkers.get(manifest.releaseId);
    if (!marker) throw new Error("Maintenance release requires exact marker evidence.");
    const expectedFileDigest = sha256Text(`${canonicalJson(marker.marker)}\n`);
    runRemote(
      `set -eu; test "$(sha256sum ${quoteShellValue(marker.markerPath)} | cut -d ' ' -f 1)" = ` +
        `${quoteShellValue(expectedFileDigest)}; rm -f -- ${quoteShellValue(marker.markerPath)}; ` +
        `test ! -e ${quoteShellValue(marker.markerPath)}`,
      true,
    );
    maintenanceMarkers.delete(manifest.releaseId);
  };

  const recoverCurrent = ({ manifest, preview, before }) => {
    if (!before) return { verified: false, reason: "missing_before_inventory" };
    const context = rollbackContextByRelease.get(manifest.releaseId);
    if (preview.mode === "full" && context?.databaseRestored) {
      stopBackend({ manifest, preview });
      assertWriterStopped({ manifest, preview });
      const failureQuarantinePath = "/quarantine/failed-current.sqlite";
      runRemote(
        buildRemoteDbCliCommand({
          imageRef: manifest.target.backendImageRef,
          dataVolume: manifest.runtime.dataVolume,
          command: "backup",
          commandArgs: ["--out", failureQuarantinePath],
          binds: [{
            hostPath: context.quarantineHostPath,
            containerPath: "/quarantine",
            readOnly: false,
          }],
        }),
        true,
      );
      const failedCurrentEvidence = parseJsonLine(
        runRemote(
          buildRemoteDbCliCommand({
            imageRef: manifest.target.backendImageRef,
            dataVolume: manifest.runtime.dataVolume,
            command: "evidence",
            commandArgs: ["--db-path", failureQuarantinePath],
            binds: [{
              hostPath: context.quarantineHostPath,
              containerPath: "/quarantine",
              readOnly: true,
            }],
          }),
          false,
        ).stdout,
        "failed rollback current DB quarantine",
      );
      if (failedCurrentEvidence.integrity !== "ok") {
        return { verified: false, reason: "failed_current_quarantine_integrity" };
      }
      const failedTargetRollbackPath = `/data/release-maintenance/${context.operationId}.failed-target.sqlite`;
      const recoveryCandidatePath = `/data/release-maintenance/${context.operationId}.recovery-candidate.sqlite`;
      const recoveryCandidate = parseJsonLine(
        runRemote(
          buildRemoteDbCliCommand({
            imageRef: manifest.target.backendImageRef,
            dataVolume: manifest.runtime.dataVolume,
            command: "prepare-restore",
            commandArgs: [
              "--from",
              "/quarantine/current.sqlite",
              "--out",
              recoveryCandidatePath,
              "--expected-sha256",
              context.quarantineSha256,
              "--expected-manifest-sha256",
              context.quarantineManifestSha256,
            ],
            binds: [{
              hostPath: context.quarantineHostPath,
              containerPath: "/quarantine",
              readOnly: true,
            }],
          }),
          true,
        ).stdout,
        "current DB recovery candidate",
      );
      if (
        recoveryCandidate.integrity !== "ok"
        || recoveryCandidate.sha256 !== context.quarantineSha256
        || recoveryCandidate.manifestSha256 !== context.quarantineManifestSha256
      ) {
        return { verified: false, reason: "current_db_recovery_candidate" };
      }
      const restoredCurrent = parseJsonLine(
        runRemote(
          buildRemoteDbCliCommand({
            imageRef: manifest.target.backendImageRef,
            dataVolume: manifest.runtime.dataVolume,
            command: "restore-release",
            commandArgs: [
              "--from",
              recoveryCandidatePath,
              "--rollback",
              failedTargetRollbackPath,
              "--quarantine",
              failureQuarantinePath,
              "--expected-sha256",
              context.quarantineSha256,
              "--expected-manifest-sha256",
              context.quarantineManifestSha256,
              "--expected-quarantine-sha256",
              failedCurrentEvidence.sha256,
              "--expected-quarantine-manifest-sha256",
              failedCurrentEvidence.logicalManifestSha256,
              "--writer-stopped",
            ],
            binds: [{
              hostPath: context.quarantineHostPath,
              containerPath: "/quarantine",
              readOnly: true,
            }],
          }),
          true,
        ).stdout,
        "current DB recovery",
      );
      if (
        restoredCurrent.integrity !== "ok"
        || restoredCurrent.sha256 !== context.quarantineSha256
        || restoredCurrent.manifestSha256 !== context.quarantineManifestSha256
      ) {
        return { verified: false, reason: "current_db_recovery_read_back" };
      }
      context.databaseRestored = false;
      context.failedTargetRollbackPath = failedTargetRollbackPath;
    }
    activateBackend({
      imageRef: before.backendImageRef,
      imageId: before.backendImageId,
      revision: before.backendRevision,
      runtime: manifest.runtime,
    });
    switchFrontend({
      releaseId: before.currentReleaseId,
      frontendPath: before.frontendPath,
      frontendTreeSha256: before.frontendTreeSha256,
    });
    const after = inspectRuntime({ releaseId: manifest.releaseId });
    const verified = [
      "currentReleaseId",
      "backendImageRef",
      "backendImageId",
      "backendRevision",
      "frontendPath",
      "frontendTreeSha256",
      "databaseSha256",
      "databaseManifestSha256",
      "appliedMigrationsSha256",
    ].every((field) => after[field] === before[field]);
    if (verified) {
      runRemote(
        [
          "set -eu",
          `curl -fsS --max-time 20 ${quoteShellValue(config.backendHealthUrl)}`,
          `curl -fsSIL --max-time 20 ${quoteShellValue(config.frontendHealthUrl)}`,
        ].join("; "),
        false,
      );
    }
    return { verified, after, quarantineHostPath: context?.quarantineHostPath ?? null };
  };

  const retentionRelativePath = (absolutePath) => {
    const relativePath = path.posix.relative(resolved.retentionManagedRoot, absolutePath);
    return assertManagedRelativePath(relativePath);
  };

  const inspectRetentionReleaseArtifacts = (manifest) => {
    const releasePath = bundlePath(manifest.releaseId);
    const backupPath = resolveInsideRoot({ root: releasePath, relativePath: manifest.database.backupPath });
    const composePath = bundleComposePath(manifest.releaseId);
    const frontendPath = resolveInsideRoot({
      root: resolved.frontendManagedRoot,
      relativePath: manifest.previous.frontendPath,
    });
    const fileEvidence = parseKeyValueOutput(
      runRemote(
        [
          "set -eu",
          ": RETENTION_RELEASE_ARTIFACT_EVIDENCE",
          `test -f ${quoteShellValue(backupPath)}`,
          `test ! -L ${quoteShellValue(backupPath)}`,
          `test -f ${quoteShellValue(composePath)}`,
          `test ! -L ${quoteShellValue(composePath)}`,
          `printf 'databaseSha256\\t%s\\n' "$(sudo sha256sum ${quoteShellValue(backupPath)} | cut -d ' ' -f 1)"`,
          `printf 'composeFileSha256\\t%s\\n' "$(sha256sum ${quoteShellValue(composePath)} | cut -d ' ' -f 1)"`,
        ].join("; "),
        false,
      ).stdout,
      "retention release artifact evidence",
    );
    if (
      fileEvidence.databaseSha256 !== manifest.database.sha256
      || fileEvidence.composeFileSha256 !== manifest.runtime.composeFileSha256
    ) {
      throw new Error("Retention release DB or compose artifact digest drifted.");
    }
    const frontend = parseFrontendDigestOutput(
      runRemote(buildRemoteFrontendDigestCommand(frontendPath), false).stdout,
    );
    if (frontend.treeSha256 !== manifest.previous.frontendTreeSha256) {
      throw new Error("Retention frontend artifact digest drifted.");
    }
    const imageResult = runRemote(
      [
        "set -eu",
        `task_image=${quoteShellValue(manifest.previous.backendImageRef)}`,
        "printf 'imageId\\t%s\\n' \"$(sudo docker image inspect --format '{{.Id}}' \"$task_image\")\"",
        "printf 'revision\\t%s\\n' \"$(sudo docker image inspect --format '{{ index .Config.Labels \"org.opencontainers.image.revision\" }}' \"$task_image\")\"",
      ].join("; "),
      false,
      { allowFailure: true },
    );
    const exactImages = [];
    if (imageResult.status === 0) {
      const image = parseKeyValueOutput(imageResult.stdout, "retention image evidence");
      if (
        image.imageId !== manifest.previous.backendImageId
        || image.revision !== manifest.previous.backendRevision
      ) {
        throw new Error("Retention backend image evidence drifted.");
      }
      exactImages.push({
        imageRef: manifest.previous.backendImageRef,
        imageId: manifest.previous.backendImageId,
      });
    }
    return {
      exactPaths: [retentionRelativePath(releasePath), retentionRelativePath(frontendPath)],
      exactImages,
      frontendSizeBytes: frontend.files.reduce((sum, entry) => sum + entry.sizeBytes, 0),
    };
  };

  const inspectRetentionQuarantineArtifact = (record, metadata) => {
    const quarantinePath = path.posix.join(resolved.rollbackRoot, "quarantine", record.name);
    const currentDbPath = path.posix.join(quarantinePath, "current.sqlite");
    const evidence = parseKeyValueOutput(
      runRemote(
        [
          "set -eu",
          ": RETENTION_QUARANTINE_ARTIFACT_EVIDENCE",
          `test -f ${quoteShellValue(currentDbPath)}`,
          `test ! -L ${quoteShellValue(currentDbPath)}`,
          `printf 'sha256\\t%s\\n' "$(sha256sum ${quoteShellValue(currentDbPath)} | cut -d ' ' -f 1)"`,
          `printf 'sizeBytes\\t%s\\n' "$(stat -c %s -- ${quoteShellValue(currentDbPath)})"`,
        ].join("; "),
        false,
      ).stdout,
      "retention quarantine artifact evidence",
    );
    if (evidence.sha256 !== metadata.sha256 || assertSafeInteger(evidence.sizeBytes, "quarantine.sizeBytes") !== metadata.sizeBytes) {
      throw new Error("Retention quarantine artifact evidence drifted.");
    }
    return retentionRelativePath(quarantinePath);
  };

  const listRetentionBundles = () => {
    const records = parseBundleInventoryOutput(
      runRemote(buildBundleInventoryCommand(resolved.rollbackRoot), false).stdout,
    );
    const bundles = records.map((record) => {
      const exactRelativePath = retentionRelativePath(
        path.posix.join(resolved.rollbackRoot, record.kind, record.name),
      );
      if (record.kind === "releases") {
        try {
          if (record.name.endsWith(".preparing")) {
            const metadata = record.preparing;
            const expectedReleaseId = record.name.slice(0, -".preparing".length);
            if (
              metadata?.schemaVersion !== "gantt-bb-preparing/v1"
              || metadata?.managedBy !== RELEASE_SCHEMA_VERSION
              || metadata?.releaseId !== expectedReleaseId
              || metadata?.status !== "prepared"
              || metadata?.retentionClass !== "prepared"
            ) {
              throw new Error("preparing inventory identity drift");
            }
            assertReleaseId(expectedReleaseId);
            const exactImages = [];
            if (metadata.targetImage) {
              const imageRef = assertImmutableImageRef(metadata.targetImage.imageRef);
              if (
                !/^sha256:[0-9a-f]{64}$/.test(metadata.targetImage.imageId ?? "")
                || !/^[0-9a-f]{40}$/.test(metadata.targetImage.revision ?? "")
                || !imageRef.endsWith(`:${metadata.targetImage.revision}`)
              ) {
                throw new Error("preparing target image identity drift");
              }
              const imageResult = runRemote(
                [
                  "set -eu",
                  `task_image=${quoteShellValue(imageRef)}`,
                  "printf 'imageId\\t%s\\n' \"$(sudo docker image inspect --format '{{.Id}}' \"$task_image\")\"",
                  "printf 'revision\\t%s\\n' \"$(sudo docker image inspect --format '{{ index .Config.Labels \"org.opencontainers.image.revision\" }}' \"$task_image\")\"",
                ].join("; "),
                false,
                { allowFailure: true },
              );
              if (imageResult.status === 0) {
                const image = parseKeyValueOutput(imageResult.stdout, "preparing image evidence");
                if (
                  image.imageId !== metadata.targetImage.imageId
                  || image.revision !== metadata.targetImage.revision
                ) {
                  throw new Error("preparing target image evidence drift");
                }
                exactImages.push({ imageRef, imageId: metadata.targetImage.imageId });
              }
            }
            return {
              releaseId: record.name,
              createdAt: metadata.createdAt,
              sizeBytes: record.sizeBytes,
              exactPaths: [exactRelativePath],
              exactImages,
              managedBy: metadata.managedBy,
              manifestDigestValid: true,
              status: "prepared",
              retentionClass: "prepared",
              manualHold: false,
            };
          }
          const manifest = validateReleaseManifest(record.manifest);
          if (
            manifest.releaseId !== record.name
            || record.manifestDigest !== sha256Value(manifest)
            || record.state?.releaseId !== record.name
          ) {
            throw new Error("release inventory identity or digest mismatch");
          }
          const artifacts = inspectRetentionReleaseArtifacts(manifest);
          return {
            releaseId: record.name,
            createdAt: manifest.createdAt,
            sizeBytes: record.sizeBytes + artifacts.frontendSizeBytes,
            exactPaths: artifacts.exactPaths,
            exactImages: artifacts.exactImages,
            managedBy: manifest.managedBy,
            manifestDigestValid: true,
            status: record.state.status,
            retentionClass: ["stable", "rolled_back"].includes(record.state.status)
              ? "successful"
              : manifest.retention.class,
            manualHold: record.state.manualHold === true || manifest.retention.manualHold === true,
            manifest,
          };
        } catch (error) {
          return {
            releaseId: record.name,
            createdAt: "1970-01-01T00:00:00.000Z",
            sizeBytes: record.sizeBytes,
            exactPaths: [],
            exactImages: [],
            managedBy: null,
            manifestDigestValid: false,
            status: "unmanaged",
            manualHold: true,
            inventoryError: redactSensitiveText(error instanceof Error ? error.message : String(error)),
          };
        }
      }
      const metadata = record.manifest;
      const validQuarantine =
        metadata?.schemaVersion === "gantt-bb-quarantine/v1"
        && metadata?.managedBy === "gantt-bb-release/v1"
        && metadata?.operationId === record.name
        && record.manifestDigest === sha256Value(metadata)
        && /^[0-9a-f]{64}$/.test(metadata.sha256 ?? "")
        && /^[0-9a-f]{64}$/.test(metadata.logicalManifestSha256 ?? "");
      if (!validQuarantine) {
        return {
          releaseId: `quarantine-${record.name}`,
          createdAt: "1970-01-01T00:00:00.000Z",
          sizeBytes: record.sizeBytes,
          exactPaths: [],
          exactImages: [],
          managedBy: null,
          manifestDigestValid: false,
          status: "unmanaged",
          manualHold: true,
        };
      }
      let quarantineExactPath;
      try {
        quarantineExactPath = inspectRetentionQuarantineArtifact(record, metadata);
      } catch (error) {
        return {
          releaseId: `quarantine-${record.name}`,
          createdAt: "1970-01-01T00:00:00.000Z",
          sizeBytes: record.sizeBytes,
          exactPaths: [],
          exactImages: [],
          managedBy: null,
          manifestDigestValid: false,
          status: "unmanaged",
          manualHold: true,
          inventoryError: redactSensitiveText(error instanceof Error ? error.message : String(error)),
        };
      }
      return {
        releaseId: `quarantine-${record.name}`,
        sourceReleaseId: metadata.releaseId,
        createdAt: metadata.createdAt,
        sizeBytes: record.sizeBytes,
        exactPaths: [quarantineExactPath],
        exactImages: [],
        managedBy: metadata.managedBy,
        manifestDigestValid: true,
        status: "quarantine",
        retentionClass: "quarantine",
        manualHold: false,
      };
    });
    const releaseStatuses = new Map(
      bundles
        .filter((bundle) => !bundle.releaseId.startsWith("quarantine-"))
        .map((bundle) => [bundle.releaseId, bundle.status]),
    );
    return bundles.map((bundle) => {
      if (
        bundle.retentionClass === "quarantine"
        && ["changed_unverified", "rollback_failed"].includes(
          releaseStatuses.get(bundle.sourceReleaseId),
        )
      ) {
        return {
          ...bundle,
          status: releaseStatuses.get(bundle.sourceReleaseId),
          retentionClass: "hold",
          manualHold: true,
        };
      }
      return bundle;
    });
  };

  const getStatus = () => {
    const probeReleaseId = "20000101T000000Z-000000000000";
    const runtimeInventory = inspectRuntime({ releaseId: probeReleaseId });
    const bundles = listRetentionBundles().map((bundle) => {
      const usesRunningImage = bundle.exactImages.some(
        (image) => image.imageRef === runtimeInventory.backendImageRef,
      );
      return usesRunningImage && bundle.status === "prepared"
        ? {
            ...bundle,
            status: "changed_unverified",
            retentionClass: "hold",
            manualHold: true,
          }
        : bundle;
    });
    const currentBundle = bundles.find(
      (bundle) => bundle.releaseId === runtimeInventory.currentReleaseId && bundle.manifest,
    );
    return {
      runtime: runtimeInventory,
      currentReleaseId: runtimeInventory.currentReleaseId,
      previousReleaseId: currentBundle?.manifest?.previous?.releaseId ?? null,
      bundles,
    };
  };

  const deleteExactPaths = (entry) => {
    if (!entry || !Array.isArray(entry.exactPaths) || entry.exactPaths.length === 0) {
      throw new Error("Retention delete requires exact manifest-owned paths.");
    }
    runRemote(
      buildExactManagedDeleteCommand({
        rollbackRoot: resolved.retentionManagedRoot,
        relativePaths: entry.exactPaths,
        exactImages: entry.exactImages ?? [],
      }),
      true,
    );
  };

  const preflightRetentionDelete = ({ deleteSet }) => {
    runRemote(
      buildExactManagedDeletePreflightCommand({
        rollbackRoot: resolved.retentionManagedRoot,
        entries: deleteSet,
      }),
      false,
    );
    return { verified: true, releaseIds: deleteSet.map((entry) => entry.releaseId) };
  };

  const readBackRetention = ({ plan }) => {
    const remaining = listRetentionBundles();
    const remainingIds = new Set(remaining.map((bundle) => bundle.releaseId));
    const absentReleaseIds = plan.deleteSet
      .map((entry) => entry.releaseId)
      .filter((releaseId) => !remainingIds.has(releaseId));
    const protectedReleaseIds = plan.protectedSet
      .map((entry) => entry.releaseId)
      .filter((releaseId) => remainingIds.has(releaseId));
    const freeBytesOutput = runRemote(
      `df -PB1 ${quoteShellValue(path.posix.dirname(resolved.rollbackRoot))} | awk 'NR==2 {print $4}'`,
      false,
    ).stdout.trim();
    return {
      absentReleaseIds,
      protectedReleaseIds,
      freeBytes: assertSafeInteger(freeBytesOutput, "retention.freeBytes"),
    };
  };

  const setManualHold = ({ releaseId, hold }) => {
    assertReleaseId(releaseId);
    if (typeof hold !== "boolean") throw new Error("Manual hold value must be boolean.");
    const releasePath = bundlePath(releaseId);
    const statePath = path.posix.join(releasePath, "state.json");
    const currentText = runRemote(`cat ${quoteShellValue(statePath)}`, false).stdout;
    const current = JSON.parse(currentText);
    if (current.releaseId !== releaseId) throw new Error("Manual hold state release id drifted.");
    const at = now().toISOString();
    const next = { ...current, manualHold: hold, updatedAt: at };
    const event = { type: "HOLD_CHANGED", releaseId, hold, at, stateSha256: sha256Value(next) };
    const tempPath = path.posix.join(releasePath, `.state-hold-${sha256Text(currentText).slice(0, 12)}.tmp`);
    runRemote(
      [
        "set -eu",
        `test "$(sha256sum ${quoteShellValue(statePath)} | cut -d ' ' -f 1)" = ${quoteShellValue(sha256Text(currentText))}`,
        buildExclusiveBase64Write({ filePath: tempPath, contents: `${canonicalJson(next)}\n` }),
        `mv -f ${quoteShellValue(tempPath)} ${quoteShellValue(statePath)}`,
        `printf %s ${quoteShellValue(encodeFile(`${canonicalJson(event)}\n`))} | base64 --decode >> ` +
          `${quoteShellValue(path.posix.join(releasePath, "events.ndjson"))}`,
      ].join("; "),
      true,
    );
    return { releaseId, manualHold: hold, updatedAt: at };
  };

  const writeRetentionReceipt = (receipt) => {
    assertSafeEvidence(receipt, "retentionReceipt");
    const digest = sha256Value(receipt);
    const receiptsRoot = path.posix.join(resolved.rollbackRoot, "retention", "receipts");
    const receiptPath = path.posix.join(receiptsRoot, `${receipt.completedAt.replace(/[:.]/g, "-")}-${digest.slice(0, 12)}.json`);
    runRemote(
      `set -eu; umask 077; install -d -m 700 ${quoteShellValue(receiptsRoot)}; ` +
        buildExclusiveBase64Write({
          filePath: receiptPath,
          contents: `${canonicalJson({ ...receipt, receiptSha256: digest })}\n`,
        }),
      true,
    );
    return { receiptPath, receiptSha256: digest };
  };

  const writeBootstrapReceipt = (receipt) => {
    assertSafeEvidence(receipt, "bootstrapReceipt");
    const digest = sha256Value(receipt);
    const receiptsRoot = path.posix.join(resolved.rollbackRoot, "bootstrap", "receipts");
    const receiptPath = path.posix.join(
      receiptsRoot,
      `${receipt.completedAt.replace(/[:.]/g, "-")}-${digest.slice(0, 12)}.json`,
    );
    runRemote(
      `set -eu; umask 077; install -d -m 700 ${quoteShellValue(receiptsRoot)}; ` +
        buildExclusiveBase64Write({
          filePath: receiptPath,
          contents: `${canonicalJson({ ...receipt, receiptSha256: digest })}\n`,
        }),
      true,
    );
    return { receiptPath, receiptSha256: digest };
  };

  return {
    acquireLock,
    activateBackend,
    assertWriterStopped,
    bootstrapFrontend,
    captureDatabase,
    captureFrontend,
    createQuarantine,
    disableMaintenance,
    enableMaintenance,
    getManifest,
    getFrontendBootstrapPlan,
    getReturnEvidence,
    getStatus,
    getState,
    inspectRuntime,
    inspectRollbackTarget,
    ensureRollbackTarget,
    markPrepareFailed,
    listRetentionBundles,
    prepareRestoreCandidate,
    prepareTargetFrontendPlan,
    preflightRetentionDelete,
    readBack,
    readBackRetention,
    recoverCurrent,
    releaseLock,
    restoreDatabase,
    finalizeRestoreStorage,
    sealBundle,
    setManualHold,
    stageTargetFrontend,
    stopBackend,
    switchFrontend,
    transitionState,
    deleteExactPaths,
    verifyDeployment,
    writeReceipt,
    writeBootstrapReceipt,
    writeRetentionReceipt,
  };
};

export {
  buildAtomicFrontendSwitchCommand,
  buildExactManagedDeleteCommand,
  buildExactManagedDeletePreflightCommand,
  buildProductionLockAcquireCommand,
  buildProductionLockReleaseCommand,
  buildRemoteDbCliCommand,
  buildRemoteFrontendDigestCommand,
  buildRuntimeInventoryCommand,
  buildBundleInventoryCommand,
  createProductionReleaseAdapter,
  parseBundleInventoryOutput,
  parseFrontendDigestOutput,
};
