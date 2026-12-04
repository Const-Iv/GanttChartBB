#!/usr/bin/env node

import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { pipeline } from "node:stream/promises";
import { createGzip } from "node:zlib";
import { pathToFileURL } from "node:url";
import { acquireLifecycleLock } from "../../../../scripts/workspace-lock.mjs";

const DEFAULT_IMAGE_REPOSITORY = "ghcr.io/const-iv/ganttchartbb-backend";
const CONFIRMATION_PREFIX = "deploy-local";
const SHA_PATTERN = /^[0-9a-f]{40}$/;
const DIGEST_PATTERN = /^[0-9a-f]{64}$/;
const CHILD_STOP_GRACE_MS = 5_000;

const run = (command, args, { cwd, allowFailure = false, inherit = false } = {}) => {
  const result = spawnSync(command, args, {
    cwd,
    encoding: "utf8",
    stdio: inherit ? "inherit" : ["ignore", "pipe", "pipe"],
  });
  if (result.error) throw result.error;
  if (!allowFailure && result.status !== 0) {
    const detail = String(result.stderr || result.stdout || "command failed").trim();
    throw new Error(`${command} ${args.join(" ")} failed: ${detail}`);
  }
  return {
    status: result.status ?? 1,
    stdout: String(result.stdout ?? ""),
    stderr: String(result.stderr ?? ""),
  };
};

const signalManagedChild = (child, signalName) => {
  if (!child.pid) return;
  if (process.platform === "win32") {
    child.kill(signalName);
    return;
  }
  try {
    process.kill(-child.pid, signalName);
  } catch (error) {
    if (error.code !== "ESRCH") child.kill(signalName);
  }
};

// Keep terminal signals at the parent and wait for the child's pipes to close.
const watchManagedChild = (child, signal) => {
  let closed = false;
  let hardStop;
  const terminate = (signalName) => {
    if (closed || hardStop) return;
    signalManagedChild(child, signalName);
    hardStop = setTimeout(() => signalManagedChild(child, "SIGKILL"), CHILD_STOP_GRACE_MS).unref();
  };
  const cancel = () => terminate(signal.reason.signalName);
  const completion = new Promise((resolve) => {
    let spawnError;
    child.once("error", (error) => { spawnError = error; });
    child.once("close", (status, exitSignal) => {
      closed = true;
      if (hardStop) signalManagedChild(child, "SIGKILL");
      clearTimeout(hardStop);
      signal?.removeEventListener("abort", cancel);
      resolve({ status, exitSignal, spawnError });
    });
  });
  if (signal?.aborted) cancel();
  else signal?.addEventListener("abort", cancel, { once: true });
  return { completion, terminate };
};

const runManaged = async (command, args, { cwd, env, signal, inherit = false, captureOutput = false, allowFailure = false } = {}) => {
  signal?.throwIfAborted();
  const child = spawn(command, args, {
    cwd,
    env,
    detached: true,
    stdio: inherit && !captureOutput ? "inherit" : ["ignore", "pipe", "pipe"],
  });
  let stdout = "";
  let stderr = "";
  child.stdout?.setEncoding("utf8").on("data", (chunk) => {
    stdout += chunk;
    if (captureOutput) process.stderr.write(chunk);
  });
  child.stderr?.setEncoding("utf8").on("data", (chunk) => {
    stderr += chunk;
    if (captureOutput) process.stderr.write(chunk);
  });
  const { status, exitSignal, spawnError } = await watchManagedChild(child, signal).completion;
  signal?.throwIfAborted();
  if (spawnError) throw spawnError;
  if (!allowFailure && status !== 0) {
    const detail = (stderr || stdout).trim() || (exitSignal ? `signal ${exitSignal}` : `exit ${status}`);
    throw new Error(`${command} ${args.join(" ")} failed: ${detail}`);
  }
  return { status, stdout, stderr, exitSignal };
};

const resolveRepoRoot = (cwd = process.cwd()) => {
  const result = run("git", ["rev-parse", "--show-toplevel"], { cwd });
  return path.resolve(result.stdout.trim());
};

