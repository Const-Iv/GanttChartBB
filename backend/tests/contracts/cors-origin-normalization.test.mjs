import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { normalizeCorsOriginEntry, parseCorsOrigins } = require("../../src/index.js");

test("normalizeCorsOriginEntry strips path and trailing slash for full URL", () => {
  const normalized = normalizeCorsOriginEntry("https://vibe.bbooster.io/gant/");
  assert.deepEqual(normalized, ["https://vibe.bbooster.io"]);
});

test("normalizeCorsOriginEntry expands host-only value to http/https", () => {
  const normalized = normalizeCorsOriginEntry("vibe.bbooster.io");
  assert.deepEqual(normalized, ["http://vibe.bbooster.io", "https://vibe.bbooster.io"]);
});

test("parseCorsOrigins deduplicates normalized values", () => {
  const normalized = parseCorsOrigins(
    "https://vibe.bbooster.io/gant/, https://vibe.bbooster.io, vibe.bbooster.io"
  );
  assert.ok(Array.isArray(normalized));
  assert.deepEqual(normalized, [
    "https://vibe.bbooster.io",
    "http://vibe.bbooster.io",
  ]);
});
