import { describe, expect, it } from "vitest";
import {
  buildScenarioMethodologyFrontier,
  buildScenarioMethodologyScopeFingerprint,
} from "@/lib/scenarios/methodologyProtocol";
import type { ScenarioLine } from "@/lib/types";

describe("methodologyProtocol", () => {
  const baseLines: ScenarioLine[] = [
    {
      id: "line-design",
      title: "Design",
      taskTypeId: "tt-design",
      units: 3,
      assignments: [{ resourceId: "res-a" }],
      dependencies: [],
      epicId: "epic-a",
      epicName: "Launch",
      epicGroupId: "group-product",
      epicGroupName: "Product",
      epicGroupOrder: 1,
      epicTypeOrder: 1,
    },
    {
      id: "line-build",
      title: "Build",
      taskTypeId: "tt-build",
      units: 2,
      roleId: "role-dev",
      customHoursPerUnit: 5,
      dependencies: [{ predecessorLineId: "line-design", type: "FS", lag: 0 }],
      epicId: "epic-a",
      epicName: "Launch",
      epicGroupId: "group-product",
      epicGroupName: "Product",
      epicGroupOrder: 1,
      epicTypeOrder: 2,
    },
  ];

  it("keeps the structural scope stable when only scenario levers change", () => {
    const baseline = buildScenarioMethodologyScopeFingerprint(baseLines);
    const scenarioOnlyChange = buildScenarioMethodologyScopeFingerprint([
      {
        ...baseLines[0],
        assignments: [{ resourceId: "res-b" }],
        roleId: "role-design",
        earliestStartDate: "2026-02-01",
      },
      {
        ...baseLines[1],
        assignments: [{ resourceId: "res-c" }],
        roleId: null,
        earliestStartDate: "2026-02-03",
      },
    ]);
    const scopeChange = buildScenarioMethodologyScopeFingerprint([
      baseLines[0],
      { ...baseLines[1], units: 3 },
    ]);

    expect(scenarioOnlyChange.hash).toBe(baseline.hash);
    expect(scopeChange.hash).not.toBe(baseline.hash);
    expect(baseline.summary).toMatchObject({
      lineCount: 2,
      totalUnits: 5,
      dependencyCount: 1,
      taskTypeCount: 2,
    });
  });

  it("selects fastest, cheapest and balanced candidates only inside a comparable scope", () => {
    const baselineScopeHash = buildScenarioMethodologyScopeFingerprint(baseLines).hash;
    const otherScopeHash = buildScenarioMethodologyScopeFingerprint([
      baseLines[0],
      { ...baseLines[1], units: 10 },
    ]).hash;

    const frontier = buildScenarioMethodologyFrontier({
      baselineScopeHash,
      candidates: [
        {
          id: "slow",
          label: "Slow",
          scopeHash: baselineScopeHash,
          durationDays: 10,
          totalBudget: 100,
          finishDate: new Date(2026, 0, 15),
        },
        {
          id: "fast",
          label: "Fast",
          scopeHash: baselineScopeHash,
          durationDays: 6,
          totalBudget: 120,
          finishDate: new Date(2026, 0, 11),
        },
        {
          id: "cheap",
          label: "Cheap",
          scopeHash: baselineScopeHash,
          durationDays: 12,
          totalBudget: 70,
          finishDate: new Date(2026, 0, 17),
        },
        {
          id: "balanced",
          label: "Balanced",
          scopeHash: baselineScopeHash,
          durationDays: 8,
          totalBudget: 90,
          finishDate: new Date(2026, 0, 13),
        },
        {
          id: "other-scope",
          label: "Other scope",
          scopeHash: otherScopeHash,
          durationDays: 1,
          totalBudget: 1,
          finishDate: new Date(2026, 0, 6),
        },
      ],
    });

    expect(frontier.rejectedCandidates.map(candidate => candidate.id)).toEqual(["other-scope"]);
    expect(frontier.paretoIds).toEqual(["fast", "cheap", "balanced"]);
    expect(frontier.dominatedIds).toEqual(["slow"]);
    expect(frontier.fastestId).toBe("fast");
    expect(frontier.cheapestId).toBe("cheap");
    expect(frontier.balancedId).toBe("balanced");
    expect(frontier.warnings[0]).toContain("1 candidate");
  });
});
