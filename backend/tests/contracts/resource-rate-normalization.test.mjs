import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const {
  assertResourceRatesUniqueByCalendarDay,
  normalizeResourceRatesByCalendarDay,
} = require("../../src/lib/resourceRateNormalization");

test("keeps the latest legacy rate timestamp for one employee calendar day", () => {
  const result = normalizeResourceRatesByCalendarDay([
    { id: "early", resourceId: "r-1", effectiveDate: "2026-08-18T07:00:00.000Z", hourlyRate: 1000 },
    { id: "latest", resourceId: "r-1", effectiveDate: "2026-08-18T17:00:00.000Z", hourlyRate: 1250 },
  ]);

  assert.equal(result.entries.length, 1);
  assert.equal(result.entries[0].id, "latest");
  assert.equal(result.entries[0].effectiveDate, "2026-08-18T12:00:00.000Z");
  assert.deepEqual(result.notices, [{
    resourceId: "r-1",
    dateKey: "2026-08-18",
    keptEntryId: "latest",
    keptRate: 1250,
    keptTimestamp: "2026-08-18T17:00:00.000Z",
    removedCount: 1,
  }]);
});

test("fails closed when equal latest timestamps contain different rates", () => {
  assert.throws(
    () => normalizeResourceRatesByCalendarDay([
      { id: "a", resourceId: "r-1", effectiveDate: "2026-08-18T17:00:00.000Z", hourlyRate: 1000 },
      { id: "b", resourceId: "r-1", effectiveDate: "2026-08-18T17:00:00.000Z", hourlyRate: 1250 },
    ]),
    error => error?.code === "RESOURCE_RATE_TIMESTAMP_AMBIGUOUS",
  );
});

test("normalizes a single timestamp to the project calendar day", () => {
  const result = normalizeResourceRatesByCalendarDay([
    { id: "single", resourceId: "r-1", effectiveDate: "2026-08-18T23:30:00.000Z", hourlyRate: 1000 },
  ]);

  assert.equal(result.entries[0].effectiveDate, "2026-08-19T12:00:00.000Z");
  assert.deepEqual(result.notices, []);
});

test("rejects invalid legacy entries with an employee-facing recovery message", () => {
  assert.throws(
    () => normalizeResourceRatesByCalendarDay([
      { id: "invalid", resourceId: "r-1", effectiveDate: "not-a-date", hourlyRate: 1000 },
    ], { getResourceName: () => "Анна Иванова" }),
    error => {
      assert.equal(error?.code, "RESOURCE_RATE_INVALID");
      assert.match(error?.message ?? "", /Анна Иванова/);
      assert.match(error?.message ?? "", /Проверьте/);
      return true;
    },
  );
});

test("rejects two ordinary write entries on one project calendar day", () => {
  assert.throws(
    () => assertResourceRatesUniqueByCalendarDay([
      { id: "a", resourceId: "r-1", effectiveDate: "2026-08-18T07:00:00.000Z", hourlyRate: 1000 },
      { id: "b", resourceId: "r-1", effectiveDate: "2026-08-18T17:00:00.000Z", hourlyRate: 1250 },
    ], { getResourceName: () => "Анна Иванова" }),
    error => error?.code === "RESOURCE_RATE_DAY_CONFLICT" && /Анна Иванова/.test(error.message),
  );
});