const assertLocalDeploySource = (repoRoot, runner = run) => {
  const branch = runner("git", ["branch", "--show-current"], { cwd: repoRoot }).stdout.trim();
  if (branch !== "main") throw new Error(`Local deploy requires branch main; current branch is ${branch || "detached"}.`);

  const dirty = runner("git", ["status", "--porcelain"], { cwd: repoRoot }).stdout.trim();
  if (dirty) throw new Error(`Local deploy requires a clean main worktree:\n${dirty}`);

  runner("git", ["fetch", "origin", "main"], { cwd: repoRoot, inherit: true });
  const head = runner("git", ["rev-parse", "HEAD"], { cwd: repoRoot }).stdout.trim().toLowerCase();
  const originMain = runner("git", ["rev-parse", "origin/main"], { cwd: repoRoot }).stdout.trim().toLowerCase();
  const divergence = runner("git", ["rev-list", "--left-right", "--count", "HEAD...origin/main"], {
    cwd: repoRoot,
  }).stdout.trim();
  if (!SHA_PATTERN.test(head) || head !== originMain || divergence !== "0\t0") {
    throw new Error(`Local main is not synchronized with origin/main (${head} vs ${originMain}; ${divergence}).`);
  }
  return head;
};

const findColimaProfile = async ({ cwd, profileName, signal }) => {
  // Lima rejects a scoped list for a profile that has never been created.
  const env = { ...process.env };
  delete env.COLIMA_PROFILE;
  const { stdout } = await runManaged("colima", ["list", "--json"], { cwd, env, signal });
  const profiles = stdout.split(/\r?\n/).filter((line) => line.trim()).map((line) => JSON.parse(line));
  if (profiles.some((profile) => typeof profile?.name !== "string" || !profile.name)) {
    throw new Error("Cannot determine the current Colima profiles.");
  }
  const shortName = profileName === "colima" ? "default" : profileName.replace(/^colima-/, "");
  const matching = profiles.filter((profile) => profile.name === shortName);
  if (matching.length > 1) throw new Error("Colima reported the same profile more than once.");
  return matching[0];
};

const ensureDocker = async ({ cwd, signal, runColima, profileName, isolateColima, markColimaOwned }) => {
  const inspect = (env) => runManaged("docker", ["info", "--format", "{{.Architecture}}"], {
    cwd, env, signal, allowFailure: true,
  });
  if ((await inspect()).status === 0) return undefined;

  const colima = await runManaged("which", ["colima"], { cwd, signal, allowFailure: true });
  if (colima.status !== 0) {
    throw new Error("Docker daemon is unavailable and Colima is not installed; no automatic install is allowed.");
  }
  const profile = await findColimaProfile({ cwd, profileName, signal });
  if (profile && profile.status !== "Stopped") {
    throw new Error("Docker daemon is unavailable and the selected Colima profile is not stopped.");
  }
  signal.throwIfAborted();
  isolateColima();
  process.stderr.write("[deploy-local] Docker daemon недоступен; запускаю установленный Colima.\n");
  const start = await runColima(["start", "--activate=false", "--save-config=false", "--ssh-config=false"], {
    captureOutput: true, allowFailure: true,
  });
  const startOutput = `${start.stderr}\n${start.stdout}`;
  const messages = startOutput.split(/\r?\n/).map((line) =>
    line.match(/\bmsg="([^"]+)"/)?.[1] ?? line.replace(/^\s*(?:INFO|WARN)\[\d+\]\s+/, "").trim());
  const alreadyRunning = messages.some((message) => message === "already running" || message === "already running, ignoring");
  if (alreadyRunning || /\bThe instance [^\r\n]+ is already running\./.test(startOutput)) {
    throw new Error("The Colima profile was started by another process; retry the local build after it finishes.");
  }
  // Lima may report a running VM before Colima has finished provisioning Docker.
  const vmStarted = /\b(?:READY\. Run|DEGRADED\. The VM seems running)\b|\bprovisioning\b[^\n]*\bcontext=docker\b/.test(startOutput);
  if (start.status === 0 || vmStarted) markColimaOwned();
  if (start.status !== 0) {
    let detail = "";
    if (!vmStarted) {
      const state = await findColimaProfile({ cwd, profileName })
        .then((profile) => profile?.status ?? "absent", () => "unknown");
      detail = `; profile status: ${state}; startup ownership unconfirmed`;
    }
    throw new Error(`colima start failed: ${start.exitSignal ?? start.status}${detail}`);
  }
  signal.throwIfAborted();
  const status = await runColima(["status", "--json"], { signal });
  const socket = JSON.parse(status.stdout).docker_socket;
  if (typeof socket !== "string" || !socket.startsWith("unix:///")) {
    throw new Error("Colima did not report a local Docker socket.");
  }
  const env = { ...process.env, DOCKER_HOST: socket };
  delete env.DOCKER_CONTEXT;
  if ((await inspect(env)).status !== 0) throw new Error("Docker daemon is still unavailable after colima start.");
  return env;
};

