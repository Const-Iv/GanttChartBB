import { describe, expect, it } from "vitest";

import { resolveProjectDataFreshness } from "@/lib/calculation/projectDataFreshness";

describe("projectDataFreshness", () => {
  it("fails closed when the server business revision is stale", () => {
    expect(resolveProjectDataFreshness({
      workspaceSaveStatus: "conflict",
      calculationStatus: "fresh",
      metricEnvelopeFresh: true,
      progressAvailable: true,
    })).toEqual({
      status: "stale-server",
      serverRevisionFresh: false,
      calculationFresh: true,
      kpiFresh: false,
      progressFresh: false,
      canRecalculate: false,
      label: "Данные устарели",
    });
  });

  it("requires a fresh calculation envelope and available progress source", () => {
    expect(resolveProjectDataFreshness({
      workspaceSaveStatus: "saved",
      calculationStatus: "fresh",
      metricEnvelopeFresh: false,
      progressAvailable: true,
    }).kpiFresh).toBe(false);

    expect(resolveProjectDataFreshness({
      workspaceSaveStatus: "saved",
      calculationStatus: "fresh",
      metricEnvelopeFresh: true,
      progressAvailable: false,
    })).toMatchObject({
      status: "missing-source",
      kpiFresh: true,
      progressFresh: false,
      canRecalculate: true,
      label: "Нет плановых часов для расчёта выполнения",
    });
  });

  it("fails closed when a KPI response belongs to another business revision", () => {
    expect(resolveProjectDataFreshness({
      workspaceSaveStatus: "saved",
      calculationStatus: "fresh",
      metricEnvelopeFresh: true,
      progressAvailable: false,
      serverRevisionMatches: false,
    })).toMatchObject({
      status: "stale-server",
      serverRevisionFresh: false,
      kpiFresh: false,
      progressFresh: false,
    });
  });

  it("marks KPI fresh only when server, calculation and trusted source agree", () => {
    expect(resolveProjectDataFreshness({
      workspaceSaveStatus: "dirty",
      calculationStatus: "fresh",
      metricEnvelopeFresh: true,
      progressAvailable: true,
    })).toMatchObject({
      status: "fresh",
      serverRevisionFresh: true,
      calculationFresh: true,
      kpiFresh: true,
      progressFresh: true,
      canRecalculate: true,
    });
  });
});
