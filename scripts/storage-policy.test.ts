import { execFileSync } from "node:child_process";
import { describe, expect, it, vi } from "vitest";
import { applyAutomaticRetention, runStoragePolicyAfterDeploy, runStoragePolicyBeforeDeploy, storagePreflightCommand, STORAGE_MINIMUM_FREE_BYTES } from "./storage-policy.mjs";
import { buildStoragePackage } from "./storage-policy-install.mjs";
import fs from "node:fs";
import crypto from "node:crypto";
import path from "node:path";

describe("server storage policy safety", () => {
  it.each(["unmanaged_or_manifest_drift", "unresolved_failure", "active_operation"])("does not start any deletion while %s exists", (reason) => {
    const apply = vi.fn();
    expect(() => applyAutomaticRetention({ plan: { protectedSet: [{ releaseId: "blocked", reason }], deleteSet: [{ releaseId: "old" }] }, apply })).toThrow(/attention/);
    expect(apply).not.toHaveBeenCalled();
  });
  it("passes executable backup/rotation/low-space/ownership guards", () => {
    execFileSync("python3", ["-m", "unittest", "discover", "-s", "scripts/storage-policy", "-p", "test_*.py", "-v"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  });

  it("binds the deployment preflight to the exact approved profile and backup", () => {
    const runRemote = vi.fn(() => ({ status: 0 }));
    runStoragePolicyBeforeDeploy({ runRemote });
    expect(runRemote).toHaveBeenCalledWith({ remoteCommand: "sudo -n /usr/local/sbin/bb-storage-policy preflight --app gantt --backup", mutating: true });
    expect(STORAGE_MINIMUM_FREE_BYTES).toBe(10_000_000_000);
    expect(() => storagePreflightCommand("gantt; rm -rf /")).toThrow();
  });

  it("reports maintenance failure without rolling back a verified application", () => {
    const logger = vi.fn();
    expect(runStoragePolicyAfterDeploy({ runRemote: () => ({ status: 1 }), logger })).toEqual({ status: 1 });
    expect(logger).toHaveBeenCalledWith(expect.stringContaining("Откат рабочего приложения не выполняется"));
  });

  it("does not turn lost maintenance transport into application deployment failure", () => {
    const logger = vi.fn();
    expect(runStoragePolicyAfterDeploy({ runRemote: () => { throw new Error("transport"); }, logger })).toEqual({ status: 1 });
    expect(logger).toHaveBeenCalledOnce();
  });

  it("ships the actual canonical retention implementation in a sealed package", () => {
    const artifact = buildStoragePackage(process.cwd());
    try {
      for (const [relative, expected] of Object.entries(artifact.manifest.files)) {
        const packaged = fs.readFileSync(path.join(artifact.payload, relative));
        expect(crypto.createHash("sha256").update(packaged).digest("hex")).toBe(expected);
        if (relative.startsWith("lib/")) expect(packaged.equals(fs.readFileSync(path.join("scripts", path.basename(relative))))).toBe(true);
      }
      expect(Object.keys(artifact.manifest.files)).toContain("bb-storage-backup.timer");
      expect(Object.keys(artifact.manifest.files)).toContain("bb-storage-versions.service");
    } finally {
      fs.rmSync(path.dirname(artifact.archive), { recursive: true });
    }
  });
});
