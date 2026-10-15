import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { deserializeSnapshot } from "@/lib/api";
import * as search from "@/lib/period-planning/calculatePeriodPlanScenarioSchedule";
import { createCandidateNarrativeReader } from "@/lib/period-planning/candidateNarrative";

const artifact = process.env.PERIOD_PREPARED_PERF_RECEIPT;
(artifact ? describe : describe.skip)("saved large candidate narratives", () => {
  it("prepares readable data and switches thirty times without search", () => {
    const input = JSON.parse(readFileSync(artifact!, "utf8"));
    const source = deserializeSnapshot(input.snapshot);
    const solver = vi.spyOn(search, "calculatePeriodPlanScenarioSchedule").mockImplementation(() => { throw new Error("Unexpected search"); });
    try {
      const started = performance.now();
      const reader = createCandidateNarrativeReader(input.receipt, source);
      const candidateIds = Object.keys(input.receipt.periodExplanations.candidates).filter(id =>
        input.receipt.periodExplanations.explanations[input.receipt.periodExplanations.candidates[id]].status === "ready");
      const narratives = candidateIds.map(id => reader.get(id));
      expect(narratives.every(Boolean)).toBe(true);
      expect(narratives.some(item => item!.sourceAvailable)).toBe(true);
      const prepareMs = performance.now() - started;
      const selected = reader.get(input.receipt.selectedByMode.balance)!;
      const detailsStart = performance.now();
      const rows = reader.tasksFor(selected);
      const detailsMs = performance.now() - detailsStart;
      expect(rows).toHaveLength(selected.rows.filter(row => row.change !== "unchanged").length);
      const switchStart = performance.now();
      for (let i = 0; i < 30; i++) expect(reader.get(candidateIds[i % candidateIds.length])).toBe(narratives[i % narratives.length]);
      const switchMs = performance.now() - switchStart;
      expect(solver).not.toHaveBeenCalled();
      expect(prepareMs).toBeLessThan(5000);
      expect(switchMs).toBeLessThan(100);
      expect(detailsMs).toBeLessThan(1500);
      console.info(JSON.stringify({ tasks: source.tasksData.length, candidates: candidateIds.length, prepareMs, detailsMs, changes: rows.length, switchMs }));
    } finally { solver.mockRestore(); }
  }, 30000);
});
