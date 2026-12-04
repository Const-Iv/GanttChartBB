import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildLocalDeployConfirmation,
  parseLocalDeployConfirmation,
  selectMatchingManifest,
} from "./local-backend-artifact.mjs";

describe("gantt local deploy artifact helper", () => {
  it("builds and parses an exact confirmation token", () => {
    const gitSha = "a".repeat(40);
    const archiveSha256 = "b".repeat(64);
    const token = buildLocalDeployConfirmation(gitSha, archiveSha256);

    expect(token).toBe(`deploy-local:${gitSha}:${archiveSha256}`);
    expect(parseLocalDeployConfirmation(token)).toEqual({ gitSha, archiveSha256 });
  });

  it("rejects abbreviated or malformed confirmation", () => {
    expect(() => parseLocalDeployConfirmation("deploy-local:abc:123")).toThrow(/exact confirmation/i);
    expect(() => buildLocalDeployConfirmation("abc", "b".repeat(64))).toThrow(/40-character/i);
  });

  it("selects only the newest manifest bound to both SHA and digest", () => {
    const gitSha = "a".repeat(40);
    const archiveSha256 = "b".repeat(64);
    const selected = selectMatchingManifest([
      {
        manifestPath: "/tmp/old/manifest.json",
        manifest: { gitSha, archiveSha256, preparedAt: "2026-08-24T08:00:00.000Z" },
      },
      {
        manifestPath: "/tmp/wrong/manifest.json",
        manifest: { gitSha, archiveSha256: "c".repeat(64), preparedAt: "2026-08-24T10:00:00.000Z" },
      },
      {
        manifestPath: "/tmp/new/manifest.json",
        manifest: { gitSha, archiveSha256, preparedAt: "2026-08-24T09:00:00.000Z" },
      },
    ], { gitSha, archiveSha256 });

    expect(selected?.manifestPath).toBe("/tmp/new/manifest.json");
  });
});

