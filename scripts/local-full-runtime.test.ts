import { describe, expect, it } from "vitest";

import {
  buildLocalFullDistKey,
  buildLocalFullRuntimeEnv,
  parseEnvFileContent,
  resolveLocalFullRuntimePorts,
} from "./local-full-runtime.mjs";

describe("local full runtime", () => {
  it("parses generated auth env without shell evaluation", () => {
    const parsed = parseEnvFileContent([
      "AUTH_ENABLED=1",
      "AUTH_USERS_JSON='[{\"username\":\"owner\",\"passwordHash\":\"hash\"}]'",
      "AUTH_SESSION_SECRET='session-secret-that-is-long-enough'",
      "",
    ].join("\n"));

    expect(parsed).toEqual({
      AUTH_ENABLED: "1",
      AUTH_USERS_JSON: '[{"username":"owner","passwordHash":"hash"}]',
      AUTH_SESSION_SECRET: "session-secret-that-is-long-enough",
    });
  });

  it("rejects unsupported env keys instead of sourcing arbitrary shell content", () => {
    expect(() => parseEnvFileContent("PATH=/tmp/unsafe\n")).toThrow(/Unsupported auth env key/);
    expect(() => parseEnvFileContent("AUTH_ENABLED=$(touch /tmp/unsafe)\n")).toThrow(/plain value/);
  });

  it("builds an auth-on loopback runtime with a stable separated Time Doctor key", () => {
    const authEnv = {
      AUTH_ENABLED: "1",
      AUTH_USERS_JSON: '[{"username":"owner","passwordHash":"hash"}]',
      AUTH_SESSION_SECRET: "session-secret-that-is-long-enough",
    };

    const first = buildLocalFullRuntimeEnv({
      authEnv,
      frontendOrigin: "http://127.0.0.1:3115",
      parentEnv: { SAFE_PARENT_VALUE: "kept" },
    });
    const second = buildLocalFullRuntimeEnv({
      authEnv,
      frontendOrigin: "http://127.0.0.1:3115",
      parentEnv: {},
    });

    expect(first.AUTH_ENABLED).toBe("1");
    expect(first.FRONTEND_ORIGIN).toBe("http://127.0.0.1:3115");
    expect(first.SAFE_PARENT_VALUE).toBe("kept");
    expect(first.TIME_DOCTOR_CREDENTIALS_KEY_BASE64).toBe(second.TIME_DOCTOR_CREDENTIALS_KEY_BASE64);
    expect(Buffer.from(first.TIME_DOCTOR_CREDENTIALS_KEY_BASE64, "base64")).toHaveLength(32);
    expect(first.TIME_DOCTOR_CREDENTIALS_KEY_BASE64).not.toContain(authEnv.AUTH_SESSION_SECRET);
  });

  it("preserves an explicitly provisioned Time Doctor key", () => {
    const explicitKey = Buffer.alloc(32, 7).toString("base64");
    const env = buildLocalFullRuntimeEnv({
      authEnv: {
        AUTH_ENABLED: "1",
        AUTH_USERS_JSON: '[{"username":"owner","passwordHash":"hash"}]',
        AUTH_SESSION_SECRET: "session-secret-that-is-long-enough",
        TIME_DOCTOR_CREDENTIALS_KEY_BASE64: explicitKey,
      },
      frontendOrigin: "http://127.0.0.1:3115",
      parentEnv: {},
    });

    expect(env.TIME_DOCTOR_CREDENTIALS_KEY_BASE64).toBe(explicitKey);
  });

  it("uses an explicit port pair or allocates a free task-scoped pair", () => {
    expect(resolveLocalFullRuntimePorts({
      branch: "codex/example",
      frontendPort: 3201,
      backendPort: 4201,
    })).toEqual({ frontendPort: 3201, backendPort: 4201 });

    expect(resolveLocalFullRuntimePorts({
      branch: "codex/example",
      selectPorts: () => ({ frontendPort: 3199, backendPort: 4199 }),
    })).toEqual({ frontendPort: 3199, backendPort: 4199 });

    expect(() => resolveLocalFullRuntimePorts({
      branch: "codex/example",
      frontendPort: 3201,
    })).toThrow(/both frontend and backend ports/);
  });

  it("uses one stable worktree-local Next dist key", () => {
    expect(buildLocalFullDistKey()).toBe("local-full");
  });
});
