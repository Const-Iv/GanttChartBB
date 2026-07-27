import { describe, expect, it } from "vitest";
import {
  assertScopedHealthDelta,
  evaluateScopedHealthDelta,
  resolveOwnedCapabilities,
} from "./scoped-health-delta.mjs";

const issue = (id: string, capability: string, fingerprint = `${id}:exit-1`) => ({
  id,
  capability,
  severity: "critical",
  location: id,
  fingerprint,
});

const snapshot = (criticalIssues: ReturnType<typeof issue>[]) => ({
  version: 1,
  capturedAt: "2026-07-27T20:00:00.000Z",
  checks: [],
  criticalIssues,
});

describe("scoped health delta", () => {
  it("maps selected deploy steps to an exact owned scope", () => {
    expect(resolveOwnedCapabilities({ fromStep: 1, toStep: 1 })).toEqual(["backend"]);
    expect(resolveOwnedCapabilities({ fromStep: 2, toStep: 2 })).toEqual(["frontend"]);
    expect(resolveOwnedCapabilities({ fromStep: 1, toStep: 2 })).toEqual(["backend", "frontend"]);
  });

  it("passes after owned critical issues disappear and preserves exact outside residuals", () => {
    const frontendGap = issue("frontend.health", "frontend");
    const delta = evaluateScopedHealthDelta({
      baseline: snapshot([issue("backend.health", "backend"), frontendGap]),
      after: snapshot([frontendGap]),
      ownedCapabilities: ["backend"],
    });
    expect(delta.status).toBe("passed");
    expect(delta.resolvedOwned.map((entry: ReturnType<typeof issue>) => entry.id)).toEqual(["backend.health"]);
    expect(delta.residualGaps).toEqual([frontendGap]);
    expect(() => assertScopedHealthDelta(delta)).not.toThrow();
  });

  it("fails when an owned issue remains", () => {
    const backendGap = issue("backend.health", "backend");
    const delta = evaluateScopedHealthDelta({
      baseline: snapshot([backendGap]),
      after: snapshot([backendGap]),
      ownedCapabilities: ["backend"],
    });
    expect(delta.status).toBe("failed");
    expect(() => assertScopedHealthDelta(delta)).toThrow(/owned issue remains/);
  });

  it("fails on every new critical issue, including outside scope", () => {
    const delta = evaluateScopedHealthDelta({
      baseline: snapshot([]),
      after: snapshot([issue("frontend.health", "frontend")]),
      ownedCapabilities: ["backend"],
    });
    expect(delta.status).toBe("failed");
    expect(delta.newCritical.map((entry: ReturnType<typeof issue>) => entry.id)).toEqual(["frontend.health"]);
  });

  it("fails when an outside-scope baseline issue changes fingerprint", () => {
    const delta = evaluateScopedHealthDelta({
      baseline: snapshot([issue("frontend.health", "frontend", "before")]),
      after: snapshot([issue("frontend.health", "frontend", "after")]),
      ownedCapabilities: ["backend"],
    });
    expect(delta.status).toBe("failed");
    expect(delta.changedOutsideScope).toHaveLength(1);
  });
});
