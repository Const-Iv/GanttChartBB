import { describe, expect, it } from "vitest";
import {
  DEFAULT_CONFIG,
  parseArgs,
  resolveConfig,
  runPipeline,
  STEP_TITLES,
} from "./deploy-agent.mjs";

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
    type?: "feat" | "fix" | "docs" | "refactor" | null;
    description?: string | null;
  };
  localResponses?: Record<string, { status?: number; stdout?: string; stderr?: string }>;
  remoteResponses?: Record<string, { status?: number; stdout?: string; stderr?: string }>;
  existingPaths?: string[];
};

const createMockRuntime = (options: MockOptions = {}) => {
  const calls: Call[] = [];
  const logs: string[] = [];
  const args = {
    fromStep: options.args?.fromStep ?? 0,
    toStep: options.args?.toStep ?? 2,
    dryRun: options.args?.dryRun ?? false,
    type: options.args?.type ?? null,
    description: options.args?.description ?? null,
  };

  const config = {
    ...DEFAULT_CONFIG,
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
    if (rendered === "git status --porcelain") {
      return { status: 0, stdout: "", stderr: "" };
    }
    if (rendered.includes("git log --oneline")) {
      return {
        status: 0,
        stdout: "a1b2c3 MVP 1.00 feat: previous change | билд прошел\n",
        stderr: "",
      };
    }
    if (rendered === "git diff --cached --quiet") {
      return { status: 0, stdout: "", stderr: "" };
    }

    return { status: 0, stdout: "", stderr: "" };
  };

  const pickRemoteResponse = (remoteCommand: string) => {
    const entry = Object.entries(remoteResponses).find(([needle]) => remoteCommand.includes(needle));
    if (entry) {
      return {
        status: entry[1].status ?? 0,
        stdout: entry[1].stdout ?? "",
        stderr: entry[1].stderr ?? "",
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

    const response = pickRemoteResponse(remoteCommand);
    if (!allowFailure && response.status !== 0) {
      throw new Error(`Remote failed: ${remoteCommand} (${response.status})`);
    }

    return response;
  };

  const existingPaths = new Set(options.existingPaths ?? ["/opt/homebrew/bin/rsync", "/repo/out", config.sshKey]);

  return {
    runtime: {
      repoRoot: "/repo",
      args,
      config,
      logger: (line: string) => logs.push(line),
      runLocal,
      runRemote,
      fileExists: (value: string) => existingPaths.has(value),
    },
    calls,
    logs,
  };
};

describe("deploy-agent", () => {
  it("выполняет шаги 0->1->2 по порядку", () => {
    const { runtime, calls, logs } = createMockRuntime();

    runPipeline(runtime);

    const history = calls.map((call) => {
      if (call.kind === "local") {
        return `local:${call.command} ${call.args.join(" ")}`;
      }
      return `remote:${call.command}`;
    });

    expect(history[0]).toContain("local:git branch --show-current");
    expect(history.some((line) => line.includes("local:git push"))).toBe(true);
    expect(history.some((line) => line.includes("remote:cd '/srv/gant/backend'"))).toBe(true);
    expect(history.some((line) => line.includes("local:npm run build"))).toBe(true);
    expect(history.some((line) => line.includes("curl -fsSIL --max-time 20"))).toBe(true);

    expect(logs.some((line) => line.includes(`Шаг 0: ${STEP_TITLES[0]}`))).toBe(true);
    expect(logs.some((line) => line.includes(`Шаг 1: ${STEP_TITLES[1]}`))).toBe(true);
    expect(logs.some((line) => line.includes(`Шаг 2: ${STEP_TITLES[2]}`))).toBe(true);
  });

  it("на clean working tree пропускает commit и делает push", () => {
    const { runtime, calls } = createMockRuntime({
      args: {
        fromStep: 0,
        toStep: 0,
      },
      localResponses: {
        "git status --porcelain": { status: 0, stdout: "", stderr: "" },
      },
    });

    runPipeline(runtime);

    const localCommands = calls
      .filter((call): call is LocalCall => call.kind === "local")
      .map((call) => `${call.command} ${call.args.join(" ")}`);

    expect(localCommands.some((line) => line.startsWith("git commit -m"))).toBe(false);
    expect(localCommands.some((line) => line === "git push origin main")).toBe(true);
  });

  it("при локальных изменениях формирует commit по MVP-логике", () => {
    const { runtime, calls } = createMockRuntime({
      args: {
        fromStep: 0,
        toStep: 0,
      },
      localResponses: {
        "git status --porcelain": {
          status: 0,
          stdout: " M src/app/page.tsx\n",
          stderr: "",
        },
        "git diff --cached --quiet": {
          status: 1,
          stdout: "",
          stderr: "",
        },
        "git log --oneline": {
          status: 0,
          stdout: "abc MVP 1.00 feat: prev | билд прошел\n",
          stderr: "",
        },
      },
    });

    runPipeline(runtime);

    const commitCall = calls.find(
      (call) => call.kind === "local" && call.command === "git" && call.args[0] === "commit",
    );

    expect(commitCall).toBeDefined();
    if (!commitCall || commitCall.kind !== "local") {
      return;
    }

    const commitMessage = commitCall.args[2] ?? "";
    expect(commitMessage).toContain("MVP 1.01 feat:");
    expect(commitMessage).toContain("| билд прошел");
  });

  it("останавливается на ошибке шага 1 и не запускает шаг 2", () => {
    const { runtime, calls, logs } = createMockRuntime({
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
    expect(executedBuild).toBe(false);

    const hasFailedStepLog = logs.some((line) => line.includes("FAILED_STEP=1"));
    expect(hasFailedStepLog).toBe(true);
  });

  it("корректно работает с --from-step 1 (без шага 0)", () => {
    const parsed = parseArgs(["--from-step", "1", "--to-step", "2"]);
    const { runtime, calls } = createMockRuntime({
      args: {
        fromStep: parsed.fromStep,
        toStep: parsed.toStep,
      },
    });

    runPipeline(runtime);

    const hadStep0StatusCall = calls.some(
      (call) => call.kind === "local" && call.command === "git" && call.args.join(" ") === "status --porcelain",
    );
    expect(hadStep0StatusCall).toBe(false);

    const hadStep2BuildCall = calls.some(
      (call) => call.kind === "local" && call.command === "npm" && call.args.join(" ") === "run build",
    );
    expect(hadStep2BuildCall).toBe(true);
  });

  it("env overrides перекрывают defaults", () => {
    const env = {
      DEPLOY_SSH_KEY: "/tmp/key.pem",
      DEPLOY_SSH_USER: "deployer",
      DEPLOY_SSH_HOST: "10.0.0.1",
      DEPLOY_BACKEND_ROOT: "/opt/backend",
      DEPLOY_BACKEND_SUBDIR: "service",
      DEPLOY_FRONTEND_ROOT: "/opt/frontend",
      DEPLOY_SERVER_GIT_SSH_COMMAND: "ssh -i ~/.ssh/custom",
      DEPLOY_BACKEND_HEALTH_URL: "http://127.0.0.1:5000/health",
      DEPLOY_FRONTEND_HEALTH_URL: "https://example.com/gant/",
    } as unknown as NodeJS.ProcessEnv;

    const config = resolveConfig(env);

    expect(config.sshKey).toBe("/tmp/key.pem");
    expect(config.sshUser).toBe("deployer");
    expect(config.sshHost).toBe("10.0.0.1");
    expect(config.backendRoot).toBe("/opt/backend");
    expect(config.backendSubdir).toBe("service");
    expect(config.frontendRoot).toBe("/opt/frontend");
    expect(config.serverGitSshCommand).toBe("ssh -i ~/.ssh/custom");
    expect(config.backendHealthUrl).toBe("http://127.0.0.1:5000/health");
    expect(config.frontendHealthUrl).toBe("https://example.com/gant/");
  });
});
