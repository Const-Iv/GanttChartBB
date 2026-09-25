import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildSemanticHash, stableSerialize } from "./stableHash";

describe("shared planning SHA-256", () => {
  it.each([null, "", "abc", "План отпуска 🗓️", "\ud800", -0, [undefined, NaN, Infinity],
    { b: 2, a: new Date("2026-09-03T12:00:00Z"), omitted: undefined },
    ...[55, 56, 63, 64, 65, 127, 128, 1024 * 1024].map(size => "x".repeat(size)),
  ])("matches native SHA-256 for UTF-8 and padding boundaries (%#)", value => {
    const expected = createHash("sha256").update(stableSerialize(value)).digest("hex");
    expect(buildSemanticHash(value)).toBe(`sha256:${expected}`);
  });
  it("keeps the existing stable serialization contract", () => {
    expect(stableSerialize({ b: -0, a: { z: undefined, d: new Date("2026-09-03T12:00:00Z"), n: NaN } }))
      .toBe('{"a":{"d":"2026-09-03T12:00:00.000Z","n":null},"b":0}');
    expect(buildSemanticHash({ b: 2, a: 1 })).toBe(buildSemanticHash({ a: 1, b: 2 }));
  });
});
