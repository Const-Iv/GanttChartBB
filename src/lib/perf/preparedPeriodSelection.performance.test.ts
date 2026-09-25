import { readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { deserializeSnapshot } from "@/lib/api";
import * as search from "@/lib/period-planning/calculatePeriodPlanScenarioSchedule";
import { materializePreparedPeriodCandidate, preparePeriodCandidateViews } from "@/lib/period-planning/preparedPeriodSelection";

const artifact = process.env.PERIOD_PREPARED_PERF_RECEIPT;
(artifact ? describe : describe.skip)("saved large period presentation", () => {
  it("prepares all views and switches thirty times without search", () => {
    const input = JSON.parse(readFileSync(artifact!, "utf8"));
    const snapshot = deserializeSnapshot(input.snapshot);
    const receipt = input.receipt;
    receipt.checkpoint.periodExplanations = receipt.periodExplanations;
    const candidateId = receipt.selectedByMode.balance;
    const solver = vi.spyOn(search, "calculatePeriodPlanScenarioSchedule").mockImplementation(() => { throw new Error("Unexpected search"); });
    try {
      const materializeStart = performance.now();
      const preview = materializePreparedPeriodCandidate({ snapshot, request: input.request, receipt, candidateId });
      const materializeMs = performance.now() - materializeStart;
      const samples = [];
      for (let sample = 0; sample < 5; sample++) {
        const start = performance.now();
        const views = preparePeriodCandidateViews({ snapshot, request: input.request, preview });
        const prepareMs = performance.now() - start;
        const keys = Object.keys(views);
        expect(keys.length).toBeGreaterThan(1);
        const selections = [];
        for (let index = 0; index < 30; index++) {
          const selectionStart = performance.now();
          const selected = views[keys[index % keys.length]];
          expect(selected.applyAllowed).toBe(true);
          selections.push(performance.now() - selectionStart);
        }
        samples.push({ sample, prepareMs, views: keys.length, selectionP95Ms: selections.sort((a, b) => a - b)[28] });
      }
      expect(solver).not.toHaveBeenCalled();
      const evidence = { artifact, totalTasks: snapshot.tasksData.length, materializeMs, samples };
      writeFileSync(`${artifact}.prepared-${Date.now()}.json`, JSON.stringify(evidence, null, 2), { flag: "wx" });
      console.info(`[period-prepared-perf] ${JSON.stringify(evidence)}`);
    } finally { solver.mockRestore(); }
  }, 120_000);
});
