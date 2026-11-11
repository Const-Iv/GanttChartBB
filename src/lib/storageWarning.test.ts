import { describe, expect, it } from "vitest";
import { buildStorageDeveloperMessage, formatStorageFreeGb, parseStorageMeasurement } from "./storageWarning";

const measurement = { principal: "viewer", freeBytes: 9_999_999_999, thresholdBytes: 10_000_000_000, checkedAt: "2026-11-11T07:00:00.000Z" };
describe("storage warning", () => {
  it("never rounds a below-threshold measurement to 10 GB", () => {
    expect(formatStorageFreeGb(9_999_999_999)).toBe("9,99");
    expect(formatStorageFreeGb(0)).toBe("0,00");
    expect(formatStorageFreeGb(8_750_000_000)).toBe("8,75");
  });
  it("validates the trusted measurement boundary", () => {
    expect(parseStorageMeasurement(measurement)).toEqual(measurement);
    for (const changed of [{freeBytes:-1},{freeBytes:NaN},{freeBytes:0.1},{thresholdBytes:1},{checkedAt:"invalid"},{principal:"Other"},{principal:""}]) expect(parseStorageMeasurement({...measurement,...changed})).toBeNull();
    expect(parseStorageMeasurement(null)).toBeNull();
  });
  it("contains useful diagnostics without project, query, fragment or URL credentials", () => {
    const result = buildStorageDeveloperMessage(measurement, "https://private:secret@example.com/gant/p/private-id/?token=hidden#project", "/gant", "Europe/Kirov");
    for (const text of ["9,99 ГБ", "10 ГБ", "Europe/Kirov", "SERVER_DISK_LOW", "https://example.com/gant/", "очистки", "резервного копирования"]) expect(result).toContain(text);
    expect(result).toMatch(/11\.11\.(?:20)?26/);
    for (const text of ["private", "secret", "hidden", "viewer", "token"]) expect(result).not.toContain(text);
  });
});
