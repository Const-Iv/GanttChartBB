import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_CONFIG,
  buildResumeCommand,
  buildBackendImageRef,
  parseArgs,
  resolveConfig,
  runPipeline,
  STEP_TITLES,
} from "./deploy-agent.mjs";

const EXPECTED_CANONICAL_SSH_KEY = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "bbai-vibe.pem",
);

type LocalCall = {
  kind: "local";
  command: string;
  args: string[];
  mutating: boolean;
  allowFailure: boolean;
};

type RemoteCall = {
  kind: "remote";
  command: string;
  mutating: boolean;
  allowFailure: boolean;
};

type Call = LocalCall | RemoteCall;

type MockOptions = {
  args?: {
    fromStep?: number;
    toStep?: number;
    dryRun?: boolean;
    releaseId?: string | null;
    prepareOnly?: boolean;
  };
  localResponses?: Record<string, { status?: number; stdout?: string; stderr?: string }>;
  remoteResponses?: Record<string, { status?: number; stdout?: string; stderr?: string }>;
  existingPaths?: string[];
  dryRunRemoteOutputsEmpty?: boolean;
  configOverrides?: Record<string, unknown>;
};

const createMockRuntime = (options: MockOptions = {}) => {
  const calls: Call[] = [];
  const timeline: string[] = [];
  const logs: string[] = [];
  const removedTempDirs: string[] = [];
  const preparedTargets: Array<Record<string, unknown>> = [];
  const stagedFrontends: Array<Record<string, unknown>> = [];
  const args = {
    fromStep: options.args?.fromStep ?? 1,
    toStep: options.args?.toStep ?? 2,
    dryRun: options.args?.dryRun ?? false,
    releaseId: options.args?.releaseId ?? null,
    prepareOnly: options.args?.prepareOnly ?? false,
  };

  const config = {
    ...DEFAULT_CONFIG,
    ...options.configOverrides,
  };

  const localResponses = options.localResponses || {};
  const remoteResponses = options.remoteResponses || {};

  const pickLocalResponse = (command: string, commandArgs: string[]) => {
    const rendered = `${command} ${commandArgs.join(" ")}`.trim();
    const entry = Object.entries(localResponses).find(([needle]) => rendered.includes(needle));
    if (entry) {
      return {
        status: entry[1].status ?? 0,
        stdout: entry[1].stdout ?? "",
        stderr: entry[1].stderr ?? "",
      };
    }

    if (rendered === "git branch --show-current") {
      return { status: 0, stdout: "main\n", stderr: "" };
    }
    if (rendered === "git fetch origin main") {
      return { status: 0, stdout: "", stderr: "" };
    }
    if (rendered === "git rev-parse HEAD") {
      return { status: 0, stdout: `${"1".repeat(40)}\n`, stderr: "" };
    }
    if (rendered === "git rev-parse origin/main") {
      return { status: 0, stdout: `${"1".repeat(40)}\n`, stderr: "" };
    }
    if (rendered === "git status --porcelain") {
      return { status: 0, stdout: "", stderr: "" };
    }
    if (rendered.startsWith("gh run list")) {
      return {
        status: 0,
        stdout: `${JSON.stringify([{ databaseId: 123, headSha: "1".repeat(40), status: "completed", conclusion: "success" }])}\n`,
        stderr: "",
      };
    }
    if (rendered.startsWith("shasum -a 256")) {
      return { status: 0, stdout: `${"a".repeat(64)}  artifact.tar.gz\n`, stderr: "" };
    }

    return { status: 0, stdout: "", stderr: "" };
  };

  const pickRemoteResponse = (remoteCommand: string) => {
    if (options.dryRunRemoteOutputsEmpty && args.dryRun) {
      return { status: 0, stdout: "", stderr: "" };
    }
    const entry = Object.entries(remoteResponses).find(([needle]) => remoteCommand.includes(needle));
    if (entry) {
      return {
        status: entry[1].status ?? 0,
        stdout: entry[1].stdout ?? "",
        stderr: entry[1].stderr ?? "",
      };
    }

    if (remoteCommand.includes("db-cli.js status --json")) {
      return {
        status: 0,
        stdout: "{\"pendingCount\":0}\n",
        stderr: "",
      };
    }
    if (remoteCommand.includes("git rev-parse HEAD")) {
      return {
        status: 0,
        stdout: `${"1".repeat(40)}\n`,
        stderr: "",
      };
    }
    if (remoteCommand.includes("org.opencontainers.image.revision")) {
      return {
        status: 0,
        stdout: `${"1".repeat(40)}\n`,
        stderr: "",
      };
    }
    if (remoteCommand.includes("{{.Config.Image}}")) {
      return {
        status: 0,
        stdout: `ghcr.io/const-iv/ganttchartbb-backend:${"1".repeat(40)}\n`,
        stderr: "",
      };
    }
    if (remoteCommand.includes("{{.Id}}") || remoteCommand.includes("{{.Image}}")) {
      return {
        status: 0,
        stdout: `sha256:${"b".repeat(64)}\n`,
        stderr: "",
      };
    }

    return { status: 0, stdout: "", stderr: "" };
  };

  const runLocal = ({
    command,
    commandArgs,
    mutating = false,
    allowFailure = false,
  }: {
    command: string;
    commandArgs: string[];
    mutating?: boolean;
    allowFailure?: boolean;
    cwd?: string;
    silent?: boolean;
  }) => {
    calls.push({
      kind: "local",
      command,
      args: commandArgs,
      mutating,
      allowFailure,
    });
    timeline.push(`local:${command}:${mutating ? "mutation" : "read"}`);

    const response = pickLocalResponse(command, commandArgs);
    if (!allowFailure && response.status !== 0) {
      throw new Error(`Command failed: ${command} ${commandArgs.join(" ")} (${response.status})`);
    }

    return response;
  };

  const runRemote = ({
    remoteCommand,
    mutating = false,
    allowFailure = false,
  }: {
    remoteCommand: string;
    mutating?: boolean;
    allowFailure?: boolean;
  }) => {
    calls.push({
      kind: "remote",
      command: remoteCommand,
      mutating,
      allowFailure,
    });
    timeline.push(`remote:${mutating ? "mutation" : "read"}:${remoteCommand}`);

    const response = pickRemoteResponse(remoteCommand);
    if (!allowFailure && response.status !== 0) {
      throw new Error(`Remote failed: ${remoteCommand} (${response.status})`);
    }

    return response;
  };

  const tempArtifactDir = "/tmp/gantt-backend-image-test";
  const tempArtifactPath = `${tempArtifactDir}/gantt-bb-backend-${"1".repeat(40)}.tar.gz`;
  const existingPaths = new Set(
    options.existingPaths ?? ["/opt/homebrew/bin/rsync", "/repo/out", config.sshKey, tempArtifactPath],
  );

  const releaseId = options.args?.releaseId ?? `20260818T120000Z-${"1".repeat(12)}`;
  const releaseController = {
    prepare: ({ target }: { target: Record<string, unknown> & { frontendTreeSha256: string } }) => {
      preparedTargets.push(target);
      timeline.push("release:prepared");
      return {
        releaseId,
        status: "prepared",
        target: {
          ...target,
          frontendSourceTreeSha256: target.frontendTreeSha256,
          frontendTreeSha256: "d".repeat(64),
        },
      };
    },
    resume: () => {
      timeline.push("release:resumed");
      return {
        releaseId,
        status: "migration_ready",
        target: { backendArchiveSha256: "a".repeat(64) },
      };
    },
    backendActivated: () => timeline.push("release:backend_active"),
    stageTargetFrontend: (input: Record<string, unknown> & { releaseId: string }) => {
      const targetReleaseId = input.releaseId;
      stagedFrontends.push(input);
      timeline.push("release:frontend_staging");
      runLocal({
        command: "/opt/homebrew/bin/rsync",
        commandArgs: [
          "-avz",
          "--delete",
          "out/",
          `${config.sshUser}@${config.sshHost}:/srv/gant/releases/frontend/${targetReleaseId}.staging/`,
        ],
        mutating: true,
      });
      runRemote({
        remoteCommand:
          `mv '/srv/gant/releases/frontend/${targetReleaseId}.staging' ` +
          `'/srv/gant/releases/frontend/${targetReleaseId}'; mv -Tf frontend.next frontend`,
        mutating: true,
      });
      return { releaseId: targetReleaseId };
    },
    frontendActivated: () => timeline.push("release:frontend_active"),
    finalize: () => {
      timeline.push("release:stable");
      return { releaseId, status: "stable" };
    },
    pause: () => timeline.push("release:paused"),
    recoverAfterFailure: () => {
      timeline.push("release:recovered");
      return { status: "failed_recovered" };
    },
  };
  return {
    runtime: {
      repoRoot: "/repo",
      args,
      config,
      logger: (line: string) => logs.push(line),
      runLocal,
      runRemote,
      fileExists: (value: string) => existingPaths.has(value),
      makeTempDir: () => tempArtifactDir,
      removeTempDir: (value: string) => removedTempDirs.push(value),
      buildFrontendManifest: () => ({
        schemaVersion: "gantt-bb-frontend-tree/v1",
        files: [],
        treeSha256: "c".repeat(64),
      }),
      releaseController,
    },
    calls,
    logs,
    removedTempDirs,
    preparedTargets,
    stagedFrontends,
    timeline,
  };
};