const buildLocalDeployConfirmation = (gitSha, archiveSha256) => {
  const normalizedSha = String(gitSha).trim().toLowerCase();
  const normalizedDigest = String(archiveSha256).trim().toLowerCase();
  if (!SHA_PATTERN.test(normalizedSha)) throw new Error("Confirmation requires a full 40-character Git SHA.");
  if (!DIGEST_PATTERN.test(normalizedDigest)) throw new Error("Confirmation requires a 64-character SHA-256 digest.");
  return `${CONFIRMATION_PREFIX}:${normalizedSha}:${normalizedDigest}`;
};

const parseLocalDeployConfirmation = (value) => {
  const match = String(value ?? "").trim().match(/^deploy-local:([0-9a-f]{40}):([0-9a-f]{64})$/);
  if (!match) throw new Error("Expected exact confirmation deploy-local:<40-char-sha>:<64-char-sha256>.");
  return { gitSha: match[1], archiveSha256: match[2] };
};

const hashFile = async (filePath, signal) => {
  const hash = crypto.createHash("sha256");
  await pipeline(fs.createReadStream(filePath), hash, { signal });
  return hash.digest("hex");
};

const saveCompressedImage = async ({ imageRef, archivePath, cwd, env, signal }) => {
  signal.throwIfAborted();
  const docker = spawn("docker", ["save", imageRef], { cwd, env, detached: true, stdio: ["ignore", "pipe", "pipe"] });
  let stderr = "";
  docker.stderr.setEncoding("utf8");
  docker.stderr.on("data", (chunk) => {
    stderr += chunk;
  });
  const { completion, terminate } = watchManagedChild(docker, signal);
  const output = fs.createWriteStream(archivePath, { flags: "wx", mode: 0o600 });
  try {
    await pipeline(docker.stdout, createGzip({ level: 9, mtime: 0 }), output, { signal });
    const { status, exitSignal, spawnError } = await completion;
    signal.throwIfAborted();
    if (spawnError) throw spawnError;
    if (status !== 0) throw new Error(`docker save failed (${exitSignal ?? status}): ${stderr.trim()}`);
  } catch (error) {
    if (!signal.aborted) terminate("SIGTERM");
    await completion;
    signal.throwIfAborted();
    throw error;
  }
};

const resolveCommonDir = (repoRoot) => {
  const commonDir = run("git", ["rev-parse", "--git-common-dir"], { cwd: repoRoot }).stdout.trim();
  return path.resolve(repoRoot, commonDir);
};

const resolveArtifactRoot = (commonDir) => path.join(commonDir, "codex-task-pipeline", "local-deploy");

const listManifests = (artifactRoot) => {
  if (!fs.existsSync(artifactRoot)) return [];
  return fs.readdirSync(artifactRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(artifactRoot, entry.name, "manifest.json"))
    .filter((manifestPath) => fs.existsSync(manifestPath))
    .map((manifestPath) => ({ manifestPath, manifest: JSON.parse(fs.readFileSync(manifestPath, "utf8")) }));
};

const selectMatchingManifest = (entries, confirmation) => entries
  .filter(({ manifest }) =>
    manifest?.gitSha === confirmation.gitSha
    && manifest?.archiveSha256 === confirmation.archiveSha256)
  .sort((left, right) => String(right.manifest.preparedAt).localeCompare(String(left.manifest.preparedAt)))[0] ?? null;