describe("local artifact prepare Colima lifecycle", () => {
  const helper = fileURLToPath(new URL("./local-backend-artifact.mjs", import.meta.url));
  const roots: string[] = [];

  afterEach(() => {
    for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
  });

  const fixture = (mode = "success") => {
    const root = mkdtempSync(path.join(os.tmpdir(), "gantt-colima-"));
    roots.push(root);
    const secondWorktree = path.join(root, "parallel-worktree");
    const bin = path.join(root, "bin");
    const tracePath = path.join(root, "trace");
    const commandFile = path.join(root, "command.cjs");
    mkdirSync(bin);
    mkdirSync(secondWorktree);
    mkdirSync(path.join(root, ".git"));
    mkdirSync(path.join(root, "user-docker-config", "certs.d"), { recursive: true });
    writeFileSync(tracePath, "");
    writeFileSync(commandFile, `
const fs = require("node:fs");
const path = require("node:path");
const [command, operation, argument] = process.argv.slice(2);
const { COLIMA_TEST_ROOT: root, COLIMA_TEST_MODE: mode } = process.env;
const trace = (event) => fs.appendFileSync(path.join(root, "trace"), event + "\\n");
const running = path.join(root, "colima-running");
const sha = "a".repeat(40);
const userDockerConfig = path.join(root, "user-docker-config");
const socket = "unix:///tmp/gantt-fixture.sock";

if (command === "git") {
  if (argument === "--show-toplevel") console.log(process.cwd());
  else if (process.argv.includes("--git-common-dir")) console.log(path.join(root, ".git"));
  else if (operation === "branch") console.log("main");
  else if (operation === "rev-parse") console.log(sha);
  else if (operation === "rev-list") console.log("0\\t0");
  else if (operation !== "status" && operation !== "fetch") process.exitCode = 81;
} else if (command === "colima") {
  trace("colima " + operation);
  const profile = process.argv[process.argv.indexOf("--profile") + 1];
  if (operation === "list") {
    if (process.argv.includes("--profile") || process.env.COLIMA_PROFILE) process.exit(85);
  } else if (profile !== "colima-build-profile") process.exit(85);
  if (["start", "stop"].includes(operation) &&
      (process.env.DOCKER_CONFIG === userDockerConfig || !fs.existsSync(process.env.DOCKER_CONFIG))) {
    process.exit(86);
  }
  if (operation === "list") {
    const status = mode === "existing-unreachable" || fs.existsSync(running) ? "Running" : "Stopped";
    if (mode !== "first-start" || status === "Running") console.log(JSON.stringify({name: "build-profile", status}));
  } else if (operation === "status") {
    console.log(JSON.stringify({docker_socket: socket}));
  } else if (operation === "start") {
    if (!process.argv.includes("--ssh-config=false") ||
        fs.readlinkSync(path.join(process.env.DOCKER_CONFIG, "certs.d")) !== path.join(userDockerConfig, "certs.d")) process.exit(89);
    if (mode === "startup-refused") {
      console.error("level=info msg=starting context=vm");
      fs.writeFileSync(running, "");
      process.exit(24);
    }
    fs.writeFileSync(running, "");
    if (mode === "startup-error") {
      console.error('level=info msg="provisioning ..." context=docker');
      process.exitCode = 24;
    }
    if (mode === "degraded-start") {
      console.log("DEGRADED. The VM seems running but file sharing may not be functional.");
      process.exitCode = 24;
    }
    if (mode === "concurrent-start") console.error("already running, ignoring");
    if (mode === "concurrent-lima-start") console.error('level=info msg="already running" context=vm');
    if (mode === "concurrent-limactl-start") console.log('> The instance "colima-build-profile" is already running. Run limactl shell.');
    if (mode === "success") console.error('level=warning msg="agent already running"');
    if (mode === "cancel-start") {
      trace("colima start ready");
      const finish = setInterval(() => {
        if (fs.existsSync(path.join(root, "finish-start"))) {
          trace("colima start completed");
          clearInterval(finish);
          clearTimeout(timeout);
        }
      }, 25);
      const timeout = setTimeout(() => process.exit(28), 8000);
    }
  } else if (operation === "stop") {
    if (mode === "cleanup-error") {
      console.error("simulated Colima stop error");
      process.exitCode = 25;
    } else if (mode !== "cleanup-incomplete") {
      fs.rmSync(running, {force: true});
    }
  } else process.exitCode = 82;
} else if (command === "docker") {
  trace("docker " + operation);
  if (process.env.DOCKER_CONFIG !== userDockerConfig) process.exit(87);
  if (operation !== "info" && mode !== "existing" &&
      (process.env.DOCKER_HOST !== socket || process.env.DOCKER_CONTEXT)) process.exit(88);
  if ((mode === "cancel-build" && operation === "build") || (mode === "cancel-save" && operation === "save")) {
    const closed = () => {
      trace("docker " + operation + " cancelled");
      process.exit(26);
    };
    process.on("SIGINT", closed);
    process.on("SIGTERM", closed);
    trace("docker " + operation + " ready");
    setTimeout(() => process.exit(27), 8000);
  } else if (operation === "info") {
    if (mode === "existing" || (fs.existsSync(running) && process.env.DOCKER_HOST === socket)) console.log("x86_64");
    else process.exitCode = 1;
  } else if (operation === "image") {
    console.log(JSON.stringify([{
      Id: "sha256:" + "b".repeat(64), Architecture: "amd64",
      Config: {Labels: {"org.opencontainers.image.revision": sha}},
    }]));
  } else if (operation === "save") {
    process.stdout.write("test image archive");
  } else if (operation === "build") {
    if (mode === "build-error" || mode === "cleanup-error") {
      console.error("simulated Docker build error");
      process.exitCode = 23;
    }
  } else process.exitCode = 83;
} else {
  process.exitCode = 84;
}
`);
    for (const name of ["git", "docker", "colima"]) {
      writeFileSync(
        path.join(bin, name),
        `#!/bin/sh\nexec "$COLIMA_TEST_NODE" "$COLIMA_TEST_COMMAND" ${name} "$@"\n`,
        { mode: 0o700 },
      );
    }
    const start = (cwd = root) => {
      const child = spawn(process.execPath, [helper, "prepare"], {
        cwd,
        env: {
          ...process.env,
          PATH: `${bin}${path.delimiter}${process.env.PATH}`,
          COLIMA_PROFILE: "colima-build-profile",
          DOCKER_CONFIG: path.join(root, "user-docker-config"),
          DOCKER_CONTEXT: "desktop-linux",
          DOCKER_HOST: "ssh://example.invalid",
          COLIMA_TEST_MODE: mode,
          COLIMA_TEST_ROOT: root,
          COLIMA_TEST_NODE: process.execPath,
          COLIMA_TEST_COMMAND: commandFile,
        },
        stdio: ["ignore", "pipe", "pipe"],
      });
      let output = "";
      let errors = "";
      child.stdout.on("data", (chunk: Buffer) => { output += chunk.toString(); });
      child.stderr.on("data", (chunk: Buffer) => { errors += chunk.toString(); });
      const result = new Promise<{ code: number | null; output: string; errors: string }>((resolve, reject) => {
        child.once("error", reject);
        child.once("close", (code) => resolve({ code, output, errors }));
      });
      return { child, result };
    };
    return {
      start,
      startCompeting: () => start(secondWorktree),
      trace: () => readFileSync(tracePath, "utf8").trim().split("\n"),
      running: () => existsSync(path.join(root, "colima-running")),
      finishStart: () => writeFileSync(path.join(root, "finish-start"), ""),
    };
  };

  it("stops Colima started by the helper after saving the image", async () => {
    const run = fixture();
    const result = await run.start().result;
    expect(result.code, result.errors).toBe(0);
    const { archivePath, manifestPath } = JSON.parse(result.output);
    expect(existsSync(archivePath)).toBe(true);
    expect(existsSync(manifestPath)).toBe(true);
    expect(run.trace().slice(-4)).toEqual(["docker image", "docker save", "colima stop", "colima list"]);
    expect(run.running()).toBe(false);
  });

  it("keeps Docker that was already available", async () => {
    const run = fixture("existing");
    const result = await run.start().result;
    expect(result.code, result.errors).toBe(0);
    expect(run.trace()).toEqual(["docker info", "docker build", "docker image", "docker save"]);
  });

  it("can prepare an archive with a Colima profile that has never been created", async () => {
    const run = fixture("first-start");
    const result = await run.start().result;
    expect(result.code, result.errors).toBe(0);
    expect(run.trace().slice(-2)).toEqual(["colima stop", "colima list"]);
  });

  it("leaves an already running Colima alone even when Docker is unavailable", async () => {
    const run = fixture("existing-unreachable");
    const result = await run.start().result;
    expect(result.code).toBe(1);
    expect(run.trace()).toEqual(["docker info", "colima list"]);
  });

  it.each(["concurrent-start", "concurrent-lima-start", "concurrent-limactl-start"])("does not claim a Colima instance in %s", async (mode) => {
    const run = fixture(mode);
    const result = await run.start().result;
    expect(result.code).toBe(1);
    expect(result.errors).toMatch(/started by another process/);
    expect(run.trace()).toContain("colima start");
    expect(run.trace()).not.toContain("colima stop");
    expect(run.trace()).not.toContain("docker build");
    expect(run.running()).toBe(true);
  });

  it("does not stop a profile when startup failed before any VM start", async () => {
    const run = fixture("startup-refused");
    const result = await run.start().result;
    expect(result.code).toBe(1);
    expect(result.errors).toMatch(/profile status: Running; startup ownership unconfirmed/);
    expect(run.trace()).not.toContain("colima stop");
  });

  it("fails when Colima reports success from stop but the profile is still running", async () => {
    const run = fixture("cleanup-incomplete");
    const result = await run.start().result;
    expect(result.code).toBe(1);
    expect(result.output).toBe("");
    expect(result.errors).toMatch(/Colima did not stop/);
    expect(run.trace().slice(-2)).toEqual(["colima stop", "colima list"]);
  });

  it.each([
    ["startup-error", /colima start/i],
    ["degraded-start", /colima start/i],
    ["build-error", /docker build/i],
    ["cleanup-error", /docker build/i],
  ] as const)("attempts cleanup after %s and reports the original error", async (mode, expected) => {
    const run = fixture(mode);
    const result = await run.start().result;
    expect(result.code).toBe(1);
    expect(result.errors).toMatch(expected);
    expect(run.trace()).toContain("colima stop");
    expect(run.trace().at(-1)).toBe("colima list");
    if (mode === "cleanup-error") expect(result.errors).toMatch(/simulated Colima stop error/);
    else expect(run.running()).toBe(false);
  });

  it.each([
    ["SIGINT", "build", 130],
    ["SIGTERM", "save", 143],
  ] as const)("stops Colima after %s ends docker %s", async (signal, operation, code) => {
    const run = fixture(`cancel-${operation}`);
    const active = run.start();
    try {
      await vi.waitFor(() => expect(run.trace()).toContain(`docker ${operation} ready`), { timeout: 5000 });
      if (operation === "build") {
        const competing = await run.startCompeting().result;
        expect(competing.code).toBe(1);
        expect(competing.errors).toMatch(/lifecycle is busy/i);
        expect(run.trace()).not.toContain("colima stop");
      }
    } finally {
      active.child.kill(signal);
      await active.result;
    }
    expect((await active.result).code).toBe(code);
    expect(run.trace().slice(-3)).toEqual([`docker ${operation} cancelled`, "colima stop", "colima list"]);
    expect(run.running()).toBe(false);
  });

  it("stops Colima after it finishes starting when prepare was cancelled during startup", async () => {
    const run = fixture("cancel-start");
    const active = run.start();
    try {
      await vi.waitFor(() => expect(run.trace()).toContain("colima start ready"), { timeout: 5000 });
    } finally {
      active.child.kill("SIGINT");
      run.finishStart();
      await active.result;
    }
    expect((await active.result).code).toBe(130);
    expect(run.trace().slice(-3)).toEqual(["colima start completed", "colima stop", "colima list"]);
    expect(run.trace()).not.toContain("docker build");
    expect(run.running()).toBe(false);
  });
});

