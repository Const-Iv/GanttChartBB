import { describe, expect, it } from "vitest";
import { buildAdministrativeFactId, mergeAdministrativeWorkloadFact } from "@/lib/administrativeWorkload";
import type { AdministrativeWorkloadCategory, AdministrativeWorkloadFact } from "@/lib/types";

const importedFact = (
  rowNumber: number,
  seconds: number,
  dateKey = "2026-10-05",
  resourceId = "resource-1",
  category: AdministrativeWorkloadCategory = "daily",
): AdministrativeWorkloadFact => ({
  id: buildAdministrativeFactId(resourceId, dateKey, category),
  resourceId,
  date: new Date(`${dateKey}T00:00:00`),
  category,
  hours: seconds / 3600,
  provenance: [{
    source: "time-doctor", sourceFileName: "td.csv", sourceHash: "seconds-test",
    batchId: "time-doctor:seconds-test", sourceRowId: `seconds-test:row-${rowNumber}`,
    importedAt: "2026-10-14T00:00:00Z", operation: "append", seconds,
  }],
});
const storedSeconds = (facts: AdministrativeWorkloadFact[]) =>
  facts.reduce((total, fact) => total + fact.hours * 3600, 0);

describe("Time Doctor administrative fact seconds", () => {
  it("preserves seconds through sequential merges into one daily fact", () => {
    let facts: AdministrativeWorkloadFact[] = [];
    let expectedSeconds = 0;
    const durations = [1, 12, 128, 251, ...Array.from({ length: 20 }, () => 1)];
    durations.forEach((duration, index) => {
      facts = mergeAdministrativeWorkloadFact(facts, importedFact(index + 2, duration));
      expectedSeconds += duration;
      expect(Math.round(storedSeconds(facts))).toBe(expectedSeconds);
      expect(storedSeconds(facts)).toBeCloseTo(expectedSeconds, 3);
    });
    expect(facts).toHaveLength(1);
    expect(facts[0].provenance?.map(ref => ref.sourceRowId))
      .toEqual(durations.map((_, index) => `seconds-test:row-${index + 2}`));
  });

  it("preserves an exact second total across several employee daily facts", () => {
    const incoming = Array.from({ length: 29 }, (_, index) => importedFact(
      index + 2, 1, `2026-10-${String(5 + index % 9).padStart(2, "0")}`, `resource-${1 + index % 3}`,
    ));
    const facts = incoming.reduce<AdministrativeWorkloadFact[]>(mergeAdministrativeWorkloadFact, []);
    expect(Math.round(storedSeconds(facts))).toBe(29);
    expect(storedSeconds(facts)).toBeCloseTo(29, 3);
    expect(facts.flatMap(fact => fact.provenance ?? [])).toHaveLength(29);
  });

  it("keeps provenance and hours unchanged when the same source rows are imported again", () => {
    const incoming = [importedFact(2, 128), importedFact(3, 251), importedFact(4, 1, "2026-10-06")];
    const first = incoming.reduce<AdministrativeWorkloadFact[]>(mergeAdministrativeWorkloadFact, []);
    const repeated = incoming.reduce<AdministrativeWorkloadFact[]>(mergeAdministrativeWorkloadFact, first);
    expect(repeated).toEqual(first);
    expect(Math.round(storedSeconds(repeated))).toBe(380);
    expect(storedSeconds(repeated)).toBeCloseTo(380, 3);
    expect(repeated.flatMap(fact => fact.provenance ?? []).map(ref => ref.sourceRowId))
      .toEqual(["seconds-test:row-2", "seconds-test:row-3", "seconds-test:row-4"]);
  });

  it("preserves all 26762 seconds in the anonymized MBA administrative rows", () => {
    const rows: Array<[number, string, AdministrativeWorkloadCategory, number]> = [
      [1, "2026-10-05", "daily", 731], [2, "2026-10-05", "daily", 689],
      [3, "2026-10-05", "daily", 789], [4, "2026-10-05", "daily", 1083],
      [5, "2026-10-06", "daily", 9], [5, "2026-10-06", "weekly", 854],
      [1, "2026-10-06", "weekly", 861], [2, "2026-10-06", "weekly", 782],
      [6, "2026-10-06", "weekly", 851], [3, "2026-10-06", "weekly", 661],
      [7, "2026-10-06", "weekly", 843], [4, "2026-10-06", "daily", 3],
      [5, "2026-10-07", "daily", 11], [8, "2026-10-09", "daily", 1103],
      [2, "2026-10-09", "daily", 2167], [3, "2026-10-09", "daily", 2184],
      [4, "2026-10-09", "daily", 1374], [5, "2026-10-12", "daily", 786],
      [1, "2026-10-12", "daily", 500], [2, "2026-10-12", "daily", 757],
      [3, "2026-10-12", "daily", 522], [7, "2026-10-12", "daily", 856],
      [4, "2026-10-12", "daily", 1048], [5, "2026-10-13", "weekly", 1227],
      [1, "2026-10-13", "weekly", 1228], [8, "2026-10-13", "daily", 1262],
      [2, "2026-10-13", "weekly", 531], [6, "2026-10-13", "weekly", 1217],
      [3, "2026-10-13", "weekly", 495], [7, "2026-10-13", "weekly", 1338],
    ];
    const incoming = rows.map(([employee, date, category, duration], index) =>
      importedFact(index + 2, duration, date, `employee-${employee}`, category));
    const facts = incoming.reduce<AdministrativeWorkloadFact[]>(mergeAdministrativeWorkloadFact, []);
    expect(Math.round(storedSeconds(facts))).toBe(26762);
    expect(storedSeconds(facts)).toBeCloseTo(26762, 3);
    expect(facts.flatMap(fact => fact.provenance ?? [])).toHaveLength(30);
    expect(incoming.reduce<AdministrativeWorkloadFact[]>(mergeAdministrativeWorkloadFact, facts)).toEqual(facts);
  });
});
