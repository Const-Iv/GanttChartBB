import { expect, it } from "vitest";
import { readPeriodPause, writePeriodPause } from "./periodPause";

it("persists explicit stop for the exact run until resume, independently of selection", () => {
  const rows = new Map<string, string>();
  const storage = { getItem: (key: string) => rows.get(key) ?? null,
    setItem: (key: string, value: string) => { rows.set(key, value); }, removeItem: (key: string) => { rows.delete(key); } };
  expect(readPeriodPause(storage, "project", "run")).toBe(false);
  writePeriodPause(storage, "project", "run", true);
  expect(readPeriodPause(storage, "project", "run")).toBe(true);
  expect(readPeriodPause(storage, "project", "other-run")).toBe(false);
  expect(readPeriodPause(storage, "other-project", "run")).toBe(false);
  writePeriodPause(storage, "project", "run", false);
  expect(readPeriodPause(storage, "project", "run")).toBe(false);
});
