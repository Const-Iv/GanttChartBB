import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  assertPreviewAuthentication,
  buildPreviewRuntimeEnv,
  ensurePreviewDefaults,
  ensurePreviewServerSession,
  normalizePreviewMode,
  selectTaskScopedPreviewPorts,
} from "./worktree-preview-utils.mjs";

vi.mock("node:child_process", async (importOriginal) => ({
  ...await importOriginal<typeof import("node:child_process")>(),
  spawn: vi.fn(),
  spawnSync: vi.fn(),
}));

const fixtureRoots: string[] = [];
beforeEach(() => {
  // External preview overrides must not replace the test's synthetic auth fixtures.
  vi.stubEnv("GANTTBB_LOCAL_AUTH_ENV_FILE", undefined);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.mocked(spawn).mockReset();
  vi.mocked(spawnSync).mockReset();
  for (const root of fixtureRoots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

const authFixture = () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "gantt-preview-auth-"));
  fixtureRoots.push(root);
  const authPath = path.join(root, "auth.env");
  fs.writeFileSync(authPath, [
    "AUTH_ENABLED=1",
    `AUTH_USERS_JSON='[{"username":"test-owner","passwordHash":"fixture-hash"}]'`,
    "AUTH_SESSION_SECRET='test-only-secret-longer-than-thirty-two-bytes'",
  ].join("\n"), { mode: 0o600 });
  return { root, authPath };
};

const lifecycleFixture = (onSpawn?: () => void) => {
  vi.stubEnv("GANTTBB_LOCAL_AUTH_ENV_FILE", undefined);
  const { root, authPath } = authFixture();
  const previewDir = path.join(root, "codex-task-pipeline", "preview");
  fs.mkdirSync(previewDir, { recursive: true });
  fs.writeFileSync(path.join(previewDir, "local-auth.json"), JSON.stringify({ authEnvPath: authPath }));
  vi.spyOn(process, "kill").mockReturnValue(true);
  const probeResult = { pid: 0, output: [], stdout: Buffer.from(""), stderr: Buffer.from(""), status: 0, signal: null };
  vi.mocked(spawnSync).mockImplementation((command, args) => command === "ps"
    ? { ...probeResult, stdout: Buffer.from(`${args?.[1]} ${process.execPath} ${path.join(root, "scripts", "qa-dev-server.mjs")}\n`) }
    : probeResult);
  vi.mocked(spawn).mockImplementation((_command, _args, options) => {
    expect(options?.env?.AUTH_ENABLED).toBe("1");
    fs.writeFileSync(path.join(previewDir, "codex%2Ffixture-dev-all.log"),
      "Local: http://127.0.0.1:3187\nBackend listening on http://127.0.0.1:4187\n");
    onSpawn?.();
    return { pid: 987654, unref: () => {} } as ChildProcess;
  });
  const state = {
    branch: "codex/fixture", previewPid: 111111, previewManagedByTask: true,
    previewLogPath: "previous.log", previewFrontendPort: 3187, previewBackendPort: 4187,
    previewAuthFingerprint: "other-auth-config",
  };
  const run = () => ensurePreviewServerSession({ repoRoot: root, commonDir: root, state, previewMode: "auto" });
  const remember = (runtime: ReturnType<typeof run>) => {
    state.previewPid = runtime.pid;
    state.previewLogPath = runtime.logPath;
    state.previewManagedByTask = runtime.managedByTask;
  };
  return { root, authPath, state, run, remember, probeResult };
};

