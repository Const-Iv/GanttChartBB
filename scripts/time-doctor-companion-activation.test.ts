import { describe, expect, it, vi } from "vitest";
import {
  ACTIVE_VERIFIED,
  buildActivationPreview,
  createActivationTransaction,
  DISABLED_UNVERIFIED,
} from "./time-doctor-companion-activation.mjs";

const createFixture = (overrides: Record<string, unknown> = {}) => {
  const writes: unknown[] = [];
  const rollback = vi.fn(async () => undefined);
  const deactivate = vi.fn(async () => undefined);
  const deps = {
    apply: vi.fn(async () => ({ rollback })),
    deactivate,
    canary: vi.fn(async () => ({ status: "passed", url: "http://127.0.0.1:47831/health" })),
    readBack: vi.fn(async () => ({ status: "passed", loaded: true, label: "companion" })),
    readState: vi.fn(async () => null),
    writeState: vi.fn(async (state: unknown) => { writes.push(state); }),
    now: () => "2026-07-27T20:00:00.000Z",
    ...overrides,
  };
  return { transaction: createActivationTransaction(deps), deps, writes, rollback, deactivate };
};

describe("Time Doctor optional capability activation", () => {
  it("shows an exact isolated preview without primary deploy effects", () => {
    expect(buildActivationPreview({
      action: "activate",
      plistPath: "/Library/LaunchAgents/companion.plist",
      scriptPath: "/repo/scripts/companion.mjs",
      canaryUrl: "http://127.0.0.1:47831/health",
    })).toMatchObject({
      currentDefaultStatus: DISABLED_UNVERIFIED,
      ownerConfirmationRequired: true,
      primaryDeployAffected: false,
      canary: "http://127.0.0.1:47831/health",
    });
  });

  it("marks capability active only after canary and authoritative read-back", async () => {
    const fixture = createFixture();
    const result = await fixture.transaction.activate();
    expect(result.status).toBe(ACTIVE_VERIFIED);
    expect(fixture.deps.apply).toHaveBeenCalledTimes(1);
    expect(fixture.deps.canary).toHaveBeenCalledTimes(1);
    expect(fixture.deps.readBack).toHaveBeenCalledTimes(1);
    expect(fixture.writes.at(-1)).toMatchObject({ status: ACTIVE_VERIFIED, phase: "active" });
    expect(fixture.rollback).not.toHaveBeenCalled();
  });

  it("rolls back and returns to disabled_unverified when canary fails", async () => {
    const fixture = createFixture({
      canary: vi.fn(async () => ({ status: "failed" })),
    });
    await expect(fixture.transaction.activate()).rejects.toThrow(/canary failed/);
    expect(fixture.rollback).toHaveBeenCalledTimes(1);
    expect(fixture.writes.at(-1)).toMatchObject({ status: DISABLED_UNVERIFIED, phase: "rollback" });
  });

  it("fails closed when stored active status cannot be read back", async () => {
    const fixture = createFixture({
      readState: vi.fn(async () => ({ status: ACTIVE_VERIFIED })),
      readBack: vi.fn(async () => ({ status: "failed", loaded: false })),
    });
    await expect(fixture.transaction.status()).resolves.toMatchObject({
      status: DISABLED_UNVERIFIED,
      storedStatus: ACTIVE_VERIFIED,
      verified: false,
    });
  });

  it("keeps disabled status after explicit deactivation and read-back", async () => {
    const fixture = createFixture({
      readBack: vi.fn(async () => ({ status: "failed", loaded: false })),
    });
    await expect(fixture.transaction.disable()).resolves.toMatchObject({
      status: DISABLED_UNVERIFIED,
      phase: "disabled",
    });
    expect(fixture.deactivate).toHaveBeenCalledTimes(1);
  });
});

