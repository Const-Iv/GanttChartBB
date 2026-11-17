import { describe, expect, it } from "vitest";

import {
  buildHistoryHeavyProjectCalculationFixture,
  buildHistoryHeavyProjectSnapshot,
  HISTORY_HEAVY_PROJECT_COUNTS,
} from "@/lib/perf/historyHeavyProjectFixture";

const DAY_MS = 86_400_000;

describe("history-heavy project performance fixture", () => {
  it("preserves the approved project size and valid acyclic references", () => {
    const fixture = buildHistoryHeavyProjectCalculationFixture();
    const leaves = fixture.tasksData.filter(task => !task.isParent);
    const parents = fixture.tasksData.filter(task => task.isParent);
    const leafIndexById = new Map(leaves.map((task, index) => [task.id, index]));
    const parentById = new Map(parents.map(task => [task.id, task]));
    const resourceIds = new Set(fixture.resources.map(resource => resource.id));
    const groupIds = new Set(fixture.groups.map(group => group.id));

    expect(leaves).toHaveLength(HISTORY_HEAVY_PROJECT_COUNTS.leafTasks);
    expect(parents).toHaveLength(HISTORY_HEAVY_PROJECT_COUNTS.parentTasks);
    expect(new Set(fixture.tasksData.map(task => task.id)).size).toBe(5261);
    expect(fixture.assignments).toHaveLength(HISTORY_HEAVY_PROJECT_COUNTS.assignments);
    expect(fixture.resources).toHaveLength(HISTORY_HEAVY_PROJECT_COUNTS.resources);
    expect(fixture.resourceLoads).toHaveLength(HISTORY_HEAVY_PROJECT_COUNTS.resourceLoads);
    expect(fixture.administrativeWorkloadNorms).toHaveLength(HISTORY_HEAVY_PROJECT_COUNTS.administrativeWorkloadNorms);
    expect(leaves.reduce((sum, task) => sum + task.dependencies.length, 0))
      .toBe(HISTORY_HEAVY_PROJECT_COUNTS.dependencies);
    const childCounts = new Map<string, number>();
    const dependencyDepthById = new Map<string, number>();
    leaves.forEach((task, index) => {
      const parent = parentById.get(task.parentId ?? "");
      expect(parent).toBeDefined();
      expect(task.groupId).toBe(parent?.groupId);
      expect(groupIds.has(task.groupId)).toBe(true);
      childCounts.set(task.parentId!, (childCounts.get(task.parentId!) ?? 0) + 1);
      expect(new Set(task.dependencies.map(dependency => dependency.predecessorId)).size)
        .toBe(task.dependencies.length);
      task.dependencies.forEach(dependency => {
        expect(leafIndexById.get(dependency.predecessorId)).toBeLessThan(index);
      });
      dependencyDepthById.set(task.id, 1 + Math.max(0, ...task.dependencies.map(dependency =>
        dependencyDepthById.get(dependency.predecessorId) ?? 0)));
    });
    expect(Math.max(...dependencyDepthById.values())).toBeLessThanOrEqual(64);
    expect(childCounts.size).toBe(parents.length);
    fixture.assignments.forEach(assignment => {
      const task = leaves[leafIndexById.get(assignment.taskId)!];
      expect(task).toBeDefined();
      expect(task.assignedResources).toContain(assignment.resourceId);
      expect(resourceIds.has(assignment.resourceId)).toBe(true);
    });
    expect(new Set(fixture.assignments.map(assignment => assignment.taskId)).size)
      .toBe(fixture.assignments.length);
  });

  it("has daily capacity histories, changing administrative modes and bounded daily task segments", () => {
    const fixture = buildHistoryHeavyProjectCalculationFixture();
    const start = fixture.projectStartDate.getTime();
    fixture.resources.forEach(resource => {
      const loads = fixture.resourceLoads.filter(load => load.resourceId === resource.id);
      const norms = fixture.administrativeWorkloadNorms.filter(norm => norm.resourceId === resource.id);
      expect(loads.length).toBeGreaterThanOrEqual(295);
      expect(new Set(loads.map(load => load.maxUnits)).size).toBeGreaterThan(1);
      loads.forEach((load, index) => {
        expect(load.effectiveDate).toBeInstanceOf(Date);
        expect(load.effectiveDate.getTime() - start).toBe(index * DAY_MS);
        expect(load.maxUnits).toBeGreaterThan(0);
      });
      expect(norms.length).toBeGreaterThanOrEqual(5);
      expect(new Set(norms.map(norm => norm.mode)).size).toBe(3);
      expect(norms.every(norm => Number.isFinite(norm.effectiveDate.getTime()))).toBe(true);
      expect(fixture.resourceCalendars.find(calendar => calendar.resourceId === resource.id)?.exceptions)
        .toHaveLength(3);
    });
    const leaves = fixture.tasksData.filter(task => !task.isParent);
    const distinctDates = new Set<string>();
    const segmentIds = new Set<string>();
    leaves.forEach(task => {
      distinctDates.add(task.startDate.toISOString());
      expect(task.startDate.getTime()).toBeGreaterThanOrEqual(start);
      expect(task.startDate.getTime() - start).toBeLessThan(365 * DAY_MS);
      expect(task.constraintDate).toEqual(task.startDate);
      expect(task.segments?.length).toBeGreaterThan(0);
      let segmentHours = 0;
      task.segments?.forEach(segment => {
        segmentIds.add(segment.id);
        expect(segment.duration).toBe(1);
        expect(segment.loadHours).toBeGreaterThan(0);
        expect(segment.startDate.getTime()).toBeGreaterThanOrEqual(task.startDate.getTime());
        expect(segment.startDate.getTime() - start).toBeLessThan(365 * DAY_MS);
        expect([0, 6]).not.toContain(segment.startDate.getUTCDay());
        segmentHours += segment.loadHours ?? 0;
      });
      expect(segmentHours).toBe(task.work);
      expect(segmentHours).toBeLessThanOrEqual(2);
    });
    expect(distinctDates.size).toBeGreaterThan(230);
    expect(segmentIds.size).toBe(leaves.reduce((sum, task) => sum + (task.segments?.length ?? 0), 0));
    expect(fixture.assignments.filter(assignment => Object.keys(assignment.actualDaily ?? {}).length > 0).length)
      .toBeGreaterThan(400);
  });

  it("builds deterministic independent snapshots with no shared mutable history or task data", () => {
    const first = buildHistoryHeavyProjectCalculationFixture();
    const second = buildHistoryHeavyProjectCalculationFixture();
    const original = JSON.stringify(second);
    const project = buildHistoryHeavyProjectSnapshot();
    expect(JSON.stringify(first)).toBe(original);
    expect(project.tasksData).toEqual(second.tasksData);
    expect(project.resourceLoads).toEqual(second.resourceLoads);
    expect(project.administrativeWorkloadNorms).toEqual(second.administrativeWorkloadNorms);

    const leaf = first.tasksData.find(task => !task.isParent)!;
    leaf.startDate.setUTCFullYear(2040);
    leaf.dependencies.push({ predecessorId: "changed", type: "SS", lag: 0 });
    leaf.segments![0].loadHours = 99;
    first.resourceLoads[0].effectiveDate.setUTCFullYear(2040);
    first.resourceLoads[0].maxUnits = 0;
    first.administrativeWorkloadNorms[0].capacityPercent = 99;
    first.resourceCalendars[0].workingDays.push(0);
    first.resourceCalendars[0].exceptions[0].startDate.setUTCFullYear(2040);
    first.assignments[0].actualDaily!["changed"] = 99;
    first.resources[0].maxUnits = 0;
    first.planningPolicy.activeBlockLimitPerResource = 99;
    project.tasksData[0].name = "Changed snapshot";

    expect(JSON.stringify(second)).toBe(original);
    expect(JSON.stringify(buildHistoryHeavyProjectCalculationFixture())).toBe(original);
  });
});
