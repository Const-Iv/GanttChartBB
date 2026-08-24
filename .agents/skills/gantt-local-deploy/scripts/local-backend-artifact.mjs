#!/usr/bin/env node

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { pipeline } from "node:stream/promises";
import { createGzip } from "node:zlib";
import { pathToFileURL } from "node:url";

const DEFAULT_IMAGE_REPOSITORY = "ghcr.io/const-iv/ganttchartbb-backend";
const CONFIRMATION_PREFIX = "deploy-local";
const SHA_PATTERN = /^[0-9a-f]{40}$/;
const DIGEST_PATTERN = /^[0-9a-f]{64}$/;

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

const ensureDocker = (repoRoot, runner = run) => {
  const inspect = () => runner("docker", ["info", "--format", "{{.Architecture}}"], {
    cwd: repoRoot,
    allowFailure: true,
  });
  let dockerInfo = inspect();
  if (dockerInfo.status === 0) return dockerInfo.stdout.trim();

  const colima = runner("which", ["colima"], { cwd: repoRoot, allowFailure: true });
  if (colima.status !== 0) {
    throw new Error("Docker daemon is unavailable and Colima is not installed; no automatic install is allowed.");
  }
  process.stderr.write("[deploy-local] Docker daemon недоступен; запускаю установленный Colima.\n");
  runner("colima", ["start"], { cwd: repoRoot, inherit: true });
  dockerInfo = inspect();
  if (dockerInfo.status !== 0) throw new Error("Docker daemon is still unavailable after colima start.");
  return dockerInfo.stdout.trim();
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

const hashFile = async (filePath) => {
  const hash = crypto.createHash("sha256");
  await pipeline(fs.createReadStream(filePath), hash);
  return hash.digest("hex");
};

const saveCompressedImage = async ({ imageRef, archivePath, cwd }) => {
  const docker = spawn("docker", ["save", imageRef], { cwd, stdio: ["ignore", "pipe", "pipe"] });
  let stderr = "";
  docker.stderr.setEncoding("utf8");
  docker.stderr.on("data", (chunk) => {
    stderr += chunk;
  });
  const completion = new Promise((resolve, reject) => {
    docker.once("error", reject);
    docker.once("close", resolve);
  });
  const output = fs.createWriteStream(archivePath, { flags: "wx", mode: 0o600 });
  try {
    await pipeline(docker.stdout, createGzip({ level: 9, mtime: 0 }), output);
    const exitCode = await completion;
    if (exitCode !== 0) throw new Error(`docker save failed (${exitCode}): ${stderr.trim()}`);
  } catch (error) {
    fs.rmSync(archivePath, { force: true });
    throw error;
  }
};

const resolveArtifactRoot = (repoRoot, runner = run) => {
  const commonDir = runner("git", ["rev-parse", "--git-common-dir"], { cwd: repoRoot }).stdout.trim();
  return path.join(path.resolve(repoRoot, commonDir), "codex-task-pipeline", "local-deploy");
};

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

const prepareArtifact = async ({ repoRoot }) => {
  const gitSha = assertLocalDeploySource(repoRoot);
  ensureDocker(repoRoot);
  const imageRepository = process.env.DEPLOY_BACKEND_IMAGE_REPOSITORY || DEFAULT_IMAGE_REPOSITORY;
  const imageRef = `${imageRepository}:${gitSha}`;

  run("docker", [
    "build",
    "--platform",
    "linux/amd64",
    "--label",
    `org.opencontainers.image.revision=${gitSha}`,
    "--tag",
    imageRef,
    "backend",
  ], { cwd: repoRoot, inherit: true });

  const inspected = JSON.parse(run("docker", ["image", "inspect", imageRef], { cwd: repoRoot }).stdout)[0];
  const imageId = String(inspected?.Id ?? "");
  const architecture = String(inspected?.Architecture ?? "");
  const revision = String(inspected?.Config?.Labels?.["org.opencontainers.image.revision"] ?? "");
  if (!/^sha256:[0-9a-f]{64}$/.test(imageId)) throw new Error("Built image lacks a content-addressed image ID.");
  if (architecture !== "amd64") throw new Error(`Built image architecture drifted (${architecture || "empty"} != amd64).`);
  if (revision !== gitSha) throw new Error(`Built image OCI revision drifted (${revision || "empty"} != ${gitSha}).`);

  const artifactRoot = resolveArtifactRoot(repoRoot);
  fs.mkdirSync(artifactRoot, { recursive: true, mode: 0o700 });
  const stamp = new Date().toISOString().replace(/[-:.]/g, "").replace("Z", "Z");
  const artifactDir = path.join(artifactRoot, `${stamp}-${gitSha.slice(0, 12)}`);
  fs.mkdirSync(artifactDir, { mode: 0o700 });
  const archivePath = path.join(artifactDir, `gantt-bb-backend-${gitSha}.tar.gz`);
  await saveCompressedImage({ imageRef, archivePath, cwd: repoRoot });
  const archiveSha256 = await hashFile(archivePath);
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
};

const verifyArtifact = async ({ repoRoot, token }) => {
  const confirmation = parseLocalDeployConfirmation(token);
  const currentSha = assertLocalDeploySource(repoRoot);
  if (currentSha !== confirmation.gitSha) {
    throw new Error(`Confirmation SHA ${confirmation.gitSha} does not match current main ${currentSha}.`);
  }
  const selected = selectMatchingManifest(listManifests(resolveArtifactRoot(repoRoot)), confirmation);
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
    const result = await prepareArtifact({ repoRoot });
    console.log(JSON.stringify(result));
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
    process.exit(1);
  });
}

export {
  assertLocalDeploySource,
  buildLocalDeployConfirmation,
  parseLocalDeployConfirmation,
  selectMatchingManifest,
};
