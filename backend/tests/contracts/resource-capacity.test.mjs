import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const fixture = require("../../../src/lib/resources/resourceCapacity.fixture.json");
const { createResourceDailyCapacityResolver } = require("../../src/lib/resourceCapacity");

describe("resource capacity adapter", () => {
  it("matches the canonical dated capacity fixture", () => {
    const resolveCapacity = createResourceDailyCapacityResolver(fixture);
    Object.entries(fixture.expectations).forEach(([dateKey, expected]) => {
      assert.equal(resolveCapacity("res-1", dateKey), expected, dateKey);
    });
  });

  it("subtracts shared administrative norms on the business date of a serialized change", () => {
    const capacity = createResourceDailyCapacityResolver({
      resources: [{ id: "resource", maxUnits: 40 }],
      resourceLoads: [{ resourceId: "resource", effectiveDate: "2026-09-02T22:00:00.000Z", maxUnits: 20 }],
      resourceCalendars: [],
      administrativeWorkloadNorms: [{ resourceId: "resource", effectiveDate: "2026-09-01", mode: "percent", capacityPercent: 25 }],
    });
    assert.equal(capacity("resource", "2026-09-02"), 6);
    assert.equal(capacity("resource", "2026-09-03"), 3);
  });
});