describe("worktree-preview-utils helpers", () => {
  it("requires auth configuration rather than silently launching without login", () => {
    const { root } = authFixture();
    expect(() => buildPreviewRuntimeEnv({
      repoRoot: root, commonDir: root, frontendPort: 3187, parentEnv: {},
    })).toThrow(/Authenticated preview requires/);
  });

  it("loads shared private credentials across worktrees and overrides inherited auth-off", () => {
    const { root, authPath } = authFixture();
    const configPath = path.join(root, "codex-task-pipeline", "preview", "local-auth.json");
    fs.mkdirSync(path.dirname(configPath), { recursive: true });
    fs.writeFileSync(configPath, JSON.stringify({ authEnvPath: authPath }));
    const env = buildPreviewRuntimeEnv({
      repoRoot: path.join(root, "other-worktree"), commonDir: root, frontendPort: 3187,
      parentEnv: { AUTH_ENABLED: "0" },
    });
    expect(env.AUTH_ENABLED).toBe("1");
    expect(env.FRONTEND_ORIGIN).toBe("http://127.0.0.1:3187");
    expect(Buffer.from(env.TIME_DOCTOR_CREDENTIALS_KEY_BASE64, "base64")).toHaveLength(32);
  });

  it("prefers an explicit private file and rejects insecure file permissions", () => {
    const { root, authPath } = authFixture();
    const options = { repoRoot: root, commonDir: root, frontendPort: 3187,
      parentEnv: { GANTTBB_LOCAL_AUTH_ENV_FILE: authPath } };
    expect(buildPreviewRuntimeEnv(options).AUTH_ENABLED).toBe("1");
    if (process.platform !== "win32") {
      fs.chmodSync(authPath, 0o644);
      expect(() => buildPreviewRuntimeEnv(options)).toThrow(/private/);
    }
  });

  it("rejects reuse of a preview that allows anonymous sessions", () => {
    expect(() => assertPreviewAuthentication(4187, () => false)).toThrow(/HTTP 401/);
    expect(() => assertPreviewAuthentication(4187, () => true)).not.toThrow();
  });

  it("restarts an owned preview with unknown auth provenance, then reuses the matching config", () => {
    const fixture = lifecycleFixture();
    const runtime = fixture.run();
    expect(runtime.reused).toBe(false);
    expect(process.kill).toHaveBeenCalledWith(-111111, "SIGTERM");
    expect(fixture.state.previewAuthFingerprint).toMatch(/^[a-f0-9]{64}$/);
    fixture.remember(runtime);
    vi.mocked(spawn).mockClear();
    expect(fixture.run().reused).toBe(true);
    expect(spawn).not.toHaveBeenCalled();
  });

  it("replaces an owned preview that stopped enforcing authentication", () => {
    const fixture = lifecycleFixture();
    fixture.remember(fixture.run());
    vi.mocked(spawn).mockClear();
    vi.mocked(spawnSync).mockReturnValueOnce({ ...fixture.probeResult, status: 1 });
    expect(fixture.run().reused).toBe(false);
    expect(process.kill).toHaveBeenCalledWith(-987654, "SIGTERM");
    expect(spawn).toHaveBeenCalledOnce();
  });

  it("does not stop a running preview when its private config is missing", () => {
    const fixture = lifecycleFixture();
    fs.unlinkSync(fixture.authPath);
    expect(() => fixture.run()).toThrow();
    expect(process.kill).not.toHaveBeenCalled();
    expect(spawn).not.toHaveBeenCalled();
  });

  it("does not signal a foreign process that reused a recorded preview PID", () => {
    const fixture = lifecycleFixture();
    vi.mocked(spawnSync).mockReturnValue({ ...fixture.probeResult,
      stdout: Buffer.from("111111 /usr/bin/unrelated-service\n") });
    expect(() => fixture.run()).toThrow(/ownership is unverified/);
    expect(process.kill).not.toHaveBeenCalledWith(-111111, "SIGTERM");
    expect(spawn).not.toHaveBeenCalled();
  });

  it("launches with the validated snapshot even if the source file disappears after preflight", () => {
    let authPath = "";
    const fixture = lifecycleFixture(() => fs.unlinkSync(authPath));
    authPath = fixture.authPath;
    expect(fixture.run().reused).toBe(false);
    expect(fs.existsSync(authPath)).toBe(false);
    expect(spawn).toHaveBeenCalledOnce();
  });
  it("normalizes preview mode with fallback", () => {
    expect(normalizePreviewMode(null, "auto")).toBe("auto");
    expect(normalizePreviewMode("reuse", "auto")).toBe("auto");
    expect(normalizePreviewMode("ask", "auto")).toBe("auto");
    expect(normalizePreviewMode("RESTART", "ask")).toBe("restart");
  });

  it("throws on unsupported preview mode", () => {
    expect(() => normalizePreviewMode("invalid", "ask")).toThrow(
      /Unsupported preview mode/i,
    );
  });

  it("fills preview managed flag default", () => {
    const state = ensurePreviewDefaults({
      previewPid: 12345,
      previewLogPath: "/tmp/preview.log",
    });
    expect(state.previewManagedByTask).toBe(true);
    expect(state.previewFrontendPort).toBeNull();
    expect(state.previewBackendPort).toBeNull();
    expect(state.previewDistDir).toBeNull();
  });

  it("allocates deterministic task-scoped preview port pairs", () => {
    const first = selectTaskScopedPreviewPorts({
      branch: "codex/preview-task-a",
      reservedPorts: new Set(),
      isPortFree: () => true,
    });
    const repeated = selectTaskScopedPreviewPorts({
      branch: "codex/preview-task-a",
      reservedPorts: new Set(),
      isPortFree: () => true,
    });

    expect(repeated).toEqual(first);
    expect(first.frontendPort).toBeGreaterThanOrEqual(3100);
    expect(first.backendPort - first.frontendPort).toBe(1000);
  });

  it("skips reserved task-scoped preview pairs", () => {
    const preferred = selectTaskScopedPreviewPorts({
      branch: "codex/preview-task-b",
      reservedPorts: new Set(),
      isPortFree: () => true,
    });
    const reservedPorts = new Set([preferred.frontendPort, preferred.backendPort]);

    const fallback = selectTaskScopedPreviewPorts({
      branch: "codex/preview-task-b",
      preferredFrontendPort: preferred.frontendPort,
      preferredBackendPort: preferred.backendPort,
      reservedPorts,
      isPortFree: (port) => !reservedPorts.has(port),
    });

    expect(fallback).not.toEqual(preferred);
  });
});