describe("deploy-agent", () => {
  it("строит валидную команду продолжения после остановки на шаге 1", () => {
    const releaseId = `20260824T120000Z-${"1".repeat(12)}`;

    expect(buildResumeCommand({ toStep: 2, dryRun: false, releaseId }, 2)).toBe(
      `npm run deploy:agent -- --from-step 2 --to-step 2 --release-id ${releaseId}`,
    );
  });

  it("выполняет шаги 1->2 по порядку", () => {
    const { runtime, calls, logs, preparedTargets, stagedFrontends, timeline } = createMockRuntime();

    runPipeline(runtime);

    const history = calls.map((call) => {
      if (call.kind === "local") {
        return `local:${call.command} ${call.args.join(" ")}`;
      }
      return `remote:${call.command}`;
    });

    expect(history[0]).toContain("local:git branch --show-current");
    expect(history.some((line) => line.includes("local:gh run list") && line.includes("--commit"))).toBe(true);
    expect(history.some((line) => line.includes("local:gh run download"))).toBe(true);
    expect(history.some((line) => line.includes("local:scp") && line.includes("gantt-bb-backend-"))).toBe(true);
    expect(history.some((line) => line.includes("docker load --input"))).toBe(true);
    expect(history.some((line) => line.includes("docker compose -f 'docker-compose.prod.yml'"))).toBe(true);
    expect(history.some((line) => line.includes("/api/auth/session") && line.includes('= "401"'))).toBe(true);
    expect(history.some((line) => line.includes("/gant/api/auth/session") && line.includes('= "401"'))).toBe(true);
    expect(history.some((line) => line.includes("local:npm run build"))).toBe(true);
    expect(history.some((line) => line.includes("curl -fsSIL --max-time 20"))).toBe(true);
    expect(history.some((line) => line.includes("local:git push origin main"))).toBe(false);
    const timeDoctorPreflight = history.findIndex((line) => line.includes("timeDoctorCredentialCrypto"));
    const backendRestart = history.findIndex((line) => line.includes("up -d --no-build"));
    expect(timeDoctorPreflight).toBeGreaterThan(-1);
    expect(backendRestart).toBeGreaterThan(timeDoctorPreflight);
    expect(history[timeDoctorPreflight]).not.toContain("--build");
    expect(history.join("\n")).not.toMatch(/docker compose build|docker build|--build/);
    expect(history.join("\n")).not.toContain("docker compose down");
    expect(history.filter((line) => line.includes("org.opencontainers.image.revision")).length).toBeGreaterThanOrEqual(2);
    const artifactPreflight = history.findIndex((line) => line.includes("gh run list"));
    const serverGitPull = history.findIndex((line) => line.includes("git pull --ff-only origin main"));
    expect(artifactPreflight).toBeGreaterThan(-1);
    expect(serverGitPull).toBeGreaterThan(artifactPreflight);
    expect(history.join("\n")).not.toContain("docker pull");
    expect(history.join("\n")).not.toContain("docker manifest inspect");
    expect(history.some((line) => line.includes("git rev-parse HEAD"))).toBe(true);
    expect(preparedTargets[0]).toMatchObject({
      backendImageId: `sha256:${"b".repeat(64)}`,
      frontendTreeSha256: "c".repeat(64),
      frontendSourceManifest: { treeSha256: "c".repeat(64) },
    });
    expect(stagedFrontends[0]).toMatchObject({
      expectedTreeSha256: "d".repeat(64),
      sourceManifest: { treeSha256: "c".repeat(64) },
    });

    expect(logs.some((line) => line.includes(`Шаг 1: ${STEP_TITLES[1]}`))).toBe(true);
    expect(logs.some((line) => line.includes(`Шаг 2: ${STEP_TITLES[2]}`))).toBe(true);
    expect(logs.some((line) => line.includes("Шаг 0"))).toBe(false);
    expect(logs.some((line) => line.includes("Health delta: passed"))).toBe(true);
    const sealedIndex = timeline.indexOf("release:prepared");
    const firstRemoteMutation = timeline.findIndex(
      (entry) =>
        entry.startsWith("remote:mutation")
        && /git pull --ff-only|up -d --no-build|releases\/frontend/.test(entry),
    );
    expect(sealedIndex).toBeGreaterThan(-1);
    expect(firstRemoteMutation).toBeGreaterThan(sealedIndex);
    expect(history.join("\n")).toContain(`/srv/gant/releases/frontend/${"20260818T120000Z-111111111111"}.staging/`);
    expect(history.join("\n")).not.toMatch(/rsync[^\n]*\/srv\/gant\/frontend\/?$/);
  });

  it("останавливается на ошибке шага 1 и не запускает шаг 2", () => {
    const { runtime, calls, logs, removedTempDirs } = createMockRuntime({
      remoteResponses: {
        "git pull": {
          status: 1,
          stdout: "",
          stderr: "fatal: could not read from remote repository",
        },
      },
    });

    expect(() => runPipeline(runtime)).toThrowError();

    const executedBuild = calls.some(
      (call) => call.kind === "local" && call.command === "npm" && call.args.join(" ") === "run build",
    );
    expect(executedBuild).toBe(true);
    expect(removedTempDirs).toEqual(["/tmp/gantt-backend-image-test"]);

    const hasFailedStepLog = logs.some((line) => line.includes("FAILED_STEP=1"));
    expect(hasFailedStepLog).toBe(true);
  });

  it("останавливается до server mutation без успешного exact-SHA image artifact", () => {
    const { runtime, calls } = createMockRuntime({
      localResponses: {
        "gh run list": { status: 0, stdout: "[]\n", stderr: "" },
      },
    });

    expect(() => runPipeline(runtime)).toThrow(/не найден успешный Backend Image run/i);
    expect(calls.some((call) => call.kind === "remote" && call.command.includes("git pull"))).toBe(false);
    expect(calls.some((call) => call.kind === "remote" && call.command.includes("docker load"))).toBe(false);
  });

  it("принимает exact local artifact без GitHub Actions или gh", () => {
    const exactSha = "1".repeat(40);
    const archivePath = `/tmp/gantt-backend-image-test/gantt-bb-backend-${exactSha}.tar.gz`;
    const archiveSha256 = "a".repeat(64);
    const { runtime, calls, preparedTargets } = createMockRuntime({
      configOverrides: {
        backendArtifactPath: archivePath,
        backendArtifactSha256: archiveSha256,
        localDeployConfirmation: `deploy-local:${exactSha}:${archiveSha256}`,
      },
    });

    runPipeline(runtime);

    expect(calls.some((call) => call.kind === "local" && call.command === "gh")).toBe(false);
    expect(calls.some(
      (call) => call.kind === "local"
        && call.command === "shasum"
        && call.args.includes(archivePath),
    )).toBe(true);
    expect(calls.some(
      (call) => call.kind === "local"
        && call.command === "scp"
        && call.args.includes(archivePath),
    )).toBe(true);
    expect(preparedTargets[0]).toMatchObject({ backendArchiveSha256: archiveSha256 });
  });

  it("останавливает local artifact до server mutation при digest drift", () => {
    const exactSha = "1".repeat(40);
    const archivePath = `/tmp/gantt-backend-image-test/gantt-bb-backend-${exactSha}.tar.gz`;
    const { runtime, calls } = createMockRuntime({
      configOverrides: {
        backendArtifactPath: archivePath,
        backendArtifactSha256: "a".repeat(64),
        localDeployConfirmation: `deploy-local:${exactSha}:${"a".repeat(64)}`,
      },
      localResponses: {
        [`shasum -a 256 ${archivePath}`]: {
          stdout: `${"b".repeat(64)}  ${archivePath}\n`,
        },
      },
    });

    expect(() => runPipeline(runtime)).toThrow(/artifact digest drifted/i);
    expect(calls.some((call) => call.kind === "remote" && call.mutating)).toBe(false);
  });

  it("требует path, digest и confirmation local artifact одной группой", () => {
    const exactSha = "1".repeat(40);
    const archivePath = `/tmp/gantt-backend-image-test/gantt-bb-backend-${exactSha}.tar.gz`;
    const { runtime, calls } = createMockRuntime({
      configOverrides: { backendArtifactPath: archivePath },
    });

    expect(() => runPipeline(runtime)).toThrow(/requires DEPLOY_BACKEND_ARTIFACT_PATH/i);
    expect(calls.some((call) => call.kind === "local" && call.command === "gh")).toBe(false);
    expect(calls.some((call) => call.kind === "remote" && call.mutating)).toBe(false);
  });

  it("отклоняет local confirmation для другого digest до server mutation", () => {
    const exactSha = "1".repeat(40);
    const archivePath = `/tmp/gantt-backend-image-test/gantt-bb-backend-${exactSha}.tar.gz`;
    const { runtime, calls } = createMockRuntime({
      configOverrides: {
        backendArtifactPath: archivePath,
        backendArtifactSha256: "a".repeat(64),
        localDeployConfirmation: `deploy-local:${exactSha}:${"b".repeat(64)}`,
      },
    });

    expect(() => runPipeline(runtime)).toThrow(/confirmation does not match/i);
    expect(calls.some((call) => call.kind === "remote" && call.mutating)).toBe(false);
  });

  it("удаляет временные archives и не загружает image при remote hash mismatch", () => {
    const { runtime, calls, removedTempDirs } = createMockRuntime({
      remoteResponses: {
        "task_actual_hash": { status: 1, stdout: "", stderr: "hash mismatch" },
      },
    });

    expect(() => runPipeline(runtime)).toThrowError();
    const hashGuard = calls.find(
      (call) => call.kind === "remote" && call.command.includes("task_actual_hash"),
    );
    expect(hashGuard?.command).toContain("rm -f");
    expect(calls.some((call) => call.kind === "remote" && call.command.includes("docker load"))).toBe(false);
    expect(removedTempDirs).toEqual(["/tmp/gantt-backend-image-test"]);
  });

  it("останавливается, если на сервере есть pending migrations", () => {
    const { runtime, calls, logs } = createMockRuntime({
      remoteResponses: {
        "db-cli.js status --json": {
          status: 0,
          stdout: "{\"pendingCount\":2,\"pending\":[\"m1\",\"m2\"]}\n",
          stderr: "",
        },
      },
    });

    expect(() => runPipeline(runtime)).toThrowError(/непримененные DB-миграции/);

    const executedUp = calls.some(
      (call) =>
        call.kind === "remote"
        && call.command.includes("docker compose")
        && call.command.includes("up -d --no-build"),
    );
    expect(executedUp).toBe(false);
    expect(logs.some((line) => line.includes("FAILED_STEP=1"))).toBe(true);
  });

  it("проверяет auth config до остановки работающего backend", () => {
    const { runtime, calls, logs } = createMockRuntime({
      remoteResponses: {
        "createAuthService": {
          status: 1,
          stdout: "",
          stderr: "AUTH_USERS_JSON must contain at least one account.",
        },
      },
    });

    expect(() => runPipeline(runtime)).toThrowError();

    const authPreflight = calls.findIndex(
      (call) => call.kind === "remote" && call.command.includes("createAuthService"),
    );
    const authPreflightCall = calls.find(
      (call) => call.kind === "remote" && call.command.includes("createAuthService"),
    );
    const backendRestart = calls.findIndex(
      (call) => call.kind === "remote" && call.command.includes("up -d --no-build"),
    );
    expect(authPreflight).toBeGreaterThan(-1);
    expect(authPreflightCall?.mutating).toBe(true);
    expect(backendRestart).toBe(-1);
    expect(logs.some((line) => line.includes("FAILED_STEP=1"))).toBe(true);
  });

  it("останавливается до docker compose down, если Time Doctor key отсутствует или невалиден", () => {
    const { runtime, calls, logs } = createMockRuntime({
      remoteResponses: {
        "timeDoctorCredentialCrypto": {
          status: 1,
          stdout: "",
          stderr: "TIME_DOCTOR_CREDENTIALS_KEY_BASE64 is missing or invalid.",
        },
      },
    });

    expect(() => runPipeline(runtime)).toThrowError();

    const keyPreflight = calls.findIndex(
      (call) => call.kind === "remote" && call.command.includes("timeDoctorCredentialCrypto"),
    );
    const backendRestart = calls.findIndex(
      (call) => call.kind === "remote" && call.command.includes("up -d --no-build"),
    );
    const frontendBuild = calls.findIndex(
      (call) => call.kind === "local" && call.command === "npm" && call.args.join(" ") === "run build",
    );
    expect(keyPreflight).toBeGreaterThan(-1);
    expect(calls[keyPreflight]?.mutating).toBe(false);
    expect(backendRestart).toBe(-1);
    expect(frontendBuild).toBeGreaterThan(-1);
    expect(logs.some((line) => line.includes("FAILED_STEP=1"))).toBe(true);
  });

  it("останавливается, если локальный main не синхронизирован с origin/main", () => {
    const { runtime, calls, logs } = createMockRuntime({
      localResponses: {
        "git rev-parse HEAD": {
          status: 0,
          stdout: "1111111\n",
          stderr: "",
        },
        "git rev-parse origin/main": {
          status: 0,
          stdout: "2222222\n",
          stderr: "",
        },
      },
    });

    expect(() => runPipeline(runtime)).toThrowError(/локальный main не синхронизирован с origin\/main/i);

    const hadRemotePull = calls.some(
      (call) => call.kind === "remote" && call.command.includes("git pull"),
    );
    expect(hadRemotePull).toBe(false);
    expect(logs.some((line) => line.includes("FAILED_STEP=1"))).toBe(true);
  });

  it("останавливается при незакоммиченных изменениях в локальном main", () => {
    const { runtime, calls, logs } = createMockRuntime({
      localResponses: {
        "git status --porcelain": {
          status: 0,
          stdout: " M src/app/page.tsx\n",
          stderr: "",
        },
      },
    });

    expect(() => runPipeline(runtime)).toThrowError(/незакоммиченные изменения/i);

    const hadRemotePull = calls.some(
      (call) => call.kind === "remote" && call.command.includes("git pull"),
    );
    expect(hadRemotePull).toBe(false);
    expect(logs.some((line) => line.includes("FAILED_STEP=1"))).toBe(true);
  });

  it("корректно работает с --from-step 2 (только frontend шаг)", () => {
    const exactReleaseId = `20260818T120000Z-${"1".repeat(12)}`;
    const parsed = parseArgs(["--from-step", "2", "--to-step", "2", "--release-id", exactReleaseId]);
    const { runtime, calls } = createMockRuntime({
      args: {
        fromStep: parsed.fromStep,
        toStep: parsed.toStep,
        releaseId: parsed.releaseId,
      },
    });

    runPipeline(runtime);

    const hadBackendPull = calls.some(
      (call) => call.kind === "remote" && call.command.includes("git pull"),
    );
    expect(hadBackendPull).toBe(false);

    const hadStep2BuildCall = calls.some(
      (call) => call.kind === "local" && call.command === "npm" && call.args.join(" ") === "run build",
    );
    expect(hadStep2BuildCall).toBe(true);
  });

  it("повторно проверяет exact artifact при release-bound resume шага 1", () => {
    const exactReleaseId = `20260818T120000Z-${"1".repeat(12)}`;
    const { runtime, calls, timeline } = createMockRuntime({
      args: { fromStep: 1, toStep: 1, releaseId: exactReleaseId },
    });

    runPipeline(runtime);

    expect(timeline).toContain("release:resumed");
    expect(timeline).not.toContain("release:prepared");
    expect(calls.some(
      (call) => call.kind === "local" && call.command === "gh" && call.args.includes("download"),
    )).toBe(true);
  });

  it("cleans the verified local image artifact after prepare-only", () => {
    const { runtime, calls, removedTempDirs } = createMockRuntime({
      args: { fromStep: 1, toStep: 2, prepareOnly: true },
    });

    const result = runPipeline(runtime);

    expect(result).toEqual([
      { step: "prepare", result: { releaseId: `20260818T120000Z-${"1".repeat(12)}`, status: "prepared" } },
    ]);
    expect(removedTempDirs).toEqual(["/tmp/gantt-backend-image-test"]);
    expect(calls.some((call) => call.kind === "remote" && call.command.includes("docker load"))).toBe(true);
    expect(calls.some((call) => call.kind === "remote" && call.command.includes("git pull"))).toBe(false);
    expect(calls.some((call) => call.kind === "remote" && call.command.includes("up -d --no-build"))).toBe(false);
  });

  it("attempts automatic recovery when final authoritative verification fails", () => {
    const { runtime, timeline, logs } = createMockRuntime();
    runtime.releaseController.finalize = () => {
      timeline.push("release:finalize-failed");
      throw new Error("authoritative read-back failed");
    };

    expect(() => runPipeline(runtime)).toThrow(/authoritative read-back failed/i);
    expect(timeline).toContain("release:recovered");
    expect(logs.some((line) => line.includes("FAILED_STEP=finalize"))).toBe(true);
    expect(logs.some((line) => line.includes("npm run deploy:status"))).toBe(true);
  });

  it("не принимает --from-step 0", () => {
    expect(() => parseArgs(["--from-step", "0", "--to-step", "2"])).toThrowError();
  });

  it("не возобновляет deploy после первого шага без exact release id", () => {
    expect(() => parseArgs(["--from-step", "2", "--to-step", "2"])).toThrow(/release-id/i);
  });

  it("использует текущий canonical ssh key path по умолчанию", () => {
    const config = resolveConfig({} as NodeJS.ProcessEnv, (value) => value === DEFAULT_CONFIG.sshKey);

    expect(DEFAULT_CONFIG.sshKey).toBe(EXPECTED_CANONICAL_SSH_KEY);
    expect(config.sshKey).toBe(DEFAULT_CONFIG.sshKey);
  });

  it("fallback на legacy ssh key path, если canonical path недоступен", () => {
    const config = resolveConfig(
      {} as NodeJS.ProcessEnv,
      (value) =>
        value === "/Volumes/Mac Gvozdi/Yandex.Disk.localized/!AI стартапы/Project manager Business Booster/bbai-vibe.pem",
    );

    expect(config.sshKey).toBe(
      "/Volumes/Mac Gvozdi/Yandex.Disk.localized/!AI стартапы/Project manager Business Booster/bbai-vibe.pem",
    );
  });

  it("env overrides перекрывают defaults", () => {
    const env = {
      DEPLOY_SSH_KEY: "/tmp/key.pem",
      DEPLOY_SSH_USER: "deployer",
      DEPLOY_SSH_HOST: "10.0.0.1",
      DEPLOY_BACKEND_ROOT: "/opt/backend",
      DEPLOY_BACKEND_SUBDIR: "service",
      DEPLOY_FRONTEND_ROOT: "/opt/frontend",
      DEPLOY_FRONTEND_RELEASES_ROOT: "/opt/releases/frontend",
      DEPLOY_ROLLBACK_ROOT: "/opt/rollback",
      DEPLOY_SERVER_GIT_SSH_COMMAND: "ssh -i ~/.ssh/custom",
      DEPLOY_BACKEND_HEALTH_URL: "http://127.0.0.1:5000/health",
      DEPLOY_FRONTEND_HEALTH_URL: "https://example.com/gant/",
      DEPLOY_BACKEND_IMAGE_REPOSITORY: "ghcr.io/example/custom-backend",
      DEPLOY_BACKEND_ARTIFACT_PATH: "/tmp/backend.tar.gz",
      DEPLOY_BACKEND_ARTIFACT_SHA256: "c".repeat(64),
      DEPLOY_LOCAL_CONFIRMATION: `deploy-local:${"1".repeat(40)}:${"c".repeat(64)}`,
    } as unknown as NodeJS.ProcessEnv;

    const config = resolveConfig(env);

    expect(config.sshKey).toBe("/tmp/key.pem");
    expect(config.sshUser).toBe("deployer");
    expect(config.sshHost).toBe("10.0.0.1");
    expect(config.backendRoot).toBe("/opt/backend");
    expect(config.backendSubdir).toBe("service");
    expect(config.frontendRoot).toBe("/opt/frontend");
    expect(config.frontendReleasesRoot).toBe("/opt/releases/frontend");
    expect(config.rollbackRoot).toBe("/opt/rollback");
    expect(config.serverGitSshCommand).toBe("ssh -i ~/.ssh/custom");
    expect(config.backendHealthUrl).toBe("http://127.0.0.1:5000/health");
    expect(config.frontendHealthUrl).toBe("https://example.com/gant/");
    expect(config.backendImageRepository).toBe("ghcr.io/example/custom-backend");
    expect(config.backendArtifactPath).toBe("/tmp/backend.tar.gz");
    expect(config.backendArtifactSha256).toBe("c".repeat(64));
    expect(config.localDeployConfirmation).toBe(
      `deploy-local:${"1".repeat(40)}:${"c".repeat(64)}`,
    );
  });

  it("builds an immutable image reference only from a full Git SHA", () => {
    expect(buildBackendImageRef("ghcr.io/const-iv/ganttchartbb-backend", "a".repeat(40))).toBe(
      `ghcr.io/const-iv/ganttchartbb-backend:${"a".repeat(40)}`,
    );
    expect(() => buildBackendImageRef("ghcr.io/const-iv/ganttchartbb-backend", "abc1234")).toThrow(
      /full 40-character Git SHA/i,
    );
  });

  it("dry-run renders the artifact-only rollout without requiring remote read-back", () => {
    const { runtime, calls } = createMockRuntime({
      args: { fromStep: 1, toStep: 1, dryRun: true },
      dryRunRemoteOutputsEmpty: true,
    });

    expect(() => runPipeline(runtime)).not.toThrow();
    expect(calls.some((call) => call.kind === "local" && call.command === "gh")).toBe(true);
    expect(calls.some((call) => call.kind === "remote" && call.command.includes("docker load --input"))).toBe(true);
    expect(calls.some((call) => call.kind === "remote" && call.command.includes("up -d --no-build"))).toBe(true);
  });

  it("stops before restart when the pulled image revision differs from main", () => {
    const { runtime, calls } = createMockRuntime({
      remoteResponses: {
        "org.opencontainers.image.revision": {
          stdout: `${"2".repeat(40)}\n`,
        },
      },
    });

    expect(() => runPipeline(runtime)).toThrow(/OCI revision/);
    expect(calls.some((call) => call.kind === "remote" && call.command.includes("up -d --no-build"))).toBe(false);
  });

  it("stops when the server checkout does not match the exact release SHA", () => {
    const { runtime, calls } = createMockRuntime({
      remoteResponses: {
        "git rev-parse HEAD": {
          stdout: `${"3".repeat(40)}\n`,
        },
      },
    });

    expect(() => runPipeline(runtime)).toThrow(/server checkout/i);
    expect(calls.some((call) => call.kind === "remote" && call.command.includes("docker load --input"))).toBe(true);
    expect(calls.some((call) => call.kind === "remote" && call.command.includes("up -d --no-build"))).toBe(false);
  });
});
