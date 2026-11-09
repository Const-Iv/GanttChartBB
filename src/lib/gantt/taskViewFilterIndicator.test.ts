import { describe, expect, it } from "vitest";
import { getTaskViewFilterIndicator } from "./taskViewFilterIndicator";

const defaults = {
  allGroupIds: ["g1", "g2"], selectedGroupIds: [], groupImplicitAll: true,
  allResourceIds: ["r1", "r2"], selectedResourceIds: [], resourceImplicitAll: true,
  includeUnassigned: false, showCompleted: true, bypassed: false,
};

describe("applied task view filter indicator", () => {
  it.each([
    ["defaults", {}, false],
    ["a group subset", { groupImplicitAll: false, selectedGroupIds: ["g1"] }, true],
    ["an explicitly empty group selection", { groupImplicitAll: false }, true],
    ["all explicit groups", { groupImplicitAll: false, selectedGroupIds: ["g2", "g1"] }, false],
    ["duplicate and stale group ids do not mask a missing group", { groupImplicitAll: false, selectedGroupIds: ["g1", "g1", "stale"] }, true],
    ["stale group ids alongside the full selection", { groupImplicitAll: false, selectedGroupIds: ["g1", "g2", "stale"] }, false],
    ["a resource subset", { resourceImplicitAll: false, selectedResourceIds: ["r1"], includeUnassigned: true }, true],
    ["no resources or unassigned", { resourceImplicitAll: false }, true],
    ["only unassigned", { resourceImplicitAll: false, includeUnassigned: true }, true],
    ["excluding unassigned", { resourceImplicitAll: false, selectedResourceIds: ["r1", "r2"] }, true],
    ["all explicit resources including unassigned", { resourceImplicitAll: false, selectedResourceIds: ["r2", "r1"], includeUnassigned: true }, false],
    ["duplicate resource ids do not mask a missing resource", { resourceImplicitAll: false, selectedResourceIds: ["r1", "r1"], includeUnassigned: true }, true],
    ["no available resources with all unassigned included", { resourceImplicitAll: false, allResourceIds: [], includeUnassigned: true }, false],
    ["hidden completed tasks", { showCompleted: false }, true],
    ["combined restrictions", { showCompleted: false, groupImplicitAll: false, resourceImplicitAll: false }, true],
    ["an empty project with defaults", { allGroupIds: [], allResourceIds: [] }, false],
    ["filters bypassed by planning-data navigation", { bypassed: true, showCompleted: false, groupImplicitAll: false, resourceImplicitAll: false }, false],
  ] as const)("handles %s", (_name, patch, active) => {
    expect(getTaskViewFilterIndicator({ ...defaults, ...patch }) !== "none").toBe(active);
  });

  it.each([
    ["only completed hidden", { showCompleted: false }, "completed"],
    ["completed hidden with explicit full groups", { showCompleted: false, groupImplicitAll: false, selectedGroupIds: ["g1", "g2"] }, "completed"],
    ["completed hidden with explicit full resources", { showCompleted: false, resourceImplicitAll: false, selectedResourceIds: ["r1", "r2"], includeUnassigned: true }, "completed"],
    ["completed hidden in an empty project", { showCompleted: false, allGroupIds: [], allResourceIds: [] }, "completed"],
    ["group selection has priority over hidden completed", { showCompleted: false, groupImplicitAll: false, selectedGroupIds: ["g1"] }, "filtered"],
    ["resource selection has priority over hidden completed", { showCompleted: false, resourceImplicitAll: false, selectedResourceIds: ["r1"], includeUnassigned: true }, "filtered"],
    ["excluding unassigned has priority over hidden completed", { showCompleted: false, resourceImplicitAll: false, selectedResourceIds: ["r1", "r2"] }, "filtered"],
    ["empty selection has priority over hidden completed", { showCompleted: false, groupImplicitAll: false }, "filtered"],
    ["bypass suppresses completed-only indication", { showCompleted: false, bypassed: true }, "none"],
  ] as const)("distinguishes %s", (_name, patch, expected) => {
    expect(getTaskViewFilterIndicator({ ...defaults, ...patch })).toBe(expected);
  });
});
