import { describe, expect, it } from "vitest";

import { resolveTrustedProjectProgress } from "@/lib/progress/trustedProjectProgress";
import type { PmKpiResponse } from "@/lib/types";

const createResponse = ({
  available = true,
  projectRevision = 7,
  fact = 42.5,
}: {
  available?: boolean;
  projectRevision?: number;
  fact?: number | null;
} = {}) => ({
  available,
  scope: { scopeKind: "project", scopeKey: "project" },
  revision: { projectRevision, viewRevision: 3 },
  metrics: {
    formulaVersion: "pm-kpi/v3",
    progress: {
      fact,
      attributionMethod: "completion_events",
      historicalFactAvailable: fact !== null,
    },
  },
  sources: {
    projectPlan: {
      baselineId: "baseline-1",
      scopeHash: "scope-hash-1",
      formulaVersion: "pm-kpi/v1",
    },
  },
}) as unknown as PmKpiResponse;

describe("resolveTrustedProjectProgress", () => {
  it("returns the earned progress only for the current business revision", () => {
    expect(resolveTrustedProjectProgress(createResponse(), 7)).toEqual({
      available: true,
      progressPercent: 42.5,
    });
  });

  it("fails closed for a missing baseline, missing history or stale revision", () => {
    expect(resolveTrustedProjectProgress(createResponse({ available: false }), 7)).toEqual({
      available: false,
      progressPercent: null,
    });
    expect(resolveTrustedProjectProgress(createResponse({ fact: null }), 7)).toEqual({
      available: false,
      progressPercent: null,
    });
    expect(resolveTrustedProjectProgress(createResponse({ projectRevision: 6 }), 7)).toEqual({
      available: false,
      progressPercent: null,
    });
  });

  it("rejects a response with the wrong scope, formula or source provenance", () => {
    const wrongScope = createResponse() as Extract<PmKpiResponse, { available: true }>;
    wrongScope.scope.scopeKind = "week";
    expect(resolveTrustedProjectProgress(wrongScope, 7).available).toBe(false);

    const wrongFormula = createResponse() as Extract<PmKpiResponse, { available: true }>;
    wrongFormula.metrics.formulaVersion = "pm-kpi/v2";
    expect(resolveTrustedProjectProgress(wrongFormula, 7).available).toBe(false);

    const missingHash = createResponse() as Extract<PmKpiResponse, { available: true }>;
    missingHash.sources.projectPlan.scopeHash = null;
    expect(resolveTrustedProjectProgress(missingHash, 7).available).toBe(false);
  });
});
