import { describe, expect, it } from "vitest";
import {
  buildTimeDoctorTaskLifecycleFingerprint,
  resolveTimeDoctorTaskEffect,
} from "@/lib/import/timeDoctorTaskEffect";
import type { Task } from "@/lib/types";

const task = (): Task => ({
  id: "task-1",
  name: "Design",
  startDate: new Date("2026-07-01T00:00:00.000Z"),
  duration: 5,
  dependencies: [],
  status: "todo",
  groupId: "group-1",
  parentId: null,
  isParent: false,
  isMilestone: false,
  isCollapsed: false,
  level: 0,
  order: 0,
  assignedResources: ["resource-1"],
  constraintType: "ASAP",
  progress: 20,
  actualStart: null,
  actualFinish: null,
});

describe("Time Doctor task effect guard", () => {
  it("keeps progress, status and schedule unchanged for hours-only import", () => {
    const current = task();
    const lifecycleCandidate: Task = {
      ...current,
      progress: 85,
      status: "in-progress",
      startDate: new Date("2026-06-25T00:00:00.000Z"),
      duration: 12,
      actualStart: new Date("2026-06-25T00:00:00.000Z"),
    };

    const resolved = resolveTimeDoctorTaskEffect({
      current,
      candidate: lifecycleCandidate,
      mode: "hours-only",
    });

    expect(buildTimeDoctorTaskLifecycleFingerprint(resolved)).toBe(
      buildTimeDoctorTaskLifecycleFingerprint(current),
    );
  });

  it("allows lifecycle changes only for an explicit task-lifecycle effect", () => {
    const current = task();
    const lifecycleCandidate: Task = { ...current, progress: 100, status: "done" };

    const resolved = resolveTimeDoctorTaskEffect({
      current,
      candidate: lifecycleCandidate,
      mode: "task-lifecycle",
    });

    expect(resolved).toBe(lifecycleCandidate);
  });
});