const buildArtifact = async ({ repoRoot, commonDir, gitSha, env, signal }) => {
  const imageRepository = process.env.DEPLOY_BACKEND_IMAGE_REPOSITORY || DEFAULT_IMAGE_REPOSITORY;
  const imageRef = `${imageRepository}:${gitSha}`;

  await runManaged("docker", [
    "build",
    "--platform",
    "linux/amd64",
    "--label",
    `org.opencontainers.image.revision=${gitSha}`,
    "--tag",
    imageRef,
    "backend",
  ], { cwd: repoRoot, env, signal, inherit: true });

  const inspectedImage = await runManaged("docker", ["image", "inspect", imageRef], { cwd: repoRoot, env, signal });
  const inspected = JSON.parse(inspectedImage.stdout)[0];
  const imageId = String(inspected?.Id ?? "");
  const architecture = String(inspected?.Architecture ?? "");
  const revision = String(inspected?.Config?.Labels?.["org.opencontainers.image.revision"] ?? "");
  if (!/^sha256:[0-9a-f]{64}$/.test(imageId)) throw new Error("Built image lacks a content-addressed image ID.");
  if (architecture !== "amd64") throw new Error(`Built image architecture drifted (${architecture || "empty"} != amd64).`);
  if (revision !== gitSha) throw new Error(`Built image OCI revision drifted (${revision || "empty"} != ${gitSha}).`);

  const artifactRoot = resolveArtifactRoot(commonDir);
  fs.mkdirSync(artifactRoot, { recursive: true, mode: 0o700 });
  const stamp = new Date().toISOString().replace(/[-:.]/g, "").replace("Z", "Z");
  const artifactDir = path.join(artifactRoot, `${stamp}-${gitSha.slice(0, 12)}`);
  fs.mkdirSync(artifactDir, { mode: 0o700 });
  const archivePath = path.join(artifactDir, `gantt-bb-backend-${gitSha}.tar.gz`);
  try {
    await saveCompressedImage({ imageRef, archivePath, cwd: repoRoot, env, signal });
    const archiveSha256 = await hashFile(archivePath, signal);
    signal.throwIfAborted();
    const confirmationToken = buildLocalDeployConfirmation(gitSha, archiveSha256);
    const manifest = {
      schemaVersion: "gantt-bb-local-deploy-artifact/v1",
      preparedAt: new Date().toISOString(),
      gitSha,
      imageRef,
      imageId,
      architecture,
      revision,
      archivePath,
      archiveSha256,
      confirmationToken,
    };
    const manifestPath = path.join(artifactDir, "manifest.json");
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, { mode: 0o600, flag: "wx" });
    return { ...manifest, manifestPath };
  } catch (error) {
    fs.rmSync(artifactDir, { recursive: true, force: true });
    throw error;
  }
};

const prepareArtifact = async ({ repoRoot, signal }) => {
  const gitSha = assertLocalDeploySource(repoRoot);
  const commonDir = resolveCommonDir(repoRoot);
  const release = acquireLifecycleLock(commonDir, "local-deploy-prepare");
  const profileName = process.env.COLIMA_PROFILE || "default";
  let colimaConfigDir;
  const runColima = (args, options) => runManaged("colima", [...args, "--profile", profileName], {
    cwd: repoRoot,
    ...options,
    env: colimaConfigDir ? {
      ...process.env,
      DOCKER_CONFIG: colimaConfigDir,
      KUBECONFIG: path.join(colimaConfigDir, "kubeconfig"),
    } : undefined,
  });
  let startedColima = false;
  let prepareFailed = false;
  try {
    const env = await ensureDocker({
      cwd: repoRoot, signal, runColima, profileName,
      isolateColima: () => {
        colimaConfigDir = fs.mkdtempSync(path.join(os.tmpdir(), "gantt-colima-config-"));
        // Keep the existing registry trust available without sharing mutable Docker context files.
        const certs = path.resolve(process.env.DOCKER_CONFIG || path.join(os.homedir(), ".docker"), "certs.d");
        if (fs.existsSync(certs)) fs.symlinkSync(certs, path.join(colimaConfigDir, "certs.d"), "dir");
      },
      markColimaOwned: () => { startedColima = true; },
    });
    return await buildArtifact({ repoRoot, commonDir, gitSha, env, signal });
  } catch (error) {
    prepareFailed = true;
    throw error;
  } finally {
    try {
      if (startedColima) {
        const stop = await runColima(["stop"], { inherit: true, allowFailure: true });
        const profile = await findColimaProfile({ cwd: repoRoot, profileName });
        if (stop.status !== 0) {
          throw new Error(`colima stop failed (${stop.exitSignal ?? stop.status}); profile status: ${profile?.status ?? "absent"}.`);
        }
        if (profile && profile.status !== "Stopped") throw new Error("Colima did not stop after the local build.");
      }
    } catch (error) {
      if (!prepareFailed && !signal.aborted) throw error;
      console.error(`[deploy-local] ${error.message}`);
    } finally {
      try {
        if (colimaConfigDir) fs.rmSync(colimaConfigDir, { recursive: true, force: true });
      } finally {
        release();
      }
    }
  }
};