describe("gantt local deploy skill contract", () => {
  const skill = readFileSync(new URL("../SKILL.md", import.meta.url), "utf8");
  const agents = readFileSync(new URL("../../../../AGENTS.md", import.meta.url), "utf8");
  const deployDoc = readFileSync(new URL("../../../../DEPLOY.md", import.meta.url), "utf8");
  const codeRules = readFileSync(new URL("../../../../.memory-bank/code-rules.md", import.meta.url), "utf8");
  const evalSpec = readFileSync(
    new URL("../../../../.memory-bank/eval-specs/gantt-local-deploy-skill.md", import.meta.url),
    "utf8",
  );

  it("routes ordinary deploy requests to local build without another build-source approval", () => {
    expect(skill).toMatch(/Любой запрос на деплой[\s\S]*«сделай деплой» без слова «локально»/i);
    for (const source of [agents, codeRules]) {
      expect(source).toMatch(/deploy request[\s\S]*\$gantt-local-deploy[\s\S]*by default/i);
      expect(source).toMatch(/do not query GitHub Actions\/Artifacts or ask the owner to choose local build/i);
      expect(source).not.toMatch(/ordinary mode (uses|resolves)/i);
    }
    expect(evalSpec).toContain("12. `сделай деплой`");
    expect(skill).toContain("Простое упоминание деплоя или вопрос о нём не разрешает rollout");
  });

  it("treats a deploy request as one-run rollout authorization without owner token echo", () => {
    expect(skill).toMatch(/разовым разрешением[\s\S]*local build -> verify -> sealed prepare -> rollout -> authoritative read-back/i);
    expect(skill).toMatch(/Не проси владельца копировать или повторно присылать `deploy-local:/i);
    expect(agents).toMatch(/does not ask the owner to echo it/i);
    expect(deployDoc).toMatch(/без owner echo/i);
    expect(deployDoc).not.toMatch(/После owner confirmation/i);
    expect(evalSpec).toMatch(/0 owner token-echo pauses/i);
    expect(skill).not.toMatch(/Перед первой записью на сервер покажи владельцу точный токен/i);
  });

  it("keeps pending migrations and drift outside automatic authorization", () => {
    expect(skill).toMatch(/Останавливайся для ответа владельца только перед pending production migration либо при ошибке\/drift/i);
    expect(skill).toMatch(/разрешение не включает migration, rollback, retention, cleanup/i);
    expect(evalSpec).toMatch(/Pending migrations останавливают flow[\s\S]*отдельным решением владельца/i);
  });
});
