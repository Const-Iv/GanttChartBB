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
});
