import { describe, expect, it } from "vitest";

import {
  buildLargeProjectFixture,
  LARGE_PROJECT_ASSIGNMENT_COUNT,
  LARGE_PROJECT_TASK_COUNT,
} from "@/lib/perf/largeProjectFixture";

describe("large project performance fixture", () => {
  it("keeps the browser oracle at the approved 2600/2450 shape", () => {
    const first = buildLargeProjectFixture();
    const second = buildLargeProjectFixture();

    expect(first.tasks).toHaveLength(LARGE_PROJECT_TASK_COUNT);
    expect(first.assignments).toHaveLength(LARGE_PROJECT_ASSIGNMENT_COUNT);
    expect(first.tasks.filter((task) => task.dependencies.length > 0).length).toBeGreaterThan(500);
    expect(first.assignments.every((assignment) =>
      first.tasks.some((task) => task.id === assignment.taskId)
    )).toBe(true);
    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
  });
});