const verifyArtifact = async ({ repoRoot, token }) => {
  const confirmation = parseLocalDeployConfirmation(token);
  const currentSha = assertLocalDeploySource(repoRoot);
  if (currentSha !== confirmation.gitSha) {
    throw new Error(`Confirmation SHA ${confirmation.gitSha} does not match current main ${currentSha}.`);
  }
  const selected = selectMatchingManifest(listManifests(resolveArtifactRoot(resolveCommonDir(repoRoot))), confirmation);
  if (!selected) throw new Error("No local artifact manifest matches the exact confirmation token.");
  const { manifest, manifestPath } = selected;
  if (!path.isAbsolute(manifest.archivePath) || !fs.existsSync(manifest.archivePath)) {
    throw new Error("Confirmed local artifact archive is missing.");
  }
  if (path.basename(manifest.archivePath) !== `gantt-bb-backend-${currentSha}.tar.gz`) {
    throw new Error("Confirmed local artifact archive name does not match current main SHA.");
  }
  const actualSha256 = await hashFile(manifest.archivePath);
  if (actualSha256 !== confirmation.archiveSha256) {
    throw new Error(`Confirmed local artifact digest drifted (${actualSha256} != ${confirmation.archiveSha256}).`);
  }
  return {
    ...manifest,
    manifestPath,
    deploymentEnv: {
      DEPLOY_BACKEND_ARTIFACT_PATH: manifest.archivePath,
      DEPLOY_BACKEND_ARTIFACT_SHA256: manifest.archiveSha256,
      DEPLOY_LOCAL_CONFIRMATION: manifest.confirmationToken,
    },
  };
};

const printUsage = () => {
  console.log("Usage:");
  console.log("  npm run deploy:local:artifact -- prepare");
  console.log("  npm run deploy:local:artifact -- verify --confirm deploy-local:<sha>:<sha256>");
};

const runCli = async () => {
  const args = process.argv.slice(2);
  if (args.includes("--help") || args.includes("-h") || args.length === 0) {
    printUsage();
    return;
  }
  const repoRoot = resolveRepoRoot();
  if (args[0] === "prepare") {
    const controller = new AbortController();
    const onCancel = (signalName, exitCode) => {
      if (controller.signal.aborted) return;
      process.exitCode = exitCode;
      const error = new Error(`Local backend artifact preparation cancelled (${signalName}).`);
      controller.abort(Object.assign(error, { signalName }));
    };
    const interrupt = () => onCancel("SIGINT", 130);
    const terminate = () => onCancel("SIGTERM", 143);
    process.on("SIGINT", interrupt);
    process.on("SIGTERM", terminate);
    try {
      const result = await prepareArtifact({ repoRoot, signal: controller.signal });
      controller.signal.throwIfAborted();
      console.log(JSON.stringify(result));
    } catch (error) {
      if (controller.signal.aborted && error !== controller.signal.reason) {
        console.error(`[deploy-local] ${error.message}`);
      }
      controller.signal.throwIfAborted();
      throw error;
    } finally {
      process.off("SIGINT", interrupt);
      process.off("SIGTERM", terminate);
    }
    return;
  }
  if (args[0] === "verify") {
    const confirmIndex = args.indexOf("--confirm");
    const token = confirmIndex >= 0 ? args[confirmIndex + 1] : null;
    const result = await verifyArtifact({ repoRoot, token });
    console.log(JSON.stringify(result));
    return;
  }
  throw new Error(`Unknown command: ${args[0]}`);
};

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli().catch((error) => {
    console.error(`[deploy-local] ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode ??= 1;
  });
}

export {
  assertLocalDeploySource,
  buildLocalDeployConfirmation,
  parseLocalDeployConfirmation,
  selectMatchingManifest,
};
