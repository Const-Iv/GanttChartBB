import { describe, expect, it } from "vitest";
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
