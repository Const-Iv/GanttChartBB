import { describe, expect, it } from "vitest";
import { buildAuthEnvContent, parseArgs, parseUsernamesFileContent } from "./generate-auth-env.mjs";

describe("auth env generator", () => {
  it("parses explicit username and ignored output", () => {
    expect(parseArgs(["--username", "owner", "--username", "planner", "--output", "tmp/auth.env"])).toEqual({
      usernames: ["owner", "planner"],
      usersFile: null,
      output: "tmp/auth.env",
      help: false,
    });
  });

  it("reads one login per line and ignores comments", () => {
    expect(parseUsernamesFileContent("# accounts\nowner\n\nplanner@example.com\n")).toEqual([
      "owner",
      "planner@example.com",
    ]);
  });

  it("builds quoted JSON without embedding the plaintext password", () => {
    const content = buildAuthEnvContent({
      accounts: [
        { username: "owner@example.com", passwordHash: "scrypt:16384:8:1:32:salt:hash" },
        { username: "planner", passwordHash: "scrypt:16384:8:1:32:salt2:hash2" },
      ],
      sessionSecret: "generated-session-secret",
    });
    expect(content).toContain("AUTH_ENABLED=1");
    expect(content).toContain("owner@example.com");
    expect(content).toContain("planner");
    expect(content).toContain("scrypt:16384:8:1:32:salt:hash");
    expect(content).not.toContain("plaintext-password");
  });

  it("rejects shell-sensitive usernames", () => {
    expect(() => buildAuthEnvContent({
      accounts: [{ username: "owner';echo unsafe", passwordHash: "scrypt:hash" }],
      sessionSecret: "secret",
    })).toThrow(/Логин/);
  });

  it("rejects duplicate logins case-insensitively", () => {
    expect(() => buildAuthEnvContent({
      accounts: [
        { username: "Owner", passwordHash: "scrypt:hash-1" },
        { username: "owner", passwordHash: "scrypt:hash-2" },
      ],
      sessionSecret: "secret",
    })).toThrow(/повторяется/);
  });
});
