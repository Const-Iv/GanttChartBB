import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { inspectAccessChange, buildAccessCandidate, writeAccessCandidate } from "./manage-project-access.mjs";
const require = createRequire(import.meta.url);
const { hashPassword } = require("../backend/src/auth");
const view = { kind: "projects", projects: [{ projectId: "project-safe", mode: "view", sections: ["gantt", "timeline"] }] };
describe("operator project access preparation", () => {
  it("adds a complete project observer without widening the existing two-section viewer", async () => {
    const passwordHash = await hashPassword("synthetic-project-reader-password");
    const existing = [{ username: "owner", passwordHash, access: { kind: "full" } }, { username: "kira", passwordHash, access: view }];
    const source = `AUTH_USERS_JSON='${JSON.stringify(existing)}'\nAUTH_SESSION_SECRET='synthetic-existing-secret'\n`;
    const reader = { kind: "projects", projects: [{ projectId: "project-safe", mode: "view", sections: ["gantt", "timeline", "dict", "budget", "planning", "analytics"] }] };
    const preview = inspectAccessChange(source, { accounts: [{ username: "natalia", access: reader }] }, "natalia");
    const candidate = inspectAccessChange(buildAccessCandidate(preview, passwordHash), { accounts: [] });
    expect(candidate.accounts.slice(0, 2)).toEqual(existing);
    expect(candidate.accounts[2].access.projects[0].sections).toHaveLength(6);
    expect(candidate.lines.slice(1)).toEqual(source.split(/(?<=\n)/).slice(1));
  });
  it("preserves existing hashes, secrets and unrelated lines, requiring explicit legacy rights", async () => {
    const passwordHash = await hashPassword("synthetic-test-password");
    const source = `AUTH_ENABLED=1\nAUTH_USERS_JSON='${JSON.stringify([{ username: "owner", passwordHash }])}'\nAUTH_SESSION_SECRET='test-secret-untouched'\nOTHER=unchanged\n`;
    expect(() => inspectAccessChange(source, { accounts: [] })).toThrow(/явное/);
    const policy = { accounts: [{ username: "owner", access: { kind: "full" } }, { username: "viewer", access: view }] };
    const preview = inspectAccessChange(source, policy, "viewer");
    const candidate = buildAccessCandidate(preview, passwordHash);
    expect(candidate).toContain(passwordHash);
    expect(candidate.split("\n").slice(2)).toEqual(source.split("\n").slice(2));
    const next = inspectAccessChange(candidate, { accounts: [] });
    expect(next.accounts.map((row: { access: unknown }) => row.access)).toEqual([{ kind: "full" }, view]);
    expect(inspectAccessChange(source + "# drift\n", policy, "viewer").digest).not.toBe(preview.digest);
    expect(() => inspectAccessChange(source, policy)).toThrow(/неизвестный/);
    expect(() => inspectAccessChange(source, { accounts: [{ username: "owner", access: { kind: "admin" } }] })).toThrow();
    expect(() => inspectAccessChange(source + source, policy)).toThrow(/ровно одна/);
  });
  it("writes only a new ignored file with mode 600, never overwriting or following symlinks", () => {
    const folder = fs.mkdtempSync(path.resolve("tmp/access-command-test-"));
    try {
      const target = path.join(folder, "candidate.env");
      writeAccessCandidate({ output: target, content: "synthetic", sourcePath: path.join(folder, "source.env") });
      expect(fs.statSync(target).mode & 0o777).toBe(0o600);
      expect(() => writeAccessCandidate({ output: target, content: "replacement", sourcePath: "another" })).toThrow();
      expect(fs.readFileSync(target, "utf8")).toBe("synthetic");
      fs.symlinkSync(folder, path.join(folder, "link"));
      expect(() => writeAccessCandidate({ output: path.join(folder, "link/new.env"), content: "synthetic", sourcePath: "another" })).toThrow(/symlink/);
      expect(() => writeAccessCandidate({ output: "tracked-access.env", content: "synthetic", sourcePath: "another" })).toThrow(/gitignored/);
    } finally { fs.rmSync(folder, { recursive: true, force: true }); }
  });
});
