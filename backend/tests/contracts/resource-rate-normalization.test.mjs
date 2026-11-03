import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const {
  applyResourceRatePatchByCalendarDay,
  assertResourceRatesUniqueByCalendarDay,
  getResourceRateDayKey,
  normalizeResourceRatesByCalendarDay,
} = require("../../src/lib/resourceRateNormalization");

test("collapses equal legacy amounts with the existing normalization notice", () => {
  const result = normalizeResourceRatesByCalendarDay([
    { id: "early", resourceId: "r-1", effectiveDate: "2026-08-18T07:00:00.000Z", hourlyRate: "1250.00" },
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

test("rejects differing snapshot amounts even when effective timestamps have an order", () => {
  const entries = [
    { id: "early", resourceId: "r-1", effectiveDate: "2026-08-18T07:00:00.000Z", hourlyRate: 1000 },
    { id: "latest", resourceId: "r-1", effectiveDate: "2026-08-18T17:00:00.000Z", hourlyRate: 1250 },
  ];
  for (const snapshot of [entries, [...entries].reverse()]) {
    assert.throws(() => normalizeResourceRatesByCalendarDay(snapshot, { getResourceName: () => "Анна Иванова" }), error => {
      assert.equal(error?.code, "RESOURCE_RATE_TIMESTAMP_AMBIGUOUS");
      assert.match(error.message, /Анна Иванова/);
      assert.match(error.message, /2026-08-18/);
      return true;
    });
  }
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

test("rejects a padded resource identity before it can replace a valid employee day", () => {
  const entries = [{ id: "existing", resourceId: "r1", effectiveDate: "2026-08-18", hourlyRate: 10 }];
  assert.throws(() => applyResourceRatePatchByCalendarDay(entries, { upsert: [
    { id: "padded", resourceId: " r1 ", effectiveDate: "2026-08-18", hourlyRate: 20 },
  ] }), error => error?.code === "RESOURCE_RATE_INVALID");
  assert.equal(entries[0].hourlyRate, 10);
  assert.equal(entries[0].id, "existing");
});

const rate = (id, effectiveDate, hourlyRate = 1000, resourceId = "r-1") =>
  ({ id, resourceId, effectiveDate, hourlyRate });

test("uses project midnight rather than UTC midnight for the rate day", () => {
  assert.equal(getResourceRateDayKey("2026-08-18T20:59:59.999Z"), "2026-08-18");
  assert.equal(getResourceRateDayKey(new Date("2026-08-18T21:00:00.000Z")), "2026-08-19");
  assert.equal(getResourceRateDayKey("2026-08-19"), "2026-08-19");
  assert.equal(getResourceRateDayKey("2026-02-30"), "");
});

test("replaces all target-day rows in explicit order while retaining other days and employees", () => {
  const previous = rate("previous", "2026-08-17");
  const future = rate("future", "2026-08-20");
  const colleague = rate("colleague", "2026-08-19", 2000, "r-2");
  const entries = [previous, rate("old-a", "2026-08-18T21:30:00.000Z"),
    rate("old-b", "2026-08-19T01:00:00.000Z", 1100), future, colleague];
  const result = applyResourceRatePatchByCalendarDay(entries, { upsert: [
    rate("first", "2026-08-19T10:00:00.000Z", 1200),
    rate("last", "2026-08-18T22:00:00.000Z", 1300),
  ] });
  assert.deepEqual(result, [previous, future, colleague,
    rate("last", "2026-08-18T22:00:00.000Z", 1300)]);
  assert.equal(result[0], previous);
  assert.equal(result[1], future);
  assert.equal(result[2], colleague);
  assertResourceRatesUniqueByCalendarDay(result);
});

test("keeps different project days within one UTC date", () => {
  const first = rate("first", "2026-08-18T20:59:59.999Z");
  const result = applyResourceRatePatchByCalendarDay([first], {
    upsert: [rate("second", "2026-08-18T21:00:00.000Z", 1400)],
  });
  assert.deepEqual(result, [first, rate("second", "2026-08-18T21:00:00.000Z", 1400)]);
});

test("moves an existing ID and replaces the destination day before reusing its former day", () => {
  const result = applyResourceRatePatchByCalendarDay([
    rate("moving", "2026-08-18"), rate("destination", "2026-08-19", 1100),
  ], { upsert: [rate("moving", "2026-08-19", 1500), rate("new", "2026-08-18", 1600)] });
  assert.deepEqual(result, [rate("moving", "2026-08-19", 1500), rate("new", "2026-08-18", 1600)]);
});

test("applies deletes before upserts and preserves accepted numeric-string amounts", () => {
  const result = applyResourceRatePatchByCalendarDay([
    rate("same-id", "2026-08-18"), rate("removed", "2026-08-20"),
  ], { delete: ["same-id", "removed", "missing"], upsert: [rate("same-id", "2026-08-18", "1250")] });
  assert.equal(result.length, 1);
  assert.equal(result[0].id, "same-id");
  assert.equal(Number(result[0].hourlyRate), 1250);
});

test("preserves Date representation without mutating any input", () => {
  const effectiveDate = new Date("2026-08-18T22:30:00.000Z");
  const entry = Object.freeze(rate("new", effectiveDate));
  const upsert = Object.freeze([entry]);
  const patch = Object.freeze({ upsert });
  const entries = Object.freeze([]);
  const result = applyResourceRatePatchByCalendarDay(entries, patch);
  assert.equal(result[0].effectiveDate instanceof Date, true);
  assert.equal(result[0].effectiveDate.toISOString(), "2026-08-18T22:30:00.000Z");
  assert.equal(result[0].effectiveDate, effectiveDate);
  assert.equal(effectiveDate.toISOString(), "2026-08-18T22:30:00.000Z");
  assert.equal(patch.upsert[0], entry);
  assert.deepEqual(entries, []);
});

test("does not silently resolve unrelated existing duplicate groups", () => {
  for (const duplicateId of ["a", "b"]) {
    const duplicates = [rate("a", "2026-08-18"), rate(duplicateId, "2026-08-18", 1200)];
    const result = applyResourceRatePatchByCalendarDay(duplicates, { upsert: [rate("new", "2026-08-19")] });
    assert.equal(result[0], duplicates[0]);
    assert.equal(result[1], duplicates[1]);
    assert.throws(() => assertResourceRatesUniqueByCalendarDay(result), error => error?.code === "RESOURCE_RATE_DAY_CONFLICT");
  }
});

test("rejects a late invalid explicit operation without changing input histories or dates", () => {
  const invalidUpdates = [
    { id: "" }, { id: 42 }, { resourceId: " " }, { effectiveDate: "not-a-date" },
    { effectiveDate: "2026-02-30" }, { effectiveDate: null },
    { hourlyRate: -1 }, { hourlyRate: Infinity }, { hourlyRate: NaN }, { hourlyRate: "invalid" },
  ];
  const original = Object.freeze(rate("original", new Date("2026-08-18T20:00:00.000Z")));
  const entries = Object.freeze([original]);
  for (const updates of invalidUpdates) {
    const upsert = Object.freeze([Object.freeze(rate("valid", "2026-08-18", 1500)),
      Object.freeze({ ...rate("invalid", "2026-08-19"), ...updates })]);
    assert.throws(() => applyResourceRatePatchByCalendarDay(entries, { delete: [original.id], upsert }),
      error => error?.code === "RESOURCE_RATE_INVALID");
    assert.equal(entries[0], original);
    assert.equal(original.effectiveDate.toISOString(), "2026-08-18T20:00:00.000Z");
    assert.equal(upsert[0].effectiveDate, "2026-08-18");
  }
  assert.throws(() => applyResourceRatePatchByCalendarDay(entries, { delete: [""] }),
    error => error?.code === "RESOURCE_RATE_INVALID");
});
