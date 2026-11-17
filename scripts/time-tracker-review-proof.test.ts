import { describe, expect, it } from "vitest";
import reviewCore from "../backend/src/timeTrackerReviewProof";

describe("Time Tracker shared review proof frontend entry", () => {
  const report = { source: "time-tracker", companyId: "company", companyTimezone: "UTC", projectId: "project", projectName: "Project", from: "2026-11-10", to: "2026-11-10", countedSeconds: 0, complete: true, rows: [] };
  const state = { tasksData: [], resources: [], groups: [], assignments: [], administrativeWorkloadFacts: [] };
  const build = () => reviewCore.buildTimeTrackerReviewProof({ report, beforeState: state, afterState: structuredClone(state), includedSourceRowIds: [], cellDecisions: [], taskDecisions: [] });

  it("supports the same CommonJS default import used by the frontend and leaves inputs unchanged", () => {
    const snapshot = structuredClone(state);
    const result = build();
    expect(result).toMatchObject({ deltaHours: 0, deltaAmount: 0, changed: false, rowReceipts: [], receiptSummary: { sourceSeconds: 0, deltaSeconds: 0, foreignDeltaHours: 0, timeTrackerReview: { version: 1 } } });
    expect(state).toEqual(snapshot);
  });

  it("rejects incomplete or unmatched report control totals at the shared boundary", () => {
    for (const invalidReport of [{ ...report, complete: false }, { ...report, countedSeconds: 1 }]) {
      expect(() => reviewCore.buildTimeTrackerReviewProof({ report: invalidReport, beforeState: state, afterState: state, includedSourceRowIds: [], cellDecisions: [], taskDecisions: [] })).toThrow();
    }
  });
});
