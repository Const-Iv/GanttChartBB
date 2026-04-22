import { describe, expect, it } from "vitest";

import { buildSavedStateName } from "./savedStateName";

describe("buildSavedStateName", () => {
  it("places the project name between the entered save name and timestamp", () => {
    const date = new Date(2026, 3, 22, 17, 2, 35);

    expect(buildSavedStateName(" тест ", " ДРП проекты ", date)).toBe("тест ДРП проекты 2026.04.22 17:02:35");
  });

  it("keeps the project segment present when the project name is empty", () => {
    const date = new Date(2026, 3, 22, 17, 2, 35);

    expect(buildSavedStateName("тест", " ", date)).toBe("тест Проект без названия 2026.04.22 17:02:35");
  });
});
