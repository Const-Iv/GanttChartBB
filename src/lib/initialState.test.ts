import { describe, it, expect } from "vitest";
import { createInitialSnapshot } from "./initialState";

describe("createInitialSnapshot", () => {
  it("создает базовые коллекции", () => {
    const snapshot = createInitialSnapshot();

    expect(snapshot.groups.length).toBeGreaterThan(0);
    expect(snapshot.tasksData.length).toBeGreaterThan(0);
    expect(snapshot.roles.length).toBeGreaterThan(0);
    expect(snapshot.resources.length).toBeGreaterThan(0);
  });

  it("задает метаданные проекта", () => {
    const snapshot = createInitialSnapshot();

    expect(snapshot.projectName).toBeTruthy();
    expect(snapshot.projectStartDate instanceof Date).toBe(true);
    expect(snapshot.reportingTimezone).toBe("Indian/Antananarivo");
  });
});
