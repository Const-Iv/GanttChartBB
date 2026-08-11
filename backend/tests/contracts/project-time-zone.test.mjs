import assert from "node:assert/strict";
import { describe, it } from "node:test";

import projectTimeZone from "../../src/lib/projectTimeZone.js";

const { normalizeProjectDate } = projectTimeZone;

describe("backend project date normalization", () => {
  it("matches the frontend fail-closed contract for impossible date keys", () => {
    assert.equal(normalizeProjectDate("2026-02-31"), null);
    assert.equal(normalizeProjectDate("not-a-date"), null);
    assert.equal(
      normalizeProjectDate("2026-02-28")?.toISOString(),
      "2026-02-28T12:00:00.000Z"
    );
  });
});
